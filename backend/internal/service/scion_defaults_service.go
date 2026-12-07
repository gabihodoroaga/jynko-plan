package service

import (
	"context"
	"errors"
	"strings"

	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/repository"
)

// maxScionPromptTemplateLen caps each default prompt template to keep Firestore documents small.
const maxScionPromptTemplateLen = 20000

// ScionDefaultsService manages each user's default Scion options for new projects (PLAN-26).
type ScionDefaultsService struct {
	repo repository.ScionDefaultsRepository
}

// NewScionDefaultsService creates a new ScionDefaultsService.
func NewScionDefaultsService(repo repository.ScionDefaultsRepository) *ScionDefaultsService {
	return &ScionDefaultsService{repo: repo}
}

// Get returns the user's saved defaults, or the built-in defaults when none were saved.
func (s *ScionDefaultsService) Get(ctx context.Context, user model.UserContext) (*model.ScionDefaults, error) {
	if s == nil || s.repo == nil || strings.TrimSpace(user.UserID) == "" {
		return model.BuiltinScionDefaults(), nil
	}
	d, err := s.repo.Get(ctx, user.UserID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return model.BuiltinScionDefaults(), nil
		}
		return nil, err
	}
	return normalizeScionDefaults(d), nil
}

// Save validates, normalizes and stores the user's defaults.
func (s *ScionDefaultsService) Save(ctx context.Context, user model.UserContext, input model.ScionDefaults) (*model.ScionDefaults, error) {
	if strings.TrimSpace(user.UserID) == "" {
		return nil, ErrForbidden
	}
	if len(input.ImplementPromptTemplate) > maxScionPromptTemplateLen ||
		len(input.ReviewPromptTemplate) > maxScionPromptTemplateLen ||
		len(input.FollowupPromptTemplate) > maxScionPromptTemplateLen {
		return nil, ErrInvalidInput
	}
	d := normalizeScionDefaults(&input)
	if err := s.repo.Save(ctx, user.UserID, d); err != nil {
		return nil, err
	}
	return d, nil
}

// ApplyToNewProject copies the creator's defaults into a new project's settings. Lookup failures
// keep the built-in settings so project creation never fails because of missing defaults.
func (s *ScionDefaultsService) ApplyToNewProject(ctx context.Context, creator model.UserContext, settings *model.ProjectSettings) {
	if s == nil || settings == nil {
		return
	}
	d, err := s.Get(ctx, creator)
	if err != nil || d == nil {
		return
	}
	d.ApplyTo(settings)
}

func normalizeScionDefaults(in *model.ScionDefaults) *model.ScionDefaults {
	builtin := model.BuiltinScionDefaults()
	out := *in
	out.DefaultGitRepoURL = strings.TrimSpace(out.DefaultGitRepoURL)
	out.DefaultBaseBranch = nonEmptyOrDefault(out.DefaultBaseBranch, builtin.DefaultBaseBranch)
	out.ScionProjectSlug = nonEmptyOrDefault(out.ScionProjectSlug, builtin.ScionProjectSlug)
	out.ScionTemplate = nonEmptyOrDefault(out.ScionTemplate, builtin.ScionTemplate)
	out.ImplementHarness = nonEmptyOrDefault(out.ImplementHarness, builtin.ImplementHarness)
	out.ReviewHarness = nonEmptyOrDefault(out.ReviewHarness, builtin.ReviewHarness)
	out.ImplementModel = strings.TrimSpace(out.ImplementModel)
	out.ReviewModel = strings.TrimSpace(out.ReviewModel)
	return &out
}
