package middleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"google.golang.org/api/idtoken"

	"github.com/gabihodoroaga/jynko-plan/internal/config"
)

func TestIAPAuthMiddleware_JWTVerificationAndSpoofingProtection(t *testing.T) {
	gin.SetMode(gin.TestMode)

	mockValidator := func(ctx context.Context, token, audience string) (*idtoken.Payload, error) {
		if token == "valid-jwt" && audience == "/projects/123/apps/jynko" {
			return &idtoken.Payload{
				Subject: "accounts.google.com:google-uid-999",
				Claims: map[string]interface{}{
					"email": "verified.user@company.com",
					"name":  "Verified User",
				},
			}, nil
		}
		return nil, errors.New("invalid signature or audience")
	}

	cfg := &config.Config{
		Env:           "prd",
		RawEnv:        "prd",
		IAPAudience:   "/projects/123/apps/jynko",
		IAPRequireJWT: true,
	}

	r := gin.New()
	r.Use(IAPAuthMiddlewareWithValidator(cfg, mockValidator))
	r.GET("/me", func(c *gin.Context) {
		u, ok := GetUserContext(c)
		if !ok {
			c.Status(http.StatusInternalServerError)
			return
		}
		c.JSON(http.StatusOK, u)
	})

	// 1. Spoofed plain-text IAP headers WITHOUT signed JWT must be rejected when IAPAudience is set
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("X-Goog-Authenticated-User-Id", "accounts.google.com:admin-1")
	req.Header.Set("X-Goog-Authenticated-User-Email", "accounts.google.com:admin@company.com")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when JWT assertion missing with IAPAudience configured, got %d", w.Code)
	}

	// 2. Forged JWT assertion MUST be rejected even if plain-text headers are present
	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("X-Goog-IAP-JWT-Assertion", "forged-jwt")
	req.Header.Set("X-Goog-Authenticated-User-Email", "accounts.google.com:admin@company.com")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for forged JWT assertion, got %d", w.Code)
	}

	// 3. Valid JWT assertion succeeds and extracts identity from verified claims (ignoring spoofed plain-text header)
	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("X-Goog-IAP-JWT-Assertion", "valid-jwt")
	req.Header.Set("X-Goog-Authenticated-User-Email", "accounts.google.com:attacker@company.com")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid JWT assertion, got %d", w.Code)
	}
	body := w.Body.String()
	if body == "" || !containsAll(body, "google-uid-999", "verified.user@company.com", "Verified User") {
		t.Fatalf("expected verified JWT claims in response, got %s", body)
	}

	// 4. Misconfigured ENV="production" fails closed (does NOT allow dev fallback)
	badCfg := &config.Config{
		Env:          "dev",
		RawEnv:       "production",
		DevUserID:    "dev-user-1",
		DevUserEmail: "dev@jynko.local",
	}
	rBad := gin.New()
	rBad.Use(IAPAuthMiddlewareWithValidator(badCfg, mockValidator))
	rBad.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("X-Dev-User-Id", "admin-impersonation")
	rBad.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when RawEnv='production', got %d", w.Code)
	}
}

func TestIAPAuthMiddleware_AllowedOIDCAudiences(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const (
		iapAud      = "/projects/123/apps/jynko"
		internalAud = "http://jynko-plan.jynko-plan.svc.cluster.local"
	)

	mockValidator := func(ctx context.Context, token, audience string) (*idtoken.Payload, error) {
		switch {
		case token == "valid-iap-jwt" && audience == iapAud:
			return &idtoken.Payload{
				Subject: "iap-uid-1",
				Claims: map[string]interface{}{
					"email": "iap.user@company.com",
					"name":  "IAP User",
				},
			}, nil
		case token == "valid-gke-oidc" && audience == internalAud:
			return &idtoken.Payload{
				Subject: "112233445566",
				Claims: map[string]interface{}{
					"email": "scion-workload@proj.iam.gserviceaccount.com",
				},
			}, nil
		default:
			return nil, errors.New("invalid signature or audience")
		}
	}

	cfg := &config.Config{
		Env:                  "prd",
		RawEnv:               "prd",
		IAPAudience:          iapAud,
		AllowedOIDCAudiences: []string{internalAud},
		IAPRequireJWT:        true,
	}

	r := gin.New()
	r.Use(IAPAuthMiddlewareWithValidator(cfg, mockValidator))
	r.GET("/me", func(c *gin.Context) {
		u, ok := GetUserContext(c)
		if !ok {
			c.Status(http.StatusInternalServerError)
			return
		}
		c.JSON(http.StatusOK, u)
	})

	// 1. Valid Bearer OIDC token matching ALLOWED_OIDC_AUDIENCES succeeds and populates UserContext
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("Authorization", "Bearer valid-gke-oidc")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid Bearer OIDC token matching AllowedOIDCAudiences, got %d (%s)", w.Code, w.Body.String())
	}
	if !containsAll(w.Body.String(), "112233445566", "scion-workload@proj.iam.gserviceaccount.com") {
		t.Fatalf("expected Workload Identity claims in UserContext, got %s", w.Body.String())
	}

	// 2. Valid Bearer token matching IAPAudience also succeeds
	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("Authorization", "Bearer valid-iap-jwt")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid Bearer token matching IAPAudience, got %d", w.Code)
	}

	// 3. Bearer OIDC token with an audience not in ALLOWED_OIDC_AUDIENCES or IAP_AUDIENCE fails with 401
	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("Authorization", "Bearer wrong-audience-oidc")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for Bearer token with disallowed audience, got %d", w.Code)
	}

	// 4. Invalid X-Goog-IAP-JWT-Assertion fails closed even if a valid Bearer token is also sent
	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("X-Goog-IAP-JWT-Assertion", "forged-iap-jwt")
	req.Header.Set("Authorization", "Bearer valid-gke-oidc")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when X-Goog-IAP-JWT-Assertion is invalid even with valid Bearer token, got %d", w.Code)
	}

	// 5. Bearer token rejected when neither AllowedOIDCAudiences nor IAPAudience is configured and IAPRequireJWT=true
	noAudCfg := &config.Config{
		Env:           "prd",
		RawEnv:        "prd",
		IAPRequireJWT: true,
	}
	rNoAud := gin.New()
	rNoAud.Use(IAPAuthMiddlewareWithValidator(noAudCfg, mockValidator))
	rNoAud.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

	w = httptest.NewRecorder()
	req, _ = http.NewRequest(http.MethodGet, "/me", nil)
	req.Header.Set("Authorization", "Bearer valid-gke-oidc")
	rNoAud.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when no audience is configured and IAPRequireJWT=true, got %d", w.Code)
	}
}

func containsAll(s string, subs ...string) bool {
	for _, sub := range subs {
		found := false
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}
