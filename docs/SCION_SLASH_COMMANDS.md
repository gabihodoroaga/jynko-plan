# Scion Slash Commands & Model Selection

Jynko integrates with Scion Hub so team members can dispatch coding and review agents directly from work item comments.

---

## Command Syntax

```text
/implement [--model=<value>] [--harness=<name>] [--agent=<id|slug|auto>] [--new] [--repo=<url>] [--branch=<name>] [instructions]
/review    [--model=<value>] [--harness=<name>] [--agent=<id|slug|auto>] [--new] [--repo=<url>] [--branch=<name>] [instructions]
/plan      [--model=<value>] [--harness=<name>] [--agent=<id|slug|auto>] [--new] [--repo=<url>] [--branch=<name>] [instructions]
/fix       [--model=<value>] [--harness=<name>] [--agent=<id|slug|auto>] [--new] [--repo=<url>] [--branch=<name>] [instructions]
/ask       [--model=<value>] [--harness=<name>] [--agent=<id|slug|auto>] <question>
/stop      [--all] [--agent=<id|slug>]
```

Both `--model=<value>` and `--model <value>` forms are supported. If a concrete model name contains spaces (such as Antigravity model names), wrap it in double or single quotes:

```text
/review --harness=antigravity --model="Gemini 4 Argon (Medium)" check RBAC edge cases
/implement --model 'Gemini 3.8 Flash (Medium)' add unit tests
```

> **Note:** Leading em-dashes or en-dashes from OS smart-punctuation autocorrect (e.g. `—model=small`, `—-agent auto`) are normalized automatically.

---

## Possible `--model` Values

### 1. Portable Size Aliases (Recommended)

Scion resolves these portable tier aliases per harness via `model_aliases`:

| Alias | Tier | `claude` | `antigravity` | `gemini-cli` | `codex` |
| --- | --- | --- | --- | --- | --- |
| `small` | Fast / lightweight | `claude-haiku-5-5` | `Gemini 3.1 Flash Lite` | `gemini-3.5-flash-lite` | `gpt-6-luna` |
| `medium` | Balanced default | `claude-sonnet-5-5` | `Gemini 3.8 Flash (Medium)` | `gemini-3.6-flash` | `gpt-6.1-terra` |
| `large` | High-capability | `claude-opus-5-5` | `Gemini 4 Argon (Medium)` | `gemini-3.1-pro-preview` | `gpt-6.1-sol` |
| `extra-large` | Maximum-capability | `claude-fable-5-1` | `Gemini 4 Argon (High)` | `gemini-3.1-pro-preview` | `gpt-6-astra` |

### 2. Concrete Model IDs

Any concrete model identifier accepted by the target harness (for example `claude-sonnet-5-5`, `claude-opus-5-5`, `gemini-3.6-flash`, or `"Gemini 4 Argon (Medium)"`) can be passed directly to `--model`.

---

## Resolution Precedence & Agent Reuse

1. **Slash-command flag (`--model`)**: Overrides the project default for that dispatch.
2. **Project Settings defaults (`implement_model` / `review_model`)**: Configured in **Settings -> Scion AI Agents & Slash Commands** (`Implement model` for `/implement`, `/plan`, `/fix`, `/ask`; `Review model` for `/review`).
3. **Harness / Template default**: If both `--model` and the project setting are omitted/blank, Jynko omits `config.model` so Scion Hub uses the harness or template default.

When creating a new agent (or passing `--new`), Jynko passes `config.model` in `POST /api/v1/agents`. When an existing bound or `--agent auto` agent is targeted with an explicit `--model` flag, Jynko sends a best-effort `PATCH /api/v1/agents/{id}` (`{"config": {"model": "..."}}`) before waking and messaging the agent.

---

## Defaults for New Projects

**General settings -> Default Scion Options for New Projects** stores your own default Scion options (enabled, always-auto, Git repository, base branch, Scion project slug, template, harnesses, models) and prompt templates (`GET/PUT /api/v1/settings/scion-defaults`, saved per user). When you create a project, these values are copied into its settings. Existing projects are not changed.

A default prompt template left empty (or equal to the built-in prompt) means "use the built-in prompt". In a project's **Scion AI Agents & Slash Commands** card, each prompt template shows whether it matches the default and offers:

- **Compare with default**: a line diff between the project prompt and the default prompt (your General settings prompt, or the built-in prompt when that is empty).
- **Update from default**: replaces the project prompt with the default prompt, after confirmation.
