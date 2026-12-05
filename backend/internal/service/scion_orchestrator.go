package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/gabihodoroaga/jynko-plan/internal/config"
	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/scion"
)

// ScionOrchestrator executes slash commands posted in work item comments against Scion Hub.
type ScionOrchestrator struct {
	cfg        *config.Config
	client     scion.HubClient
	projectSvc *ProjectService
	moduleSvc  *ModuleService
	itemSvc    *ItemService
}

// NewScionOrchestrator creates a new ScionOrchestrator.
func NewScionOrchestrator(
	cfg *config.Config,
	client scion.HubClient,
	projectSvc *ProjectService,
	moduleSvc *ModuleService,
	itemSvc *ItemService,
) *ScionOrchestrator {
	return &ScionOrchestrator{
		cfg:        cfg,
		client:     client,
		projectSvc: projectSvc,
		moduleSvc:  moduleSvc,
		itemSvc:    itemSvc,
	}
}

// DispatchSummary describes the outcome of a slash-command execution.
type DispatchSummary struct {
	OK        bool   `json:"ok"`
	Command   string `json:"command"`
	Action    string `json:"action,omitempty"`
	AgentID   string `json:"agent_id,omitempty"`
	AgentName string `json:"agent_name,omitempty"`
	AgentURL  string `json:"agent_url,omitempty"`
	Harness   string `json:"harness,omitempty"`
	Model     string `json:"model,omitempty"`
	Error     string `json:"error,omitempty"`
}

// PrecheckResult holds validated project/item/repo metadata before saving a slash-command comment.
type PrecheckResult struct {
	Project    *model.Project
	Item       *model.WorkItem
	Module     *model.Module
	RepoURL    string
	BaseBranch string
	Parsed     scion.ParsedCommand
}

// Precheck validates that Scion is enabled and configured and resolves repo/branch for a slash command.
func (o *ScionOrchestrator) Precheck(ctx context.Context, projectID, itemID string, parsed scion.ParsedCommand) (*PrecheckResult, error) {
	if o == nil || o.cfg == nil || !o.cfg.IsScionConfigured() || o.client == nil {
		return nil, errors.New("Scion Hub is not configured on the server (set SCION_HUB_URL and SCION_HUB_TOKEN)")
	}

	proj, err := o.projectSvc.GetProject(ctx, projectID)
	if err != nil {
		return nil, err
	}
	if proj.Settings == nil || !proj.Settings.ScionEnabled {
		return nil, errors.New("Scion AI agents are not enabled for this project (enable in Project Settings > Scion AI Agents & Slash Commands)")
	}

	item, err := o.itemSvc.GetByID(ctx, projectID, itemID)
	if err != nil {
		return nil, err
	}

	var mod *model.Module
	if item.ModuleID != "" && o.moduleSvc != nil {
		mod, _ = o.moduleSvc.GetByID(ctx, projectID, item.ModuleID)
	}

	repoURL := strings.TrimSpace(parsed.RepoURL)
	if repoURL == "" && mod != nil {
		repoURL = strings.TrimSpace(mod.GitRepoURL)
	}
	if repoURL == "" {
		repoURL = strings.TrimSpace(proj.Settings.DefaultGitRepoURL)
	}

	baseBranch := strings.TrimSpace(parsed.BaseBranch)
	if baseBranch == "" && mod != nil {
		baseBranch = strings.TrimSpace(mod.BaseBranch)
	}
	if baseBranch == "" {
		baseBranch = strings.TrimSpace(proj.Settings.DefaultBaseBranch)
	}
	if baseBranch == "" {
		baseBranch = "dev"
	}

	switch parsed.Command {
	case scion.CmdImplement, scion.CmdReview, scion.CmdFix, scion.CmdPlan:
		if repoURL == "" {
			return nil, errors.New("no Git repository URL configured: set Default Git Repo URL in Project Settings, on the Module, or pass --repo=<url>")
		}
	}

	return &PrecheckResult{
		Project:    proj,
		Item:       item,
		Module:     mod,
		RepoURL:    repoURL,
		BaseBranch: baseBranch,
		Parsed:     parsed,
	}, nil
}

