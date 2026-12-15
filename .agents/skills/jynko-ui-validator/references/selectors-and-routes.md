# Jynko Routes, DOM Selectors, and UI Invariants Reference

Use this reference when writing or extending `github.com/go-rod/rod` checks in `backend/cmd/ui-validator/main.go`.

---

## 1. Application Routes (`frontend/src/app/app.routes.ts`)

| Route | Component | Section | Purpose & Key Assertions |
| :--- | :--- | :--- | :--- |
| `/home` | `HomeComponent` | `Work` | Cross-project overview of **all user projects** (`hodo`, `cloud-infra`), aggregate metrics (`Active Projects`, `Total Work Items`), project progress cards, and `My Assigned Work Across All Projects`. Must **not** contain a `+ New work item` button. |
| `/my-work` | `MyWorkComponent` | `Work` | Cross-project list of work items assigned to the current user (`HODO-1..4`, `CLD-1..3`). Supports toggling between `Group by Project` and `Group by Status`, plus styled `<app-dropdown>` filters for Status, Priority, and Project. |
| `/projects/:projectId` (and bare `/projects` redirect) | `ProjectsComponent` | `Work` | Active project (`hodo` / `proj-jynko-core`, `cloud-infra` / `proj-cloud-infra`) overview, stats, and project members table. Must **not** contain a `+ New Project` button in the page header (project creation lives in the left sidebar `+` button). |
| `/projects/:projectId/work-items` (and bare `/work-items` redirect) | `WorkItemsShellComponent` | `Work` | Work items shell with 5 view tabs (`List`, `Board`, `Calendar`, `Timeline`, `Spreadsheet`), search input, styled Status & Priority `<app-dropdown>` filters, and `+ New Work Item` button. |
| `/projects/:projectId/work-items/:itemId` | `WorkItemDetailPageComponent` | `Work` | Full-page single-column Work Item detail view with editable Title, Markdown Description, Status, Priority, Assignee, Module, Epic, Cycle, Start Date, Due Date, Estimate, Sub-Work Items checklist, and Discussion Comments. |
| `/projects/:projectId/cycles` (and bare `/cycles` redirect) | `CyclesComponent` | `Work` | Sprint cycles with progress bars and status badges. |
| `/projects/:projectId/epics` (and bare `/epics` redirect) | `EpicsComponent` | `Work` | High-level Epics tracker with completion progress bars. |
| `/projects/:projectId/modules` (and bare `/modules` redirect) | `ModulesComponent` | `Work` | Feature/system Modules grid. |
| `/stickies` | `StickiesComponent` | `Work` | Quick colorful sticky notes grid (`BANANA`, `FLAMINGO`, `MINT`, `LAGOON`, `LAVENDER`, `PEACH`) with color picker and instant filtering. |
| `/wiki` | `PageDetailComponent` | `Wiki` | Dedicated Wiki workspace. Left secondary panel shows `+ New page`, `Home`, `Collections -> General / <project> -> Pages tree`, `Shared`, `Private`, `Archives`. Right main pane shows only the Page View & Editor (`Welcome to Company's Wiki`, formatting toolbar). |
| `/settings` | `SettingsComponent` | `Settings` | Dedicated Settings section with **General App Settings** (Appearance & Defaults, Notifications, IAP Identity) and **Per-Project Settings** (`hodo`, `cloud-infra`, etc. — Metadata, Work Item & Cycle Defaults, Wiki Collection Policy, Per-Project RBAC Members). |
| `/profile` | `ProfileComponent` | `Work` | User Profile page with Photo/Avatar uploader & URL/color picker, editable Display Name, and read-only Google Cloud IAP Email (`input[aria-label="Profile email"][readonly]`). |
| `/signed-out` | `SignedOutComponent` | Standalone | Dedicated signed-out & account-chooser screen (`[data-testid="signed-out-card"]`), hiding the 3-column workspace shell while signed out and exposing IAP re-login / Google account chooser links (`!devMode`) or local `X-Dev-User-*` persona switchers (`devMode`). |

---

## 2. Stable DOM Selectors & `aria-label` Hooks

