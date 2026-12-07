package service

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/repository"
	"github.com/gabihodoroaga/jynko-plan/internal/testutil"
)

type memScionDefaultsRepo struct {
	byUser map[string]model.ScionDefaults
	getErr error
}

func newMemScionDefaultsRepo() *memScionDefaultsRepo {
	return &memScionDefaultsRepo{byUser: map[string]model.ScionDefaults{}}
}

func (r *memScionDefaultsRepo) Get(_ context.Context, userID string) (*model.ScionDefaults, error) {
	if r.getErr != nil {
		return nil, r.getErr
	}
	d, ok := r.byUser[userID]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return &d, nil
}

func (r *memScionDefaultsRepo) Save(_ context.Context, userID string, d *model.ScionDefaults) error {
	r.byUser[userID] = *d
	return nil
}

var scionUser = model.UserContext{UserID: "u-1", Email: "dev@jynko.dev", Name: "Dev"}

// PLAN-26: users without saved defaults get the built-in Scion options.
func TestScionDefaultsService_GetReturnsBuiltinWhenUnset(t *testing.T) {
	svc := NewScionDefaultsService(newMemScionDefaultsRepo())
	d, err := svc.Get(context.Background(), scionUser)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if d.DefaultBaseBranch != "dev" || d.ScionProjectSlug != "global" || d.ScionTemplate != "jynko-dev" ||
		d.ImplementHarness != "claude" || d.ReviewHarness != "antigravity" || d.ImplementPromptTemplate != "" {
		t.Fatalf("unexpected built-in defaults: %+v", d)
	}
}

// PLAN-26: saving trims values, refills blank required fields and keeps prompt templates verbatim.
func TestScionDefaultsService_SaveNormalizes(t *testing.T) {
	repo := newMemScionDefaultsRepo()
	svc := NewScionDefaultsService(repo)
	prompt := "  Implement {{ticket_key}}\n"
	saved, err := svc.Save(context.Background(), scionUser, model.ScionDefaults{
		ScionEnabled:            true,
		DefaultGitRepoURL:       "  https://git.example/repo.git ",
		DefaultBaseBranch:       "  ",
		ScionTemplate:           " custom ",
		ImplementModel:          " large ",
		ImplementPromptTemplate: prompt,
	})
	if err != nil {
		t.Fatalf("Save: %v", err)
	}
	if saved.DefaultGitRepoURL != "https://git.example/repo.git" || saved.DefaultBaseBranch != "dev" ||
		saved.ScionTemplate != "custom" || saved.ImplementModel != "large" || saved.ScionProjectSlug != "global" ||
		saved.ImplementPromptTemplate != prompt || !saved.ScionEnabled {
		t.Fatalf("unexpected normalized defaults: %+v", saved)
	}
	if got, _ := svc.Get(context.Background(), scionUser); got.ScionTemplate != "custom" {
		t.Fatalf("saved defaults not returned by Get: %+v", got)
	}
}

func TestScionDefaultsService_SaveRejectsOversizedPrompt(t *testing.T) {
	svc := NewScionDefaultsService(newMemScionDefaultsRepo())
	_, err := svc.Save(context.Background(), scionUser, model.ScionDefaults{
		ReviewPromptTemplate: strings.Repeat("x", maxScionPromptTemplateLen+1),
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput, got %v", err)
	}
}

// PLAN-26: new projects start with the creator's default Scion options and prompts.
func TestProjectService_CreateProjectAppliesCreatorScionDefaults(t *testing.T) {
	ctx := context.Background()
	defaultsRepo := newMemScionDefaultsRepo()
	defaultsSvc := NewScionDefaultsService(defaultsRepo)
	if _, err := defaultsSvc.Save(ctx, scionUser, model.ScionDefaults{
		ScionEnabled:           true,
		ScionAlwaysAuto:        true,
		DefaultGitRepoURL:      "https://git.example/repo.git",
		DefaultBaseBranch:      "main",
		ImplementHarness:       "codex",
		ReviewModel:            "large",
		ReviewPromptTemplate:   "Review {{ticket_key}}",
		FollowupPromptTemplate: "Follow up",
	}); err != nil {
		t.Fatalf("Save: %v", err)
	}

	svc := NewProjectService(testutil.NewProjectRepo())
	svc.SetScionDefaultsService(defaultsSvc)
	proj, err := svc.CreateProject(ctx, scionUser, CreateProjectInput{Name: "Alpha", KeyPrefix: "ALP"})
	if err != nil {
		t.Fatalf("CreateProject: %v", err)
	}
	s := proj.Settings
	if !s.ScionEnabled || !s.ScionAlwaysAuto || s.DefaultGitRepoURL != "https://git.example/repo.git" ||
		s.DefaultBaseBranch != "main" || s.ImplementHarness != "codex" || s.ReviewHarness != "antigravity" ||
		s.ReviewModel != "large" || s.ReviewPromptTemplate != "Review {{ticket_key}}" ||
		s.FollowupPromptTemplate != "Follow up" || s.ImplementPromptTemplate != "" {
		t.Fatalf("project settings did not inherit creator defaults: %+v", s)
	}
	// Non-Scion settings keep their built-in defaults.
	if s.DefaultNewItemStatus != "TODO" || s.CycleDurationWeeks != "2" {
		t.Fatalf("non-Scion defaults changed: %+v", s)
	}

	// Another user without saved defaults gets the built-in Scion options.
	other, err := svc.CreateProject(ctx, model.UserContext{UserID: "u-2"}, CreateProjectInput{Name: "Beta", KeyPrefix: "BET"})
	if err != nil {
		t.Fatalf("CreateProject other: %v", err)
	}
	if other.Settings.ScionEnabled || other.Settings.DefaultBaseBranch != "dev" || other.Settings.ReviewPromptTemplate != "" {
		t.Fatalf("user without defaults should get built-in settings: %+v", other.Settings)
	}
}

// PLAN-26: a failing defaults lookup must not block project creation.
func TestProjectService_CreateProjectIgnoresScionDefaultsErrors(t *testing.T) {
	repo := newMemScionDefaultsRepo()
	repo.getErr = errors.New("firestore unavailable")
	svc := NewProjectService(testutil.NewProjectRepo())
	svc.SetScionDefaultsService(NewScionDefaultsService(repo))
	proj, err := svc.CreateProject(context.Background(), scionUser, CreateProjectInput{Name: "Gamma", KeyPrefix: "GAM"})
	if err != nil {
		t.Fatalf("CreateProject: %v", err)
	}
	if proj.Settings.DefaultBaseBranch != "dev" || proj.Settings.ScionTemplate != "jynko-dev" {
		t.Fatalf("expected built-in settings, got %+v", proj.Settings)
	}
}
