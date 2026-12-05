package service

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/gabihodoroaga/jynko-plan/internal/config"
	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/repository"
	"github.com/gabihodoroaga/jynko-plan/internal/scion"
)

type scionTestProjectRepo struct {
	projects map[string]*model.Project
}

func (r *scionTestProjectRepo) Create(_ context.Context, p *model.Project, _ *model.ProjectMember) error {
	r.projects[p.ID] = p
	return nil
}
func (r *scionTestProjectRepo) GetByID(_ context.Context, id string) (*model.Project, error) {
	p, ok := r.projects[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return p, nil
}
func (r *scionTestProjectRepo) ListByUser(_ context.Context, _, _ string) ([]model.Project, error) {
	return []model.Project{}, nil
}
func (r *scionTestProjectRepo) Update(_ context.Context, p *model.Project) error {
	r.projects[p.ID] = p
	return nil
}
func (r *scionTestProjectRepo) SetDeleted(_ context.Context, _ string, _ *time.Time, _ string) error {
	return nil
}
func (r *scionTestProjectRepo) ListDeletedBefore(_ context.Context, _ time.Time) ([]model.Project, error) {
	return []model.Project{}, nil
}
func (r *scionTestProjectRepo) Delete(_ context.Context, id string) error {
	delete(r.projects, id)
	return nil
}
func (r *scionTestProjectRepo) GetMember(_ context.Context, _, _ string) (*model.ProjectMember, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestProjectRepo) GetMemberByEmail(_ context.Context, _, _ string) (*model.ProjectMember, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestProjectRepo) ListMembers(_ context.Context, _ string) ([]model.ProjectMember, error) {
	return []model.ProjectMember{}, nil
}
func (r *scionTestProjectRepo) UpsertMember(_ context.Context, _ string, _ *model.ProjectMember) error {
	return nil
}
func (r *scionTestProjectRepo) RemoveMember(_ context.Context, _, _ string) error {
	return nil
}

type scionTestModuleRepo struct{}

func (r *scionTestModuleRepo) List(_ context.Context, _ string) ([]model.Module, error) {
	return []model.Module{}, nil
}
func (r *scionTestModuleRepo) GetByID(_ context.Context, _, _ string) (*model.Module, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestModuleRepo) Create(_ context.Context, _ *model.Module) error { return nil }
func (r *scionTestModuleRepo) Update(_ context.Context, _ *model.Module) error { return nil }
func (r *scionTestModuleRepo) Delete(_ context.Context, _, _ string) error     { return nil }

type scionTestItemRepo struct {
	items    map[string]*model.WorkItem
	comments []*model.Comment
}

func (r *scionTestItemRepo) List(_ context.Context, _ string, _ model.WorkItemFilter) ([]model.WorkItem, error) {
	return []model.WorkItem{}, nil
}
func (r *scionTestItemRepo) GetByID(_ context.Context, _, itemID string) (*model.WorkItem, error) {
	it, ok := r.items[itemID]
	if !ok {
		return nil, repository.ErrNotFound
	}
	cp := *it
	return &cp, nil
}
func (r *scionTestItemRepo) GetByKey(_ context.Context, _, _ string) (*model.WorkItem, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestItemRepo) Create(_ context.Context, item *model.WorkItem) error {
	r.items[item.ID] = item
	return nil
}
func (r *scionTestItemRepo) Update(_ context.Context, item *model.WorkItem) error {
	cp := *item
	r.items[item.ID] = &cp
	return nil
}
func (r *scionTestItemRepo) Delete(_ context.Context, _, itemID string) error {
	delete(r.items, itemID)
	return nil
}
func (r *scionTestItemRepo) ListSubItems(_ context.Context, _, _ string) ([]model.SubWorkItem, error) {
	return []model.SubWorkItem{}, nil
}
func (r *scionTestItemRepo) GetSubItemByID(_ context.Context, _, _, _ string) (*model.SubWorkItem, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestItemRepo) CreateSubItem(_ context.Context, _ string, _ *model.SubWorkItem) error {
	return nil
}
func (r *scionTestItemRepo) UpdateSubItem(_ context.Context, _ string, _ *model.SubWorkItem) error {
	return nil
}
func (r *scionTestItemRepo) DeleteSubItem(_ context.Context, _, _, _ string) error { return nil }
func (r *scionTestItemRepo) ListComments(_ context.Context, _, _ string) ([]model.Comment, error) {
	return []model.Comment{}, nil
}
func (r *scionTestItemRepo) GetCommentByID(_ context.Context, _, _, _ string) (*model.Comment, error) {
	return nil, repository.ErrNotFound
}
func (r *scionTestItemRepo) CreateComment(_ context.Context, _ string, c *model.Comment) error {
	c.ID = "sys-1"
	cp := *c
	r.comments = append(r.comments, &cp)
	return nil
}
func (r *scionTestItemRepo) UpdateComment(_ context.Context, _, _, _, _ string) (*model.Comment, error) {
	return nil, nil
}
func (r *scionTestItemRepo) DeleteComment(_ context.Context, _, _, _ string) error { return nil }

type scionTestHubClient struct {
	agents        map[string]scion.Agent
	orderedAgents []scion.Agent
	createdReqs   []scion.CreateAgentRequest
	messagedIDs   []string
	updatedModels map[string]string
}

func (c *scionTestHubClient) ListAgents(_ context.Context, _ string) ([]scion.Agent, error) {
	if c.orderedAgents != nil {
		return c.orderedAgents, nil
	}
	out := make([]scion.Agent, 0, len(c.agents))
	for _, a := range c.agents {
		out = append(out, a)
	}
	return out, nil
}
func (c *scionTestHubClient) GetAgent(_ context.Context, agentID string) (*scion.Agent, error) {
	a, ok := c.agents[agentID]
	if !ok {
		return nil, scion.ErrAgentNotFound
	}
	cp := a
	return &cp, nil
}
func (c *scionTestHubClient) CreateAgent(_ context.Context, req scion.CreateAgentRequest) (*scion.Agent, error) {
	c.createdReqs = append(c.createdReqs, req)
	a := scion.Agent{
		ID:            "33333333-3333-4333-8333-333333333333",
		Slug:          req.Name,
		Name:          req.Name,
		HarnessConfig: req.HarnessConfig,
		Phase:         "running",
	}
	c.agents[a.ID] = a
	return &a, nil
}
func (c *scionTestHubClient) StartAgent(_ context.Context, agentID string) (*scion.Agent, error) {
	a, ok := c.agents[agentID]
	if !ok {
		return nil, scion.ErrAgentNotFound
	}
	return &a, nil
}
func (c *scionTestHubClient) StopAgent(_ context.Context, _ string) error { return nil }
func (c *scionTestHubClient) UpdateAgentModel(_ context.Context, agentID, model string) error {
	if c.updatedModels == nil {
		c.updatedModels = map[string]string{}
	}
	c.updatedModels[agentID] = model
	if a, ok := c.agents[agentID]; ok {
		a.Model = model
		c.agents[agentID] = a
	}
	return nil
}
func (c *scionTestHubClient) SendMessage(_ context.Context, agentID, _ string, _ bool) error {
	if _, ok := c.agents[agentID]; !ok {
		return scion.ErrAgentNotFound
	}
	c.messagedIDs = append(c.messagedIDs, agentID)
	return nil
}
func (c *scionTestHubClient) EnsureRunningAndSendMessage(_ context.Context, agentID, _ string) error {
	if _, ok := c.agents[agentID]; !ok {
		return scion.ErrAgentNotFound
	}
	c.messagedIDs = append(c.messagedIDs, agentID)
	return nil
}

func newScionOrchestratorTestFixture() (*ScionOrchestrator, *scionTestItemRepo, *scionTestHubClient) {
	cfg := &config.Config{
		ScionHubURL:             "https://scion.example.com",
		ScionHubToken:           "scion_pat_test",
		ScionDefaultProjectSlug: "global",
		ScionDefaultTemplate:    "jynko-dev",
	}
	projRepo := &scionTestProjectRepo{
		projects: map[string]*model.Project{
			"proj-1": {
				ID:        "proj-1",
				Name:      "Jynko",
				KeyPrefix: "JYN",
				Settings: &model.ProjectSettings{
					ScionEnabled:      true,
					DefaultGitRepoURL: "https://github.com/org/repo",
					DefaultBaseBranch: "dev",
					ScionProjectSlug:  "global",
					ScionTemplate:     "jynko-dev",
					ImplementHarness:  "claude",
					ReviewHarness:     "antigravity",
				},
			},
		},
	}
	itemRepo := &scionTestItemRepo{
		items: map[string]*model.WorkItem{
			"item-1": {
				ID:        "item-1",
				ProjectID: "proj-1",
				Key:       "JYN-99",
				Title:     "Test explicit target",
			},
		},
	}
	hub := &scionTestHubClient{
		agents: map[string]scion.Agent{
			"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa": {
				ID:    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
				Slug:  "claude",
				Name:  "claude",
				Phase: "running",
			},
		},
	}
	orch := NewScionOrchestrator(
		cfg,
		hub,
		NewProjectService(projRepo),
		NewModuleService(&scionTestModuleRepo{}),
		NewItemService(itemRepo),
	)
	return orch, itemRepo, hub
}

func TestScionOrchestrator_ExplicitTargetResolutionAndStrictness(t *testing.T) {
	ctx := context.Background()
	user := model.UserContext{UserID: "u-1", Name: "Alice", Email: "alice@example.com"}

	// 1. /implement --agent=global--claude strips "global--" prefix and messages claude UUID without CreateAgent
	orch, itemRepo, hub := newScionOrchestratorTestFixture()
	parsed := scion.ParseSlashCommand("/implement --agent=global--claude fix the bug")
	pre, err := orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	cmt, summary := orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "messaged" {
		t.Fatalf("expected OK messaged summary, got %+v (comment=%+v)", summary, cmt)
	}
	if len(hub.createdReqs) != 0 {
		t.Fatalf("expected 0 CreateAgent calls for --agent=global--claude, got %d", len(hub.createdReqs))
	}
	if len(hub.messagedIDs) != 1 || hub.messagedIDs[0] != "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" {
		t.Fatalf("expected claude UUID messaged, got %v", hub.messagedIDs)
	}

	// 2. /implement --agent=nonexistent-agent must NOT silently create a new agent; records failure in dispatch comment
	orch, itemRepo, hub = newScionOrchestratorTestFixture()
	parsed = scion.ParseSlashCommand("/implement --agent=nonexistent-agent fix the bug")
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	cmt, summary = orch.Execute(ctx, pre, user, "")
	if summary.OK {
		t.Fatalf("expected DispatchSummary.OK == false for missing explicit agent, got %+v", summary)
	}
	if len(hub.createdReqs) != 0 {
		t.Fatalf("expected 0 CreateAgent calls for missing explicit agent, got %d", len(hub.createdReqs))
	}
	if cmt == nil || !cmt.IsSystem || !strings.Contains(cmt.Body, "not found") {
		t.Fatalf("expected failure system dispatch comment, got %+v", cmt)
	}

	// 3. Previously bound item.ImplAgentID missing on Hub WITHOUT --agent (StrictTarget == false) still recreates
	orch, itemRepo, hub = newScionOrchestratorTestFixture()
	itemRepo.items["item-1"].ImplAgentID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
	parsed = scion.ParseSlashCommand("/implement continue work")
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "created" {
		t.Fatalf("expected fallback CreateAgent when bound ImplAgentID is missing, got %+v", summary)
	}
	if len(hub.createdReqs) != 1 {
		t.Fatalf("expected 1 CreateAgent fallback call, got %d", len(hub.createdReqs))
	}
}

func TestScionOrchestrator_AutoAgent(t *testing.T) {
	ctx := context.Background()
	user := model.UserContext{UserID: "u-1", Name: "Alice", Email: "alice@example.com"}

	// 1. /implement --agent=auto picks the first available impl-<prefix>-* agent
	orch, _, hub := newScionOrchestratorTestFixture()
	hub.orderedAgents = []scion.Agent{
		{ID: "uuid-rev-1", Slug: "rev-jyn-1", Name: "rev-jyn-1", Phase: "running"},
		{ID: "uuid-other-1", Slug: "impl-other-1", Name: "impl-other-1", Phase: "running"},
		{ID: "uuid-err-1", Slug: "impl-jyn-2", Name: "impl-jyn-2", Phase: "error"},
		{ID: "uuid-busy-1", Slug: "impl-jyn-3", Name: "impl-jyn-3", Phase: "running", Activity: "thinking"},
		{ID: "uuid-stopped-1", Slug: "impl-jyn-10", Name: "impl-jyn-10", Phase: "stopped"},
		{ID: "uuid-run-22", Slug: "impl-jyn-22", Name: "impl-jyn-22", Phase: "running", Activity: "idle"},
	}
	hub.agents["uuid-run-22"] = scion.Agent{
		ID:    "uuid-run-22",
		Slug:  "impl-jyn-22",
		Name:  "impl-jyn-22",
		Phase: "running",
	}

	parsed := scion.ParseSlashCommand("/implement --agent=auto fix the bug")
	pre, err := orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	cmt, summary := orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "messaged" {
		t.Fatalf("expected OK messaged summary, got %+v (comment=%+v)", summary, cmt)
	}
	if len(hub.createdReqs) != 0 {
		t.Fatalf("expected 0 CreateAgent calls for --agent=auto, got %d", len(hub.createdReqs))
	}
	if len(hub.messagedIDs) != 1 || hub.messagedIDs[0] != "uuid-run-22" {
		t.Fatalf("expected impl-jyn-22 (uuid-run-22) messaged, got %v", hub.messagedIDs)
	}

	// 2. ProjectSettings.ScionAlwaysAuto = true automatically resolves impl-<prefix>-* when --agent is omitted
	orch, _, hub = newScionOrchestratorTestFixture()
	orch.projectSvc.repo.(*scionTestProjectRepo).projects["proj-1"].Settings.ScionAlwaysAuto = true
	hub.orderedAgents = []scion.Agent{
		{ID: "uuid-run-22", Slug: "impl-jyn-22", Name: "impl-jyn-22", Phase: "running"},
	}
	hub.agents["uuid-run-22"] = hub.orderedAgents[0]

	parsed = scion.ParseSlashCommand("/implement fix without flag")
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "messaged" || len(hub.messagedIDs) != 1 || hub.messagedIDs[0] != "uuid-run-22" {
		t.Fatalf("expected ScionAlwaysAuto to message uuid-run-22, got summary=%+v messaged=%v", summary, hub.messagedIDs)
	}

	// 3. ScionAlwaysAuto = true falls back to CreateAgent when no impl-<prefix>-* agent exists yet
	orch, _, hub = newScionOrchestratorTestFixture()
	orch.projectSvc.repo.(*scionTestProjectRepo).projects["proj-1"].Settings.ScionAlwaysAuto = true
	hub.orderedAgents = []scion.Agent{}
	parsed = scion.ParseSlashCommand("/implement bootstrap first agent")
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "created" || len(hub.createdReqs) != 1 {
		t.Fatalf("expected ScionAlwaysAuto fallback to CreateAgent when none exist, got summary=%+v created=%d", summary, len(hub.createdReqs))
	}

	// 4. /review --agent=auto picks the first available rev-<prefix>-* agent (ignoring impl-<prefix>-*)
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.orderedAgents = []scion.Agent{
		{ID: "uuid-impl-22", Slug: "impl-jyn-22", Name: "impl-jyn-22", Phase: "running"},
		{ID: "uuid-rev-5", Slug: "rev-jyn-5", Name: "rev-jyn-5", Phase: "running", Activity: "idle"},
	}
	hub.agents["uuid-impl-22"] = hub.orderedAgents[0]
	hub.agents["uuid-rev-5"] = hub.orderedAgents[1]

	parsed = scion.ParseSlashCommand("/review --agent=auto check security")
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "messaged" || len(hub.messagedIDs) != 1 || hub.messagedIDs[0] != "uuid-rev-5" {
		t.Fatalf("expected /review --agent=auto to message uuid-rev-5, got summary=%+v messaged=%v", summary, hub.messagedIDs)
	}
}

func TestScionOrchestrator_AutoAgentReusesExisting(t *testing.T) {
	ctx := context.Background()
	user := model.UserContext{UserID: "u-1", Name: "Alice", Email: "alice@example.com"}
	run := func(t *testing.T, hub *scionTestHubClient, orch *ScionOrchestrator, body, override string) *DispatchSummary {
		t.Helper()
		pre, err := orch.Precheck(ctx, "proj-1", "item-1", scion.ParseSlashCommand(body))
		if err != nil {
			t.Fatalf("Precheck failed: %v", err)
		}
		_, summary := orch.Execute(ctx, pre, user, override)
		return summary
	}

	// 1. PLAN-21 repro: "—-agent auto" with an existing Hub agent named impl-jyn-99 messages it, no create.
	orch, itemRepo, hub := newScionOrchestratorTestFixture()
	hub.agents["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"] = scion.Agent{ID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", Slug: "impl-jyn-99", Name: "impl-jyn-99", Phase: "stopped"}
	s := run(t, hub, orch, "/implement —-agent auto", "")
	if !s.OK || s.Action != "messaged" || s.AgentID != "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" || len(hub.createdReqs) != 0 {
		t.Fatalf("expected reuse of impl-jyn-99, got %+v created=%d", s, len(hub.createdReqs))
	}
	if itemRepo.items["item-1"].ImplAgentID != "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" {
		t.Fatalf("expected item bound to reused agent, got %q", itemRepo.items["item-1"].ImplAgentID)
	}

	// 2. --agent auto with a bound agent messages the bound agent.
	orch, itemRepo, hub = newScionOrchestratorTestFixture()
	itemRepo.items["item-1"].ImplAgentID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	s = run(t, hub, orch, "/implement --agent auto continue", "")
	if !s.OK || s.Action != "messaged" || s.AgentID != "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" {
		t.Fatalf("expected bound agent messaged, got %+v", s)
	}

	// 3. --agent auto with no bound/slug match reuses an idle agent with the same harness.
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents = map[string]scion.Agent{
		"cccccccc-cccc-4ccc-8ccc-cccccccccccc": {ID: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", Name: "busy", Harness: "claude", Phase: "running", Activity: "working"},
		"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee": {ID: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", Name: "other-harness", Harness: "gemini", Phase: "running", Activity: "idle"},
		"ffffffff-ffff-4fff-8fff-ffffffffffff": {ID: "ffffffff-ffff-4fff-8fff-ffffffffffff", Name: "idle-claude", Harness: "claude", Phase: "running", Activity: "idle"},
	}
	s = run(t, hub, orch, "/implement --agent=auto", "")
	if !s.OK || s.AgentID != "ffffffff-ffff-4fff-8fff-ffffffffffff" || len(hub.createdReqs) != 0 {
		t.Fatalf("expected idle claude agent reused, got %+v created=%d", s, len(hub.createdReqs))
	}

	// 3b. --agent auto skips agents with an unknown harness and agents that have not reported activity
	// yet while created/running (they may be starting up on another task); a parked agent with no
	// activity is still reusable.
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents = map[string]scion.Agent{
		"11111111-1111-4111-8111-111111111111": {ID: "11111111-1111-4111-8111-111111111111", Name: "no-harness", Phase: "running", Activity: "idle"},
		"22222222-2222-4222-8222-222222222222": {ID: "22222222-2222-4222-8222-222222222222", Name: "just-created", Harness: "claude", Phase: "created"},
		"33333333-3333-4333-8333-333333333333": {ID: "33333333-3333-4333-8333-333333333333", Name: "starting", Harness: "claude", Phase: "running"},
	}
	s = run(t, hub, orch, "/implement --agent auto", "")
	if !s.OK || s.Action != "created" || len(hub.createdReqs) != 1 {
		t.Fatalf("expected create when only unknown-harness/starting agents exist, got %+v", s)
	}
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents = map[string]scion.Agent{
		"44444444-4444-4444-8444-444444444444": {ID: "44444444-4444-4444-8444-444444444444", Name: "parked", HarnessConfig: "claude", Phase: "stopped"},
	}
	s = run(t, hub, orch, "/implement --agent auto", "")
	if !s.OK || s.AgentID != "44444444-4444-4444-8444-444444444444" || len(hub.createdReqs) != 0 {
		t.Fatalf("expected parked claude agent reused, got %+v created=%d", s, len(hub.createdReqs))
	}

	// 4. target_agent_id override "auto" behaves the same and is not a strict failure.
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents = map[string]scion.Agent{}
	s = run(t, hub, orch, "/implement go", "auto")
	if !s.OK || s.Action != "created" || len(hub.createdReqs) != 1 {
		t.Fatalf("expected create when nothing reusable exists, got %+v", s)
	}

	// 5. Without auto, an idle unrelated agent is NOT hijacked; a new one is created.
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents = map[string]scion.Agent{
		"ffffffff-ffff-4fff-8fff-ffffffffffff": {ID: "ffffffff-ffff-4fff-8fff-ffffffffffff", Name: "idle-claude", Harness: "claude", Phase: "running", Activity: "idle"},
	}
	s = run(t, hub, orch, "/implement go", "")
	if !s.OK || s.Action != "created" {
		t.Fatalf("expected create without auto, got %+v", s)
	}

	// 6. --new still forces creation even if a same-slug agent exists.
	orch, _, hub = newScionOrchestratorTestFixture()
	hub.agents["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"] = scion.Agent{ID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", Slug: "impl-jyn-99", Name: "impl-jyn-99", Phase: "running"}
	s = run(t, hub, orch, "/implement --new", "")
	if !s.OK || s.Action != "created" {
		t.Fatalf("expected --new to create, got %+v", s)
	}
}

func TestScionOrchestrator_ModelSelection(t *testing.T) {
	ctx := context.Background()
	user := model.UserContext{UserID: "u-1", Name: "Alice", Email: "alice@example.com"}

	// 1. /implement --model=large populates CreateAgentRequest.Config.Model and dispatch comment
	orch, itemRepo, hub := newScionOrchestratorTestFixture()
	parsed := scion.ParseSlashCommand("/implement --model=large build feature")
	pre, err := orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	cmt, summary := orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "created" || summary.Model != "large" {
		t.Fatalf("expected created summary with model=large, got %+v", summary)
	}
	if len(hub.createdReqs) != 1 || hub.createdReqs[0].Config == nil || hub.createdReqs[0].Config.Model != "large" {
		t.Fatalf("expected CreateAgentRequest.Config.Model == large, got %+v", hub.createdReqs)
	}
	if itemRepo.items["item-1"].ImplAgentModel != "large" {
		t.Fatalf("expected ImplAgentModel == large, got %q", itemRepo.items["item-1"].ImplAgentModel)
	}
	if cmt == nil || !strings.Contains(cmt.Body, "model: `large`") {
		t.Fatalf("expected dispatch comment to include model, got %+v", cmt)
	}

	// 2. /review --model "Gemini 4 Argon (Medium)" populates CreateAgentRequest.Config.Model
	orch, itemRepo, hub = newScionOrchestratorTestFixture()
	parsed = scion.ParseSlashCommand(`/review --model "Gemini 4 Argon (Medium)" check PR`)
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", parsed)
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Model != "Gemini 4 Argon (Medium)" {
		t.Fatalf("expected summary.Model == Gemini 4 Argon (Medium), got %+v", summary)
	}
	if len(hub.createdReqs) != 1 || hub.createdReqs[0].Config == nil || hub.createdReqs[0].Config.Model != "Gemini 4 Argon (Medium)" {
		t.Fatalf("expected CreateAgentRequest.Config.Model == Gemini 4 Argon (Medium), got %+v", hub.createdReqs)
	}
	if itemRepo.items["item-1"].ReviewAgentModel != "Gemini 4 Argon (Medium)" {
		t.Fatalf("expected ReviewAgentModel == Gemini 4 Argon (Medium), got %q", itemRepo.items["item-1"].ReviewAgentModel)
	}

	// 3. Project default ImplementModel is used when --model is omitted, and overridden when --model is passed
	orch, _, hub = newScionOrchestratorTestFixture()
	orch.projectSvc.repo.(*scionTestProjectRepo).projects["proj-1"].Settings.ImplementModel = "medium"
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", scion.ParseSlashCommand("/plan design API"))
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Model != "medium" || hub.createdReqs[0].Config.Model != "medium" {
		t.Fatalf("expected fallback to project ImplementModel=medium, got summary=%+v req=%+v", summary, hub.createdReqs)
	}

	// 4. Messaging an existing bound agent with explicit --model updates the agent model via PATCH
	orch, itemRepo, hub = newScionOrchestratorTestFixture()
	itemRepo.items["item-1"].ImplAgentID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	pre, err = orch.Precheck(ctx, "proj-1", "item-1", scion.ParseSlashCommand("/fix --model=claude-opus-5-5 fix lint"))
	if err != nil {
		t.Fatalf("Precheck failed: %v", err)
	}
	_, summary = orch.Execute(ctx, pre, user, "")
	if !summary.OK || summary.Action != "messaged" || hub.updatedModels["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] != "claude-opus-5-5" {
		t.Fatalf("expected UpdateAgentModel called with claude-opus-5-5, got summary=%+v updated=%+v", summary, hub.updatedModels)
	}
}