### App Shell & Navigation (`frontend/src/app/app.component.ts`)
- **Top Header Brand & Global Actions**:
  - Brand title text: `Jynko` (must **not** contain a dropdown caret `⌄` or workspace switcher).
  - Non-production environment badge (`ENV=dev` or `ENV=stg`, omitted in `ENV=prd`): `header [data-testid="env-badge"]` (`DEV` or `STG`, with browser tab `document.title` prefixed as `[DEV] Jynko` or `[STG] Jynko`).
  - Global search input: `header input[type="search"]`.
  - **Removed (PLAN-12)**: the global top-bar refresh button `header button[data-testid="app-refresh-btn"]` no longer exists; E2E asserts it is absent. App reload stays available via the user menu (`Refresh Jynko app`), pull-to-refresh and the PWA update toast.
  - Per-page refresh button (PLAN-12, icon-only, left of the `+ Add ...` primary action on Overview, Work items, Cycles, Epics, Modules): `main [data-testid="project-top-bar"] button[data-testid="page-refresh-btn"]` (`aria-label` = `Refresh project overview` / `Refresh work items` / `Refresh cycles` / `Refresh epics` / `Refresh modules`). Clicking it re-fetches only the current page's items from the server.
  - Pull / click-and-drag-down refresh indicator pill: `[data-testid="pull-to-refresh-indicator"]` (`data-pull-ready="true"` once threshold is reached).
  - Mobile hamburger button (`< 768px`): `button[aria-label="Toggle mobile navigation"]`.
- **Mobile Navigation (`< 768px`)**:
  - Off-canvas navigation drawer container: `[data-testid="app-navigation-drawer"]`
  - Off-canvas backdrop overlay: `[data-testid="mobile-nav-backdrop"]`
  - Work Items mobile filter toggle: `button[aria-label="Toggle mobile filters"]`
  - Wiki mobile collections drawer trigger: `button[aria-label="Browse wiki collections"]`
  - Settings mobile scope switcher: `[data-testid="mobile-settings-scope-switcher"]`
- **Left Icon Rail (`68px`)**:
  - `Work` section button: `aside button` with text `Work`.
  - `Wiki` section button: `aside button` with text `Wiki`.
  - `Settings` button: `aside button` with text `Settings`.
