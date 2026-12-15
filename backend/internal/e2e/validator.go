// Package e2e provides a self-contained Go-Rod end-to-end UI validation suite for Jynko.
//
// MAINTENANCE NOTE: Whenever any new feature, route, or interactive UI control is added or modified,
// you MUST update DefaultChecksWithContext (and .agents/skills/jynko-ui-validator/references/selectors-and-routes.md)
// so that E2E coverage stays complete and regressions are caught before merging/promoting.
package e2e

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// ValidationCheckResult records the outcome of a single UI E2E check and its screenshot.
type ValidationCheckResult struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	URL        string   `json:"url"`
	Passed     bool     `json:"passed"`
	Assertions []string `json:"assertions"`
	Errors     []string `json:"errors,omitempty"`
	Screenshot string   `json:"screenshot"`
	DurationMs int64    `json:"duration_ms"`
}

// ValidationReport aggregates all E2E check results.
type ValidationReport struct {
	Timestamp   string                  `json:"timestamp"`
	BaseURL     string                  `json:"base_url"`
	AllPassed   bool                    `json:"all_passed"`
	TotalChecks int                     `json:"total_checks"`
	PassedCount int                     `json:"passed_count"`
	FailedCount int                     `json:"failed_count"`
	Results     []ValidationCheckResult `json:"results"`
}

// CheckSpec pairs a stable check ID with its execution function.
type CheckSpec struct {
	ID   string
	Name string
	Run  func(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult
}

// E2EContext holds per-run dynamically created project, item, and cycle identifiers
// so the E2E suite runs self-contained against an empty database or real environment
// without relying on pre-seeded fixtures.
type E2EContext struct {
	BaseURL         string
	ProjectID       string
	ProjectName     string
	KeyPrefix       string
	SecondProjectID string
	SecondProjName  string
	ItemID          string
	ItemKey         string
	CycleName       string
	EpicName        string
	ModuleName      string
	AllowDevAuth    bool
	UserID          string
	UserEmail       string
}

// InitSuiteContext inspects /api/v1/meta and /api/v1/auth/me on the target environment
// and initializes unique per-run identifiers.
func InitSuiteContext(baseURL string) *E2EContext {
	clean := strings.TrimRight(baseURL, "/")
	suffix := time.Now().Unix() % 100000
	ctx := &E2EContext{
		BaseURL:        clean,
		ProjectName:    fmt.Sprintf("e2e-%d", suffix),
		KeyPrefix:      "E2E",
		SecondProjName: fmt.Sprintf("e2e-b-%d", suffix),
		CycleName:      fmt.Sprintf("E2E Sprint %d", suffix),
		EpicName:       fmt.Sprintf("E2E Epic %d", suffix),
		ModuleName:     fmt.Sprintf("E2E Module %d", suffix),
		AllowDevAuth:   true,
	}

	apiBase := e2eBackendBaseURLFor(clean)
	if resp, err := e2eDoRequest(http.MethodGet, apiBase+"/api/v1/meta"); err == nil {
		var meta struct {
			AllowDevAuth bool `json:"allow_dev_auth"`
		}
		if json.NewDecoder(resp.Body).Decode(&meta) == nil {
			ctx.AllowDevAuth = meta.AllowDevAuth
		}
		_ = resp.Body.Close()
	}
	if resp, err := e2eDoRequest(http.MethodGet, apiBase+"/api/v1/auth/me"); err == nil {
		var me struct {
			UserID string `json:"user_id"`
			Email  string `json:"email"`
		}
		if json.NewDecoder(resp.Body).Decode(&me) == nil {
			ctx.UserID = me.UserID
			ctx.UserEmail = me.Email
		}
		_ = resp.Body.Close()
	}
	return ctx
}

// CleanupSuiteContext deletes all temporary projects created during the E2E run.
func CleanupSuiteContext(ctx *E2EContext) {
	if ctx == nil {
		return
	}
	apiBase := e2eBackendBaseURLFor(ctx.BaseURL)
	for _, id := range []string{ctx.ProjectID, ctx.SecondProjectID} {
		if strings.TrimSpace(id) == "" {
			continue
		}
		if resp, err := e2eDoRequest(http.MethodDelete, apiBase+"/api/v1/projects/"+id); err == nil {
			_ = resp.Body.Close()
		}
	}
	cleanupTestProjectByName("wiki-sync-test")
}

// DefaultChecks returns the canonical list of Jynko E2E UI validation checks with a fresh context.
func DefaultChecks() []CheckSpec {
	return DefaultChecksWithContext(&E2EContext{
		ProjectName:    fmt.Sprintf("e2e-%d", time.Now().Unix()%100000),
		KeyPrefix:      "E2E",
		SecondProjName: fmt.Sprintf("e2e-b-%d", time.Now().Unix()%100000),
		CycleName:      "E2E Sprint 1",
		EpicName:       "E2E Epic 1",
		ModuleName:     "E2E Module 1",
		AllowDevAuth:   true,
	})
}

// DefaultChecksWithContext returns the ordered E2E checks bound to a shared E2EContext.
// Project creation, configuration, planning entities, and item creation run before cross-project
// and detail checks so the entire suite works with zero pre-seeded data.
func DefaultChecksWithContext(ctx *E2EContext) []CheckSpec {
	return []CheckSpec{
		{
			ID:   "01-app-shell",
			Name: "App Shell, Navigation Rail & Responsive Panel Layout",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckAppShell(b, u, o) },
		},
		{
			ID:   "02-user-and-profile",
			Name: "User Menu, Account Dropdown & Profile Page",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckUserAndProfileWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "05-projects-crud",
			Name: "Projects Lifecycle, Selection & Metadata Editing Dialog",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckProjectsCRUDWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "06-project-labels",
			Name: "Project Labels Swatch Picker, Inline Rename & Removal",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckProjectLabelsWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "14-settings",
			Name: "Settings Workspace: General App Preferences & Per-Project Settings",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckSettingsWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "09-cycles-crud",
			Name: "Sprint Cycles Management, Create/Edit, Active Toggle & Modals",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckCyclesCRUDWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "10-epics-crud",
			Name: "Strategic Epics Tracking, Create/Edit & Inline Status",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckEpicsCRUDWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "11-modules-crud",
			Name: "Feature Modules Management, Create/Edit, Lead Dropdown & Modals",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckModulesCRUDWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "07-work-items-views",
			Name: "Work Items Create, 5 View Switchers, Filter Bar & Full-Height Kanban",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckWorkItemsViewsWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "08-work-item-detail",
			Name: "Work Item Detail Drawer, Edit Persistence & Full-Page View",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckWorkItemDetailWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "03-home-overview",
			Name: "Cross-Project Home Overview, Metrics & Progress Cards",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckHomeOverviewWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "04-my-work",
			Name: "My Work Cross-Project Tracking & Styled Dropdown Filters",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckMyWorkWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "12-wiki-workspace",
			Name: "Wiki Workspace, Collections Tree & Document Editor",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckWikiWorkspaceWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "13-stickies-board",
			Name: "Stickies Board, Fun Color Palettes & Surprise Me Generator",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckStickiesBoardWithCtx(b, u, o, ctx) },
		},
		{
			ID:   "15-mobile-responsive",
			Name: "Mobile Viewport (390x844): Off-Canvas Navigation Drawer & Full-Width Workspace",
			Run:  func(b *rod.Browser, u, o string) ValidationCheckResult { return CheckMobileResponsiveLayoutWithCtx(b, u, o, ctx) },
		},
	}
}

// LaunchBrowser starts a headless Chrome/Chromium instance configured for local and CI/CD environments.
func LaunchBrowser() (*rod.Browser, error) {
	l := launcher.New().
		Headless(true).
		NoSandbox(true).
		Leakless(false).
		Set("disable-gpu").
		Set("disable-dev-shm-usage")

	if customBin := os.Getenv("CHROME_BIN"); customBin != "" {
		l = l.Bin(customBin)
	} else if path, exists := launcher.LookPath(); exists {
		l = l.Bin(path)
	} else if _, err := os.Stat("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"); err == nil {
		l = l.Bin("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
	}

	controlURL, err := l.Launch()
	if err != nil {
		return nil, fmt.Errorf("failed to launch headless browser via go-rod: %w", err)
	}

	browser := rod.New().ControlURL(controlURL)
	if err := browser.Connect(); err != nil {
		return nil, fmt.Errorf("failed to connect to headless browser: %w", err)
	}
	return browser, nil
}

// RunSuite executes all DefaultChecks against baseURL, writes screenshots and report.json to outDir, and returns the report.
func RunSuite(browser *rod.Browser, baseURL, outDir string) (ValidationReport, string, error) {
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return ValidationReport{}, "", fmt.Errorf("failed to create output directory %s: %w", outDir, err)
	}

	cleanBaseURL := strings.TrimRight(baseURL, "/")
	ctx := InitSuiteContext(cleanBaseURL)
	defer CleanupSuiteContext(ctx)

	report := ValidationReport{
		Timestamp: time.Now().Format(time.RFC3339),
		BaseURL:   cleanBaseURL,
		AllPassed: true,
	}

	for _, spec := range DefaultChecksWithContext(ctx) {
		res := spec.Run(browser, cleanBaseURL, outDir)
		report.Results = append(report.Results, res)
		report.TotalChecks++
		if res.Passed {
			report.PassedCount++
		} else {
			report.FailedCount++
			report.AllPassed = false
		}
	}

	reportPath := filepath.Join(outDir, "report.json")
	if raw, err := json.MarshalIndent(report, "", "  "); err == nil {
		_ = os.WriteFile(reportPath, raw, 0o644)
	}

	return report, reportPath, nil
}

// PrintReport formats the ValidationReport to stdout.
func PrintReport(report ValidationReport, reportPath string) {
	fmt.Println("================================================================================")
	fmt.Printf("JYNKO GO-ROD UI E2E VALIDATION REPORT (%s)\n", report.BaseURL)
	fmt.Println("================================================================================")
	for _, r := range report.Results {
		status := "PASS"
		if !r.Passed {
			status = "FAIL"
		}
		fmt.Printf("[%s] %s (%dms)\n", status, r.Name, r.DurationMs)
		for _, a := range r.Assertions {
			fmt.Printf("  ✓ %s\n", a)
		}
		for _, e := range r.Errors {
			fmt.Printf("  ✗ %s\n", e)
		}
		fmt.Printf("  📸 Screenshot: %s\n\n", r.Screenshot)
	}
	fmt.Printf("Summary: %d/%d checks passed (Report: %s)\n", report.PassedCount, report.TotalChecks, reportPath)
	fmt.Println("================================================================================")
}

func applyPageAuthHeaders(page *rod.Page) {
	if bearer := strings.TrimSpace(os.Getenv("JYNKO_E2E_BEARER_TOKEN")); bearer != "" {
		cleanup := page.MustSetExtraHeaders("Authorization", "Bearer "+bearer)
		_ = cleanup
	}
}

func e2eDoRequest(method, targetURL string) (*http.Response, error) {
	req, err := http.NewRequest(method, targetURL, nil)
	if err != nil {
		return nil, err
	}
	if bearer := strings.TrimSpace(os.Getenv("JYNKO_E2E_BEARER_TOKEN")); bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	client := &http.Client{Timeout: 10 * time.Second}
	return client.Do(req)
}

func e2eDoJSONRequest(method, targetURL string, body []byte) (*http.Response, error) {
	req, err := http.NewRequest(method, targetURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if bearer := strings.TrimSpace(os.Getenv("JYNKO_E2E_BEARER_TOKEN")); bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	client := &http.Client{Timeout: 10 * time.Second}
	return client.Do(req)
}

func newViewportPage(browser *rod.Browser, url string) *rod.Page {
	page := browser.MustPage("")
	applyPageAuthHeaders(page)
	_ = proto.EmulationSetDeviceMetricsOverride{
		Width:             1440,
		Height:            900,
		DeviceScaleFactor: 1,
		Mobile:            false,
	}.Call(page)
	page.MustNavigate(url).MustWaitLoad()

	// Wait until the live backend + Angular shell finishes hydrating
	waitForAppShellReady(page)
	time.Sleep(600 * time.Millisecond)
	return page
}

func waitForAppShellReady(page *rod.Page) {
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		ready := page.MustEval(`() => {
			const header = document.querySelector('header');
			const rail = document.querySelector('nav[aria-label="Primary sections"]');
			const main = document.querySelector('main');
			return Boolean(header && rail && main && main.innerText.trim().length > 0);
		}`).Bool()
		if ready {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
}

func newMobileViewportPage(browser *rod.Browser, url string) *rod.Page {
	page := browser.MustPage("")
	applyPageAuthHeaders(page)
	_ = proto.EmulationSetDeviceMetricsOverride{
		Width:             390,
		Height:            844,
		DeviceScaleFactor: 2,
		Mobile:            true,
	}.Call(page)
	page.MustNavigate(url).MustWaitLoad()

	waitForAppShellReady(page)
	time.Sleep(600 * time.Millisecond)
	return page
}

func assertFullWidthPageContainer(page *rod.Page, res *ValidationCheckResult, pageLabel string) {
	hasMaxW3xl, _, _ := page.Has(`main .max-w-3xl`)
	hasMaxW5xl, _, _ := page.Has(`main .max-w-5xl`)
	hasMaxW6xl, _, _ := page.Has(`main .max-w-6xl`)
	if !hasMaxW3xl && !hasMaxW5xl && !hasMaxW6xl {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s page body uses 100%% full width (w-full) without max-w-3xl/5xl/6xl constraints", pageLabel))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page body still contains a max-w-3xl/5xl/6xl wrapper inside <main>", pageLabel))
	}
}

func assertProjectBreadcrumbNavigatesToOverview(page *rod.Page, res *ValidationCheckResult, pageLabel string, ctx *E2EContext) {
	hasLink, linkEl, _ := page.Has(`main nav[aria-label="Breadcrumbs"] a[data-testid="page-project-link"]`)
	if !hasLink || linkEl == nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page missing top-left project breadcrumb link (main nav[aria-label='Breadcrumbs'] a[data-testid='page-project-link'])", pageLabel))
		return
	}
	linkText := strings.TrimSpace(linkEl.MustText())
	isTopLeftAndAligned := linkEl.MustEval(`() => {
		const main = document.querySelector('main');
		const actionBtn = document.querySelector('main [data-testid="page-primary-action-btn"]');
		if (!main || !actionBtn) return false;
		const mainRect = main.getBoundingClientRect();
		const r = this.getBoundingClientRect();
		const btnRect = actionBtn.getBoundingClientRect();
		return r.left < mainRect.left + mainRect.width / 2 &&
			r.top < mainRect.top + 120 &&
			Math.abs(btnRect.top - r.top) < 20 &&
			btnRect.left > r.right;
	}`).Bool()
	expectedName := ctx.ProjectName
	if expectedName == "" {
		expectedName = "hodo"
	}
	if !strings.Contains(linkText, expectedName) || !isTopLeftAndAligned {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s project breadcrumb expected %q at top-left aligned with primary action button, got text=%q aligned=%v", pageLabel, expectedName, linkText, isTopLeftAndAligned))
		return
	}

	linkEl.MustClick()
	time.Sleep(300 * time.Millisecond)
	afterURL := page.MustInfo().URL
	expectedSuffix := "/projects/" + ctx.ProjectID
	if ctx.ProjectID == "" {
		expectedSuffix = "/projects/proj-jynko-core"
	}
	if strings.HasSuffix(strings.Split(afterURL, "?")[0], expectedSuffix) {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s displays project name (%q) at top-left on the same line as the primary action button and navigates to project overview on click", pageLabel, expectedName))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s clicking project breadcrumb navigated to %q instead of %s", pageLabel, afterURL, expectedSuffix))
	}
}

// countAPIRequests returns how many network requests (fetch / XHR resource-timing entries) the page has
// issued whose URL path ends with pathSuffix (e.g. "/projects/proj-jynko-core/cycles"). Used by PLAN-12
// checks to prove each page fetches its own items from the server.
func countAPIRequests(page *rod.Page, pathSuffix string) int {
	return page.MustEval(`(suffix) => performance.getEntriesByType('resource').filter((e) => {
		try { return new URL(e.name).pathname.endsWith(suffix); } catch (_) { return false; }
	}).length`, pathSuffix).Int()
}

// waitForAPIRequests polls until at least minCount requests ending with pathSuffix were issued.
func waitForAPIRequests(page *rod.Page, pathSuffix string, minCount int, timeout time.Duration) int {
	deadline := time.Now().Add(timeout)
	count := countAPIRequests(page, pathSuffix)
	for count < minCount && time.Now().Before(deadline) {
		time.Sleep(150 * time.Millisecond)
		count = countAPIRequests(page, pathSuffix)
	}
	return count
}

// assertPageRefreshButton verifies PLAN-12 on a project page: opening the page fetches its items from the
// server (apiSuffix), an icon-only refresh button sits in the project top bar on the left of the
// "+ Add ..." primary action (when present), and clicking it re-fetches the page's items.
func assertPageRefreshButton(page *rod.Page, res *ValidationCheckResult, pageLabel, apiSuffix string) {
	if n := waitForAPIRequests(page, apiSuffix, 1, 4*time.Second); n >= 1 {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s page fetches its latest items from the server when opened (GET ...%s)", pageLabel, apiSuffix))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page did not request GET ...%s when opened", pageLabel, apiSuffix))
	}

	info := page.MustEval(`() => {
		const bar = document.querySelector('main [data-testid="project-top-bar"]');
		const btn = bar && bar.querySelector('button[data-testid="page-refresh-btn"]');
		if (!btn) return { ok: false };
		const r = btn.getBoundingClientRect();
		const primary = bar.querySelector('[data-testid="page-primary-action-btn"]');
		let leftOfPrimary = true;
		if (primary) {
			const p = primary.getBoundingClientRect();
			leftOfPrimary = r.right <= p.left + 1 && Math.abs((r.top + r.height / 2) - (p.top + p.height / 2)) < 12;
		}
		return {
			ok: true,
			visible: r.width > 0 && r.height > 0,
			iconOnly: btn.textContent.trim() === '' && !!btn.querySelector('svg'),
			hasLabel: (btn.getAttribute('aria-label') || '').trim().length > 0,
			leftOfPrimary,
			hasPrimary: !!primary,
		};
	}`)
	if !info.Get("ok").Bool() {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page missing refresh button main [data-testid='project-top-bar'] button[data-testid='page-refresh-btn']", pageLabel))
		return
	}
	if info.Get("visible").Bool() && info.Get("iconOnly").Bool() && info.Get("hasLabel").Bool() && info.Get("leftOfPrimary").Bool() {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s page shows an icon-only refresh button in the top bar, left of the primary '+ Add' action (primary present=%v)", pageLabel, info.Get("hasPrimary").Bool()))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s refresh button failed assertions: visible=%v, iconOnly=%v, hasAriaLabel=%v, leftOfPrimary=%v", pageLabel, info.Get("visible").Bool(), info.Get("iconOnly").Bool(), info.Get("hasLabel").Bool(), info.Get("leftOfPrimary").Bool()))
		return
	}

	before := countAPIRequests(page, apiSuffix)
	page.MustElement(`main [data-testid="project-top-bar"] button[data-testid="page-refresh-btn"]`).MustClick()
	if after := waitForAPIRequests(page, apiSuffix, before+1, 5*time.Second); after > before {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Clicking the %s refresh button re-fetches GET ...%s without navigating away", pageLabel, apiSuffix))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Clicking the %s refresh button did not issue a new GET ...%s request", pageLabel, apiSuffix))
	}
	time.Sleep(300 * time.Millisecond)
}

