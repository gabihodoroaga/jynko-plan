# DESIGN.md — Jynko Editorial Swiss Design System

This document is the canonical UI/UX and visual design reference for **Jynko** (`jynko-plan`). It defines the **Jynko Editorial Swiss (Direction C)** design system and **Yoko Stroke** icon standards implemented in `frontend/` so Jynko Plan shares the exact visual language of `jynko-git-server`.

---

## 1. Design Principles & Non-Negotiable Rules

1. **Strictly Light Mode (`color-scheme: light`)**:
   - Designed for all-day visual comfort and high information density with zero wasted space.
   - Primary workspace canvas is pure `#FFFFFF` (`--bg`).
2. **Flat Hairlines, Zero Drop Shadows**:
   - Structural separation uses `1px` hairlines (`#D1D5DB` for primary seams, `#ECEEF2` for subtle internal dividers).
   - `box-shadow` is `none` everywhere (including cards, modals, popovers, dropdowns, and Tailwind `shadow-*` utilities in `tailwind.config.js`).
3. **Architectural Micro-Corners**:
   - `--r-sm: 3px`: Tags, status/priority pills, inner segmented buttons.
   - `--r-md: 4px`: Buttons, inputs, selects, board cards, active nav pills, list containers.
   - `--r-lg: 6px`: Dialogs, modals, dropdown popovers, code blocks, callouts.
4. **Sentence Case Everywhere**:
   - Use Sentence case for headings, table column headers, board column titles, status/priority pills, and section labels (e.g., `In progress`, `In review`, `My work`, `New work item`).
   - Do **not** use shouting `UPPERCASE` styling on labels or headers. Only project key prefixes (e.g., `HODO`, `JYNKO`) and key prefix inputs are uppercase.
5. **Zero OS Emojis in UI Chrome**:
   - Never use OS emojis (`👇`, `📖`, `🎲`, `📄`, `🔒`, `📌`, `✓`, `✕`, `⚠`) in navigation, buttons, badges, cards, or empty states. Always use calibrated **Yoko Stroke** SVG icons via `<app-yoko-icon>`.
6. **Preserve Routes, Workflows & RBAC**:
   - Visual updates must preserve existing routes, the two-section shell (`Work` & `Wiki` + `Settings`), custom `[role="listbox"]` dropdowns (zero native `<select>`), and role-based UI guards (`ADMIN`, `MEMBER`, `VIEWER`).

---

## 2. Design Tokens (`frontend/src/styles.css` & `frontend/tailwind.config.js`)

### CSS Custom Properties (`:root`)

```css
:root {
  color-scheme: light;

  /* Surfaces */
  --bg: #FFFFFF;        /* Primary workspace canvas */
  --bg-bar: #FCFCFD;    /* Top bar, left icon rail, chrome headers */
  --bg-sub: #F9FAFB;    /* Secondary sidebar, board lanes, table headers, inspector */
  --bg-chip: #F3F4F6;   /* Neutral chips, segmented tracks, progress tracks */
  --bg-hover: #F9FAFB;  /* Subtle row/card hover */
  --code-bg: #181C24;   /* Fenced code blocks in .jynko-prose */

  /* Hairlines */
  --line: #D1D5DB;      /* Primary borders, buttons, inputs, cards, seams */
  --line-soft: #ECEEF2; /* Subtle internal dividers, table rows */

  /* 3-Step Editorial Ink Hierarchy */
  --ink-1: #111827;     /* Primary titles, headings, active values (17.7:1) */
  --ink-2: #4B5563;     /* Body text, inactive nav, resting icons (7.5:1 AAA) */
  --ink-3: #6B7280;     /* Keys, timestamps, secondary metadata (4.8:1 AA) */

  /* Primary Accent (Faded Cobalt) */
  --accent: #3B5BDB;        /* Primary CTA buttons, focus outlines, progress fills */
  --accent-hover: #2B4EC7;  /* Hover, links, active tab/nav text */
  --accent-wash: #EDF2FF;   /* Active nav pills, selected rows, In progress pill */
  --accent-line: #D0DCFF;   /* Accent hairline borders */

  /* Semantic Signal Washes */
  --ok-fg: #2B8A3E;     --ok-bg: #EBFBEE;     --ok-line: #C7EFCF;     /* Done, completed, healthy */
  --warn-fg: #8C5A00;   --warn-bg: #FFF9DB;   --warn-line: #F3DF99;   /* In review, High priority, Dev badge */
  --err-fg: #C92A2A;    --err-bg: #FFF5F5;    --err-line: #FAD1D1;    /* Urgent, Cancelled, Delete */
  --merged-fg: #5F3DC4; --merged-bg: #F3F0FF; --merged-line: #DFD5FF; /* Linked PRs / Releases */

  /* Architectural Micro-Corners */
  --r-sm: 3px;
  --r-md: 4px;
  --r-lg: 6px;

  accent-color: var(--accent);
}
```