// Execute runs the validated slash command, updates WorkItem agent bindings, and creates a system dispatch comment.
func (o *ScionOrchestrator) Execute(
	ctx context.Context,
	pre *PrecheckResult,
	user model.UserContext,
	targetAgentIDOverride string,
) (*model.Comment, *DispatchSummary) {
	parsed := pre.Parsed
	proj := pre.Project
	item := pre.Item
	settings := proj.Settings

	projectSlug := strings.TrimSpace(settings.ScionProjectSlug)
	if projectSlug == "" {
		projectSlug = nonEmptyOrDefault(o.cfg.ScionDefaultProjectSlug, "global")
	}
	templateName := strings.TrimSpace(settings.ScionTemplate)
	if templateName == "" {
		templateName = nonEmptyOrDefault(o.cfg.ScionDefaultTemplate, "jynko-dev")
	}

	vars := scion.PromptVars{
		ProjectID:       proj.ID,
		ProjectName:     proj.Name,
		ItemID:          item.ID,
		ItemKey:         item.Key,
		ItemTitle:       item.Title,
		ItemDescription: item.Description,
		RepoURL:         pre.RepoURL,
		BaseBranch:      pre.BaseBranch,
		Command:         parsed.Command,
		Instructions:    parsed.Instructions,
		UserName:        user.Name,
		UserEmail:       user.Email,
	}

	explicitTarget := strings.TrimSpace(parsed.TargetAgent)
	if explicitTarget == "" {
		explicitTarget = strings.TrimSpace(targetAgentIDOverride)
	}
	if explicitTarget == "__new__" {
		parsed.NewAgent = true
		explicitTarget = ""
	}
	if explicitTarget == "" && !parsed.NewAgent && parsed.Command != scion.CmdStop && settings.ScionAlwaysAuto {
		parsed.AutoAgent = true
	}
	if scion.IsAutoAgent(explicitTarget) {
		// `--agent auto` (or target_agent_id "auto"): pick an existing agent automatically instead of
		// treating "auto" as a strict agent name.
		parsed.AutoAgent = true
		explicitTarget = ""
	}
	if explicitTarget == "" && parsed.AutoAgent {
		rolePrefix := "impl"
		if parsed.Command == scion.CmdReview {
			rolePrefix = "rev"
		}
		explicitTarget = o.resolveAutoAgentID(ctx, projectSlug, rolePrefix, proj.KeyPrefix)
	} else if explicitTarget != "" {
		explicitTarget = o.resolveTargetAgentID(ctx, projectSlug, explicitTarget)
	}

	summary := &DispatchSummary{
		OK:      true,
		Command: parsed.Command,
	}

	var sysBody string
	switch parsed.Command {
	case scion.CmdStop:
		var toStop []string
		if explicitTarget != "" {
			toStop = append(toStop, explicitTarget)
		} else {
			if item.ImplAgentID != "" {
				toStop = append(toStop, item.ImplAgentID)
			}
			if parsed.StopAll && item.ReviewAgentID != "" && item.ReviewAgentID != item.ImplAgentID {
				toStop = append(toStop, item.ReviewAgentID)
			}
		}
		if len(toStop) == 0 {
			summary.OK = false
			summary.Error = "no bound Scion agent found on this work item to stop"
			sysBody = fmt.Sprintf("Could not execute `/stop`: %s.", summary.Error)
		} else {
			var stopped []string
			var stopErrs []string
			for _, id := range toStop {
				if err := o.client.StopAgent(ctx, id); err != nil {
					stopErrs = append(stopErrs, fmt.Sprintf("%s (%v)", id, err))
				} else {
					stopped = append(stopped, id)
				}
			}
			summary.Action = "stopped"
			summary.AgentID = toStop[0]
			summary.AgentURL = o.agentWebURL(toStop[0])
			if len(stopErrs) > 0 {
				summary.OK = false
				summary.Error = strings.Join(stopErrs, "; ")
				sysBody = fmt.Sprintf("Stopped [%s]; failed on: %s.", strings.Join(stopped, ", "), summary.Error)
			} else {
				sysBody = fmt.Sprintf("Stopped Scion agent(s): `%s`.", strings.Join(stopped, "`, `"))
			}
		}

	case scion.CmdImplement, scion.CmdPlan, scion.CmdFix, scion.CmdAsk:
		harness := nonEmptyOrDefault(parsed.Harness, nonEmptyOrDefault(settings.ImplementHarness, "claude"))
		modelName := nonEmptyOrDefault(parsed.Model, strings.TrimSpace(settings.ImplementModel))
		tmpl := nonEmptyOrDefault(settings.ImplementPromptTemplate, scion.DefaultImplementPrompt)
		if parsed.Command == scion.CmdPlan || parsed.Command == scion.CmdFix || parsed.Command == scion.CmdAsk {
			tmpl = nonEmptyOrDefault(settings.FollowupPromptTemplate, scion.DefaultFollowupPrompt)
		}
		prompt := scion.RenderPrompt(tmpl, vars)

		targetID := explicitTarget
		if !parsed.NewAgent && targetID == "" {
			targetID = item.ImplAgentID
		}

		if parsed.Command == scion.CmdAsk && targetID == "" {
			summary.OK = false
			summary.Error = "no implementation or review agent is bound to this work item yet (run /implement or select a target agent)"
			sysBody = fmt.Sprintf("Could not execute `/ask`: %s.", summary.Error)
			break
		}

		agent, action, err := o.dispatchToAgent(ctx, dispatchParams{
			TargetID:      targetID,
			StrictTarget:  explicitTarget != "",
			ForceNew:      parsed.NewAgent,
			AutoSelect:    parsed.AutoAgent,
			ExcludeIDs:    []string{item.ReviewAgentID},
			DefaultSlug:   fmt.Sprintf("impl-%s", strings.ToLower(item.Key)),
			ProjectSlug:   projectSlug,
			Template:      templateName,
			Harness:       harness,
			Model:         modelName,
			ExplicitModel: strings.TrimSpace(parsed.Model) != "",
			Prompt:        prompt,
			ProjectID:     proj.ID,
			User:          user,
		})
		if err != nil {
			summary.OK = false
			summary.Error = err.Error()
			sysBody = fmt.Sprintf("Failed to dispatch `/%s` to Scion Hub: %s", parsed.Command, err.Error())
		} else {
			effectiveModel := nonEmptyOrDefault(modelName, agent.Model)
			summary.Action = action
			summary.AgentID = agent.ID
			summary.AgentName = agent.Name
			summary.AgentURL = o.agentWebURL(agent.ID)
			summary.Harness = harness
			summary.Model = effectiveModel

			// Bind as implementation agent unless user explicitly targeted the bound review agent
			if explicitTarget == "" || explicitTarget != item.ReviewAgentID {
				item.ImplAgentID = agent.ID
				item.ImplAgentName = agent.Name
				item.ImplAgentHarness = harness
				item.ImplAgentModel = effectiveModel
				_ = o.itemSvc.SaveItem(ctx, item)
			}
			sysBody = formatDispatchSysBody(parsed.Command, action, agent, harness, effectiveModel)
		}

	case scion.CmdReview:
		harness := nonEmptyOrDefault(parsed.Harness, nonEmptyOrDefault(settings.ReviewHarness, "antigravity"))
		modelName := nonEmptyOrDefault(parsed.Model, strings.TrimSpace(settings.ReviewModel))
		tmpl := nonEmptyOrDefault(settings.ReviewPromptTemplate, scion.DefaultReviewPrompt)
		prompt := scion.RenderPrompt(tmpl, vars)

		targetID := explicitTarget
		if !parsed.NewAgent && targetID == "" {
			targetID = item.ReviewAgentID
		}

		agent, action, err := o.dispatchToAgent(ctx, dispatchParams{
			TargetID:      targetID,
			StrictTarget:  explicitTarget != "",
			ForceNew:      parsed.NewAgent,
			AutoSelect:    parsed.AutoAgent,
			ExcludeIDs:    []string{item.ImplAgentID},
			DefaultSlug:   fmt.Sprintf("rev-%s", strings.ToLower(item.Key)),
			ProjectSlug:   projectSlug,
			Template:      templateName,
			Harness:       harness,
			Model:         modelName,
			ExplicitModel: strings.TrimSpace(parsed.Model) != "",
			Prompt:        prompt,
			ProjectID:     proj.ID,
			User:          user,
		})
		if err != nil {
			summary.OK = false
			summary.Error = err.Error()
			sysBody = fmt.Sprintf("Failed to dispatch `/review` to Scion Hub: %s", err.Error())
		} else {
			effectiveModel := nonEmptyOrDefault(modelName, agent.Model)
			summary.Action = action
			summary.AgentID = agent.ID
			summary.AgentName = agent.Name
			summary.AgentURL = o.agentWebURL(agent.ID)
			summary.Harness = harness
			summary.Model = effectiveModel

			item.ReviewAgentID = agent.ID
			item.ReviewAgentName = agent.Name
			item.ReviewAgentHarness = harness
			item.ReviewAgentModel = effectiveModel
			_ = o.itemSvc.SaveItem(ctx, item)

			sysBody = formatDispatchSysBody("review", action, agent, harness, effectiveModel)
		}
	}

	sysAuthor := model.UserContext{
		UserID: "scion-orchestrator",
		Name:   "Scion Orchestrator",
	}
	dispatchComment, _ := o.itemSvc.CreateComment(ctx, proj.ID, item.ID, sysAuthor, CreateCommentInput{
		Body:         sysBody,
		IsSystem:     true,
		SlashCommand: parsed.Command,
		AgentID:      summary.AgentID,
		AgentURL:     summary.AgentURL,
	})
	return dispatchComment, summary
}