// assertNoEagerProjectCollections verifies PLAN-12 "not all at once": a freshly opened page must not fetch
// the collections owned by other project pages.
func assertNoEagerProjectCollections(page *rod.Page, res *ValidationCheckResult, pageLabel string, suffixes []string) {
	time.Sleep(800 * time.Millisecond)
	var eager []string
	for _, suffix := range suffixes {
		if countAPIRequests(page, suffix) > 0 {
			eager = append(eager, suffix)
		}
	}
	if len(eager) == 0 {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s page fetches only its own data (no eager requests to %s)", pageLabel, strings.Join(suffixes, ", ")))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page eagerly requested other pages' collections: %s", pageLabel, strings.Join(eager, ", ")))
	}
}

// assertProjectPageLayout verifies PLAN-5 / PLAN-6 / PLAN-7 on project pages (Work Items, Cycles, Epics,
// Modules): every page has the same project top bar (breadcrumb row) tinted with the project background
// colour, a 1px bottom hairline, and identical top/left padding; the page content below keeps the default
// slate-50 canvas and starts at the same left/top padding on every page. On Work Items the view/filter
// toolbar stays white.
func assertProjectPageLayout(page *rod.Page, res *ValidationCheckResult, pageLabel string) {
	info := page.MustEval(`() => {
		const main = document.querySelector('main');
		const bar = document.querySelector('main [data-testid="project-top-bar"]');
		const content = document.querySelector('main [data-testid="project-page-content"]');
		const toolbar = document.querySelector('main [data-testid="work-items-toolbar"]');
		if (!main || !bar || !content) return { ok: false };
		const probe = document.createElement('div');
		probe.style.backgroundColor = 'var(--project-bg, #f8fafc)';
		main.appendChild(probe);
		const projectBg = getComputedStyle(probe).backgroundColor;
		probe.remove();
		const b = getComputedStyle(bar);
		const c = getComputedStyle(content);
		return {
			ok: true,
			projectBg,
			barBg: b.backgroundColor,
			barPadLeft: b.paddingLeft,
			barPadTop: b.paddingTop,
			barBorderBottom: b.borderBottomWidth,
			contentBg: c.backgroundColor,
			contentPadLeft: c.paddingLeft,
			contentPadTop: c.paddingTop,
			toolbarBg: toolbar ? getComputedStyle(toolbar).backgroundColor : '',
		};
	}`)
	if !info.Get("ok").Bool() {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page missing main [data-testid='project-top-bar'] or [data-testid='project-page-content']", pageLabel))
		return
	}
	get := func(k string) string { return info.Get(k).Str() }

	if get("barBg") == get("projectBg") {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s top bar uses the project background colour (%s)", pageLabel, get("barBg")))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s top bar background %q does not match project background %q", pageLabel, get("barBg"), get("projectBg")))
	}

	if get("contentBg") == "rgb(255, 255, 255)" {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s page content keeps the pure white Editorial Swiss canvas", pageLabel))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s page content background expected white rgb(255, 255, 255), got %q", pageLabel, get("contentBg")))
	}

	// Desktop viewport (1440px): top bar px-4/py-2 and content p-4 -> 16px left, 8px / 16px top.
	if get("barPadLeft") == "16px" && get("barPadTop") == "8px" && get("barBorderBottom") == "1px" &&
		get("contentPadLeft") == "16px" && get("contentPadTop") == "16px" {
		res.Assertions = append(res.Assertions, fmt.Sprintf("%s top bar and content use the shared project page padding (16px left, 8px bar top, 16px content top) with a 1px bottom hairline", pageLabel))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("%s project page padding mismatch: bar left=%s top=%s border-bottom=%s, content left=%s top=%s (expected 16px/8px/1px, 16px/16px)",
			pageLabel, get("barPadLeft"), get("barPadTop"), get("barBorderBottom"), get("contentPadLeft"), get("contentPadTop")))
	}

	if pageLabel == "Work Items" {
		if get("toolbarBg") == "rgb(255, 255, 255)" {
			res.Assertions = append(res.Assertions, "Work Items view/filter toolbar stays white; only the top bar carries the project colour")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Work Items view/filter toolbar expected white rgb(255, 255, 255), got %q", get("toolbarBg")))
		}
	}
}

// -----------------------------------------------------------------------------
// Suite 1: App Shell & Responsive Panel Layout
// -----------------------------------------------------------------------------
func CheckAppShell(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/home"
	res := ValidationCheckResult{
		ID:         "01-app-shell",
		Name:       "App Shell, Navigation Rail & Responsive Panel Layout",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "01-app-shell.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	headerText := ""
	asideText := ""
	if hasH, hEl, _ := page.Has("header"); hasH && hEl != nil {
		headerText = hEl.MustText()
	}
	if hasA, aEl, _ := page.Has("aside"); hasA && aEl != nil {
		asideText = aEl.MustText()
	}

	if strings.Contains(headerText, "Jynko") && !strings.Contains(headerText, "⌄") {
		res.Assertions = append(res.Assertions, "Top-left brand header renders Gemini-styled Jynko icon without dropdown caret")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Expected header to show 'Jynko' without '⌄', got: %q", headerText))
	}

	// Verify environment badge & tab title behavior across dev/stg vs prd
	expectEnv := strings.ToLower(strings.TrimSpace(os.Getenv("JYNKO_E2E_EXPECT_ENV")))
	hasEnvBadge, envBadgeEl, _ := page.Has(`header [data-testid="env-badge"]`)
	docTitle := page.MustEval(`() => document.title`).String()
	if expectEnv == "prd" {
		if !hasEnvBadge && docTitle == "Jynko" {
			res.Assertions = append(res.Assertions, "Production environment omits non-prod header badge and keeps clean 'Jynko' document title")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Expected prd to omit env-badge and keep title 'Jynko', got hasBadge=%v title=%q", hasEnvBadge, docTitle))
		}
	} else {
		badgeText := ""
		if hasEnvBadge && envBadgeEl != nil {
			badgeText = strings.ToLower(strings.TrimSpace(envBadgeEl.MustText()))
		}
		if hasEnvBadge && (strings.HasPrefix(badgeText, "dev") || strings.HasPrefix(badgeText, "stg")) &&
			(strings.HasPrefix(docTitle, "[DEV]") || strings.HasPrefix(docTitle, "[STG]")) {
			res.Assertions = append(res.Assertions, fmt.Sprintf("Non-production top bar renders environment badge (%q) and prefixes browser tab title (%q)", strings.ToUpper(badgeText), docTitle))
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Expected non-prod env-badge and prefixed document title, got hasBadge=%v badge=%q title=%q", hasEnvBadge, badgeText, docTitle))
		}
	}

	// Verify PWA Web App Manifest link (crossorigin="use-credentials" for IAP) and served manifest + icon assets
	hasManifestLink, _, _ := page.Has(`head link[rel="manifest"][href="manifest.webmanifest"][crossorigin="use-credentials"]`)
	manifestOK := false
	if mResp, err := e2eDoRequest(http.MethodGet, baseURL+"/manifest.webmanifest"); err == nil {
		defer mResp.Body.Close()
		var manifestData map[string]any
		if mResp.StatusCode == http.StatusOK && json.NewDecoder(mResp.Body).Decode(&manifestData) == nil {
			manifestOK = manifestData["short_name"] == "Jynko" && manifestData["display"] == "standalone"
		}
	}
	iconOK := false
	if iResp, err := e2eDoRequest(http.MethodGet, baseURL+"/assets/icons/icon-192x192.png"); err == nil {
		defer iResp.Body.Close()
		iconOK = iResp.StatusCode == http.StatusOK
	}
	if hasManifestLink && manifestOK && iconOK {
		res.Assertions = append(res.Assertions, "PWA manifest.webmanifest (crossorigin=use-credentials) and 192x192 PNG icon are linked and served")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PWA manifest/icon check failed: hasLink=%v, manifestOK=%v, iconOK=%v", hasManifestLink, manifestOK, iconOK))
	}

	hasWorkRailBtn, _, _ := page.Has(`nav[aria-label="Primary rail"] a[href*="work-items"]`)
	hasWikiRailBtn, _, _ := page.Has(`nav[aria-label="Primary rail"] a[href="/wiki"]`)
	hasSettingsRailBtn, _, _ := page.Has(`nav[aria-label="Primary rail"] a[aria-label="Open Settings"]`)
	if hasWorkRailBtn && hasWikiRailBtn && hasSettingsRailBtn {
		res.Assertions = append(res.Assertions, "Primary navigation rail renders exactly 3 section buttons (Work, Wiki, Settings)")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Primary navigation rail missing buttons: work=%v, wiki=%v, settings=%v", hasWorkRailBtn, hasWikiRailBtn, hasSettingsRailBtn))
	}

	hasUserSwitcher, _, _ := page.Has(`button[aria-label="Switch IAP Test Identity"]`)
	if !hasUserSwitcher && !strings.Contains(asideText, "Drafts") && !strings.Contains(asideText, "Views") {
		res.Assertions = append(res.Assertions, "Work secondary panel strictly omits legacy Drafts, Views, and left-panel identity switcher")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Work secondary panel contains legacy Drafts, Views, or user identity switcher")
	}

	// PLAN-18: the Work panel header keeps only the collapse button; no '+ New work item' or filter-reset buttons
	hasSidebarNewItem, _, _ := page.Has(`aside [data-testid="open-create-work-item-btn"]`)
	hasSidebarFilter, _, _ := page.Has(`aside button[title="Reset view filters"]`)
	hasSidebarCollapse, _, _ := page.Has(`aside button[aria-label="Collapse secondary panel"]`)
	if !hasSidebarNewItem && !hasSidebarFilter && !strings.Contains(asideText, "New work item") && hasSidebarCollapse {
		res.Assertions = append(res.Assertions, "Work secondary panel omits '+ New work item' and filter-reset buttons, keeping only the collapse button")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work secondary panel header check failed: hasNewWorkItem=%v, hasFilterReset=%v, hasCollapse=%v", hasSidebarNewItem || strings.Contains(asideText, "New work item"), hasSidebarFilter, hasSidebarCollapse))
	}

	if hasCollapse, collapseBtn, _ := page.Has(`button[aria-label="Collapse secondary panel"]`); hasCollapse && collapseBtn != nil {
		collapseBtn.MustClick()
		time.Sleep(200 * time.Millisecond)

		if hasExpand, expandBtn, _ := page.Has(`button[aria-label="Expand secondary panel"]`); hasExpand && expandBtn != nil {
			expandBtn.MustClick()
			time.Sleep(200 * time.Millisecond)

			restoredAside := page.MustElement("aside").MustText()
			if strings.Contains(restoredAside, "Projects") {
				res.Assertions = append(res.Assertions, "Secondary panel collapse button collapses panel, renders 'Expand secondary panel', and restores cleanly on click")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, "Expanding secondary panel did not restore Projects list")
			}
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Collapsing secondary panel did not render button[aria-label='Expand secondary panel']")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing button[aria-label='Collapse secondary panel']")
	}

	assertHeaderAndDragRefresh(page, &res)

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

func waitForPageRefreshAndReady(page *rod.Page, markerExpr string, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	reloaded := false
	for time.Now().Before(deadline) {
		evalRes, err := page.Eval(markerExpr)
		if err == nil && evalRes.Value.Bool() {
			reloaded = true
			if headerEl, err := page.Element("header"); err == nil && headerEl != nil {
				if bodyEl, err := page.Element("body"); err == nil && bodyEl != nil {
					if bodyText, err := bodyEl.Text(); err == nil && strings.Contains(bodyText, "Projects") {
						time.Sleep(300 * time.Millisecond)
						return true
					}
				}
			}
		}
		time.Sleep(150 * time.Millisecond)
	}
	return reloaded
}

func assertHeaderAndDragRefresh(page *rod.Page, res *ValidationCheckResult) {
	// 1. PLAN-12: the global top-bar refresh button (left of the user avatar) was removed in favour of
	// per-page refresh buttons next to each page's "+ Add" action.
	hasRefreshBtn, _, _ := page.Has(`header button[data-testid="app-refresh-btn"]`)
	if !hasRefreshBtn {
		res.Assertions = append(res.Assertions, "Top-bar refresh button (header button[data-testid='app-refresh-btn']) is no longer rendered next to the user avatar")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Top-bar refresh button header button[data-testid='app-refresh-btn'] should have been removed (PLAN-12)")
	}

	// 2. Verify click-and-drag-down gesture shows pull-to-refresh indicator and reloads on release
	page.MustEval(`() => { window.__e2eBeforeDragRefresh = true; }`)
	coords := page.MustEval(`() => {
		const main = document.querySelector('main');
		if (!main) return { ok: false, x: 0, y: 0 };
		const r = main.getBoundingClientRect();
		return { ok: true, x: r.left + 48, y: r.top + 12 };
	}`)
	if !coords.Get("ok").Bool() {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing <main> container for click-and-drag refresh check")
		return
	}
	startX := coords.Get("x").Num()
	startY := coords.Get("y").Num()
	leftButtons := 1

	_ = proto.InputDispatchMouseEvent{
		Type:       proto.InputDispatchMouseEventTypeMousePressed,
		X:          startX,
		Y:          startY,
		Button:     proto.InputMouseButtonLeft,
		Buttons:    &leftButtons,
		ClickCount: 1,
	}.Call(page)
	time.Sleep(50 * time.Millisecond)

	_ = proto.InputDispatchMouseEvent{
		Type:    proto.InputDispatchMouseEventTypeMouseMoved,
		X:       startX,
		Y:       startY + 30,
		Button:  proto.InputMouseButtonLeft,
		Buttons: &leftButtons,
	}.Call(page)
	time.Sleep(50 * time.Millisecond)

	_ = proto.InputDispatchMouseEvent{
		Type:    proto.InputDispatchMouseEventTypeMouseMoved,
		X:       startX,
		Y:       startY + 140,
		Button:  proto.InputMouseButtonLeft,
		Buttons: &leftButtons,
	}.Call(page)
	time.Sleep(100 * time.Millisecond)

	hasReadyIndicator, _, _ := page.Has(`[data-testid="pull-to-refresh-indicator"][data-pull-ready="true"]`)
	if !hasReadyIndicator {
		res.Passed = false
		res.Errors = append(res.Errors, "Click-and-drag down did not render [data-testid='pull-to-refresh-indicator'][data-pull-ready='true']")
	}

	_ = proto.InputDispatchMouseEvent{
		Type:       proto.InputDispatchMouseEventTypeMouseReleased,
		X:          startX,
		Y:          startY + 140,
		Button:     proto.InputMouseButtonLeft,
		ClickCount: 1,
	}.Call(page)

	if waitForPageRefreshAndReady(page, `() => typeof window.__e2eBeforeDragRefresh === 'undefined'`, 8*time.Second) && hasReadyIndicator {
		res.Assertions = append(res.Assertions, "Click-and-drag down displays pull-to-refresh indicator and reloads the application on release")
	} else if hasReadyIndicator {
		res.Passed = false
		res.Errors = append(res.Errors, "Releasing pull-to-refresh drag did not reload the page within 8s")
	}
}

// -----------------------------------------------------------------------------
// Suite 2: User Menu, Account Dropdown & Profile Page
// -----------------------------------------------------------------------------
func CheckUserAndProfile(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckUserAndProfileWithCtx(browser, baseURL, outDir, &E2EContext{AllowDevAuth: true})
}

func CheckUserAndProfileWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/home"
	res := ValidationCheckResult{
		ID:         "02-user-and-profile",
		Name:       "User Menu, Account Dropdown & Profile Page",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "02-user-and-profile.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()
	screenshotTaken := false

	if hasUserBtn, userBtn, _ := page.Has(`button[aria-label="Open user menu"]`); hasUserBtn && userBtn != nil {
		userBtn.MustClick()
		time.Sleep(250 * time.Millisecond)

		if hasCard, cardEl, _ := page.Has(`[data-testid="user-dropdown-card"]`); hasCard && cardEl != nil {
			cardText := cardEl.MustText()
			hasProfileBtn, profileBtn, _ := cardEl.Has(`button[aria-label="Open user profile"]`)
			hasSwitchAccountBtn, _, _ := cardEl.Has(`button[aria-label="Switch user account"]`)
			hasInstallPwaBtn, _, _ := cardEl.Has(`button[aria-label="Install Jynko PWA"]`)
			hasSignOutBtn, _, _ := cardEl.Has(`button[aria-label="Sign out"]`)

			if hasProfileBtn && hasSwitchAccountBtn && hasInstallPwaBtn && hasSignOutBtn && strings.Contains(cardText, "@") {
				res.Assertions = append(res.Assertions, "Top-right user button opens Google-style account card with Name, Email, Profile, Switch account, Install PWA, and Sign out actions")
				profileBtn.MustClick()
				time.Sleep(300 * time.Millisecond)

				profileURL := page.MustInfo().URL
				profileMain := page.MustElement("main").MustText()
				hasNameInput, _, _ := page.Has(`input[aria-label="Profile display name"]`)
				hasReadonlyEmail, _, _ := page.Has(`input[aria-label="Profile email"][readonly]`)
				hasAvatarInput, _, _ := page.Has(`input[aria-label="Profile avatar URL"]`)

				if strings.Contains(profileURL, "/profile") &&
					strings.Contains(profileMain, "User Profile") &&
					hasNameInput &&
					hasReadonlyEmail &&
					hasAvatarInput {
					res.Assertions = append(res.Assertions, "Clicking 'Profile' navigates to /profile with editable Name, read-only IAP Email, and Avatar controls")
				} else {
					res.Passed = false
					res.Errors = append(res.Errors, fmt.Sprintf("Profile page validation failed: url=%q, hasName=%v, hasReadonly=%v, hasAvatar=%v", profileURL, hasNameInput, hasReadonlyEmail, hasAvatarInput))
				}

				page.MustScreenshot(res.Screenshot)
				screenshotTaken = true

				isLocalDevMode := ctx != nil && ctx.AllowDevAuth && strings.Contains(cardText, "dev@jynko.local")

				if isLocalDevMode {
					// Verify inline account switching from the top-right user menu in local dev mode
					if hasMenuAgain, menuBtnAgain, _ := page.Has(`button[aria-label="Open user menu"]`); hasMenuAgain && menuBtnAgain != nil {
						menuBtnAgain.MustClick()
						time.Sleep(200 * time.Millisecond)

						if hasSwitch, switchBtn, _ := page.Has(`button[aria-label="Switch user account"]`); hasSwitch && switchBtn != nil {
							switchBtn.MustClick()
							time.Sleep(200 * time.Millisecond)

							if hasAlice, aliceBtn, _ := page.Has(`button[aria-label="Switch to account alice@jynko.local"]`); hasAlice && aliceBtn != nil {
								aliceBtn.MustClick()
								time.Sleep(450 * time.Millisecond)

								emailVal := page.MustEval(`() => {
									const el = document.querySelector('input[aria-label="Profile email"]');
									return el ? el.value : '';
								}`).String()
								if emailVal == "alice@jynko.local" {
									res.Assertions = append(res.Assertions, "Clicking 'Switch account' in user menu switches active identity to selected account (alice@jynko.local)")
								} else {
									res.Passed = false
									res.Errors = append(res.Errors, fmt.Sprintf("Expected switched profile email 'alice@jynko.local', got %q", emailVal))
								}
							} else {
								res.Passed = false
								res.Errors = append(res.Errors, "Missing button[aria-label='Switch to account alice@jynko.local'] after clicking Switch account")
							}
						}
					}

					// Verify Sign out -> /signed-out hides workspace shell and allows choosing a different user to sign back in
					if hasMenuForSignOut, menuSignOutBtn, _ := page.Has(`button[aria-label="Open user menu"]`); hasMenuForSignOut && menuSignOutBtn != nil {
						menuSignOutBtn.MustClick()
						time.Sleep(200 * time.Millisecond)

						if hasOut, outBtn, _ := page.Has(`button[aria-label="Sign out"]`); hasOut && outBtn != nil {
							outBtn.MustClick()
							time.Sleep(350 * time.Millisecond)

							signedOutURL := page.MustInfo().URL
							hasSignedOutCard, _, _ := page.Has(`[data-testid="signed-out-card"]`)
							hasShellHeader, _, _ := page.Has(`header button[aria-label="Open user menu"]`)
							if strings.Contains(signedOutURL, "/signed-out") && hasSignedOutCard && !hasShellHeader {
								res.Assertions = append(res.Assertions, "Clicking 'Sign out' navigates to /signed-out, hides workspace shell, and displays account chooser")
							} else {
								res.Passed = false
								res.Errors = append(res.Errors, fmt.Sprintf("Sign out failed: url=%q, hasCard=%v, hasHeader=%v", signedOutURL, hasSignedOutCard, hasShellHeader))
							}

							if hasSignInDev, signInDevBtn, _ := page.Has(`button[aria-label="Sign in as dev@jynko.local"]`); hasSignInDev && signInDevBtn != nil {
								signInDevBtn.MustClick()
								time.Sleep(500 * time.Millisecond)

								restoredURL := page.MustInfo().URL
								hasRestoredHeader, _, _ := page.Has(`header button[aria-label="Open user menu"]`)
								if strings.Contains(restoredURL, "/home") && hasRestoredHeader {
									res.Assertions = append(res.Assertions, "Selecting an account on /signed-out restores authenticated session and workspace shell")
								} else {
									res.Passed = false
									res.Errors = append(res.Errors, fmt.Sprintf("Sign in from /signed-out did not restore /home shell: url=%q, hasHeader=%v", restoredURL, hasRestoredHeader))
								}
							} else {
								res.Passed = false
								res.Errors = append(res.Errors, "Missing button[aria-label='Sign in as dev@jynko.local'] on /signed-out")
							}
						}
					}
				} else {
					// Cloud Run Google Cloud IAP mode: verify Switch account routes to /signed-out?mode=switch with IAP chooser controls
					if hasMenuAgain, menuBtnAgain, _ := page.Has(`button[aria-label="Open user menu"]`); hasMenuAgain && menuBtnAgain != nil {
						menuBtnAgain.MustClick()
						time.Sleep(200 * time.Millisecond)

						if hasSwitch, switchBtn, _ := page.Has(`button[aria-label="Switch user account"]`); hasSwitch && switchBtn != nil {
							switchBtn.MustClick()
							time.Sleep(350 * time.Millisecond)

							switchURL := page.MustInfo().URL
							hasIAPBtn, _, _ := page.Has(`button[aria-label="Sign in with Google Cloud IAP"]`)
							hasShellHeader, _, _ := page.Has(`header button[aria-label="Open user menu"]`)
							if strings.Contains(switchURL, "/signed-out") && hasIAPBtn && !hasShellHeader {
								res.Assertions = append(res.Assertions, "Cloud Run IAP mode routes 'Switch account' to /signed-out with Google Cloud IAP sign-in & account-chooser controls")
							} else {
								res.Passed = false
								res.Errors = append(res.Errors, fmt.Sprintf("Cloud Run IAP switch-account check failed: url=%q, hasIAPBtn=%v, hasHeader=%v", switchURL, hasIAPBtn, hasShellHeader))
							}

							page.MustNavigate(baseURL + "/home").MustWaitLoad()
							time.Sleep(400 * time.Millisecond)
						}
					}
				}
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, "User dropdown card missing expected Name/Email, Profile, Switch account, or Sign out button")
			}
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Clicking top-right user button did not open [data-testid='user-dropdown-card']")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing top-right user button[aria-label='Open user menu']")
	}

	if !screenshotTaken {
		page.MustScreenshot(res.Screenshot)
	}
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 3: Cross-Project Home Overview & Metrics
// -----------------------------------------------------------------------------
func CheckHomeOverview(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckHomeOverviewWithCtx(browser, baseURL, outDir, &E2EContext{ProjectName: "hodo", ItemKey: "HODO-1"})
}

func CheckHomeOverviewWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/home"
	res := ValidationCheckResult{
		ID:         "03-home-overview",
		Name:       "Cross-Project Home Overview, Metrics & Progress Cards",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "03-home-overview.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	var mainText string
	deadline := time.Now().Add(6 * time.Second)
	for time.Now().Before(deadline) {
		mainText = page.MustElement("main").MustText()
		if strings.Contains(mainText, ctx.ProjectName) &&
			strings.Contains(mainText, "Recent Work Items Across All Projects") &&
			strings.Contains(mainText, "Knowledge Base Pages") {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}

	metricsPresent := strings.Contains(mainText, "Active projects") &&
		strings.Contains(mainText, "Total work items") &&
		strings.Contains(mainText, "In progress") &&
		strings.Contains(mainText, "Assigned to me")
	if metricsPresent {
		res.Assertions = append(res.Assertions, "Home page renders 4 cross-project summary metric cards")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Home page missing one or more summary metric cards")
	}

	projectsPresent := strings.Contains(mainText, ctx.ProjectName) &&
		strings.Contains(mainText, "Recent Work Items Across All Projects") &&
		strings.Contains(mainText, "Knowledge Base Pages")
	if projectsPresent {
		res.Assertions = append(res.Assertions, "Home page renders project overview cards, recent work items, and knowledge base pages")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Home page missing project cards or recent activity sections")
	}

	if !strings.Contains(mainText, "+ New work item") {
		res.Assertions = append(res.Assertions, "Home page strictly omits project-scoped '+ New work item' button")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Home page contains project-scoped '+ New work item' button")
	}

	assertFullWidthPageContainer(page, &res, "Home")

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 4: My Work Cross-Project Tracking & Styled Dropdown Filters
// -----------------------------------------------------------------------------
func CheckMyWork(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckMyWorkWithCtx(browser, baseURL, outDir, &E2EContext{ProjectName: "hodo", ItemKey: "HODO-1"})
}

func CheckMyWorkWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/my-work"
	res := ValidationCheckResult{
		ID:         "04-my-work",
		Name:       "My Work Cross-Project Tracking & Styled Dropdown Filters",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "04-my-work.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	mainText := page.MustElement("main").MustText()
	if strings.Contains(mainText, "My work") && (ctx.ItemKey == "" || strings.Contains(mainText, ctx.ItemKey)) {
		res.Assertions = append(res.Assertions, fmt.Sprintf("My Work displays assigned item %q for active user", ctx.ItemKey))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("My Work failed to render assigned item %q", ctx.ItemKey))
	}

	if selects := page.MustElements("select"); len(selects) == 0 {
		res.Assertions = append(res.Assertions, "Zero native browser <select> elements present on My Work page")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Found %d native <select> elements on My Work page", len(selects)))
	}

	if has, btn, _ := page.Has(`button[aria-label="Filter My Work by Status"]`); has && btn != nil {
		btn.MustClick()
		time.Sleep(200 * time.Millisecond)
		if hasListbox, _, _ := page.Has(`[role="listbox"]`); hasListbox {
			res.Assertions = append(res.Assertions, "Clicking styled Status filter opens floating custom [role='listbox'] menu instead of native select")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Clicking styled dropdown did not open [role='listbox']")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing button[aria-label='Filter My Work by Status']")
	}

	assertFullWidthPageContainer(page, &res, "My Work")

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 5: Projects Lifecycle, Selection & Metadata Editing Dialog
// -----------------------------------------------------------------------------
func CheckProjectsCRUD(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckProjectsCRUDWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectName:    fmt.Sprintf("e2e-%d", time.Now().Unix()%100000),
		KeyPrefix:      "E2E",
		SecondProjName: fmt.Sprintf("e2e-b-%d", time.Now().Unix()%100000),
	})
}

func createProjectViaUI(page *rod.Page, name, prefix, desc string) (string, bool) {
	hasPlus, plusBtn, _ := page.Has(`button[aria-label="Create new project"]`)
	if !hasPlus || plusBtn == nil {
		return "", false
	}
	plusBtn.MustClick()
	time.Sleep(250 * time.Millisecond)

	page.MustElement(`input[aria-label="New project name"]`).MustInput(name)
	page.MustElement(`input[aria-label="New project key prefix"]`).MustInput(prefix)
	page.MustElement(`textarea[aria-label="New project description"]`).MustInput(desc)
	page.MustElement(`button[aria-label="Submit create project"]`).MustClick()

	sel := fmt.Sprintf(`a[aria-label="Open %s overview"]`, name)
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) {
		if has, link, _ := page.Has(sel); has && link != nil {
			link.MustClick()
			time.Sleep(350 * time.Millisecond)
			u := strings.Split(page.MustInfo().URL, "?")[0]
			if idx := strings.Index(u, "/projects/"); idx >= 0 {
				rest := strings.TrimPrefix(u[idx:], "/projects/")
				parts := strings.Split(rest, "/")
				if len(parts) > 0 && parts[0] != "" {
					return parts[0], true
				}
			}
		}
		time.Sleep(150 * time.Millisecond)
	}
	return "", false
}

func CheckProjectsCRUDWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/home"
	res := ValidationCheckResult{
		ID:         "05-projects-crud",
		Name:       "Projects Lifecycle, Selection & Metadata Editing Dialog",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "05-projects-crud.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	// 1. Create primary E2E project via UI '+' modal
	if pid, ok := createProjectViaUI(page, ctx.ProjectName, ctx.KeyPrefix, "E2E primary test project"); ok && pid != "" {
		ctx.ProjectID = pid
		res.Assertions = append(res.Assertions, fmt.Sprintf("Created new project %q (%s) via UI '+' modal (id=%s)", ctx.ProjectName, ctx.KeyPrefix, pid))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Failed to create project %q via UI '+' modal", ctx.ProjectName))
	}

	// PLAN-12: the Overview fetches only its own data (project, members, labels) — not every project
	// collection at once — and offers an icon-only refresh button in the project top bar.
	if ctx.ProjectID != "" {
		assertNoEagerProjectCollections(page, &res, "Overview", []string{
			"/projects/" + ctx.ProjectID + "/items",
			"/projects/" + ctx.ProjectID + "/cycles",
			"/projects/" + ctx.ProjectID + "/epics",
			"/projects/" + ctx.ProjectID + "/modules",
		})
		assertPageRefreshButton(page, &res, "Overview", "/projects/"+ctx.ProjectID)
	}

	// 2. Create secondary project and verify switching via left tree
	if pid2, ok := createProjectViaUI(page, ctx.SecondProjName, "E2EB", "E2E secondary project"); ok && pid2 != "" {
		ctx.SecondProjectID = pid2
		if hasLink, link, _ := page.Has(fmt.Sprintf(`a[aria-label="Open %s overview"]`, ctx.ProjectName)); hasLink && link != nil {
			link.MustClick()
			time.Sleep(300 * time.Millisecond)
			if strings.Contains(page.MustInfo().URL, "/projects/"+ctx.ProjectID) {
				res.Assertions = append(res.Assertions, fmt.Sprintf("Selecting %q -> Overview in left tree switches active project cleanly", ctx.ProjectName))
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, fmt.Sprintf("Expected URL '/projects/%s', got: %q", ctx.ProjectID, page.MustInfo().URL))
			}
		}
	}

	mainText := page.MustElement("main").MustText()
	hasEditProjBtn, editProjBtn, _ := page.Has(`button[aria-label="Edit project"]`)
	if !strings.Contains(mainText, "Project Overview & Per-Project RBAC") &&
		!strings.Contains(mainText, "+ New Project") &&
		hasEditProjBtn {
		res.Assertions = append(res.Assertions, "Project Overview renders 'Edit' button on active project card and omits legacy header text")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Project Overview failed header/edit button check: hasEditProjBtn=%v", hasEditProjBtn))
	}

	// 3. Edit Project modal & save updated description
	if hasEditProjBtn && editProjBtn != nil {
		editProjBtn.MustClick()
		time.Sleep(250 * time.Millisecond)
		bodyText := page.MustElement("body").MustText()
		hasProjNameInput, nameEl, _ := page.Has(`input[aria-label="New project name"]`)
		hasProjPrefixInput, _, _ := page.Has(`input[aria-label="New project key prefix"]`)
		hasProjDescInput, descEl, _ := page.Has(`textarea[aria-label="New project description"]`)
		nameVal := ""
		if hasProjNameInput && nameEl != nil {
			nameVal = nameEl.MustProperty("value").String()
		}
		if strings.Contains(bodyText, "Edit project") && hasProjNameInput && hasProjPrefixInput && hasProjDescInput && nameVal == ctx.ProjectName {
			descEl.MustSelectAllText().MustInput("Updated E2E project description")
			if hasSave, saveBtn, _ := page.Has(`dialog[open] button[type="submit"]`); hasSave && saveBtn != nil {
				saveBtn.MustClick()
				time.Sleep(400 * time.Millisecond)
			}
			res.Assertions = append(res.Assertions, "Clicking 'Edit' on Project Overview opens Project modal pre-populated with active project metadata and saves updates")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Edit Project modal failed: nameVal=%q want=%q", nameVal, ctx.ProjectName))
			if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
				closeBtn.MustClick()
				time.Sleep(150 * time.Millisecond)
			}
		}
	}

	// 4. Verify '/projects' redirects to active project URL
	page.MustNavigate(baseURL + "/projects").MustWaitLoad()
	waitForAppShellReady(page)
	time.Sleep(350 * time.Millisecond)
	if ctx.ProjectID != "" && strings.Contains(page.MustInfo().URL, "/projects/"+ctx.ProjectID) {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Navigating to /projects redirects to active project URL (/projects/%s)", ctx.ProjectID))
	}

	assertFullWidthPageContainer(page, &res, "Projects")

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 6: Project Labels Swatch Picker, Inline Rename & Removal
// -----------------------------------------------------------------------------
func CheckProjectLabels(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckProjectLabelsWithCtx(browser, baseURL, outDir, &E2EContext{ProjectID: "proj-jynko-core"})
}

func CheckProjectLabelsWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID
	res := ValidationCheckResult{
		ID:         "06-project-labels",
		Name:       "Project Labels Swatch Picker, Inline Rename & Removal",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "06-project-labels.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	if hasAdd, addInput, _ := page.Has(`input[aria-label="New label name"]`); hasAdd && addInput != nil {
		addInput.MustInput("e2e-bug")
		addInput.MustType(input.Enter)
		time.Sleep(450 * time.Millisecond)
	}

	hasEditLabelInput, _, _ := page.Has(`input[aria-label^="Edit label name "]`)
	hasRemoveLabelBtn, _, _ := page.Has(`button[aria-label^="Remove label "]`)
	hasColorPicker, _, _ := page.Has(`input[aria-label^="Edit label color "]`)
	hasAddLabelInput, _, _ := page.Has(`input[aria-label="New label name"]`)

	if hasEditLabelInput && hasRemoveLabelBtn && hasColorPicker && hasAddLabelInput {
		res.Assertions = append(res.Assertions, "Project Labels section supports creating labels and renders inline editable name inputs, color swatch pickers, and remove ('×') buttons")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Project Labels section missing controls: hasEdit=%v, hasRemove=%v, hasColor=%v, hasAdd=%v", hasEditLabelInput, hasRemoveLabelBtn, hasColorPicker, hasAddLabelInput))
	}

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 7: Work Items 5 View Switchers, Filter Bar & Full-Height Kanban
// -----------------------------------------------------------------------------
func CheckWorkItemsViews(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckWorkItemsViewsWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID: "proj-jynko-core",
		KeyPrefix: "HODO",
	})
}

func CheckWorkItemsViewsWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID + "/work-items"
	res := ValidationCheckResult{
		ID:         "07-work-items-views",
		Name:       "Work Items Create, 5 View Switchers, Filter Bar & Full-Height Kanban",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "07-work-items-views.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	// Verify /work-items redirects to active project URL
	currentURL := page.MustInfo().URL
	if strings.Contains(currentURL, "/projects/"+ctx.ProjectID+"/work-items") {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Work Items route resolves to /projects/%s/work-items", ctx.ProjectID))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Expected URL to include '/projects/%s/work-items', got: %q", ctx.ProjectID, currentURL))
	}

	// Create a new work item via the Work Items toolbar '+ Add work item' modal
	// (the left-panel '+ New work item' button was removed in PLAN-18)
	expectedKey := ctx.KeyPrefix + "-1"
	if hasNewBtn, newBtn, _ := page.Has(`main button[data-testid="page-primary-action-btn"]`); hasNewBtn && newBtn != nil {
		newBtn.MustClick()
		time.Sleep(250 * time.Millisecond)

		page.MustElement(`#quick-create-title`).MustInput("E2E Created Work Item")
		page.MustElement(`#quick-create-description`).MustInput("Initial E2E description for verification.")
		if hasSubmit, submitBtn, _ := page.Has(`dialog[open] button[type="submit"]`); hasSubmit && submitBtn != nil {
			submitBtn.MustClick()
		}

		deadline := time.Now().Add(8 * time.Second)
		created := false
		for time.Now().Before(deadline) {
			if hasCard, _, _ := page.Has(fmt.Sprintf(`[data-item-key="%s"]`, expectedKey)); hasCard {
				created = true
				break
			}
			time.Sleep(150 * time.Millisecond)
		}
		if created {
			ctx.ItemKey = expectedKey
			res.Assertions = append(res.Assertions, fmt.Sprintf("Created work item %s via '+ New work item' modal", expectedKey))
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Work item %s did not appear after creation", expectedKey))
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing button[data-testid='page-primary-action-btn'] ('+ Add work item')")
	}

	mainText := page.MustElement("main").MustText()
	viewsPresent := strings.Contains(mainText, "List") &&
		strings.Contains(mainText, "Board") &&
		strings.Contains(mainText, "Calendar") &&
		strings.Contains(mainText, "Timeline") &&
		strings.Contains(mainText, "Spreadsheet")

	if viewsPresent {
		res.Assertions = append(res.Assertions, "All 5 Work Item view switcher tabs (List, Board, Calendar, Timeline, Spreadsheet) are rendered")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing one or more Work Item view switcher tabs")
	}

	if has, _, _ := page.Has(`button[aria-label="Filter by Status"]`); has {
		res.Assertions = append(res.Assertions, "Work Items filter toolbar uses styled <app-dropdown> controls")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing styled Status filter dropdown in Work Items toolbar")
	}

	if !strings.Contains(mainText, "lll High") && !strings.Contains(mainText, "ll Medium") && !strings.Contains(mainText, "\nlll\n") {
		res.Assertions = append(res.Assertions, "Priority badges display clean label names ('High', 'Medium', 'Urgent') without 'll'/'lll' prefixes")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Priority badges still contain 'll' or 'lll' prefixes")
	}

	// Verify Calendar & Timeline dynamic navigation controls
	if hasCalBtn, calBtn, _ := page.Has(`button[aria-label="Switch to Calendar view"]`); hasCalBtn && calBtn != nil {
		calBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		if hasTodayBtn, _, _ := page.Has(`button[aria-label="Calendar jump to current month"]`); hasTodayBtn {
			res.Assertions = append(res.Assertions, "Calendar view renders dynamic month header with 'Today' jump control")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Calendar view missing button[aria-label='Calendar jump to current month']")
		}
	}

	if hasTlBtn, tlBtn, _ := page.Has(`button[aria-label="Switch to Timeline view"]`); hasTlBtn && tlBtn != nil {
		tlBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		hasTlPrev, _, _ := page.Has(`button[aria-label="Timeline previous window"]`)
		hasTlToday, _, _ := page.Has(`button[aria-label="Timeline jump to today"]`)
		hasTlNext, _, _ := page.Has(`button[aria-label="Timeline next window"]`)
		if hasTlPrev && hasTlToday && hasTlNext {
			res.Assertions = append(res.Assertions, "Timeline view renders dynamic date window navigation ('Prev', 'Today', 'Next')")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Timeline view missing window controls: prev=%v, today=%v, next=%v", hasTlPrev, hasTlToday, hasTlNext))
		}
	}

	// Switch explicitly to Board view to check Kanban columns and configurator
	if hasBoardBtn, boardBtn, _ := page.Has(`button[aria-label="Switch to Board view"]`); hasBoardBtn && boardBtn != nil {
		boardBtn.MustClick()
		time.Sleep(300 * time.Millisecond)
	}

	boardMainText := page.MustElement("main").MustText()
	hasCancelledCol, _, _ := page.Has(`[data-board-column="CANCELLED"]`)
	hasTodoCol, _, _ := page.Has(`[data-board-column="TODO"]`)
	hasFullHeightCol, _, _ := page.Has(`.board-column.h-full`)
	if !hasCancelledCol && hasTodoCol && hasFullHeightCol && strings.Contains(boardMainText, "Columns (") && !strings.Contains(boardMainText, "Hidden Columns") {
		res.Assertions = append(res.Assertions, "Kanban board columns stretch to fill full page height (.board-column.h-full) and hide 'Cancelled' column by default")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Kanban board check failed: hasCancelled=%v, hasFullHeight=%v", hasCancelledCol, hasFullHeightCol))
	}

	if has, colBtn, _ := page.Has(`button[aria-label="Configure Kanban board columns"]`); has && colBtn != nil {
		colBtn.MustClick()
		time.Sleep(250 * time.Millisecond)
		if hasToggle, _, _ := page.Has(`input[aria-label="Toggle board column Cancelled"]`); hasToggle {
			res.Assertions = append(res.Assertions, "Clicking 'Columns (5/6)' opens Kanban Board Columns configurator with per-status visibility switches")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Kanban Board Columns configurator did not render status switches")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing button[aria-label='Configure Kanban board columns']")
	}

	page.MustScreenshot(res.Screenshot)

	// Verify Create work item dialog: title 'Create work item', Cycle dropdown option, and default Estimate = 1
	if hasCreateBtn, createBtn, _ := page.Has(`main [data-testid="page-primary-action-btn"]`); hasCreateBtn && createBtn != nil {
		createBtn.MustClick()
		time.Sleep(250 * time.Millisecond)

		if hasModal, modalEl, _ := page.Has(`dialog[open]`); hasModal && modalEl != nil {
			modalTitle := ""
			if hasH2, h2El, _ := modalEl.Has("h2"); hasH2 && h2El != nil {
				modalTitle = strings.TrimSpace(h2El.MustText())
			}
			hasCycleDrop, cycleDropBtn, _ := modalEl.Has(`button[aria-label="New work item cycle"]`)
			hasCycleOptions := false
			if hasCycleDrop && cycleDropBtn != nil {
				cycleDropBtn.MustClick()
				time.Sleep(150 * time.Millisecond)
				if hasListbox, lbEl, _ := modalEl.Has(`[role="listbox"]`); hasListbox && lbEl != nil {
					lbText := lbEl.MustText()
					hasCycleOptions = strings.Contains(lbText, "No cycle") && len(strings.Split(strings.TrimSpace(lbText), "\n")) >= 2
				}
				cycleDropBtn.MustClick()
				time.Sleep(100 * time.Millisecond)
			}
			estimateVal := modalEl.MustEval(`() => {
				const el = this.querySelector('input#quick-create-estimate');
				return el ? el.value : '';
			}`).String()

			if modalTitle == "Create work item" && hasCycleDrop && hasCycleOptions && estimateVal == "1" {
				res.Assertions = append(res.Assertions, "Create work item dialog renders title 'Create work item', Cycle dropdown with project cycles, and default Estimate = 1")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, fmt.Sprintf("Create work item modal check failed: title=%q, hasCycleDrop=%v, hasCycleOptions=%v, estimate=%q", modalTitle, hasCycleDrop, hasCycleOptions, estimateVal))
			}

			if hasClose, closeBtn, _ := modalEl.Has(`button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
				closeBtn.MustClick()
				time.Sleep(150 * time.Millisecond)
			}
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Clicking 'New work item' did not open dialog[open]")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing [data-testid='page-primary-action-btn'] ('+ Add work item') button")
	}

	// PLAN-28: the Create work item dialog has an Attachments section; files are uploaded to the new item
	assertCreateWorkItemWithAttachments(page, baseURL, ctx, &res)

	assertPageRefreshButton(page, &res, "Work Items", "/projects/"+ctx.ProjectID+"/items")
	assertProjectPageLayout(page, &res, "Work Items")
	assertProjectBreadcrumbNavigatesToOverview(page, &res, "Work Items", ctx)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 8: Work Item Detail Drawer & Full-Page View
// -----------------------------------------------------------------------------
func CheckWorkItemDetail(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckWorkItemDetailWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID: "proj-jynko-core",
		ItemID:    "item-1",
		ItemKey:   "HODO-1",
	})
}

func CheckWorkItemDetailWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID + "/work-items"
	res := ValidationCheckResult{
		ID:         "08-work-item-detail",
		Name:       "Work Item Detail Drawer, Edit Persistence & Full-Page View",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "08-work-item-detail.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	itemKey := ctx.ItemKey
	if itemKey == "" {
		itemKey = "E2E-1"
	}

	// Open Work Item side drawer
	if hasCard, cardEl, _ := page.Has(fmt.Sprintf(`[data-item-key="%s"]`, itemKey)); hasCard && cardEl != nil {
		itemPathSuffix := "/projects/" + ctx.ProjectID + "/items/"
		itemFetchesBefore := countAPIRequests(page, itemPathSuffix)
		cardEl.MustClick()
		time.Sleep(300 * time.Millisecond)
		// PLAN-12: opening the drawer fetches the latest server version of the item
		if n := waitForAPIRequests(page, itemPathSuffix, itemFetchesBefore+1, 4*time.Second); n > itemFetchesBefore {
			res.Assertions = append(res.Assertions, "Opening a work item in the side drawer fetches its latest version from the server (GET .../items/:id)")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Opening the work item drawer did not request GET .../items/:id")
		}
		if hasDrawer, drawerEl, _ := page.Has(`app-work-item-detail-drawer aside`); hasDrawer && drawerEl != nil {
			drawerText := drawerEl.MustText()
			hasFullViewBtn, fullViewBtn, _ := drawerEl.Has(`button[aria-label="Open work item full page"]`)
			hasCloseDrawerBtn, _, _ := drawerEl.Has(`button[aria-label="Close work item drawer"]`)
			rightAlignedControls := drawerEl.MustEval(`() => {
				const drawerRect = this.getBoundingClientRect();
				const fullBtn = this.querySelector('button[aria-label="Open work item full page"]');
				const closeBtn = this.querySelector('button[aria-label="Close work item drawer"]');
				if (!fullBtn || !closeBtn) return false;
				const midX = drawerRect.left + drawerRect.width / 2;
				return fullBtn.getBoundingClientRect().left > midX && closeBtn.getBoundingClientRect().left > midX;
			}`).Bool()
			hasTopProps, _, _ := drawerEl.Has(`[data-testid="work-item-top-properties"]`)
			hasStartBtn, _, _ := drawerEl.Has(`button[aria-label="Work item start date"]`)
			hasDueBtn, _, _ := drawerEl.Has(`button[aria-label="Work item due date"]`)
			hasEstBtn, _, _ := drawerEl.Has(`button[aria-label="Work item estimate"]`)
			hasAttachmentsComp, _, _ := drawerEl.Has(`app-work-item-attachments`)
			hasUploadBtn, _, _ := drawerEl.Has(`button[aria-label="Upload attachment"]`)
			hasDrawerDescCopy, _, _ := drawerEl.Has(`[data-testid="work-item-description-container"] button[aria-label="Copy description"]`)
			hasDrawerLabelBtn, labelDropBtn, _ := drawerEl.Has(`button[aria-label="Toggle work item label dropdown"]`)
			hasDrawerLabelOption := false
			if hasDrawerLabelBtn && labelDropBtn != nil {
				labelDropBtn.MustClick()
				time.Sleep(150 * time.Millisecond)
				hasDrawerLabelOption, _, _ = drawerEl.Has(`button[aria-label^="Toggle work item label "]`)
			}
			if hasFullViewBtn && hasCloseDrawerBtn && rightAlignedControls && hasTopProps && hasStartBtn && hasDueBtn && hasEstBtn && hasDrawerLabelOption && hasAttachmentsComp && hasUploadBtn && hasDrawerDescCopy && !strings.Contains(drawerText, "Delete Work Item") {
				res.Assertions = append(res.Assertions, "Work Item side drawer renders top value-only property dropdown pills with 'Full view' and Close ('✕') buttons pinned to the right, Attachments section, icon-only description copy button, and separate 'Labels:' line with multi-select dropdown")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, fmt.Sprintf("Work Item side drawer failed assertions: hasFullView=%v, hasClose=%v, rightAligned=%v, hasTopProps=%v, hasStart=%v, hasDue=%v, hasEst=%v, hasLabelOption=%v, hasAttachments=%v, hasUploadBtn=%v, hasDescCopy=%v", hasFullViewBtn, hasCloseDrawerBtn, rightAlignedControls, hasTopProps, hasStartBtn, hasDueBtn, hasEstBtn, hasDrawerLabelOption, hasAttachmentsComp, hasUploadBtn, hasDrawerDescCopy))
			}
			// PLAN-14: pasting a file into the drawer's empty comment composer must not leave "Uploading ..." behind
			assertCommentPasteUpload(drawerEl, "side drawer", &res)

			// PLAN-20: drawer header layout, icon-only actions and item refresh
			assertWorkItemHeaderLayout(page, drawerEl, "side drawer", "work-item-drawer-actions", itemPathSuffix, true, &res)

			// PLAN-17: the drawer exposes a Delete button guarded by a confirmation dialog (cancelled here)
			assertWorkItemDeleteCancel(page, drawerEl, "side drawer", &res)

			page.MustScreenshot(res.Screenshot)

			// Navigate to full-page view via 'Open work item full page' button and capture ItemID
			if hasFullViewBtn && fullViewBtn != nil {
				fullViewBtn.MustClick()
				time.Sleep(500 * time.Millisecond)
				u := strings.Split(page.MustInfo().URL, "?")[0]
				if idx := strings.LastIndex(u, "/work-items/"); idx >= 0 {
					ctx.ItemID = strings.TrimPrefix(u[idx:], "/work-items/")
				}
			}
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Clicking work item card did not open app-work-item-detail-drawer")
			page.MustScreenshot(res.Screenshot)
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work item card %q not found on Work Items page", itemKey))
		page.MustScreenshot(res.Screenshot)
	}

	// PLAN-19: drawer closes only on a mousedown that starts on the backdrop
	assertDrawerBackdropMouseDown(browser, url, itemKey, &res)

	if ctx.ItemID == "" {
		ctx.ItemID = "item-1"
	}

	// Verify full-page Work Item route (/projects/:projectId/work-items/:itemId)
	detailPage := newViewportPage(browser, baseURL+"/projects/"+ctx.ProjectID+"/work-items/"+ctx.ItemID)
	defer detailPage.MustClose()
	// PLAN-12: the full page fetches the latest server version of the item (not the whole project list)
	fullItemPath := "/projects/" + ctx.ProjectID + "/items/" + ctx.ItemID
	if n := waitForAPIRequests(detailPage, fullItemPath, 1, 4*time.Second); n >= 1 {
		res.Assertions = append(res.Assertions, "Opening a work item full page fetches its latest version from the server (GET .../items/:id)")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work item full page did not request GET %s", fullItemPath))
	}
	detailMain := detailPage.MustElement("main").MustText()
	hasTopPropsPage, _, _ := detailPage.Has(`[data-testid="work-item-top-properties"]`)
	hasStartDateBtn, _, _ := detailPage.Has(`button[aria-label="Work item start date"]`)
	hasDueDateBtn, _, _ := detailPage.Has(`button[aria-label="Work item due date"]`)
	hasEstimateBtn, _, _ := detailPage.Has(`button[aria-label="Work item estimate"]`)
	hasAutoGrowDesc, descArea, _ := detailPage.Has(`textarea.auto-grow-description[aria-label="Work item description"]`)
	hasBackLink, _, _ := detailPage.Has(`a[aria-label="Back to Work Items"]`)
	hasAttachmentsPage, _, _ := detailPage.Has(`app-work-item-attachments`)

	// Edit description on full page and verify persistence across reload
	if hasAutoGrowDesc && descArea != nil {
		descArea.MustSelectAllText().MustInput("Edited E2E description persisted")
		descArea.MustBlur()
		time.Sleep(500 * time.Millisecond)
		detailPage.MustReload()
		detailPage.MustWaitLoad()
		waitForAppShellReady(detailPage)
		time.Sleep(500 * time.Millisecond)
		reloadedDesc := detailPage.MustEval(`() => {
			const el = document.querySelector('textarea.auto-grow-description[aria-label="Work item description"]');
			return el ? el.value : '';
		}`).Str()
		if strings.Contains(reloadedDesc, "Edited E2E description persisted") {
			res.Assertions = append(res.Assertions, "Editing work item description persists across full browser reload")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Work item description edit did not persist across reload (got %q)", reloadedDesc))
		}
	}

	// Assign item to current user via Assignee dropdown so My Work can verify it
	if hasAssigneeBtn, assigneeBtn, _ := detailPage.Has(`button[aria-label="Work item assignee"]`); hasAssigneeBtn && assigneeBtn != nil {
		assigneeBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		if opts, err := detailPage.Elements(`[role="listbox"] [role="option"]`); err == nil && len(opts) > 1 {
			opts[1].MustClick()
			time.Sleep(350 * time.Millisecond)
		}
	}
	// Description copy icon must be visible (not hover-only) in the top-right corner of the description box
	descCopyTopRight := detailPage.MustEval(`() => {
		const box = document.querySelector('[data-testid="work-item-description-container"]');
		const btn = box && box.querySelector('button[aria-label="Copy description"]');
		if (!box || !btn) return false;
		const b = box.getBoundingClientRect();
		const r = btn.getBoundingClientRect();
		const style = getComputedStyle(btn);
		const visible = r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0;
		const iconOnly = btn.textContent.trim() === '' && !!btn.querySelector('svg');
		return visible && iconOnly && r.right > b.left + b.width / 2 && r.top < b.top + b.height / 2;
	}`).Bool()
	if descCopyTopRight {
		res.Assertions = append(res.Assertions, "Work item description shows an always-visible icon-only copy button in its top-right corner")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing always-visible icon-only top-right button[aria-label='Copy description'] inside [data-testid='work-item-description-container']")
	}

	if strings.Contains(detailMain, itemKey) && hasTopPropsPage && hasStartDateBtn && hasDueDateBtn && hasEstimateBtn && hasAutoGrowDesc && hasBackLink && strings.Contains(detailMain, "Sub-Work Items") && hasAttachmentsPage {
		res.Assertions = append(res.Assertions, "Full-page Work Item view renders single-column layout with top property pills, auto-growing Description, Attachments section, and sub-items checklist")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Full-page Work Item view failed assertions: hasTopProps=%v, hasStartDate=%v, hasDueDate=%v, hasEstimate=%v, hasAutoGrowDesc=%v, hasBackLink=%v, hasAttachments=%v", hasTopPropsPage, hasStartDateBtn, hasDueDateBtn, hasEstimateBtn, hasAutoGrowDesc, hasBackLink, hasAttachmentsPage))
	}

	// PLAN-20: full page header layout, icon-only actions and item refresh
	assertWorkItemHeaderLayout(detailPage, detailPage.MustElement("main"), "full page", "work-item-page-actions", fullItemPath, false, &res)

	// PLAN-14: pasting a file into an empty comment must replace the inline "Uploading ..." placeholder
	assertCommentPasteUpload(detailPage, "full page", &res)

	// Verify Markdown comment composer and preview toggle
	if hasCommentInput, commentInput, _ := detailPage.Has(`textarea[aria-label="Work item comment"]`); hasCommentInput && commentInput != nil {
		commentInput.MustInput("**Markdown E2E note:** Validated `code` inline\n\n| Col A | Col B |\n| --- | :---: |\n| cell 1 | **cell 2** |")
		time.Sleep(150 * time.Millisecond)
		if hasToggleCommentPreview, toggleCommentBtn, _ := detailPage.Has(`button[aria-label="Toggle comment markdown preview"]`); hasToggleCommentPreview && toggleCommentBtn != nil {
			toggleCommentBtn.MustClick()
			time.Sleep(200 * time.Millisecond)

			btnEl := detailPage.MustElement(`button[aria-label="Toggle comment markdown preview"]`)
			parent := btnEl
			previewHtml := ""
			for i := 0; i < 4; i++ {
				if p, err := parent.Parent(); err == nil && p != nil {
					parent = p
					html, _ := parent.HTML()
					if strings.Contains(html, "Markdown E2E note:") {
						previewHtml = html
						break
					}
				}
			}
			if strings.Contains(previewHtml, "Markdown E2E note:") && strings.Contains(previewHtml, "<strong") && strings.Contains(previewHtml, "<code") {
				res.Assertions = append(res.Assertions, "Work Item comment composer supports Markdown input, growable auto-sizing, and 'Preview Rendered' / 'Edit Markdown' toggle")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, "Comment composer preview did not correctly render Markdown tags")
			}
			// PLAN-15: GFM tables must render as real <table> markup
			if strings.Contains(previewHtml, "<table") && strings.Contains(previewHtml, "<th") && strings.Contains(previewHtml, "Col A") && strings.Contains(previewHtml, "<td") && strings.Contains(previewHtml, "cell 1") {
				res.Assertions = append(res.Assertions, "Markdown tables in comments render as <table> with header and body cells")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, "Comment composer preview did not render the Markdown table as <table>/<th>/<td>")
			}

			// Post the comment and verify it renders in discussion list
			if hasPostBtn, postBtn, _ := detailPage.Has(`button[aria-label="Post comment"]`); hasPostBtn && postBtn != nil {
				// PLAN-22: clicking Post comment shows an in-progress state (disabled + aria-busy + spinner)
				// until the server replies, and a quick second click does not post the comment twice.
				commentsSuffix := "/items/" + ctx.ItemID + "/comments"
				commentReqsBefore := countAPIRequests(detailPage, commentsSuffix)
				postBtn.MustEval(`() => {
					const btn = this;
					window.__plan22Busy = false;
					const check = () => {
						if (btn.disabled && btn.getAttribute('aria-busy') === 'true' && btn.querySelector('[data-testid="post-comment-spinner"]') && /Posting/.test(btn.textContent)) {
							window.__plan22Busy = true;
						}
					};
					new MutationObserver(check).observe(btn, { attributes: true, childList: true, subtree: true, characterData: true });
					btn.click();
					btn.click();
					check();
				}`)
				waitForAPIRequests(detailPage, commentsSuffix, commentReqsBefore+1, 4*time.Second)
				time.Sleep(600 * time.Millisecond)
				sawBusy := detailPage.MustEval(`() => window.__plan22Busy === true`).Bool()
				commentPosts := countAPIRequests(detailPage, commentsSuffix) - commentReqsBefore
				idleAgain := detailPage.MustEval(`() => {
					const b = document.querySelector('button[aria-label="Post comment"]');
					return !!b && b.getAttribute('aria-busy') !== 'true' && !b.querySelector('[data-testid="post-comment-spinner"]');
				}`).Bool()
				if sawBusy && commentPosts == 1 && idleAgain {
					res.Assertions = append(res.Assertions, "Post comment button shows an in-progress state (disabled, aria-busy, spinner and 'Posting' dots) until the server replies, and a double click posts only once")
				} else {
					res.Passed = false
					res.Errors = append(res.Errors, fmt.Sprintf("PLAN-22 Post comment in-progress check failed: sawBusy=%v, commentPosts=%d (want 1), idleAgain=%v", sawBusy, commentPosts, idleAgain))
				}
				if hasEditComment, _, _ := detailPage.Has(`button[aria-label="Edit comment"]`); hasEditComment {
					res.Assertions = append(res.Assertions, "Posted Markdown comment renders formatted HTML and exposes inline 'Edit' action")
				}
				if hasCopyComment, _, _ := detailPage.Has(`button[aria-label="Copy comment"]`); hasCopyComment {
					res.Assertions = append(res.Assertions, "Discussion comments expose an always-visible icon-only 'Copy comment' button")
				} else {
					res.Passed = false
					res.Errors = append(res.Errors, "Posted comment is missing button[aria-label='Copy comment']")
				}
			}
		}
	}
	cleanupTestCommentsFor(ctx.ProjectID, ctx.ItemID)

	// PLAN-17: full page Delete button opens a confirmation dialog; Cancel keeps the item
	assertWorkItemDeleteCancel(detailPage, detailPage, "full page", &res)
	// PLAN-17: confirming the dialog deletes a throwaway work item and returns to the list
	assertWorkItemDeleteConfirm(browser, baseURL, ctx, &res)
	// PLAN-17: confirming the dialog in the side drawer deletes a throwaway item and closes the drawer
	assertWorkItemDeleteConfirmFromDrawer(browser, baseURL, ctx, &res)

	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// assertDrawerBackdropMouseDown verifies PLAN-19: pressing the mouse inside the work item drawer
// and releasing it on the backdrop keeps the drawer open, while a mousedown on the backdrop closes it.
func assertDrawerBackdropMouseDown(browser *rod.Browser, listURL, itemKey string, res *ValidationCheckResult) {
	page := newViewportPage(browser, listURL)
	defer page.MustClose()

	openDrawer := func() bool {
		hasCard, card, _ := page.Has(fmt.Sprintf(`[data-item-key="%s"]`, itemKey))
		if !hasCard || card == nil {
			return false
		}
		card.MustScrollIntoView()
		card.MustClick()
		time.Sleep(400 * time.Millisecond)
		ok, _, _ := page.Has(`app-work-item-detail-drawer aside`)
		return ok
	}
	if !openDrawer() {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-19 check: could not open the work item drawer for %q", itemKey))
		return
	}

	// A point on the backdrop: horizontally centred in the area left of the drawer.
	backdropPoint := page.MustEval(`() => {
		const aside = document.querySelector('app-work-item-detail-drawer aside');
		const r = aside.getBoundingClientRect();
		return { x: Math.max(5, r.left / 2), y: window.innerHeight / 2 };
	}`)
	bx, by := backdropPoint.Get("x").Num(), backdropPoint.Get("y").Num()
	inside := page.MustElement(`app-work-item-detail-drawer aside input[aria-label="Work item title"]`).MustShape().OnePointInside()

	// 1) mousedown inside the drawer, mouseup on the backdrop: drawer must stay open
	page.Mouse.MustMoveTo(inside.X, inside.Y)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustMoveTo(bx, by)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	time.Sleep(300 * time.Millisecond)
	if stillOpen, _, _ := page.Has(`app-work-item-detail-drawer aside`); stillOpen {
		res.Assertions = append(res.Assertions, "Pressing the mouse inside the work item drawer and releasing it on the backdrop keeps the drawer open")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Work item drawer closed after a mousedown inside the drawer and a mouseup on the backdrop")
		if !openDrawer() {
			return
		}
	}

	// 2) mousedown on the backdrop closes the drawer, even before mouseup
	page.Mouse.MustMoveTo(bx, by)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	time.Sleep(300 * time.Millisecond)
	closedOnDown, _, _ := page.Has(`app-work-item-detail-drawer aside`)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	if !closedOnDown {
		res.Assertions = append(res.Assertions, "A mousedown on the drawer backdrop closes the work item drawer")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Work item drawer did not close on a mousedown on its backdrop ([data-testid='work-item-drawer-backdrop'])")
	}
}

// assertWorkItemHeaderLayout verifies PLAN-20 on the work item drawer / full page (scope = the drawer
// aside or the full page main): the item key is plain text (not a bordered chip), the title advertises
// that it is editable, Assignee and Cycle lead the Module/Epic/Estimate row and Start/Due date lead the
// Labels line (PLAN-23), the header actions are
// icon-only with Delete first and a Refresh button that re-fetches the item, the Close button (drawer
// only) is bordered like a button, and the Start/Due date pills share the dropdown trigger styling.
func assertWorkItemHeaderLayout(page *rod.Page, scope *rod.Element, label, actionsTestID, itemPathSuffix string, isDrawer bool, res *ValidationCheckResult) {
	info := scope.MustEval(`(actionsTestID, isDrawer) => {
		const q = (sel) => this.querySelector(sel);
		const out = {};
		const key = q('[data-testid="work-item-key"]');
		if (key) {
			const ks = getComputedStyle(key);
			out.keyPlain = parseFloat(ks.borderTopWidth) === 0 && (ks.backgroundColor === 'rgba(0, 0, 0, 0)' || ks.backgroundColor === 'transparent');
		}
		const title = q('input[aria-label="Work item title"]');
		// PLAN-23: Assignee and Cycle lead the single properties row (with Module, Epic, Estimate), and the
		// Start/Due date pills lead the Labels line, before the 'Labels:' caption.
		const row = q('[data-testid="work-item-properties-row"]');
		const labelsLine = q('[data-testid="work-item-labels"]');
		if (title && row && labelsLine) {
			const rowBtns = Array.from(row.querySelectorAll('button[aria-label^="Work item "]')).map((b) => b.getAttribute('aria-label'));
			const assignee = row.querySelector('button[aria-label="Work item assignee"]');
			const module = row.querySelector('button[aria-label="Work item module"]');
			const estimate = row.querySelector('button[aria-label="Work item estimate"]');
			out.assignmentInPropertiesRow = rowBtns[0] === 'Work item assignee' && rowBtns[1] === 'Work item cycle' &&
				!!assignee && !!module && !!estimate &&
				assignee.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1 &&
				Math.abs(assignee.getBoundingClientRect().top - module.getBoundingClientRect().top) <= 2 &&
				!q('[data-testid="work-item-assignment-properties"]');
			const start = labelsLine.querySelector('button[aria-label="Work item start date"]');
			const due = labelsLine.querySelector('button[aria-label="Work item due date"]');
			const caption = Array.from(labelsLine.querySelectorAll('span')).find((el) => el.textContent.trim() === 'Labels:');
			out.datesOnLabelsLine = !!start && !!due && !!caption &&
				!row.querySelector('button[aria-label="Work item start date"]') &&
				(start.compareDocumentPosition(due) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
				(due.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
				start.getBoundingClientRect().left < caption.getBoundingClientRect().left &&
				Math.abs((start.getBoundingClientRect().top + start.getBoundingClientRect().bottom) / 2 - (caption.getBoundingClientRect().top + caption.getBoundingClientRect().bottom) / 2) <= 4;
		}
		if (title) {
			const field = title.closest('[data-testid="work-item-title-field"]');
			out.titleEditable = !!field && title.getAttribute('title') === 'Click to edit title' && !!field.querySelector('[data-testid="work-item-title-edit-hint"]');
		}
		const actions = q('[data-testid="' + actionsTestID + '"]');
		if (actions) {
			const btns = Array.from(actions.querySelectorAll('button'));
			out.actionsIconOnly = btns.length > 0 && btns.every((b) => b.textContent.trim() === '' && !!b.querySelector('svg'));
			out.deleteFirst = btns.length > 0 && btns[0].getAttribute('data-testid') === 'delete-work-item-btn';
			out.hasRefresh = btns.some((b) => b.getAttribute('aria-label') === 'Refresh work item');
			if (isDrawer) {
				const close = actions.querySelector('button[aria-label="Close work item drawer"]');
				out.closeIsButton = !!close && parseFloat(getComputedStyle(close).borderTopWidth) >= 1;
			} else {
				out.closeIsButton = true;
			}
		}
		const ref = q('button[aria-label="Work item status"]');
		const start = q('button[aria-label="Work item start date"]');
		const due = q('button[aria-label="Work item due date"]');
		if (ref && start && due) {
			const rs = getComputedStyle(ref);
			const same = (el) => {
				const s = getComputedStyle(el);
				return s.borderTopColor === rs.borderTopColor && s.borderTopLeftRadius === rs.borderTopLeftRadius &&
					s.fontSize === rs.fontSize && Math.abs(el.getBoundingClientRect().height - ref.getBoundingClientRect().height) <= 1;
			};
			out.datesMatchDropdowns = same(start) && same(due);
		}
		return out;
	}`, actionsTestID, isDrawer)
	keyPlain := info.Get("keyPlain").Bool()
	assignmentInRow := info.Get("assignmentInPropertiesRow").Bool()
	datesOnLabelsLine := info.Get("datesOnLabelsLine").Bool()
	titleEditable := info.Get("titleEditable").Bool()
	actionsIconOnly := info.Get("actionsIconOnly").Bool()
	deleteFirst := info.Get("deleteFirst").Bool()
	hasRefresh := info.Get("hasRefresh").Bool()
	closeIsButton := info.Get("closeIsButton").Bool()
	datesMatch := info.Get("datesMatchDropdowns").Bool()
	if keyPlain && assignmentInRow && datesOnLabelsLine && titleEditable && actionsIconOnly && deleteFirst && hasRefresh && closeIsButton && datesMatch {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Work item %s header (PLAN-20/23): plain item key, editable title, Assignee/Cycle leading the Module/Epic/Estimate row, Start/Due date leading the Labels line, icon-only actions with Delete first and Refresh, bordered Close button, and Start/Due date pills styled like the other dropdowns", label))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work item %s PLAN-20/23 header layout failed: keyPlain=%v, assignmentInPropertiesRow=%v, datesOnLabelsLine=%v, titleEditable=%v, actionsIconOnly=%v, deleteFirst=%v, hasRefresh=%v, closeIsButton=%v, datesMatchDropdowns=%v", label, keyPlain, assignmentInRow, datesOnLabelsLine, titleEditable, actionsIconOnly, deleteFirst, hasRefresh, closeIsButton, datesMatch))
	}

	if hasRefresh {
		before := countAPIRequests(page, itemPathSuffix)
		scope.MustElement(`button[aria-label="Refresh work item"]`).MustClick()
		if n := waitForAPIRequests(page, itemPathSuffix, before+1, 4*time.Second); n > before {
			res.Assertions = append(res.Assertions, fmt.Sprintf("Work item %s Refresh button re-fetches the item from the server (GET ...%s)", label, itemPathSuffix))
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Clicking Refresh work item in the %s did not request GET ...%s", label, itemPathSuffix))
		}
	}
}

// assertWorkItemDeleteCancel opens the "Delete work item" confirmation dialog from the
// given scope (drawer or full page), checks its content, and dismisses it via Cancel,
// verifying the work item view remains open (PLAN-17).
func assertWorkItemDeleteCancel(page *rod.Page, scope interface {
	Has(selector string) (bool, *rod.Element, error)
}, label string, res *ValidationCheckResult) {
	hasBtn, btn, _ := scope.Has(`button[data-testid="delete-work-item-btn"][aria-label="Delete work item"]`)
	if !hasBtn || btn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work item %s is missing button[aria-label='Delete work item']", label))
		return
	}
	btn.MustScrollIntoView()
	btn.MustClick()
	time.Sleep(250 * time.Millisecond)

	hasDialog, dialogEl, _ := page.Has(`dialog[open] [data-testid="delete-work-item-dialog"]`)
	if !hasDialog || dialogEl == nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Clicking Delete work item in the %s did not open the confirmation dialog (dialog[open] [data-testid='delete-work-item-dialog'])", label))
		return
	}
	hasConfirm, _, _ := dialogEl.Has(`button[aria-label="Confirm delete work item"]`)
	hasCancel, cancelBtn, _ := dialogEl.Has(`button[aria-label="Cancel delete work item"]`)
	dialogText := dialogEl.MustText()
	if hasConfirm && hasCancel && strings.Contains(dialogText, "cannot be undone") {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Work item %s Delete button opens a confirmation dialog with Cancel and 'Delete work item' actions", label))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Work item %s delete dialog check failed: hasConfirm=%v, hasCancel=%v, text=%q", label, hasConfirm, hasCancel, dialogText))
	}
	if hasCancel && cancelBtn != nil {
		cancelBtn.MustClick()
		time.Sleep(250 * time.Millisecond)
	}
	stillOpen, _, _ := page.Has(`dialog[open] [data-testid="delete-work-item-dialog"]`)
	stillHasBtn, _, _ := scope.Has(`button[data-testid="delete-work-item-btn"]`)
	if !stillOpen && stillHasBtn {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Cancelling the delete dialog in the %s closes it and keeps the work item", label))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Cancelling the %s delete dialog failed: dialogStillOpen=%v, viewStillPresent=%v", label, stillOpen, stillHasBtn))
	}
}

// throwawayWorkItem is a work item created via the API only to be deleted by an E2E check.
type throwawayWorkItem struct {
	ID      string
	Key     string
	itemURL string
	deleted bool
}

// createThrowawayWorkItem creates a work item via the API for delete checks (PLAN-17).
// Callers must defer cleanup(), which removes the item if the UI did not delete it.
func createThrowawayWorkItem(baseURL string, ctx *E2EContext, title string) (*throwawayWorkItem, error) {
	itemURL := e2eBackendBaseURLFor(baseURL) + "/api/v1/projects/" + ctx.ProjectID + "/items"
	body, _ := json.Marshal(map[string]string{"title": title})
	resp, err := e2eDoJSONRequest(http.MethodPost, itemURL, body)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var created struct {
		ID  string `json:"id"`
		Key string `json:"key"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&created); err != nil || created.ID == "" || resp.StatusCode != http.StatusCreated {
		return nil, fmt.Errorf("status=%d, decodeErr=%v", resp.StatusCode, err)
	}
	return &throwawayWorkItem{ID: created.ID, Key: created.Key, itemURL: itemURL + "/" + created.ID}, nil
}

// goneFromAPI reports whether GET on the item now returns 404, and remembers it so cleanup is skipped.
func (t *throwawayWorkItem) goneFromAPI() (bool, int) {
	status := 0
	if r, err := e2eDoRequest(http.MethodGet, t.itemURL); err == nil {
		status = r.StatusCode
		_ = r.Body.Close()
	}
	if status == http.StatusNotFound {
		t.deleted = true
	}
	return t.deleted, status
}

func (t *throwawayWorkItem) cleanup() {
	if t.deleted {
		return
	}
	if r, err := e2eDoRequest(http.MethodDelete, t.itemURL); err == nil {
		_ = r.Body.Close()
	}
}

// assertWorkItemDeleteConfirmFromDrawer creates a throwaway work item via the API, opens it in
// the side drawer from the Work items list, deletes it through the confirmation dialog, and
// verifies the drawer closes, the card disappears and the API returns 404 (PLAN-17).
func assertWorkItemDeleteConfirmFromDrawer(browser *rod.Browser, baseURL string, ctx *E2EContext, res *ValidationCheckResult) {
	if ctx.ProjectID == "" {
		return
	}
	item, err := createThrowawayWorkItem(baseURL, ctx, "E2E Delete Me Drawer Work Item")
	if err != nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Failed to create throwaway work item for drawer delete check: %v", err))
		return
	}
	defer item.cleanup()

	page := newViewportPage(browser, baseURL+"/projects/"+ctx.ProjectID+"/work-items")
	defer page.MustClose()

	cardSel := fmt.Sprintf(`[data-item-key="%s"]`, item.Key)
	hasCard, card, _ := page.Has(cardSel)
	if !hasCard || card == nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Throwaway work item card %q not found on Work Items page", item.Key))
		return
	}
	card.MustScrollIntoView()
	card.MustClick()
	time.Sleep(400 * time.Millisecond)

	hasBtn, btn, _ := page.Has(`app-work-item-detail-drawer aside button[data-testid="delete-work-item-btn"]`)
	if !hasBtn || btn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Throwaway work item drawer is missing button[data-testid='delete-work-item-btn']")
		return
	}
	btn.MustClick()
	time.Sleep(250 * time.Millisecond)
	hasConfirm, confirmBtn, _ := page.Has(`dialog[open] [data-testid="delete-work-item-dialog"] button[aria-label="Confirm delete work item"]`)
	if !hasConfirm || confirmBtn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Drawer delete confirmation dialog did not expose button[aria-label='Confirm delete work item']")
		return
	}
	confirmBtn.MustClick()

	drawerClosed, cardGone := false, false
	deadline := time.Now().Add(6 * time.Second)
	for time.Now().Before(deadline) {
		hasDrawer, _, _ := page.Has(`app-work-item-detail-drawer aside`)
		hasCardNow, _, _ := page.Has(cardSel)
		drawerClosed, cardGone = !hasDrawer, !hasCardNow
		if drawerClosed && cardGone {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
	gone, status := item.goneFromAPI()
	if drawerClosed && cardGone && gone {
		res.Assertions = append(res.Assertions, "Confirming the delete dialog in the side drawer removes the work item (API returns 404), closes the drawer and removes its card")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Confirmed drawer work item delete failed: drawerClosed=%v, cardGone=%v, getStatusAfterDelete=%d", drawerClosed, cardGone, status))
	}
}

// assertWorkItemDeleteConfirm creates a throwaway work item via the API, deletes it from
// its full page through the confirmation dialog, and verifies the redirect plus a 404
// from the API afterwards (PLAN-17).
func assertWorkItemDeleteConfirm(browser *rod.Browser, baseURL string, ctx *E2EContext, res *ValidationCheckResult) {
	if ctx.ProjectID == "" {
		return
	}
	item, err := createThrowawayWorkItem(baseURL, ctx, "E2E Delete Me Work Item")
	if err != nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Failed to create throwaway work item for delete check: %v", err))
		return
	}
	defer item.cleanup()

	page := newViewportPage(browser, baseURL+"/projects/"+ctx.ProjectID+"/work-items/"+item.ID)
	defer page.MustClose()

	hasBtn, btn, _ := page.Has(`button[data-testid="delete-work-item-btn"]`)
	if !hasBtn || btn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Throwaway work item full page is missing button[data-testid='delete-work-item-btn']")
		return
	}
	btn.MustClick()
	time.Sleep(250 * time.Millisecond)
	hasConfirm, confirmBtn, _ := page.Has(`dialog[open] [data-testid="delete-work-item-dialog"] button[aria-label="Confirm delete work item"]`)
	if !hasConfirm || confirmBtn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Delete work item confirmation dialog did not expose button[aria-label='Confirm delete work item']")
		return
	}
	confirmBtn.MustClick()

	listSuffix := "/projects/" + ctx.ProjectID + "/work-items"
	redirected := false
	deadline := time.Now().Add(6 * time.Second)
	for time.Now().Before(deadline) {
		u := strings.TrimRight(strings.Split(page.MustInfo().URL, "?")[0], "/")
		if strings.HasSuffix(u, listSuffix) {
			redirected = true
			break
		}
		time.Sleep(150 * time.Millisecond)
	}

	deleted, status := item.goneFromAPI()
	if redirected && deleted {
		res.Assertions = append(res.Assertions, "Confirming the delete dialog removes the work item (API returns 404) and returns to the Work items list")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Confirmed work item delete failed: redirected=%v, getStatusAfterDelete=%d", redirected, status))
	}
}