### Tailwind CSS Token Mapping (`frontend/tailwind.config.js`)

Tailwind utility palettes (`slate`, `sky`, `emerald`, `amber`, `rose`, `purple`), semantic `canvas`/`surface`/`border`/`brand`/`status` colors, `borderRadius` (`3px`/`4px`/`6px`), `fontFamily`, and `boxShadow` (`none`) are mapped directly to the Editorial Swiss tokens above.

### Per-Project Top Bar Tinting

- Project-scoped pages (`Overview`, `Work items`, `Cycles`, `Epics`, `Modules`) render `[data-testid="project-top-bar"]` with `.project-bg` (`background-color: var(--project-bg, var(--bg-bar))`).
- Only the top bar is tinted; `[data-testid="project-page-content"]` always remains pure `#FFFFFF` (`bg-white`).

---

## 3. Typography & Control Geometry

- **UI Sans**: `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
  - `body` uses `font-size: 0.875rem` (`14px`) and `line-height: 1.5`.
  - Keep `html` at the browser default (`16px`) so Tailwind `rem` spacing utilities (`p-4` = `16px`, `py-2` = `8px`) remain exact.
- **Monospace**: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` with `font-variant-numeric: tabular-nums` for work item keys (`HODO-12`), counts, estimates, dates, and code blocks.
- **Headings (`h1`–`h4`)**: `letter-spacing: -0.025em; font-weight: 600; text-wrap: balance;`.
- **Control Sizing**:
  - `min-block-size: 2.25rem` (`36px`) for primary buttons, inputs, and selects.
  - `min-block-size: 1.875rem` (`30px`) for compact toolbar/row buttons (`.jynko-btn-compact`, `.jynko-btn-ghost`).
  - Never set fixed `height` on text-containing buttons, tabs, or pills.

---

## 4. Shared UI Primitives & Components

### CSS Component Classes (`frontend/src/styles.css`)

| Class | Purpose |
| :--- | :--- |
| `.jynko-btn-primary` | Solid `#3B5BDB` (`--accent`) button, hover `#2B4EC7`, white text, `4px` radius |
| `.jynko-btn-outline` | `#FFFFFF` button with `1px solid #D1D5DB`, `#111827` text, `#F9FAFB` hover |
| `.jynko-btn-ghost` | Transparent quiet button, `#4B5563` text, `#F3F4F6` hover |
| `.jynko-btn-compact` | Compact `30px` (`1.875rem`) min-height modifier for toolbars/headers |
| `.jynko-segmented` / `.jynko-segmented-item` | `#F3F4F6` track (`1px solid #ECEEF2`, `4px` radius) with `#FFFFFF` active item (`3px` radius) |
| `.jynko-input` | `36px` min-height input, `1px solid #D1D5DB`, `#3B5BDB` focus border, `4px` radius |
| `.jynko-pill` | `3px` radius badge/pill (`0.75rem`, `font-weight: 500`) |
| `.jynko-switch` | Native `<input type="checkbox" switch>` styled pill toggle (`#3B5BDB` when checked) |
| `.jynko-prose` | Wiki & Markdown prose container (`max-width: 74ch`, `line-height: 1.65`, `#181C24` code blocks) |

### Shared Angular Components (`frontend/src/app/shared/components/`)