type dispatchParams struct {
	TargetID     string
	StrictTarget bool
	ForceNew     bool
	// AutoSelect (`--agent auto`) additionally allows reusing an idle Hub agent with a matching harness.
	AutoSelect bool
	// ExcludeIDs are agents that must not be picked during auto-selection (e.g. the item's other bound agent).
	ExcludeIDs    []string
	DefaultSlug   string
	ProjectSlug   string
	Template      string
	Harness       string
	Model         string
	ExplicitModel bool
	Prompt        string
	ProjectID     string
	User          model.UserContext
}

func formatDispatchSysBody(command, action string, agent *scion.Agent, harness, model string) string {
	if model != "" {
		return fmt.Sprintf("Dispatched `/%s` (%s) to Scion agent **%s** (`%s`, harness: `%s`, model: `%s`).",
			command, action, nonEmptyOrDefault(agent.Name, agent.ID), agent.ID, harness, model)
	}
	return fmt.Sprintf("Dispatched `/%s` (%s) to Scion agent **%s** (`%s`, harness: `%s`).",
		command, action, nonEmptyOrDefault(agent.Name, agent.ID), agent.ID, harness)
}

func (o *ScionOrchestrator) dispatchToAgent(ctx context.Context, p dispatchParams) (*scion.Agent, string, error) {
	if !p.ForceNew && p.TargetID != "" {
		if p.ExplicitModel && p.Model != "" {
			// Best-effort model update on existing agent when --model is explicitly passed.
			_ = o.client.UpdateAgentModel(ctx, p.TargetID, p.Model)
		}
		err := o.client.EnsureRunningAndSendMessage(ctx, p.TargetID, p.Prompt)
		if err == nil {
			agent, getErr := o.client.GetAgent(ctx, p.TargetID)
			if getErr != nil || agent == nil {
				agent = &scion.Agent{ID: p.TargetID, Name: p.TargetID, Harness: p.Harness, Model: p.Model}
			}
			return agent, "messaged", nil
		}
		if !errors.Is(err, scion.ErrAgentNotFound) || p.StrictTarget {
			return nil, "", fmt.Errorf("target agent %q not found or unreachable: %w", p.TargetID, err)
		}
	}

	// Before creating a new agent, reuse an existing Hub agent (same default slug, or with --agent auto an
	// idle agent with the same harness) so repeated dispatches do not spawn duplicates.
	if !p.ForceNew && !p.StrictTarget {
		if existing := o.findReusableAgent(ctx, p); existing != nil {
			if p.ExplicitModel && p.Model != "" {
				_ = o.client.UpdateAgentModel(ctx, existing.ID, p.Model)
			}
			if err := o.client.EnsureRunningAndSendMessage(ctx, existing.ID, p.Prompt); err == nil {
				return existing, "messaged", nil
			}
		}
	}

	env := map[string]string{
		"DEFAULT_PROJECT_ID": p.ProjectID,
	}
	if p.User.Name != "" {
		env["SCION_USER_NAME"] = p.User.Name
		env["GIT_AUTHOR_NAME"] = p.User.Name
		env["GIT_COMMITTER_NAME"] = p.User.Name
	}
	if p.User.Email != "" {
		env["SCION_USER_EMAIL"] = p.User.Email
		env["GIT_AUTHOR_EMAIL"] = p.User.Email
		env["GIT_COMMITTER_EMAIL"] = p.User.Email
	}

	created, err := o.client.CreateAgent(ctx, scion.CreateAgentRequest{
		Name:              p.DefaultSlug,
		ProjectID:         p.ProjectSlug,
		Template:          p.Template,
		HarnessConfig:     p.Harness,
		Task:              p.Prompt,
		AcceptAsyncLaunch: true,
		Config: &scion.AgentConfig{
			Harness:       p.Harness,
			HarnessConfig: p.Harness,
			Model:         p.Model,
			Env:           env,
		},
	})
	if err != nil {
		return nil, "", err
	}
	return created, "created", nil
}