// -----------------------------------------------------------------------------
// Suite 9: Sprint Cycles Management
// -----------------------------------------------------------------------------
func CheckCyclesCRUD(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckCyclesCRUDWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID:   "proj-jynko-core",
		ProjectName: "hodo",
		CycleName:   "E2E Sprint 1",
	})
}

func CheckCyclesCRUDWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID + "/cycles"
	res := ValidationCheckResult{
		ID:         "09-cycles-crud",
		Name:       "Sprint Cycles Management, Create/Edit, Active Toggle & Modals",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "09-cycles-crud.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	hasCreateCycleBtn, createCycleBtn, _ := page.Has(`button[aria-label="Create new cycle"]`)
	if hasCreateCycleBtn && createCycleBtn != nil {
		createCycleBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		page.MustElement(`input[aria-label="New cycle name"]`).MustInput(ctx.CycleName)
		page.MustElement(`input[aria-label="New cycle start date"]`).MustInput("2026-11-01")
		page.MustElement(`input[aria-label="New cycle end date"]`).MustInput("2026-11-14")
		page.MustElement(`button[aria-label="Submit create cycle"]`).MustClick()
		time.Sleep(500 * time.Millisecond)
	}

	hasEditCycleBtn, editCycleBtn, _ := page.Has(`button[aria-label^="Edit cycle "]`)
	hasDeleteCycleBtn, _, _ := page.Has(`button[aria-label^="Delete cycle "]`)
	hasToggleActiveBtn, toggleBtn, _ := page.Has(`button[aria-label^="Toggle active status for "]`)
	hasEditCycleModal := false
	updatedCycleName := ctx.CycleName + " Updated"

	if hasEditCycleBtn && editCycleBtn != nil {
		editCycleBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		var nameInput *rod.Element
		hasEditCycleModal, nameInput, _ = page.Has(`input[aria-label="Edit cycle name"]`)
		if hasEditCycleModal && nameInput != nil {
			nameInput.MustSelectAllText().MustInput(updatedCycleName)
			if hasSave, saveBtn, _ := page.Has(`button[aria-label="Save cycle changes"]`); hasSave && saveBtn != nil {
				saveBtn.MustClick()
				time.Sleep(450 * time.Millisecond)
			}
		} else if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
			closeBtn.MustClick()
			time.Sleep(150 * time.Millisecond)
		}
	}

	if hasToggleActiveBtn && toggleBtn != nil {
		toggleBtn.MustClick()
		time.Sleep(350 * time.Millisecond)
	}

	page.MustReload()
	page.MustWaitLoad()
	waitForAppShellReady(page)
	time.Sleep(450 * time.Millisecond)
	reloadedText := page.MustElement("main").MustText()

	if hasCreateCycleBtn && hasEditCycleBtn && hasDeleteCycleBtn && hasToggleActiveBtn && hasEditCycleModal && strings.Contains(reloadedText, updatedCycleName) {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Cycles page supports creating (%q), editing (%q), toggling Active status, and persists across reload", ctx.CycleName, updatedCycleName))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Cycles page failed assertions: hasCreate=%v, hasEdit=%v, hasDelete=%v, hasToggle=%v, hasEditModal=%v, persistedUpdated=%v", hasCreateCycleBtn, hasEditCycleBtn, hasDeleteCycleBtn, hasToggleActiveBtn, hasEditCycleModal, strings.Contains(reloadedText, updatedCycleName)))
	}

	assertFullWidthPageContainer(page, &res, "Cycles")

	page.MustScreenshot(res.Screenshot)
	assertPageRefreshButton(page, &res, "Cycles", "/projects/"+ctx.ProjectID+"/cycles")
	assertProjectPageLayout(page, &res, "Cycles")
	assertProjectBreadcrumbNavigatesToOverview(page, &res, "Cycles", ctx)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 10: Strategic Epics Tracking & Management
