# Jynko Plan

**Jynko Plan** (`jynko-plan`) is an open-source project management and knowledge base platform. It combines structured work tracking with a hierarchical Markdown wiki, and it works with Scion AI coding agents: you can hand a work item to an agent straight from its comments and follow its progress on the item.

---

## Features

- **Projects**: each project has its own key prefix (for example `PLAN-1`, `PLAN-2`), members and settings.
- **Work items** with status, priority, assignee, labels, estimates, start and due dates, sub-item checklists, Markdown descriptions, comments and file attachments.
- **Five work item views**: List, Board (Kanban drag and drop), Calendar, Timeline (Gantt) and Spreadsheet (inline editing).
- **Planning**: Cycles (sprints), Epics and Modules.
- **Home, My Work and Stickies** for a personal overview and quick notes.
- **Wiki**: collections with nested page trees, a Markdown block editor with `/` slash commands, page locking and version history.
- **Per-project access control** with `ADMIN`, `MEMBER` and `VIEWER` roles.
- **Google Cloud IAP / OIDC sign-in**, with data stored in Google Cloud Firestore.
- **MCP server** (`backend/cmd/mcp-server`, STDIO or SSE) that gives AI agents and desktop clients tools for projects, work items, comments, sub-items, cycles, epics, modules, stickies, wiki pages and attachments.

## Scion integration

When Scion is enabled for a project (**Settings -> Scion AI Agents & Slash Commands**), team members can run Scion agents from a work item's comments:

- **Slash commands**: `/implement`, `/review`, `/plan`, `/fix`, `/ask` and `/stop`. A `/` menu in the comment box suggests them.
- **Agent selection**: `--agent=<id|slug|auto>` reuses an existing agent or picks one automatically, and `--new` creates a new one. `--harness` and `--model` choose the harness and model; the model can be a size alias (`small`, `medium`, `large`, `extra-large`) or a concrete model ID.
- **Project defaults**: default Git repository and base branch, Scion project and template, harness and model for implementation and review, and the prompt templates sent to agents.
- **Defaults for new projects**: set your default Scion options and prompt templates once in **General settings**; every new project you create starts with them. In a project's settings, **Compare with default** shows a line diff of each prompt against the default, and **Update from default** replaces it.
- **Agent status on the work item**: each item shows the agents working on it (implementation and review), their current status and a link to the agent in Scion.
- **Feedback loop**: agents use the MCP tools to read the ticket and its attachments, move it through the workflow, post their results as comments and link the pull requests they open.

See [Scion slash commands and model selection](./docs/SCION_SLASH_COMMANDS.md) for the full command reference.

---

## Quick Start

### 1. Backend (`/backend`)

```bash
cd backend
cp .env.example .env
# Edit .env with your GOOGLE_CLOUD_PROJECT
go mod tidy
go test ./...
go run ./cmd/server/main.go
```

### 2. Frontend (`/frontend`)

```bash
cd frontend
npm install
npm run start
```

Open `http://localhost:4200` in your browser.

---

## Documentation

- [Architecture Specification (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [Scion Slash Commands & Model Selection (`docs/SCION_SLASH_COMMANDS.md`)](./docs/SCION_SLASH_COMMANDS.md)