func (o *ScionOrchestrator) resolveAutoAgentID(ctx context.Context, projectSlug, rolePrefix, keyPrefix string) string {
	if o.client == nil {
		return ""
	}
	prefix := strings.ToLower(strings.TrimSpace(keyPrefix))
	if prefix == "" {
		return ""
	}
	role := strings.ToLower(strings.TrimSpace(rolePrefix))
	if role == "" {
		role = "impl"
	}
	patternPrefix := role + "-" + prefix + "-"
	agents, err := o.client.ListAgents(ctx, projectSlug)
	if err != nil {
		return ""
	}
	var fallbackID string
	for _, a := range agents {
		if a.ID == "" || !isAgentAvailable(a) {
			continue
		}
		slugLower := strings.ToLower(strings.TrimSpace(a.Slug))
		nameLower := strings.ToLower(strings.TrimSpace(a.Name))
		if !strings.HasPrefix(slugLower, patternPrefix) && !strings.HasPrefix(nameLower, patternPrefix) {
			continue
		}
		phase := strings.ToLower(strings.TrimSpace(a.Phase))
		if phase == "running" || phase == "suspended" {
			return a.ID
		}
		if fallbackID == "" {
			fallbackID = a.ID
		}
	}
	return fallbackID
}

func isAgentAvailable(a scion.Agent) bool {
	phase := strings.ToLower(strings.TrimSpace(a.Phase))
	switch phase {
	case "error", "failed", "deleting", "terminated":
		return false
	}
	activity := strings.ToLower(strings.TrimSpace(a.Activity))
	switch activity {
	case "thinking", "working", "executing", "busy", "running":
		return false
	}
	return true
}

