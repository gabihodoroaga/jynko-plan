package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/gabihodoroaga/jynko-plan/internal/config"
	"github.com/gabihodoroaga/jynko-plan/internal/handler"
	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/repository"
	"github.com/gabihodoroaga/jynko-plan/internal/service"
	"github.com/gabihodoroaga/jynko-plan/internal/testutil"
)

type routerScionDefaultsRepo struct {
	byUser map[string]model.ScionDefaults
}

func (r *routerScionDefaultsRepo) Get(_ context.Context, userID string) (*model.ScionDefaults, error) {
	d, ok := r.byUser[userID]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return &d, nil
}

func (r *routerScionDefaultsRepo) Save(_ context.Context, userID string, d *model.ScionDefaults) error {
	r.byUser[userID] = *d
	return nil
}

type scionDefaultsResponse struct {
	Defaults model.ScionDefaults `json:"defaults"`
	Builtin  struct {
		ImplementPromptTemplate string `json:"implement_prompt_template"`
		ReviewPromptTemplate    string `json:"review_prompt_template"`
		FollowupPromptTemplate  string `json:"followup_prompt_template"`
	} `json:"builtin"`
	Placeholders []map[string]any `json:"placeholders"`
}

// PLAN-26: GET/PUT /api/v1/settings/scion-defaults store the user's defaults, and POST /api/v1/projects
// seeds the new project's Scion settings from them.
func TestRouter_ScionDefaultsRoundTripAndNewProject(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{
		Env:          config.EnvDev,
		RawEnv:       config.EnvDev,
		DevUserID:    "dev-user-1",
		DevUserEmail: "dev@jynko.local",
		DevUserName:  "Local Developer",
	}
	projRepo := testutil.NewProjectRepo()
	defaultsSvc := service.NewScionDefaultsService(&routerScionDefaultsRepo{byUser: map[string]model.ScionDefaults{}})
	projectSvc := service.NewProjectService(projRepo)
	projectSvc.SetScionDefaultsService(defaultsSvc)

	router := SetupRouterWithOptions(
		cfg, projRepo, handler.NewAuthHandler(), handler.NewProjectHandler(projectSvc),
		nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
		ScionDefaultsRoutes(handler.NewScionDefaultsHandler(defaultsSvc)),
	)

	do := func(method, path string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}

	w := do(http.MethodGet, "/api/v1/settings/scion-defaults", nil)
	if w.Code != http.StatusOK {
		t.Fatalf("GET defaults: %d %s", w.Code, w.Body.String())
	}
	var got scionDefaultsResponse
	_ = json.Unmarshal(w.Body.Bytes(), &got)
	if got.Defaults.ScionTemplate != "jynko-dev" || got.Builtin.ImplementPromptTemplate == "" || len(got.Placeholders) == 0 {
		t.Fatalf("unexpected initial defaults response: %s", w.Body.String())
	}

	w = do(http.MethodPut, "/api/v1/settings/scion-defaults", map[string]any{
		"scion_enabled":             true,
		"default_git_repo_url":      "https://git.example/repo.git",
		"default_base_branch":       "main",
		"implement_prompt_template": "Implement {{ticket_key}}",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("PUT defaults: %d %s", w.Code, w.Body.String())
	}

	w = do(http.MethodGet, "/api/v1/settings/scion-defaults", nil)
	_ = json.Unmarshal(w.Body.Bytes(), &got)
	if !got.Defaults.ScionEnabled || got.Defaults.DefaultBaseBranch != "main" ||
		got.Defaults.ImplementPromptTemplate != "Implement {{ticket_key}}" {
		t.Fatalf("saved defaults not returned: %s", w.Body.String())
	}

	w = do(http.MethodPost, "/api/v1/projects", map[string]any{"name": "Alpha", "key_prefix": "ALP"})
	if w.Code != http.StatusCreated && w.Code != http.StatusOK {
		t.Fatalf("POST project: %d %s", w.Code, w.Body.String())
	}
	var proj model.Project
	_ = json.Unmarshal(w.Body.Bytes(), &proj)
	if proj.Settings == nil || !proj.Settings.ScionEnabled || proj.Settings.DefaultGitRepoURL != "https://git.example/repo.git" ||
		proj.Settings.DefaultBaseBranch != "main" || proj.Settings.ImplementPromptTemplate != "Implement {{ticket_key}}" {
		t.Fatalf("new project did not inherit defaults: %s", w.Body.String())
	}
}