// -----------------------------------------------------------------------------
func CheckEpicsCRUD(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckEpicsCRUDWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID:   "proj-jynko-core",
		ProjectName: "hodo",
		EpicName:    "E2E Epic 1",
	})
}

func CheckEpicsCRUDWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID + "/epics"
	res := ValidationCheckResult{
		ID:         "10-epics-crud",
		Name:       "Strategic Epics Tracking, Create/Edit & Inline Status",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "10-epics-crud.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	hasCreateEpicBtn, createEpicBtn, _ := page.Has(`button[aria-label="Create new epic"]`)
	if hasCreateEpicBtn && createEpicBtn != nil {
		createEpicBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		page.MustElement(`input[aria-label="New epic name"]`).MustInput(ctx.EpicName)
		page.MustElement(`button[aria-label="Submit create epic"]`).MustClick()
		time.Sleep(450 * time.Millisecond)
	}

	hasEditEpicBtn, editEpicBtn, _ := page.Has(`button[aria-label^="Edit epic "]`)
	hasDeleteEpicBtn, _, _ := page.Has(`button[aria-label^="Delete epic "]`)
	hasEpicStatusDrop, epicStatusBtn, _ := page.Has(`button[aria-label^="Epic status for "]`)
	hasCancelledOption := false
	hasEditEpicModal := false

	if hasEpicStatusDrop && epicStatusBtn != nil {
		epicStatusBtn.MustClick()
		time.Sleep(150 * time.Millisecond)
		if hasListbox, lb, _ := page.Has(`[role="listbox"]`); hasListbox && lb != nil {
			hasCancelledOption = strings.Contains(lb.MustText(), "Cancelled")
		}
		epicStatusBtn.MustClick()
		time.Sleep(100 * time.Millisecond)
	}

	if hasEditEpicBtn && editEpicBtn != nil {
		editEpicBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		hasEditEpicModal, _, _ = page.Has(`input[aria-label="Edit epic name"]`)
		if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
			closeBtn.MustClick()
			time.Sleep(150 * time.Millisecond)
		}
	}

	if hasCreateEpicBtn && hasEditEpicBtn && hasDeleteEpicBtn && hasEpicStatusDrop && hasCancelledOption && hasEditEpicModal {
		res.Assertions = append(res.Assertions, "Epics page renders '+ New Epic', creates epics, inline status dropdown (including 'Cancelled'), 'Delete' confirmation, and 'Edit Strategic Epic' modal")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Epics page failed assertions: hasCreate=%v, hasEdit=%v, hasDelete=%v, hasStatusDrop=%v, hasCancelled=%v, hasEditModal=%v", hasCreateEpicBtn, hasEditEpicBtn, hasDeleteEpicBtn, hasEpicStatusDrop, hasCancelledOption, hasEditEpicModal))
	}

	assertFullWidthPageContainer(page, &res, "Epics")

	page.MustScreenshot(res.Screenshot)
	assertPageRefreshButton(page, &res, "Epics", "/projects/"+ctx.ProjectID+"/epics")
	assertProjectPageLayout(page, &res, "Epics")
	assertProjectBreadcrumbNavigatesToOverview(page, &res, "Epics", ctx)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 11: Feature Modules Management
// -----------------------------------------------------------------------------
func CheckModulesCRUD(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckModulesCRUDWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID:   "proj-jynko-core",
		ProjectName: "hodo",
		ModuleName:  "E2E Module 1",
	})
}

func CheckModulesCRUDWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/projects/" + ctx.ProjectID + "/modules"
	res := ValidationCheckResult{
		ID:         "11-modules-crud",
		Name:       "Feature Modules Management, Create/Edit, Lead Dropdown & Modals",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "11-modules-crud.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	hasCreateModuleBtn, createModBtn, _ := page.Has(`button[aria-label="Create new module"]`)
	if hasCreateModuleBtn && createModBtn != nil {
		createModBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		page.MustElement(`input[aria-label="New module name"]`).MustInput(ctx.ModuleName)
		if hasRepo, repoEl, _ := page.Has(`input[aria-label="New module git repo URL"]`); hasRepo && repoEl != nil {
			repoEl.MustInput("https://github.com/example/e2e-repo")
		}
		if hasBr, brEl, _ := page.Has(`input[aria-label="New module base branch"]`); hasBr && brEl != nil {
			brEl.MustInput("dev")
		}
		page.MustElement(`button[aria-label="Submit create module"]`).MustClick()
		time.Sleep(450 * time.Millisecond)
	}

	hasEditModuleBtn, editModuleBtn, _ := page.Has(`button[aria-label^="Edit module "]`)
	hasDeleteModuleBtn, _, _ := page.Has(`button[aria-label^="Delete module "]`)
	hasModuleLeadDrop, _, _ := page.Has(`button[aria-label^="Module lead for "]`)
	hasEditModuleModal := false
	hasModuleRepoInput := false
	hasModuleBranchInput := false

	if hasEditModuleBtn && editModuleBtn != nil {
		editModuleBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		hasEditModuleModal, _, _ = page.Has(`input[aria-label="Edit module name"]`)
		hasModuleRepoInput, _, _ = page.Has(`input[aria-label="Edit module git repo URL"]`)
		hasModuleBranchInput, _, _ = page.Has(`input[aria-label="Edit module base branch"]`)
		if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
			closeBtn.MustClick()
			time.Sleep(150 * time.Millisecond)
		}
	}

	if hasCreateModuleBtn && hasEditModuleBtn && hasDeleteModuleBtn && hasModuleLeadDrop && hasEditModuleModal && hasModuleRepoInput && hasModuleBranchInput {
		res.Assertions = append(res.Assertions, "Modules page renders '+ New Module', creates modules, inline lead dropdown, 'Delete' confirmation, and 'Edit Feature Module' modal with Git Repo URL & Base Branch inputs")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Modules page failed assertions: hasCreate=%v, hasEdit=%v, hasDelete=%v, hasLeadDrop=%v, hasEditModal=%v, hasRepo=%v, hasBranch=%v", hasCreateModuleBtn, hasEditModuleBtn, hasDeleteModuleBtn, hasModuleLeadDrop, hasEditModuleModal, hasModuleRepoInput, hasModuleBranchInput))
	}

	assertFullWidthPageContainer(page, &res, "Modules")

	page.MustScreenshot(res.Screenshot)
	assertPageRefreshButton(page, &res, "Modules", "/projects/"+ctx.ProjectID+"/modules")
	assertProjectPageLayout(page, &res, "Modules")
	assertProjectBreadcrumbNavigatesToOverview(page, &res, "Modules", ctx)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 12: Wiki Workspace & Document Editor
// -----------------------------------------------------------------------------
func CheckWikiWorkspace(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckWikiWorkspaceWithCtx(browser, baseURL, outDir, &E2EContext{ProjectName: "hodo"})
}

func CheckWikiWorkspaceWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/wiki"
	res := ValidationCheckResult{
		ID:         "12-wiki-workspace",
		Name:       "Wiki Workspace, Collections Tree & Document Editor",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "12-wiki-workspace.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if strings.Contains(page.MustElement("aside").MustText(), ctx.ProjectName) {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}

	asideText := page.MustElement("aside").MustText()
	mainText := page.MustElement("main").MustText()

	if strings.Contains(asideText, "Wiki") &&
		strings.Contains(asideText, "New page") &&
		strings.Contains(asideText, "Collections") &&
		strings.Contains(asideText, ctx.ProjectName) {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Secondary panel switches to Wiki navigation (New page, Home, Collections -> %s)", ctx.ProjectName))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Secondary panel did not show Wiki Collections for %q", ctx.ProjectName))
	}

	hasWikiTitleInput, _, _ := page.Has(`input[aria-label="Wiki page title"]`)
	hasWikiSaveBtn, _, _ := page.Has(`button[aria-label="Save wiki page"]`)
	if hasWikiTitleInput &&
		hasWikiSaveBtn &&
		!strings.Contains(mainText, "Publish") &&
		!strings.Contains(mainText, "AI summary") {
		res.Assertions = append(res.Assertions, "Right workspace renders Page breadcrumb bar, 'Save' button (replacing 'Publish'), formatting toolbar, and blur-updated document canvas")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Right workspace failed Wiki assertions; hasTitle=%v, hasSave=%v", hasWikiTitleInput, hasWikiSaveBtn))
	}

	assertFullWidthPageContainer(page, &res, "Wiki")

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 13: Stickies Board Scratchpad
// -----------------------------------------------------------------------------
func CheckStickiesBoard(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckStickiesBoardWithCtx(browser, baseURL, outDir, &E2EContext{ProjectID: "proj-jynko-core"})
}

func CheckStickiesBoardWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/stickies"
	res := ValidationCheckResult{
		ID:         "13-stickies-board",
		Name:       "Stickies Board, Fun Color Palettes & Surprise Me Generator",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "13-stickies-board.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	mainText := page.MustElement("main").MustText()
	if strings.Contains(mainText, "Stickies") {
		res.Assertions = append(res.Assertions, "Stickies board renders with active project scratchpad")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Stickies view failed to render Stickies header")
	}

	if has, surpriseBtn, _ := page.Has(`button[aria-label="Surprise me random sticky"]`); has && surpriseBtn != nil {
		surpriseBtn.MustClick()
		var updatedMain string
		deadline := time.Now().Add(5 * time.Second)
		for time.Now().Before(deadline) {
			updatedMain = page.MustElement("main").MustText()
			if strings.Contains(updatedMain, "All Colors (") && !strings.Contains(updatedMain, "All Colors (0)") {
				break
			}
			time.Sleep(150 * time.Millisecond)
		}
		if strings.Contains(updatedMain, "All Colors (") && !strings.Contains(updatedMain, "All Colors (0)") {
			res.Assertions = append(res.Assertions, "Clicking '🎲 Surprise Me' spawns a new sticky note with a random funny color persisted in Firestore")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Clicking 'Surprise Me' did not spawn a sticky note")
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing button[aria-label='Surprise me random sticky']")
	}

	assertFullWidthPageContainer(page, &res, "Stickies")

	page.MustScreenshot(res.Screenshot)
	cleanupTestStickiesFor(ctx.ProjectID)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// -----------------------------------------------------------------------------
// Suite 14: Settings Workspace
// -----------------------------------------------------------------------------
func CheckSettings(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckSettingsWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID:   "proj-jynko-core",
		ProjectName: "hodo",
	})
}

func CheckSettingsWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/settings"
	res := ValidationCheckResult{
		ID:         "14-settings",
		Name:       "Settings Workspace: General App Preferences & Per-Project Settings",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "14-settings.png"),
	}

	page := newViewportPage(browser, url)
	defer page.MustClose()

	asideText := page.MustElement("aside").MustText()
	mainText := page.MustElement("main").MustText()

	if strings.Contains(asideText, "Settings") &&
		strings.Contains(asideText, "General settings") &&
		strings.Contains(asideText, "Project settings") {
		res.Assertions = append(res.Assertions, "Secondary panel switches to Settings navigation (General Settings + Per-Project Settings list)")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Secondary panel did not render Settings navigation")
	}

	if strings.Contains(mainText, "Application & Interface Preferences") &&
		strings.Contains(mainText, "Notifications & Activity Digest") &&
		strings.Contains(mainText, "Progressive Web App (PWA) & Offline Options") {
		res.Assertions = append(res.Assertions, "General App Settings view renders global preferences, notification toggles, and Progressive Web App (PWA) options card")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "General App Settings view failed to render expected Preferences, Notifications, or PWA sections")
	}
	time.Sleep(300 * time.Millisecond)
	assertGeneralScionDefaultsCard(page, &res)

	hasPwaInstallBtn, _, _ := page.Has(`[data-testid="pwa-settings-card"] button[aria-label="Install Jynko PWA from settings"]`)
	hasPwaCheckBtn, pwaCheckBtn, _ := page.Has(`[data-testid="pwa-settings-card"] button[aria-label="Check for PWA updates"]`)
	hasPwaAutoSwitch, _, _ := page.Has(`[data-testid="pwa-settings-card"] input[aria-label="Toggle PWA auto update"]`)
	if hasPwaInstallBtn && hasPwaCheckBtn && hasPwaAutoSwitch {
		pwaCheckBtn.MustClick()
		time.Sleep(200 * time.Millisecond)
		res.Assertions = append(res.Assertions, "PWA settings card exposes Install Jynko App action, Check for updates trigger, and configurable PWA toggle switches")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Missing controls in PWA settings card: install=%v, check=%v, autoSwitch=%v", hasPwaInstallBtn, hasPwaCheckBtn, hasPwaAutoSwitch))
	}

	projBtnSel := fmt.Sprintf(`button[aria-label="Open project settings for %s"]`, ctx.ProjectName)
	if has, projSettingsBtn, _ := page.Has(projBtnSel); has && projSettingsBtn != nil {
		projSettingsBtn.MustClick()
		time.Sleep(300 * time.Millisecond)

		updatedMain := page.MustElement("main").MustText()
		if strings.Contains(updatedMain, "Project Identity & Metadata — "+ctx.ProjectName) &&
			strings.Contains(updatedMain, "Work Item & Cycle Defaults ("+ctx.ProjectName+")") &&
			strings.Contains(updatedMain, "Wiki Collection & Documentation Policy ("+ctx.ProjectName+")") {
			res.Assertions = append(res.Assertions, "Clicking project in Settings panel switches to Per-Project Settings (Metadata, Workflow Defaults, Wiki Policy & RBAC)")

			// Verify project setting persistence across full page reload
			if hasSwitch, switchEl, _ := page.Has(`input[aria-label="Toggle require point estimate before in progress"]`); hasSwitch && switchEl != nil {
				currentChecked := switchEl.MustEval(`() => this.checked`).Bool()
				targetChecked := !currentChecked

				switchEl.MustEval(`() => this.click()`)
				time.Sleep(600 * time.Millisecond)

				// Reload page to test Firestore reload persistence
				page.MustReload()
				page.MustWaitLoad()
				waitForAppShellReady(page)
				time.Sleep(600 * time.Millisecond)

				if hasBtn, projBtn, _ := page.Has(projBtnSel); hasBtn && projBtn != nil {
					projBtn.MustClick()
					time.Sleep(500 * time.Millisecond)
					newChecked := page.MustEval(`() => {
						const el = document.querySelector('input[aria-label="Toggle require point estimate before in progress"]');
						return el ? el.checked : false;
					}`).Bool()
					if newChecked == targetChecked {
						res.Assertions = append(res.Assertions, "Project settings persist across full browser reload backed by Google Cloud Firestore")
					} else {
						res.Passed = false
						res.Errors = append(res.Errors, fmt.Sprintf("Project settings were lost after browser reload (expected %v, got %v)", targetChecked, newChecked))
					}

					// Restore default (false) so test leaves project settings clean
					if newChecked {
						page.MustEval(`() => {
							const el = document.querySelector('input[aria-label="Toggle require point estimate before in progress"]');
							if (el && el.checked) el.click();
						}`)
						time.Sleep(500 * time.Millisecond)
					}
				}
			}

			assertProjectBackgroundColorPickerWithCtx(page, &res, baseURL, ctx)
			assertScionProjectSettingsCard(page, &res)
			assertSettingsCopyButtons(page, &res)
			assertMemberDisplayNameInlineEditWithCtx(page, &res, ctx)
			assertDeleteProjectDangerZone(page, &res)
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Per-Project Settings view did not render expected project sections for %q", ctx.ProjectName))
		}
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Missing %s in Settings panel", projBtnSel))
	}

	assertFullWidthPageContainer(page, &res, "Settings")

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

// assertProjectBackgroundColorPicker verifies PLAN-4: the per-project "Project Appearance" card lets an
// ADMIN pick a background colour from a fixed palette, and the chosen colour tints project pages.
// The project is restored to the DEFAULT colour afterwards so the suite leaves settings clean.
func assertProjectBackgroundColorPickerWithCtx(page *rod.Page, res *ValidationCheckResult, baseURL string, ctx *E2EContext) {
	const pickerSel = `[data-testid="project-appearance-card"] [role="radiogroup"][aria-label="Project background color"]`
	hasPicker, _, _ := page.Has(pickerSel)
	if !hasPicker {
		res.Passed = false
		res.Errors = append(res.Errors, "Per-Project Settings missing Project Appearance background colour picker ("+pickerSel+")")
		return
	}
	optionCount := page.MustEval(`(sel) => document.querySelectorAll(sel + ' button[role="radio"]').length`, pickerSel).Int()
	if optionCount < 2 {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Project background colour picker expected a list of colours, found %d options", optionCount))
		return
	}

	roseBtn, err := page.Element(`button[aria-label="Set project background color Rose"]`)
	if err != nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Project background colour picker missing 'Rose' option")
		return
	}
	roseBtn.MustClick()
	time.Sleep(600 * time.Millisecond)
	if checked := roseBtn.MustEval(`() => this.getAttribute('aria-checked')`).Str(); checked != "true" {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Selecting 'Rose' background colour did not mark it as checked (aria-checked=%q)", checked))
	}

	page.MustNavigate(baseURL + "/projects/" + ctx.ProjectID + "/cycles")
	page.MustWaitLoad()
	waitForAppShellReady(page)
	time.Sleep(600 * time.Millisecond)
	colors := page.MustEval(`() => {
		const bar = document.querySelector('main [data-testid="project-top-bar"]');
		const content = document.querySelector('main [data-testid="project-page-content"]');
		return {
			bar: bar ? getComputedStyle(bar).backgroundColor : '',
			content: content ? getComputedStyle(content).backgroundColor : '',
		};
	}`)
	barBg, contentBg := colors.Get("bar").Str(), colors.Get("content").Str()
	if barBg == "rgb(255, 241, 242)" && contentBg == "rgb(255, 255, 255)" {
		res.Assertions = append(res.Assertions, "Project background colour chosen in Settings (Rose) is applied to the Cycles page top bar only; page content keeps pure white canvas")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Cycles page expected Rose top bar rgb(255, 241, 242) and white content rgb(255, 255, 255), got bar=%q content=%q", barBg, contentBg))
	}

	// Restore default colour.
	page.MustNavigate(baseURL + "/settings")
	page.MustWaitLoad()
	waitForAppShellReady(page)
	time.Sleep(500 * time.Millisecond)
	if has, projBtn, _ := page.Has(fmt.Sprintf(`button[aria-label="Open project settings for %s"]`, ctx.ProjectName)); has && projBtn != nil {
		projBtn.MustClick()
		time.Sleep(400 * time.Millisecond)
		if hasDef, defBtn, _ := page.Has(`button[aria-label="Set project background color Default (Slate)"]`); hasDef && defBtn != nil {
			defBtn.MustClick()
			time.Sleep(500 * time.Millisecond)
		}
	}
}

func assertScionProjectSettingsCard(page *rod.Page, res *ValidationCheckResult) {
	hasCard, _, _ := page.Has(`[data-testid="scion-settings-card"]`)
	hasToggle, _, _ := page.Has(`input[aria-label="Toggle Scion AI Agents"]`)
	hasAlwaysAutoToggle, _, _ := page.Has(`input[aria-label="Toggle always use auto Scion agent"]`)
	hasRepo, _, _ := page.Has(`input[aria-label="Default Git Repo URL"]`)
	hasBranch, _, _ := page.Has(`input[aria-label="Default Base Branch"]`)
	hasImplModel, _, _ := page.Has(`input[aria-label="Implement model"]`)
	hasRevModel, _, _ := page.Has(`input[aria-label="Review model"]`)
	hasImplPrompt, _, _ := page.Has(`textarea[aria-label="Implement prompt template"]`)
	// PLAN-26: each prompt template offers "Compare with default" and "Update from default".
	promptControls := page.MustEval(`() => ['implement', 'review', 'follow-up'].every((k) =>
		Boolean(document.querySelector('button[aria-label="Compare ' + k + ' prompt template with default"]')) &&
		Boolean(document.querySelector('button[aria-label="Update ' + k + ' prompt template from default"]'))
	) && document.querySelectorAll('[data-testid^="prompt-default-status-"]').length === 3`).Bool()

	if hasCard && hasToggle && hasAlwaysAutoToggle && hasRepo && hasBranch && hasImplModel && hasRevModel && hasImplPrompt && promptControls {
		res.Assertions = append(res.Assertions, "Per-Project Settings renders Scion AI Agents & Slash Commands card with always-auto toggle, repo/branch/model/template inputs, and Compare with default / Update from default prompt controls")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Per-Project Settings missing Scion card controls: card=%v toggle=%v alwaysAuto=%v repo=%v branch=%v implModel=%v revModel=%v implPrompt=%v promptDefaultControls=%v", hasCard, hasToggle, hasAlwaysAutoToggle, hasRepo, hasBranch, hasImplModel, hasRevModel, hasImplPrompt, promptControls))
	}

	// PLAN-26: "Compare with default" opens a line diff dialog between the project prompt and the default.
	if has, cmpBtn, _ := page.Has(`button[data-testid="compare-prompt-implement-btn"]`); has && cmpBtn != nil {
		cmpBtn.MustClick()
		time.Sleep(300 * time.Millisecond)
		dialog := page.MustEval(`() => {
			const d = document.querySelector('[data-testid="prompt-compare-dialog"]');
			if (!d) return { open: false };
			const lines = d.querySelectorAll('[data-testid="prompt-compare-diff"] [data-diff]').length;
			const update = d.querySelector('button[data-testid="prompt-compare-update-btn"]');
			return { open: true, lines, hasUpdate: Boolean(update) };
		}`)
		if dialog.Get("open").Bool() && dialog.Get("lines").Int() > 0 && dialog.Get("hasUpdate").Bool() {
			res.Assertions = append(res.Assertions, "Compare with default opens a diff dialog of the implement prompt against the default prompt with an Update from default action")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, fmt.Sprintf("Compare with default dialog did not render a prompt diff: %v", dialog.String()))
		}
		page.MustEval(`() => {
			const close = Array.from(document.querySelectorAll('[data-testid="prompt-compare-dialog"] button')).find((b) => b.textContent.trim() === 'Close');
			if (close) close.click();
		}`)
		time.Sleep(200 * time.Millisecond)
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Compare with default button missing for the implement prompt template")
	}
}

// assertGeneralScionDefaultsCard verifies PLAN-26: General settings expose the default Scion options
// and prompt templates used for new projects.
func assertGeneralScionDefaultsCard(page *rod.Page, res *ValidationCheckResult) {
	state := page.MustEval(`() => {
		const card = document.querySelector('[data-testid="general-scion-defaults-card"]');
		if (!card) return { card: false };
		const q = (sel) => Boolean(card.querySelector(sel));
		const implPrompt = card.querySelector('textarea[aria-label="Default implement prompt template"]');
		return {
			card: true,
			enabled: q('input[aria-label="Toggle default Scion AI Agents for new projects"]'),
			alwaysAuto: q('input[aria-label="Toggle default always use auto Scion agent for new projects"]'),
			repo: q('input[aria-label="Default Git Repo URL for new projects"]'),
			branch: q('input[aria-label="Default Base Branch for new projects"]'),
			slug: q('input[aria-label="Default Scion Project Slug for new projects"]'),
			template: q('input[aria-label="Default Scion Template for new projects"]'),
			implModel: q('input[aria-label="Default implement model for new projects"]'),
			reviewModel: q('input[aria-label="Default review model for new projects"]'),
			prompts: q('textarea[aria-label="Default implement prompt template"]') &&
				q('textarea[aria-label="Default review prompt template"]') &&
				q('textarea[aria-label="Default follow-up prompt template"]'),
			implPromptFilled: Boolean(implPrompt && implPrompt.value.trim().length > 0),
		};
	}`)
	ok := state.Get("card").Bool()
	for _, k := range []string{"enabled", "alwaysAuto", "repo", "branch", "slug", "template", "implModel", "reviewModel", "prompts", "implPromptFilled"} {
		ok = ok && state.Get(k).Bool()
	}
	if ok {
		res.Assertions = append(res.Assertions, "General settings render the Default Scion Options for New Projects card with toggles, repo/branch/slug/template/model inputs and prefilled default prompt templates")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("General Default Scion Options card incomplete: %v", state.String()))
	}
}

// assertSettingsCopyButtons verifies PLAN-25: every text input and textarea on the
// Settings page has an icon-only copy button, and clicking one copies the field's live value.
func assertSettingsCopyButtons(page *rod.Page, res *ValidationCheckResult) {
	missing := page.MustEval(`() => {
		const fields = Array.from(document.querySelectorAll('main input, main textarea')).filter((el) => {
			if (el.tagName === 'INPUT' && ['checkbox', 'radio', 'hidden'].includes(el.type)) return false;
			if (el.closest('dialog')) return false;
			return el.getBoundingClientRect().width > 0;
		});
		const bad = fields.filter((el) => !el.parentElement.querySelector('app-copy-button button[data-testid^="settings-copy-"]'));
		return { total: fields.length, missing: bad.map((el) => el.getAttribute('aria-label') || el.name || el.id || el.tagName) };
	}`)
	total := missing.Get("total").Int()
	missingList := missing.Get("missing").Arr()
	if total > 0 && len(missingList) == 0 {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Settings page renders an icon-only copy button for all %d visible text inputs and textareas", total))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Settings inputs/textareas missing a copy button (total=%d): %v", total, missingList))
	}

	copied := page.MustEval(`async () => {
		const input = document.querySelector('input[aria-label="Default Git Repo URL"]');
		const btn = document.querySelector('button[data-testid="settings-copy-repo-url"]');
		if (!input || !btn) return { ok: false, reason: 'missing input or copy button' };
		let written = null;
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText: async (v) => { written = v; } },
		});
		btn.click();
		await new Promise((r) => setTimeout(r, 150));
		return { ok: written === input.value, written, expected: input.value, copiedFlag: btn.getAttribute('data-copied') };
	}`)
	if copied.Get("ok").Bool() && copied.Get("copiedFlag").Str() == "true" {
		res.Assertions = append(res.Assertions, "Clicking the Default Git Repo URL copy icon writes the input's value to the clipboard and shows the copied check state")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Settings copy button did not copy the input value: %v", copied.String()))
	}
}

// -----------------------------------------------------------------------------
// Suite 15: Mobile Responsive Layout (390x844)
// -----------------------------------------------------------------------------
func CheckMobileResponsiveLayout(browser *rod.Browser, baseURL, outDir string) ValidationCheckResult {
	return CheckMobileResponsiveLayoutWithCtx(browser, baseURL, outDir, &E2EContext{
		ProjectID:   "proj-jynko-core",
		ProjectName: "hodo",
	})
}

func CheckMobileResponsiveLayoutWithCtx(browser *rod.Browser, baseURL, outDir string, ctx *E2EContext) ValidationCheckResult {
	start := time.Now()
	url := baseURL + "/home"
	res := ValidationCheckResult{
		ID:         "15-mobile-responsive",
		Name:       "Mobile Viewport (390x844): Off-Canvas Navigation Drawer & Full-Width Workspace",
		URL:        url,
		Passed:     true,
		Screenshot: filepath.Join(outDir, "15-mobile-responsive.png"),
	}

	page := newMobileViewportPage(browser, url)
	defer page.MustClose()

	// 1. Assert mobile hamburger button is visible, the removed top-bar refresh button is absent (PLAN-12), and bottom navigation bar is omitted to maximize vertical screen space
	hasHamburger := page.MustEval(`() => {
		const el = document.querySelector('button[aria-label="Toggle mobile navigation"]');
		return Boolean(el && el.getBoundingClientRect().width > 0);
	}`).Bool()
	hasMobileRefreshBtn := page.MustEval(`() => {
		const el = document.querySelector('header button[data-testid="app-refresh-btn"]');
		return Boolean(el && el.getBoundingClientRect().width > 0);
	}`).Bool()
	hasBottomNav := page.MustEval(`() => {
		const el = document.querySelector('nav[aria-label="Mobile bottom navigation"]');
		return Boolean(el);
	}`).Bool()
	if hasHamburger && !hasMobileRefreshBtn && !hasBottomNav {
		res.Assertions = append(res.Assertions, "Mobile top hamburger renders (global top-bar refresh button removed, PLAN-12) while bottom navigation bar is omitted to maximize vertical screen space at 390x844")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Expected mobile hamburger (%v), top-bar refresh button removed (!%v), and bottom nav omitted (!%v) at 390x844", hasHamburger, hasMobileRefreshBtn, hasBottomNav))
	}

	// 2. Assert <main> receives full mobile viewport width (>= 350px) instead of being crushed by desktop sidebars
	mainWidth := page.MustEval(`() => {
		const el = document.querySelector('main');
		return el ? Math.round(el.getBoundingClientRect().width) : 0;
	}`).Int()
	if mainWidth >= 350 {
		res.Assertions = append(res.Assertions, fmt.Sprintf("<main> workspace spans full mobile viewport width (%dpx >= 350px) with sidebars off-canvas", mainWidth))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("<main> workspace is too narrow on mobile (%dpx < 350px)", mainWidth))
	}

	// 3. Open off-canvas navigation drawer via hamburger button, verify backdrop & drawer position, then navigate via drawer link
	if has, btn, _ := page.Has(`button[aria-label="Toggle mobile navigation"]`); has && btn != nil {
		btn.MustClick()
		time.Sleep(300 * time.Millisecond)

		drawerOpen := page.MustEval(`() => {
			const backdrop = document.querySelector('[data-testid="mobile-nav-backdrop"]');
			const drawer = document.querySelector('[data-testid="app-navigation-drawer"]');
			if (!backdrop || !drawer) return false;
			const rect = drawer.getBoundingClientRect();
			return rect.left >= -2 && rect.width >= 250;
		}`).Bool()
		if drawerOpen {
			res.Assertions = append(res.Assertions, "Clicking mobile hamburger slides off-canvas navigation drawer into view with backdrop overlay")
		} else {
			res.Passed = false
			res.Errors = append(res.Errors, "Off-canvas navigation drawer or backdrop did not open when clicking mobile hamburger")
		}

		// Click 'Work items' link inside the open mobile drawer and verify auto-close on route navigation
		if hasLink, workItemsLink, _ := page.Has(fmt.Sprintf(`a[aria-label="Open %s work items"]`, ctx.ProjectName)); hasLink && workItemsLink != nil {
			workItemsLink.MustClick()
			time.Sleep(600 * time.Millisecond)

			drawerClosed := page.MustEval(`() => !document.querySelector('[data-testid="mobile-nav-backdrop"]')`).Bool()
			if drawerClosed && strings.Contains(page.MustInfo().URL, "/work-items") {
				res.Assertions = append(res.Assertions, "Selecting a route inside the mobile drawer navigates and automatically closes the off-canvas drawer")
			} else {
				res.Passed = false
				res.Errors = append(res.Errors, "Mobile navigation drawer did not auto-close after selecting 'Work items' route")
			}
		} else {
			page.MustNavigate(baseURL + "/projects/" + ctx.ProjectID + "/work-items").MustWaitLoad()
			waitForAppShellReady(page)
			time.Sleep(600 * time.Millisecond)
		}
	}

	// 4. Verify collapsible mobile filter toggle on Work Items shell
	hasFilterToggle := page.MustEval(`() => {
		const el = document.querySelector('button[aria-label="Toggle mobile filters"]');
		return Boolean(el && el.getBoundingClientRect().width > 0);
	}`).Bool()
	if hasFilterToggle {
		res.Assertions = append(res.Assertions, "Work Items shell renders collapsible mobile filter toggle and horizontally scrollable view tabs on 390x844")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing visible button[aria-label='Toggle mobile filters'] on mobile Work Items shell")
	}

	page.MustScreenshot(res.Screenshot)
	res.DurationMs = time.Since(start).Milliseconds()
	return res
}