- **Work Secondary Panel (`w-64`)**:
  - Collapse secondary panel button: `button[aria-label="Collapse secondary panel"]`
  - Expand secondary panel button (shown when collapsed): `button[aria-label="Expand secondary panel"]`
  - Top-left project breadcrumb (Work Items, Cycles, Epics, Modules):
    ```css
    main nav[aria-label="Breadcrumbs"] a[data-testid="page-project-link"]
    ```
  - New work item button: `[data-testid="open-create-work-item-btn"]` (`button` containing `New work item`).
  - Create work item modal (opened when clicking `[data-testid="open-create-work-item-btn"]` or `+ Add work item`):
    - Modal title: `Create work item`
    - Inputs: `input#quick-create-title`, `textarea#quick-create-description`, `input#quick-create-estimate` (defaults to `1`), `input#quick-create-start-date`, `input#quick-create-due-date`
    - Dropdowns: `button[aria-label="New work item status"]`, `button[aria-label="New work item priority"]`, `button[aria-label="New work item cycle"]` (`No cycle` + project cycles)
  - Navigation links: `a[href="/home"]`, `a[href="/my-work"]`, `a[href="/stickies"]`.
  - Create new project `+` icon button at root of `Projects`:
    ```css
    button[aria-label="Create new project"]
    ```
  - Create New Project modal (opened when clicking `button[aria-label="Create new project"]`):
    - Modal title: `Create New Project`
    - Inputs: `input[aria-label="New project name"]`, `input[aria-label="New project key prefix"]`, `textarea[aria-label="New project description"]`
    - Submit button: `button[aria-label="Submit create project"]`
  - Project `Overview`, `Work items`, and `Pages` links in left `Projects` tree:
    ```css
    a[aria-label="Open <projectName> overview"]
    a[aria-label="Open <projectName> work items"]
    a[aria-label="Open <projectName> pages in Wiki"]
    ```
  - Wiki Collection row in left `Wiki` panel:
    ```css
    button[aria-label="Collection <collectionName>"]
    ```
  - Stickies controls (`/stickies`):
    - Random sticky button: `button[aria-label="Surprise me random sticky"]`
    - New sticky composer toggle: `button[aria-label="Create new sticky"]`
    - Filter by text input: `input[aria-label="Filter stickies by text"]`
  - Settings controls (`/settings`):
    - Left rail Settings button: `a[aria-label="Open Settings"]`
    - Secondary panel General Settings button: `button[aria-label="Open General App Settings"]`
    - Secondary panel Per-Project Settings buttons: `button[aria-label="Open project settings for <projectName>"]`
    - Scope switcher tabs: `button[aria-label="General App Settings tab"]`, `button[aria-label="Per-Project Settings tab"]`
    - Progressive Web App (PWA) card: `[data-testid="pwa-settings-card"]`, `button[aria-label="Install Jynko PWA from settings"]`, `button[aria-label="Check for PWA updates"]`, `button[aria-label="Clear PWA cache"]`, `input[aria-label="Toggle PWA auto update"]`, `input[aria-label="Toggle PWA install menu shortcut"]`, `input[aria-label="Toggle PWA offline indicator"]`
    - Project Appearance / background colour picker (PLAN-4, Per-Project Settings): `[data-testid="project-appearance-card"] [role="radiogroup"][aria-label="Project background color"]`, options `button[role="radio"][aria-label="Set project background color <Label>"]` (e.g. `Default (Slate)`, `Sky`, `Rose`) with `aria-checked` and `data-color-key` (`DEFAULT`, `SKY`, `ROSE`, ...).
    - Per-Project RBAC Members inline display name edit (PLAN-10, ADMIN only, saves on blur/Enter, email stays read-only): `input[aria-label="Edit member display name"][data-member-email="<email>"]`
    - Danger Zone delete project (PLAN-13, ADMIN only, red button): card `[data-testid="project-danger-zone-card"]`, button `button[data-testid="delete-project-btn"][aria-label="Delete project"]`, confirmation dialog `dialog[open] [data-testid="delete-project-dialog"]` with `input[aria-label="Type project name to confirm deletion"]` and `button[data-testid="confirm-delete-project-btn"]` (disabled until the exact project name is typed). E2E never confirms the deletion of the seed project.
    - Scion AI Agents & Slash Commands card (Per-Project Settings): `[data-testid="scion-settings-card"]`, `input[aria-label="Toggle Scion AI Agents"]`, `input[aria-label="Default Git Repo URL"]`, `input[aria-label="Default Base Branch"]`, `input[aria-label="Scion Project Slug"]`, `input[aria-label="Scion Template"]`, `input[aria-label="Implement model"]`, `input[aria-label="Review model"]`, `textarea[aria-label="Implement prompt template"]`, `textarea[aria-label="Review prompt template"]`, `textarea[aria-label="Follow-up prompt template"]`, `button[aria-label="Compare implement prompt template with default"]` / `button[aria-label="Update implement prompt template from default"]` (same for `review` and `follow-up`; also `button[data-testid="compare-prompt-<implement|review|followup>-btn"]`, `button[data-testid="update-prompt-<kind>-btn"]`), status pill `[data-testid="prompt-default-status-<kind>"][data-matches-default="true|false"]`.
    - Prompt compare dialog (PLAN-26): `[data-testid="prompt-compare-dialog"]` with diff `[data-testid="prompt-compare-diff"] [data-diff="same|added|removed"]` (`removed` = only in project, `added` = only in default), `[data-testid="prompt-compare-identical"]` when equal, and `button[data-testid="prompt-compare-update-btn"]`. Update confirmation: `[data-testid="prompt-update-confirm-dialog"]` with `button[aria-label="Confirm update prompt from default"]`. "Default" = the user's General settings prompt, else the built-in prompt.
    - Default Scion Options for New Projects card (PLAN-26, General Settings): `[data-testid="general-scion-defaults-card"]`, `input[aria-label="Toggle default Scion AI Agents for new projects"]`, `input[aria-label="Toggle default always use auto Scion agent for new projects"]`, `input[aria-label="Default Git Repo URL for new projects"]`, `input[aria-label="Default Base Branch for new projects"]`, `input[aria-label="Default Scion Project Slug for new projects"]`, `input[aria-label="Default Scion Template for new projects"]`, `input[aria-label="Default implement model for new projects"]`, `input[aria-label="Default review model for new projects"]`, `textarea[aria-label="Default implement prompt template"]` (also `review`, `follow-up`), `button[aria-label="Reset default <kind> prompt template to built-in"]`. Backed by `GET/PUT /api/v1/settings/scion-defaults` (per user); applied when that user creates a project.
    - Settings copy buttons (PLAN-25): every text `input` / `textarea` on `/settings` (General and Per-Project, including RBAC member fields; not the delete-project confirm dialog) is wrapped in a `relative` container with an icon-only `app-copy-button` whose button is `button[data-testid="settings-copy-<field>"]` (`instance-name`, `project-name`, `key-prefix`, `project-description`, `repo-url`, `base-branch`, `project-slug`, `template`, `implement-model`, `review-model`, `default-repo-url`, `default-base-branch`, `default-project-slug`, `default-template`, `default-implement-model`, `default-review-model`, `default-implement-prompt`, `default-review-prompt`, `default-followup-prompt`, `implement-prompt`, `review-prompt`, `followup-prompt`, `member-name`, `member-email`, `new-member-name`). It copies the field's live value and sets `data-copied="true"` briefly after a copy.
    - Project top bar (Overview, Work items, Cycles, Epics, Modules — PLAN-7): `main [data-testid="project-top-bar"]`. The only element tinted with the project background colour (`.project-bg`, from the `--project-bg` CSS variable set on `main`; `main[data-project-bg="<KEY>"]`). Shared layout: `px-3 sm:px-4 py-2` with a 1px `border-b border-slate-100` hairline.
    - Project page content (below the top bar): `main [data-testid="project-page-content"]` — default `bg-slate-50` canvas with `p-2.5 sm:p-4` padding on every project page.
    - Work Items view/filter toolbar (List/Board/... switcher, Columns, Filters): `main [data-testid="work-items-toolbar"]` — white (`bg-white`), not tinted.
    - User menu PWA install / refresh shortcuts: `button[aria-label="Install Jynko PWA"]` (browser tab), `button[aria-label="Refresh Jynko app"]` (standalone PWA mode)
  - Kanban Board Column Configurator (`/work-items` in `BOARD` mode):
    - Toolbar columns button: `button[aria-label="Configure Kanban board columns"]`
    - Popover dialog: `[role="dialog"][aria-label="Kanban Board Columns Configuration"]`
    - Per-status switch: `input[aria-label="Toggle board column <StatusLabel>"]`
    - Board column container: `[data-board-column="<STATUS>"]`
  - Calendar & Timeline View Navigation (`/work-items` in `CALENDAR` / `TIMELINE` modes):
    - View switcher buttons: `button[aria-label="Switch to <List|Board|Calendar|Timeline|Spreadsheet> view"]`
    - Calendar jump to current month: `button[aria-label="Calendar jump to current month"]`
    - Timeline window controls: `button[aria-label="Timeline previous window"]`, `button[aria-label="Timeline jump to today"]`, `button[aria-label="Timeline next window"]`