- `StatusBadgeComponent` (`status-badge.component.ts`): Renders Sentence-case `3px` pills (`Backlog`, `Todo`, `In progress`, `In review`, `Done`, `Cancelled`) using Editorial Swiss semantic washes.
- `PriorityBadgeComponent` (`priority-badge.component.ts`): Renders Sentence-case `3px` pills (`Urgent`, `High`, `Medium`, `Low`, `None`).
- `DropdownComponent` (`dropdown.component.ts`): Custom accessible `[role="listbox"]` dropdown with `app-yoko-icon` `chevron-down` (`14px`), flat `4px` menu (`border-[#D1D5DB]`), and `#EDF2FF` / `#2B4EC7` active state.
- `ModalComponent` (`modal.component.ts`): Native `<dialog>` wrapper with `6px` radius, `1px solid #D1D5DB`, `#F9FAFB` header, and `16px` Yoko `cross` close button.
- `ProjectBreadcrumbComponent`, `RefreshButtonComponent`, `CopyButtonComponent`: Flat `4px` controls with `16px` Yoko icons.

---

## 5. Yoko Stroke Icon System (`frontend/src/app/shared/icons/`)

Icons are bundled in `yoko-icons.ts` and rendered via `<app-yoko-icon name="..." [size]="16">` (`yoko-icon.component.ts`).

### Optical Calibration & Sizing Rules

- **Stroke Calibration**: Source Yoko Stroke SVGs (`24×24` `viewBox`) are calibrated to `stroke-width="2"` with `stroke="currentColor"` so `16px` icons render at `1.33px` CSS pixels and optically match `500`-weight text.
- **Standardized Sizes**:
  - `16px` (default): All inline, button, navigation, table, and pill icons.
  - `18px`: Top-left Jynko logo tile (`w-7 h-7 rounded-[4px] bg-[#EDF2FF] border-[#D0DCFF] text-[#2B4EC7]`).
  - `14px`: Chevrons and carets (`chevron-right`, `chevron-down`).
- **Resting Color**: Default to `--ink-2` (`#4B5563` / `currentColor`) so icons match their adjacent label contrast.
- **Tree Convention**: Project and Wiki collection trees use clean `folder` (`16px`) paired with a `14px` `chevron-right` rotated `90deg` when expanded, with `focus-visible:outline-offset-1` so focus rings never collide with adjacent icons.

### Registered `YokoIconName` Keys

`search`, `plus`, `cross`, `check`, `check-circle`, `presentation-board`, `bullet-list`, `sort`, `calendar`, `inbox`, `book`, `folder`, `document`, `file`, `tag`, `user`, `users`, `tune`, `setting`, `warning`, `clock`, `bell`, `edit`, `copy`, `trash`, `external-link`, `path`, `lightning-bolt`, `chevron-down`, `chevron-right`, `arrow-left`, `refresh`.

---

## 6. Shell & Layout Regions

- **Global Top Bar (`h-12`)**: `#FCFCFD` (`--bg-bar`), `1px solid #D1D5DB` bottom border. Contains brand tile, environment badge (`Dev` / `Staging`), global search input, offline badge, and user menu popover (`6px`, flat).
- **Left Primary Rail (`w-[68px]`)**: `#FCFCFD`, `1px solid #D1D5DB` right border. Exactly 3 sections: **Work**, **Wiki**, **Settings** (`#EDF2FF` / `#2B4EC7` active pill with `4px` radius).
- **Secondary Panel (`w-64`, collapsible to `w-11`)**: `#F9FAFB` (`--bg-sub`), `1px solid #D1D5DB` right border. Contextually switches between Work, Wiki, and Settings trees.
- **Right Main Workspace**: Pure `#FFFFFF` (`--bg`) across Home, My Work, Stickies, Work Items (List, Board `#F9FAFB` lanes with `#FFFFFF` `1px solid #D1D5DB` cards, Calendar, Timeline, Spreadsheet), Cycles, Epics, Modules, Projects, Wiki, and Settings.

---

## 7. Verification

Whenever UI styles, tokens, icons, or layout structures change:
1. Build the frontend: `cd frontend && npx ng build`
2. Run the Go-Rod E2E suite: `./scripts/run-e2e.sh /tmp/jynko-screenshots` (see `backend/internal/e2e/validator.go` and `.agents/skills/jynko-ui-validator/SKILL.md`).
