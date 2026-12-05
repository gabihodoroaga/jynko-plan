package scion

import "testing"

func TestParseSlashCommand(t *testing.T) {
	tests := []struct {
		name     string
		body     string
		wantCmd  bool
		command  string
		instr    string
		agent    string
		newAgent bool
		harness  string
		model    string
		repo     string
		branch   string
		stopAll  bool
	}{
		{
			name:    "plain human comment",
			body:    "Looks good to me, let's ship it.",
			wantCmd: false,
		},
		{
			name:    "unknown slash command",
			body:    "/deploy production now",
			wantCmd: false,
		},
		{
			name:    "slash command not at start",
			body:    "Please run /implement later",
			wantCmd: false,
		},
		{
			name:     "implement with inline flags and multiline instructions",
			body:     "/implement --harness=antigravity --repo=https://github.com/org/repo.git --branch=main --new focus on RBAC\nAdd unit tests too.",
			wantCmd:  true,
			command:  CmdImplement,
			harness:  "antigravity",
			repo:     "https://github.com/org/repo.git",
			branch:   "main",
			newAgent: true,
			instr:    "focus on RBAC\nAdd unit tests too.",
		},
		{
			name:    "review with space-separated --agent flag",
			body:    "/review --agent agent-rev-1 check error handling",
			wantCmd: true,
			command: CmdReview,
			agent:   "agent-rev-1",
			instr:   "check error handling",
		},
		{
			name:    "stop --all",
			body:    "/stop --all",
			wantCmd: true,
			command: CmdStop,
			stopAll: true,
		},
		{
			name:    "case-insensitive /ASK",
			body:    "  /ASK what is the status of the PR?  ",
			wantCmd: true,
			command: CmdAsk,
			instr:   "what is the status of the PR?",
		},
		{
			name:    "implement with --model=large",
			body:    "/implement --model=large add caching layer",
			wantCmd: true,
			command: CmdImplement,
			model:   "large",
			instr:   "add caching layer",
		},
		{
			name:    "review with space-separated --model medium",
			body:    "/review --model medium check edge cases",
			wantCmd: true,
			command: CmdReview,
			model:   "medium",
			instr:   "check edge cases",
		},
		{
			name:    "implement with concrete model ID",
			body:    "/implement --model=claude-opus-5-5 refactor auth",
			wantCmd: true,
			command: CmdImplement,
			model:   "claude-opus-5-5",
			instr:   "refactor auth",
		},
		{
			name:    "review with quoted Antigravity model name containing spaces",
			body:    `/review --harness=antigravity --model="Gemini 4 Argon (Medium)" verify user's PR`,
			wantCmd: true,
			command: CmdReview,
			harness: "antigravity",
			model:   "Gemini 4 Argon (Medium)",
			instr:   "verify user's PR",
		},
		{
			name:    "plan with space-separated single-quoted model name",
			body:    "/plan --model 'Gemini 3.8 Flash (Medium)' outline migration",
			wantCmd: true,
			command: CmdPlan,
			model:   "Gemini 3.8 Flash (Medium)",
			instr:   "outline migration",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ParseSlashCommand(tc.body)
			if got.IsCommand != tc.wantCmd {
				t.Fatalf("IsCommand = %v, want %v", got.IsCommand, tc.wantCmd)
			}
			if !tc.wantCmd {
				return
			}
			if got.Command != tc.command {
				t.Errorf("Command = %q, want %q", got.Command, tc.command)
			}
			if got.Instructions != tc.instr {
				t.Errorf("Instructions = %q, want %q", got.Instructions, tc.instr)
			}
			if got.TargetAgent != tc.agent {
				t.Errorf("TargetAgent = %q, want %q", got.TargetAgent, tc.agent)
			}
			if got.NewAgent != tc.newAgent {
				t.Errorf("NewAgent = %v, want %v", got.NewAgent, tc.newAgent)
			}
			if got.Harness != tc.harness {
				t.Errorf("Harness = %q, want %q", got.Harness, tc.harness)
			}
			if got.Model != tc.model {
				t.Errorf("Model = %q, want %q", got.Model, tc.model)
			}
			if got.RepoURL != tc.repo {
				t.Errorf("RepoURL = %q, want %q", got.RepoURL, tc.repo)
			}
			if got.BaseBranch != tc.branch {
				t.Errorf("BaseBranch = %q, want %q", got.BaseBranch, tc.branch)
			}
			if got.StopAll != tc.stopAll {
				t.Errorf("StopAll = %v, want %v", got.StopAll, tc.stopAll)
			}
		})
	}
}

func TestParseSlashCommand_AutocorrectedDashesAndAutoAgent(t *testing.T) {
	tests := []struct {
		name     string
		body     string
		agent    string
		auto     bool
		model    string
		instr    string
		newAgent bool
	}{
		{name: "em dash + hyphen (PLAN-21 repro)", body: "/implement —-agent auto", auto: true},
		{name: "single em dash", body: "/implement —agent auto do it", auto: true, instr: "do it"},
		{name: "en dash with = value", body: "/implement –agent=impl-plan-7 go", agent: "impl-plan-7", instr: "go"},
		{name: "ascii auto uppercase", body: "/review --agent AUTO", auto: true},
		{name: "em dash new flag", body: "/implement —new", newAgent: true},
		{name: "em dash model flag", body: "/implement —model=small quick fix", model: "small", instr: "quick fix"},
		{name: "em dash in instructions untouched", body: "/implement fix this — quickly", instr: "fix this — quickly"},
		{name: "unknown dashed word untouched", body: "/implement —verbose", instr: "—verbose"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ParseSlashCommand(tc.body)
			if !got.IsCommand {
				t.Fatalf("expected command, got %+v", got)
			}
			if got.TargetAgent != tc.agent || got.AutoAgent != tc.auto || got.Model != tc.model || got.Instructions != tc.instr || got.NewAgent != tc.newAgent {
				t.Fatalf("got agent=%q auto=%v model=%q new=%v instr=%q, want agent=%q auto=%v model=%q new=%v instr=%q",
					got.TargetAgent, got.AutoAgent, got.Model, got.NewAgent, got.Instructions, tc.agent, tc.auto, tc.model, tc.newAgent, tc.instr)
			}
		})
	}
}