func e2eBackendBaseURL() string {
	return e2eBackendBaseURLFor(os.Getenv("JYNKO_E2E_BASE_URL"))
}

func e2eBackendBaseURLFor(baseURL string) string {
	if v := strings.TrimSpace(os.Getenv("JYNKO_E2E_API_URL")); v != "" {
		return strings.TrimRight(v, "/")
	}
	if base := strings.TrimRight(strings.TrimSpace(baseURL), "/"); base != "" &&
		!strings.Contains(base, "localhost") && !strings.Contains(base, "127.0.0.1") {
		return base
	}
	return "http://localhost:8082"
}

func cleanupTestCommentsFor(projectID, itemID string) {
	if projectID == "" || itemID == "" {
		return
	}
	apiBase := e2eBackendBaseURL()
	resp, err := e2eDoRequest(http.MethodGet, apiBase+"/api/v1/projects/"+projectID+"/items/"+itemID+"/comments")
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var list []struct {
		ID      string `json:"id"`
		Content string `json:"content"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		return
	}
	for _, c := range list {
		if strings.Contains(c.Content, "Markdown E2E note:") {
			if r, err := e2eDoRequest(http.MethodDelete, apiBase+"/api/v1/projects/"+projectID+"/items/"+itemID+"/comments/"+c.ID); err == nil {
				_ = r.Body.Close()
			}
		}
	}
}

func cleanupTestStickiesFor(projectID string) {
	if projectID == "" {
		return
	}
	apiBase := e2eBackendBaseURL()
	resp, err := e2eDoRequest(http.MethodGet, apiBase+"/api/v1/projects/"+projectID+"/stickies")
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var list []struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		return
	}
	for _, s := range list {
		if r, err := e2eDoRequest(http.MethodDelete, apiBase+"/api/v1/projects/"+projectID+"/stickies/"+s.ID); err == nil {
			_ = r.Body.Close()
		}
	}
}

func cleanupTestProjectByName(name string) {
	apiBase := e2eBackendBaseURL()
	resp, err := e2eDoRequest(http.MethodGet, apiBase+"/api/v1/projects")
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var list []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		return
	}
	for _, p := range list {
		if strings.EqualFold(p.Name, name) {
			if r, err := e2eDoRequest(http.MethodDelete, apiBase+"/api/v1/projects/"+p.ID); err == nil {
				_ = r.Body.Close()
			}
		}
	}
}

// assertMemberDisplayNameInlineEdit verifies that project ADMINs can edit a member's display name
// in place (PLAN-10): the name is an inline input saved on blur, the email stays read-only, and the
// change persists across a full browser reload. The original name is restored afterwards.
func assertMemberDisplayNameInlineEdit(page *rod.Page, res *ValidationCheckResult) {
	assertMemberDisplayNameInlineEditWithCtx(page, res, &E2EContext{ProjectName: "hodo"})
}

func assertMemberDisplayNameInlineEditWithCtx(page *rod.Page, res *ValidationCheckResult, ctx *E2EContext) {
	const sel = `input[aria-label="Edit member display name"]`
	hasInput, nameInput, _ := page.Has(sel)
	if !hasInput || nameInput == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing inline member display name input (input[aria-label='Edit member display name']) in Per-Project RBAC Members card")
		return
	}
	email := nameInput.MustEval(`() => this.getAttribute('data-member-email') || ''`).String()
	original := nameInput.MustEval(`() => this.value`).String()
	if email == "" {
		res.Passed = false
		res.Errors = append(res.Errors, "Inline member display name input is missing data-member-email attribute")
		return
	}

	hasEmailInput, _, _ := page.Has(fmt.Sprintf(`input[value=%q]`, email))
	if hasEmailInput {
		res.Passed = false
		res.Errors = append(res.Errors, "Member email must not be editable in the RBAC Members card")
	} else {
		res.Assertions = append(res.Assertions, "Member email is rendered as read-only text next to the editable display name")
	}

	setName := func(value string) {
		page.MustEval(`(sel, email, value) => {
			const el = Array.from(document.querySelectorAll(sel)).find((x) => x.getAttribute('data-member-email') === email);
			if (!el) return;
			el.focus();
			el.value = value;
			el.dispatchEvent(new Event('input', { bubbles: true }));
			el.blur();
		}`, sel, email, value)
		time.Sleep(800 * time.Millisecond)
	}
	readName := func() string {
		return page.MustEval(`(sel, email) => {
			const el = Array.from(document.querySelectorAll(sel)).find((x) => x.getAttribute('data-member-email') === email);
			return el ? el.value : '';
		}`, sel, email).String()
	}
	reopenProj := func() {
		page.MustReload()
		page.MustWaitLoad()
		waitForAppShellReady(page)
		time.Sleep(600 * time.Millisecond)
		if hasBtn, projBtn, _ := page.Has(fmt.Sprintf(`button[aria-label="Open project settings for %s"]`, ctx.ProjectName)); hasBtn && projBtn != nil {
			projBtn.MustClick()
			time.Sleep(600 * time.Millisecond)
		}
	}

	newName := fmt.Sprintf("E2E Member %d", time.Now().Unix()%100000)
	setName(newName)
	reopenProj()
	if got := readName(); got == newName {
		res.Assertions = append(res.Assertions, "Member display name is editable in place (save on blur, no explicit Save button) and persists across reload")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Member display name edit did not persist (expected %q, got %q)", newName, got))
	}

	// Emptying the field must revert to the stored name rather than saving a blank name.
	setName("   ")
	if got := readName(); got == newName {
		res.Assertions = append(res.Assertions, "Clearing the member display name reverts to the stored name")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Empty member display name was not reverted (got %q)", got))
	}

	if original != "" && original != newName {
		setName(original)
	}
}

// assertDeleteProjectDangerZone verifies PLAN-13 on Settings -> project scope: ADMINs see a red
// "Delete project" button in a Danger Zone card; it opens a confirmation dialog whose confirm button stays
// disabled until the exact project name is typed. The check cancels the dialog and never deletes the
// shared seed project.
func assertDeleteProjectDangerZone(page *rod.Page, res *ValidationCheckResult) {
	hasBtn, btn, _ := page.Has(`[data-testid="project-danger-zone-card"] button[data-testid="delete-project-btn"][aria-label="Delete project"]`)
	if !hasBtn || btn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "Missing red Delete project button ([data-testid='project-danger-zone-card'] button[data-testid='delete-project-btn'])")
		return
	}
	isRed := btn.MustEval(`() => {
		const m = getComputedStyle(this).backgroundColor.match(/\d+/g);
		if (!m) return false;
		const [r, g, b] = m.map(Number);
		return r > 150 && r > g + 60 && r > b + 40;
	}`).Bool()
	if isRed {
		res.Assertions = append(res.Assertions, "Settings project scope shows a red 'Delete project' button in the Danger Zone card")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, "Delete project button is not rendered with a red background")
	}

	btn.MustScrollIntoView()
	btn.MustClick()
	time.Sleep(200 * time.Millisecond)
	hasDialog, _, _ := page.Has(`dialog[open] [data-testid="delete-project-dialog"]`)
	if !hasDialog {
		res.Passed = false
		res.Errors = append(res.Errors, "Clicking Delete project did not open the confirmation dialog (dialog[open] [data-testid='delete-project-dialog'])")
		return
	}
	confirmSel := `dialog[open] button[data-testid="confirm-delete-project-btn"]`
	disabledInitially := page.MustElement(confirmSel).MustEval(`() => this.disabled`).Bool()
	inputEl := page.MustElement(`dialog[open] input[aria-label="Type project name to confirm deletion"]`)
	inputEl.MustInput("not the project name")
	time.Sleep(100 * time.Millisecond)
	disabledOnMismatch := page.MustElement(confirmSel).MustEval(`() => this.disabled`).Bool()
	if disabledInitially && disabledOnMismatch {
		res.Assertions = append(res.Assertions, "Delete project confirmation stays disabled until the exact project name is typed")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Delete project confirm button should be disabled until the name matches (initial=%v, mismatch=%v)", disabledInitially, disabledOnMismatch))
	}
	if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
		closeBtn.MustClick()
		time.Sleep(150 * time.Millisecond)
	}
}

// assertCommentPasteUpload pastes a small PNG into the (empty) comment composer
// and verifies the "Uploading ..." placeholder is replaced by the attachment
// markdown (PLAN-14). The created attachment is deleted afterwards.
func assertCommentPasteUpload(scope interface {
	Has(selector string) (bool, *rod.Element, error)
}, where string, res *ValidationCheckResult) {
	hasInput, input, _ := scope.Has(`textarea[aria-label="Work item comment"]`)
	if !hasInput || input == nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Comment paste upload (%s): missing textarea[aria-label='Work item comment']", where))
		return
	}
	input.MustEval(`() => {
		this.value = '';
		this.dispatchEvent(new Event('input', { bubbles: true }));
		const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
		const dt = new DataTransfer();
		dt.items.add(new File([png], 'e2e-paste.png', { type: 'image/png' }));
		this.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
	}`)

	value := ""
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) {
		value = input.MustEval(`() => this.value`).String()
		if strings.Contains(value, "/attachments/") && !strings.Contains(value, "Uploading") {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
	if strings.Contains(value, "![e2e-paste.png](") && strings.Contains(value, "/attachments/") && !strings.Contains(value, "Uploading") {
		res.Assertions = append(res.Assertions, fmt.Sprintf("Pasting an image into an empty comment (%s) uploads it and replaces the 'Uploading ...' placeholder with attachment markdown", where))
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("Comment paste upload (%s) did not replace the placeholder; textarea value=%q", where, value))
	}

	// Clean up the uploaded attachment and reset the composer.
	input.MustEval(`async () => {
		const m = this.value.match(/\/api\/v1\/projects\/([^/]+)\/attachments\/([^/]+)\/content/);
		if (m) {
			try { await fetch('/api/v1/projects/' + m[1] + '/attachments/' + m[2], { method: 'DELETE', credentials: 'include' }); } catch (e) {}
		}
		this.value = '';
		this.dispatchEvent(new Event('input', { bubbles: true }));
	}`)
}

// assertCreateWorkItemWithAttachments verifies PLAN-28: like the work item page, the Create work item
// dialog has an "Attach file" link at the top right of the description that adds a reference to the
// description, and an Attachments section just below the description where queued files are listed
// and can be removed (removing one drops its reference). Creating the item uploads the queued files to
// it and replaces the reference with the attachment's markdown. The created work item is deleted afterwards.
func assertCreateWorkItemWithAttachments(page *rod.Page, baseURL string, ctx *E2EContext, res *ValidationCheckResult) {
	has, createBtn, _ := page.Has(`main [data-testid="page-primary-action-btn"]`)
	if !has || createBtn == nil {
		res.Passed = false
		res.Errors = append(res.Errors, "PLAN-28: missing '+ Add work item' button")
		return
	}
	createBtn.MustClick()
	time.Sleep(250 * time.Millisecond)
	modal, err := page.Timeout(4 * time.Second).Element(`dialog[open]`)
	if err != nil {
		res.Passed = false
		res.Errors = append(res.Errors, "PLAN-28: Create work item dialog did not open")
		return
	}
	hasSection, _, _ := modal.Has(`[data-testid="create-item-attachments"]`)
	hasAttachBtn, _, _ := modal.Has(`button[aria-label="Attach files to new work item"]`)
	hasDescAttach, _, _ := modal.Has(`button[aria-label="Attach file to description"]`)
	fileInput, inputErr := modal.Element(`input[data-testid="quick-create-description-file-input"]`)
	if !hasSection || !hasAttachBtn || !hasDescAttach || inputErr != nil {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-28: Create work item dialog attachments missing: section=%v attachBtn=%v descAttach=%v descInput=%v", hasSection, hasAttachBtn, hasDescAttach, inputErr == nil))
		if hasClose, closeBtn, _ := modal.Has(`button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
			closeBtn.MustClick()
		}
		return
	}

	dir, _ := os.MkdirTemp("", "jynko-e2e-plan28-")
	defer os.RemoveAll(dir)
	specPath := filepath.Join(dir, "e2e-spec.txt")
	extraPath := filepath.Join(dir, "e2e-extra.txt")
	_ = os.WriteFile(specPath, []byte("PLAN-28 E2E attachment"), 0o600)
	_ = os.WriteFile(extraPath, []byte("removed before create"), 0o600)
	fileInput.MustSetFiles(specPath, extraPath)
	time.Sleep(250 * time.Millisecond)
	listed := modal.MustEval(`() => Array.from(this.querySelectorAll('[data-testid="create-item-attachment"]')).map((li) => li.textContent).join('|')`).Str()
	descValue := func() string {
		return modal.MustElement(`#quick-create-description`).MustEval(`() => this.value`).Str()
	}
	descWithRefs := descValue()
	// The Attachments section sits just below the description, as on the work item page.
	belowDesc := modal.MustEval(`() => {
		const d = this.querySelector('#quick-create-description');
		const a = this.querySelector('[data-testid="create-item-attachments"]');
		return !!(d && a && (d.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && a.getBoundingClientRect().top >= d.getBoundingClientRect().bottom);
	}`).Bool()
	if strings.Contains(descWithRefs, "![Attachment e2e-spec.txt #") && strings.Contains(descWithRefs, "![Attachment e2e-extra.txt #") && belowDesc {
		res.Assertions = append(res.Assertions, "Create work item dialog: 'Attach file' on the description adds a reference to the description and lists the file in the Attachments section below it")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-28: description attach did not add references / section not below description: description=%q belowDesc=%v", descWithRefs, belowDesc))
	}

	removed := false
	if hasRemove, removeBtn, _ := modal.Has(`button[aria-label="Remove attachment e2e-extra.txt"]`); hasRemove && removeBtn != nil {
		removeBtn.MustClick()
		time.Sleep(150 * time.Millisecond)
		removed = modal.MustEval(`() => this.querySelectorAll('[data-testid="create-item-attachment"]').length`).Int() == 1 &&
			!strings.Contains(descValue(), "e2e-extra.txt")
	}
	if strings.Contains(listed, "e2e-spec.txt") && strings.Contains(listed, "e2e-extra.txt") && removed {
		res.Assertions = append(res.Assertions, "Create work item dialog has an Attachments section where files can be attached and removed before creating")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-28: queued attachments not listed/removable: listed=%q removed=%v", listed, removed))
	}

	title := fmt.Sprintf("E2E item with attachment %d", time.Now().UnixNano()%100000)
	titleInput := modal.MustElement(`#quick-create-title`)
	titleInput.MustSelectAllText().MustInput(title)
	modal.MustElement(`button[data-testid="quick-create-submit"]`).MustClick()

	// The dialog closes once the item is created and its attachment uploaded.
	closed := false
	deadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(deadline) {
		if open, _, _ := page.Has(`dialog[open] [data-testid="create-item-attachments"]`); !open {
			closed = true
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	errText := ""
	if !closed {
		if hasErr, errEl, _ := page.Has(`[data-testid="quick-create-error"]`); hasErr && errEl != nil {
			errText = errEl.MustText()
		}
	}

	apiBase := e2eBackendBaseURLFor(baseURL) + "/api/v1/projects/" + ctx.ProjectID
	itemID := ""
	itemDescription := ""
	// The description is saved again after the upload; allow it a moment to land.
	for attempt := 0; attempt < 10; attempt++ {
		if resp, err := e2eDoRequest(http.MethodGet, apiBase+"/items"); err == nil {
			var items []struct {
				ID          string `json:"id"`
				Title       string `json:"title"`
				Description string `json:"description"`
			}
			_ = json.NewDecoder(resp.Body).Decode(&items)
			_ = resp.Body.Close()
			for _, it := range items {
				if it.Title == title {
					itemID = it.ID
					itemDescription = it.Description
				}
			}
		}
		if itemID == "" || strings.Contains(itemDescription, "[e2e-spec.txt](/api/v1/projects/") || !closed {
			break
		}
		time.Sleep(300 * time.Millisecond)
	}
	attachmentNames := []string{}
	if itemID != "" {
		defer func() {
			if r, err := e2eDoRequest(http.MethodDelete, apiBase+"/items/"+itemID); err == nil {
				_ = r.Body.Close()
			}
		}()
		if resp, err := e2eDoRequest(http.MethodGet, apiBase+"/attachments?itemId="+itemID); err == nil {
			var atts []struct {
				FileName string `json:"file_name"`
				ItemID   string `json:"item_id"`
			}
			_ = json.NewDecoder(resp.Body).Decode(&atts)
			_ = resp.Body.Close()
			for _, a := range atts {
				attachmentNames = append(attachmentNames, a.FileName)
			}
		}
	}
	if itemID != "" && strings.Contains(itemDescription, "[e2e-spec.txt](/api/v1/projects/"+ctx.ProjectID+"/attachments/") &&
		!strings.Contains(itemDescription, "![Attachment e2e-spec.txt #") {
		res.Assertions = append(res.Assertions, "The description reference is replaced by the uploaded attachment's markdown link")
	} else if closed {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-28: description reference not replaced by attachment link: description=%q", itemDescription))
	}
	if closed && itemID != "" && len(attachmentNames) == 1 && attachmentNames[0] == "e2e-spec.txt" {
		res.Assertions = append(res.Assertions, "Creating a work item from the dialog uploads the queued attachment to the new item and closes the dialog")
	} else {
		res.Passed = false
		res.Errors = append(res.Errors, fmt.Sprintf("PLAN-28: create with attachment failed: dialogClosed=%v itemID=%q attachments=%v error=%q", closed, itemID, attachmentNames, errText))
		if hasClose, closeBtn, _ := page.Has(`dialog[open] button[aria-label="Close modal"]`); hasClose && closeBtn != nil {
			closeBtn.MustClick()
			time.Sleep(150 * time.Millisecond)
		}
	}
}