// findReusableAgent looks up an existing Hub agent for the dispatch: first one whose slug/name matches the
// default slug (e.g. impl-plan-21), then — only with AutoSelect — an idle agent with the same harness.
func (o *ScionOrchestrator) findReusableAgent(ctx context.Context, p dispatchParams) *scion.Agent {
	if o.client == nil {
		return nil
	}
	agents, err := o.client.ListAgents(ctx, p.ProjectSlug)
	if err != nil || len(agents) == 0 {
		return nil
	}
	skip := map[string]bool{strings.TrimSpace(p.TargetID): true}
	for _, id := range p.ExcludeIDs {
		skip[strings.TrimSpace(id)] = true
	}
	usable := func(a scion.Agent) bool {
		if a.ID == "" || skip[a.ID] {
			return false
		}
		switch strings.ToLower(strings.TrimSpace(a.Phase)) {
		case "error", "failed", "deleted", "deleting":
			return false
		}
		return true
	}

	slug := strings.ToLower(strings.TrimSpace(p.DefaultSlug))
	prefixed := strings.ToLower(strings.TrimSpace(p.ProjectSlug)) + "--" + slug
	if slug != "" {
		for _, a := range agents {
			if !usable(a) {
				continue
			}
			for _, n := range []string{a.Slug, a.Name} {
				n = strings.ToLower(strings.TrimSpace(n))
				if n != "" && (n == slug || n == prefixed) {
					cp := a
					return &cp
				}
			}
		}
	}

	if !p.AutoSelect {
		return nil
	}
	harness := strings.ToLower(strings.TrimSpace(p.Harness))
	for _, a := range agents {
		if !usable(a) || !isIdleAgent(a) {
			continue
		}
		ah := strings.ToLower(strings.TrimSpace(nonEmptyOrDefault(a.Harness, a.HarnessConfig)))
		// An agent whose harness is unknown cannot be proven compatible, so it is skipped when a
		// specific harness is requested.
		if harness != "" && ah != harness {
			continue
		}
		cp := a
		return &cp
	}
	return nil
}

