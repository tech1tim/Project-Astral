# 21 — Multi-model routing for local AI

**Tier:** 7 · **Effort:** M (3–5 days) · **Depends on:** Stage 18 (`src/ai-settings.ts`, `src/ollama-client.ts`) · **Status:** Proposed

## Problem

Stage 18 lets the user pick one Ollama model per conversation. Modern local-model workflows often want different models for different tasks: a small fast model (e.g. `llama3.2:3b`) for quick summaries, a larger model (e.g. `llama3.3:70b` or `qwen2.5:32b`) for analysis, and an embedding model (`nomic-embed-text`) for retrieval. Today the user must manually switch models in the Settings panel before each turn, and the Stage 18 prompt templates (summary, beginner-friendly, study questions) always run against whichever model is currently selected.

## Goals & Non-Goals

**Goals**
- Define named "model roles" (e.g. `chat`, `summary`, `analysis`, `vision`) and let the user assign a different installed Ollama model to each role.
- Route each user message to the model assigned to the active role; the role is selected automatically from the active prompt template (Stage 18) or manually via a dropdown.
- Fall back to the `chat` role's model if a role has no assignment.
- Show the active model name in the chat header so the user always knows which model is generating.
- Preserve conversation history across model switches within a single conversation thread (history is role-agnostic).

**Non-Goals**
- Auto-load and unload Ollama models to free VRAM (the user manages model lifecycle in Ollama).
- Cost-aware routing (no token-cost tracking; all models are local and free).
- Cloud model fallback (offline-first; no OpenAI/Anthropic routing).
- Vision/multimodal role for v1 — placeholder only, populated when a vision-capable Ollama model is installed and #20 tool calling lands.

## Proposed Design

1. **Role registry** — `src/ai/roles.ts` defines `ModelRole = "chat" | "summary" | "analysis" | "vision"` with a human-readable label and a default mapping (all → the first installed model).
2. **Settings storage** — `astral-preferences.modelRoles: Record<ModelRole, string>` persisted in `localStorage`. Updated via a Settings panel table.
3. **Routing** — `ollama-client.sendChat` gains an optional `role: ModelRole` parameter; when set, it looks up the model in `modelRoles` and uses it for that turn. Conversation history is sent verbatim regardless of role.
4. **Template-to-role mapping** — Stage 18's prompt templates declare a `preferredRole` (summary template → `summary` role; study-questions template → `analysis` role; free chat → `chat` role). When the user picks a template, the active role switches automatically.
5. **Manual override** — a dropdown next to the chat input lets the user pin a role for the current conversation, overriding the template-derived default.
6. **Model availability check** — before sending, verify the role's model is in `ollama.getTags()`; if not, fall back to `chat` and surface a one-time toast: "Model 'qwen2.5:32b' not installed; using 'llama3.2:3b' for analysis."

## New Files & Modules

- `src/ai/roles.ts` — role definitions, lookup, fallback logic.
- `src/ai-settings.ts` — extended with `modelRoles` field and a Settings UI table.
- `tests/ai/roles.test.ts` — fallback when role unmapped, fallback when model uninstalled, template-to-role mapping.

## Data Model / API Changes

- `astral-preferences` gains `modelRoles: Record<ModelRole, string>`.
- Chat history record gains `role?: ModelRole` per assistant message (used for the "active model" header on past turns).
- Stage 18 prompt templates gain a `preferredRole` field; existing templates default to `"chat"`.

## Library Choices

- No new dependencies. The routing is pure TypeScript over the existing `ollama-client.ts`.

## Integration Points

- Settings → "Model roles" table beside the existing Ollama URL and model picker.
- `main.ts` Local AI panel → role dropdown in the chat header; template picker updates the role.
- `#20` tool calling → tool-enabled conversations use the `chat` role's model by default; the user can pin to `analysis` for heavier reasoning.
- Stage 13 security event history → no logging of conversation content; only role switches are logged as "AI role changed: summary → analysis".

## Effort Estimate

- `roles.ts` + tests: 1d
- `ai-settings.ts` extension + Settings UI table: 1.5d
- `ollama-client.sendChat` role parameter: 0.5d
- Template-to-role mapping + UI wiring: 1d
- Model availability check + toast: 0.5d
- Docs: 0.5d

Total ≈ 5 days (M).

## Risks & Tradeoffs

- **Conversation coherence across models:** a thread that switches between a 3 B and a 70 B model may produce stylistically inconsistent answers. Mitigation: surface the active model name prominently so the user understands the switch; do not auto-switch silently.
- **VRAM pressure:** switching between large models causes Ollama to load/unload, which is slow. Mitigation: document that roles work best when models are pre-loaded; the user can keep multiple loaded via `ollama run` in a separate terminal.
- **Template-role drift:** if the user changes a template's `preferredRole`, past conversations keep their original role per message (the `role` field is stored). Document this.
- **Vision role placeholder:** shipping a `vision` role with no vision-capable model installed is confusing. Mitigation: the role is greyed out in the Settings table when no vision model is detected in `getTags()`.

## Acceptance Criteria

- Configuring `summary → llama3.2:3b` and `analysis → qwen2.5:32b` and selecting the "Summary" template routes the next turn to `llama3.2:3b`.
- Manually switching the role dropdown to "Analysis" before sending routes the turn to `qwen2.5:32b`, regardless of the active template.
- Uninstalling `qwen2.5:32b` and sending an analysis turn falls back to `chat` with a one-time toast.
- The chat header shows the active model name (e.g. "qwen2.5:32b") before each turn.
- A vitest case verifies fallback when a role is unmapped.
- A vitest case verifies the template-to-role mapping for each Stage 18 template.
- Conversation history survives a role switch; the next turn sees all prior messages.

## Open Questions

- Should we auto-pick a sensible default per role on first run (e.g. smallest installed model for `summary`)? Propose yes, with a one-time confirmation toast.
- Should the `vision` role be hidden entirely until a vision-capable model is detected? Propose yes, to honour the "honest status" principle.
