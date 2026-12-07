package handler

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/gabihodoroaga/jynko-plan/internal/middleware"
	"github.com/gabihodoroaga/jynko-plan/internal/model"
	"github.com/gabihodoroaga/jynko-plan/internal/scion"
	"github.com/gabihodoroaga/jynko-plan/internal/service"
)

// ScionDefaultsHandler exposes the current user's default Scion options for new projects (PLAN-26).
type ScionDefaultsHandler struct {
	svc *service.ScionDefaultsService
}

// NewScionDefaultsHandler creates a new ScionDefaultsHandler.
func NewScionDefaultsHandler(svc *service.ScionDefaultsService) *ScionDefaultsHandler {
	return &ScionDefaultsHandler{svc: svc}
}

func (h *ScionDefaultsHandler) respond(c *gin.Context, status int, d *model.ScionDefaults) {
	c.JSON(status, gin.H{
		"defaults": d,
		"builtin": gin.H{
			"implement_prompt_template": scion.DefaultImplementPrompt,
			"review_prompt_template":    scion.DefaultReviewPrompt,
			"followup_prompt_template":  scion.DefaultFollowupPrompt,
		},
		"placeholders": scion.AvailablePlaceholders(),
	})
}

// Get returns the current user's saved defaults (or the built-in ones) plus the built-in prompts.
func (h *ScionDefaultsHandler) Get(c *gin.Context) {
	userCtx, ok := middleware.GetUserContext(c)
	if !ok || userCtx.UserID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	d, err := h.svc.Get(c.Request.Context(), userCtx)
	if err != nil {
		respondInternalError(c, "failed to load scion defaults", err)
		return
	}
	h.respond(c, http.StatusOK, d)
}

// Update replaces the current user's defaults.
func (h *ScionDefaultsHandler) Update(c *gin.Context) {
	userCtx, ok := middleware.GetUserContext(c)
	if !ok || userCtx.UserID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	var input model.ScionDefaults
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid scion defaults payload"})
		return
	}
	d, err := h.svc.Save(c.Request.Context(), userCtx, input)
	if err != nil {
		if errors.Is(err, service.ErrInvalidInput) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "prompt templates must be at most 20000 characters"})
			return
		}
		respondInternalError(c, "failed to save scion defaults", err)
		return
	}
	h.respond(c, http.StatusOK, d)
}