// isIdleAgent reports whether an agent is not currently busy with another task. An agent that has not
// reported any activity yet is only treated as idle when it is parked (stopped/suspended/halted); a
// freshly created or running agent without activity may still be starting up on another item's task,
// so it is not picked by --agent auto.
func isIdleAgent(a scion.Agent) bool {
	phase := strings.ToLower(strings.TrimSpace(a.Phase))
	switch strings.ToLower(strings.TrimSpace(a.Activity)) {
	case "idle", "completed", "waiting_for_input":
		switch phase {
		case "running", "suspended", "stopped", "halted":
			return true
		}
		return false
	case "":
		switch phase {
		case "suspended", "stopped", "halted":
			return true
		}
		return false
	}
	return false
}

func (o *ScionOrchestrator) resolveTargetAgentID(ctx context.Context, projectSlug, targetRef string) string {
	ref := strings.TrimSpace(targetRef)
	if ref == "" || isCanonicalUUID(ref) || o.client == nil {
		return ref
	}
	agents, err := o.client.ListAgents(ctx, projectSlug)
	if err != nil {
		return ref
	}
	for _, a := range agents {
		if strings.EqualFold(a.ID, ref) || strings.EqualFold(a.Slug, ref) || strings.EqualFold(a.Name, ref) {
			if a.ID != "" {
				return a.ID
			}
			return ref
		}
	}
	slugPrefix := strings.TrimSpace(projectSlug)
	if slugPrefix != "" && strings.HasPrefix(strings.ToLower(ref), strings.ToLower(slugPrefix)+"--") {
		trimmedRef := ref[len(slugPrefix)+2:]
		for _, a := range agents {
			if strings.EqualFold(a.Slug, trimmedRef) || strings.EqualFold(a.Name, trimmedRef) {
				if a.ID != "" {
					return a.ID
				}
				return ref
			}
		}
	}
	return ref
}

func isCanonicalUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if c != '-' {
				return false
			}
			continue
		}
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

func (o *ScionOrchestrator) agentWebURL(agentID string) string {
	if o == nil || o.cfg == nil || strings.TrimSpace(o.cfg.ScionHubURL) == "" || strings.TrimSpace(agentID) == "" {
		return ""
	}
	return strings.TrimRight(o.cfg.ScionHubURL, "/") + "/agents/" + agentID
}