- **Styled Custom Dropdowns (`frontend/src/app/shared/components/dropdown/dropdown.component.ts`)**:
  - Component selector: `app-dropdown`
  - Trigger button: `button[aria-haspopup="listbox"]`
  - Accessible labels by view:
    - My Work status filter: `button[aria-label="Filter My Work by Status"]`
    - My Work priority filter: `button[aria-label="Filter My Work by Priority"]`
    - My Work project filter: `button[aria-label="Filter My Work by Project"]`
    - Work Items status filter: `button[aria-label="Filter by Status"]`
    - Work Items priority filter: `button[aria-label="Filter by Priority"]`
    - New Work Item modal selectors: `button[aria-label="New work item status"]`, `button[aria-label="New work item priority"]`, `textarea[aria-label="New work item description"]`, `input[aria-label="New work item start date"]`, `input[aria-label="New work item due date"]`
    - Create work item dialog attachments (PLAN-28): `button[aria-label="Attach file to description"]` at the top right of the description with hidden `input[data-testid="quick-create-description-file-input"]` (also paste/drop on `#quick-create-description`) — adds a `![Attachment <name> #N]()` reference to the description that is replaced by the attachment markdown after upload; section `[data-testid="create-item-attachments"]` (just below the description), `button[aria-label="Attach files to new work item"]`, hidden `input[data-testid="create-item-attachment-input"]` (use `MustSetFiles`), queued rows `[data-testid="create-item-attachment"]` with `button[aria-label="Remove attachment <file name>"]`, submit `button[data-testid="quick-create-submit"]` (`aria-busy` while creating/uploading; label `Retry failed uploads` after a partial upload failure), status `[data-testid="quick-create-status"]`, error `[data-testid="quick-create-error"]`. Files upload to the new item after `POST .../items` succeeds.
    - Work Item detail drawer & full page selectors: `button[aria-label="Open work item full page"]`, `a[aria-label="Back to Work Items"]`, `input[aria-label="Work item start date"]`, `input[aria-label="Work item due date"]`, `input[aria-label="Work item estimate"]`, `[data-testid="scion-agent-bar"]`, `button[aria-label="Refresh Scion agent status"]`, `[data-testid="scion-slash-menu"]`, `textarea[aria-label="Work item comment"]`, `button[aria-label="Toggle comment markdown preview"]`, `button[aria-label="Post comment"]` / `[data-testid="post-comment-btn"]` (PLAN-22: while the request is in flight it is disabled with `aria-busy="true"`, shows `[data-testid="post-comment-spinner"]` and "Posting" dots, and the comment textarea is read-only), `button[aria-label="Edit comment"]`, `textarea[aria-label="Edit comment markdown"]`, `button[aria-label="Toggle editing comment preview"]`, `button[aria-label="Delete comment"]`, `[data-testid="work-item-description-container"]`, `button[aria-label="Copy description"]` (icon-only, top-right of description), `button[aria-label="Copy comment"]` (icon-only, top-right of each comment)
    - Work item drawer backdrop (PLAN-19): `[data-testid="work-item-drawer-backdrop"]`. The drawer closes on a primary-button `mousedown` that starts on the backdrop itself (not on `click`), so pressing inside `app-work-item-detail-drawer aside` and releasing on the backdrop (e.g. text selection) keeps it open. E2E: `assertDrawerBackdropMouseDown`.
    - Work item header layout (PLAN-20, drawer & full page): item key is plain text `[data-testid="work-item-key"]` (no border/background); Assignee/Cycle dropdowns lead the single properties row `[data-testid="work-item-properties-row"]` (Assignee, Cycle, Module, Epic, Estimate; PLAN-23), and the Start/Due date pills lead the labels line `[data-testid="work-item-labels"]`, before the `Labels:` caption; the title sits in `[data-testid="work-item-title-field"]` with `title="Click to edit title"`, a hover border and a pencil hint `[data-testid="work-item-title-edit-hint"]`; header actions are icon-only in `[data-testid="work-item-drawer-actions"]` (Delete, `button[aria-label="Refresh work item"]` / `[data-testid="refresh-work-item-btn"]`, `button[aria-label="Open work item full page"]`, bordered `button[aria-label="Close work item drawer"]`) and `[data-testid="work-item-page-actions"]` (Delete, Refresh) on the full page; `button[aria-label="Work item start date"]` / `button[aria-label="Work item due date"]` share the `<app-dropdown size="sm">` trigger styling. E2E: `assertWorkItemHeaderLayout` (clicking Refresh must issue `GET /projects/:projectId/items/:itemId`).
    - Work item delete (PLAN-17, MEMBER/ADMIN only, icon-only trash button, first in the header actions of both the drawer and the full page — PLAN-20): `button[data-testid="delete-work-item-btn"][aria-label="Delete work item"]`. Opens the shared `<app-confirm-dialog>` confirmation `dialog[open] [data-testid="delete-work-item-dialog"]` with `button[aria-label="Cancel delete work item"]` and `button[aria-label="Confirm delete work item"]`. E2E cancels the dialog in the drawer and full page for the suite item, and only confirms deletion of throwaway items created via the API (`E2E Delete Me Drawer Work Item` from the drawer, which must close with the card removed; `E2E Delete Me Work Item` from the full page, which redirects to `/projects/:projectId/work-items`). While the delete request is in flight the dialog is not dismissible (Escape, backdrop and `button[aria-label="Close modal"]` are ignored/disabled via `<app-modal [dismissible]>`), so a failure is always shown in its `[role="alert"]` banner.
    - Project member role selector: `button[aria-label="Select member role"]`
    - User account card, switcher & profile selectors: `button[aria-label="Open user menu"]`, `[data-testid="user-dropdown-card"]`, `button[aria-label="Open user profile"]`, `button[aria-label="Switch user account"]`, `[data-testid="dev-account-switcher-list"]`, `button[aria-label^="Switch to account "]`, `button[aria-label="Use another account"]`, `button[aria-label="Sign out"]`, `[data-testid="signed-out-card"]`, `button[aria-label="Sign in with Google Cloud IAP"]`, `button[aria-label^="Sign in as "]`, `input[aria-label="Profile display name"]`, `input[aria-label="Profile email"][readonly]`, `input[aria-label="Profile avatar URL"]`
    - Project Overview edit selector: `button[aria-label="Edit project"]`
    - Project Labels CRUD selectors: `input[aria-label^="Edit label name "]`, `input[aria-label^="Edit label color "]`, `button[aria-label^="Remove label "]`, `input[aria-label="New label name"]`
    - Wiki toolbar selectors: `button[aria-label="Text block style"]`, `button[aria-label="Text color"]`, `button[aria-label="Save wiki page"]`
    - Cycles CRUD selectors (`/projects/:projectId/cycles`): `button[aria-label="Create new cycle"]`, `button[aria-label^="Edit cycle "]`, `button[aria-label^="Delete cycle "]`, `button[aria-label^="Toggle active status for "]`, `input[aria-label="Edit cycle name"]`
    - Epics CRUD selectors (`/projects/:projectId/epics`): `button[aria-label="Create new epic"]`, `button[aria-label^="Edit epic "]`, `button[aria-label^="Delete epic "]`, `button[aria-label^="Epic status for "]`, `input[aria-label="Edit epic name"]`
    - Modules CRUD selectors (`/projects/:projectId/modules`): `button[aria-label="Create new module"]`, `button[aria-label^="Edit module "]`, `button[aria-label^="Delete module "]`, `button[aria-label^="Module lead for "]`, `input[aria-label="Edit module name"]`, `input[aria-label="Edit module git repo URL"]`, `input[aria-label="Edit module base branch"]`
  - Open floating menu container: `[role="listbox"]`
  - Menu options: `[role="option"]`

---

## 3. Non-Negotiable UI Invariants to Assert

1. **No `Drafts` Anywhere**:
   - The `Work` secondary panel (`aside.w-64`) must never contain `"Drafts"`.
2. **No Native `<select>` Elements**:
   - `page.MustElements("select")` should return `0` across all views; all option lists must use `<app-dropdown>` (`[role="listbox"]`).
3. **Top-Left Application Icon Only**:
   - Top-left brand header shows the custom geometric `Jynko` SVG icon + `Jynko` title, with no dropdown caret (`⌄`).
4. **Two-Section Shell Separation**:
   - In `Work` mode (`/home`, `/my-work`, `/work-items`, `/projects`, etc.), the secondary panel shows `Work` navigation and the `Projects` tree.
   - In `Wiki` mode (`/wiki`), the secondary panel switches to `Wiki` (`+ New page`, `Collections`, nested `Pages` tree) and the right pane displays only the Page View & Editor.
