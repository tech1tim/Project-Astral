# 20 — Local AI tool calling (function calling)

**Tier:** 7 · **Effort:** L (1–2 weeks) · **Depends on:** Stage 18 (`src/ollama-client.ts`), Stage 4 (Local AI) · **Status:** Proposed

## Problem

Stage 18 lets the user chat with a local Ollama model and attach document excerpts, but the model has no way to act on Astral's behalf: it cannot search the knowledge library on demand, look up a saved place, calculate a route, or open a document in the reader. Every interaction is purely generative. Modern Ollama models (llama3.3, qwen2.5, mistral) support the standard "tools" / function-calling protocol; Astral does not expose it.

## Goals & Non-Goals

**Goals**
- Define a small set of Astral-side tools the local model can call: `search_knowledge`, `open_document`, `list_saved_places`, `find_route`, `get_trip_summary`, `set_tag`.
- Translate the Ollama `tools` parameter into a tool advertisement in the chat request; parse the model's `tool_calls` response and dispatch to the registered tool implementation.
- Loop: feed the tool's JSON result back to the model as a `tool` role message and let it continue generating.
- Stream the final answer to the user as before; show a compact "Used tool: search_knowledge(query='…')" affordance in the chat UI.
- Stay fully local — all tool calls execute against Astral's own IndexedDB stores and local services; no external API is called by a tool.

**Non-Goals**
- Autonomous agents (no chained multi-step plans without user confirmation).
- Tools that mutate data destructively (no `delete_document` tool; destructive actions stay in the UI behind confirmation dialogs).
- Tools that call out to the network (no `web_search` tool; offline-first).
- Custom user-defined tools (see #09 plugin API for that).

## Proposed Design

1. **Tool registry** — `src/ai/tools/registry.ts` exposes `registerTool(definition)` and `dispatchTool(name, args)`. Each tool definition is `{ name, description, parameters: JSONSchema, execute: (args) => Promise<unknown> }`.
2. **Built-in tools** — six initial tools in `src/ai/tools/builtin/`:
   - `search_knowledge({ query, limit })` — calls the existing `searchDocuments` from Stage 17.
   - `open_document({ docId })` — returns the document's metadata and a text excerpt; the UI also opens the reader.
   - `list_saved_places({ category? })` — calls `map-store` to list saved places.
   - `find_route({ start, end, profile })` — calls `requestRoute` from `offline-maps.ts`; returns the summary (distance, duration, step count), not the full geometry (avoid context bloat).
   - `get_trip_summary({ tripId })` — returns distance, duration, ascent, descent for a saved trip.
   - `set_tag({ docId, tag })` — adds a tag to a document; non-destructive, undoable.
3. **Chat loop** — `ollama-client.ts` gains a `sendWithTools(messages, tools)` method that:
   - Sends the chat request with `tools: [...]` and `stream: true`.
   - If the model emits a `tool_calls` block, pause streaming, dispatch each tool, append a `role: "tool"` message with the JSON result, and re-call `sendWithTools` with the extended message list.
   - Caps the recursion at 5 tool-call rounds to prevent infinite loops.
4. **UI affordance** — the chat panel shows a collapsible "Tool calls" section under each assistant turn, listing each tool name and its argument summary.
5. **Settings** — a toggle "Enable tool use" (default off for backward compat); when on, a checklist of tools the user wants to expose.

## New Files & Modules

- `src/ai/tools/registry.ts` — tool registration and dispatch.
- `src/ai/tools/builtin/search-knowledge.ts`, `open-document.ts`, `list-saved-places.ts`, `find-route.ts`, `get-trip-summary.ts`, `set-tag.ts`.
- `src/ai/tools/loop.ts` — the send → tool_calls → dispatch → re-send loop.
- `tests/ai/tools/registry.test.ts` — registration, dispatch, schema validation.
- `tests/ai/tools/loop.test.ts` — single tool call, multi-round, recursion cap, no-tool-call passthrough.

## Data Model / API Changes

- Chat history record gains `toolCalls?: ToolCall[]` and `toolResults?: unknown[]` per assistant message.
- No schema migration; fields are optional.
- Settings gain `aiTools: { enabled: boolean, allowedTools: string[] }`.

## Library Choices

- **JSON Schema validation:** `ajv` (already a transitive dependency of many tools; small footprint) or a minimal hand-rolled validator. Propose `ajv` lazy-loaded only when tools are enabled.
- **No external "agent framework":** the loop is ~80 lines of TypeScript; bringing in LangChain.js would violate the lean-bundle principle.

## Integration Points

- `main.ts` Local AI panel → "Enable tools" toggle + tool checklist.
- `ollama-client.ts` → `sendChat` becomes a thin wrapper around `sendWithTools` when tools are enabled; existing callers see no change.
- Stage 13 security event history → log each tool invocation (name + arg keys, not values, to avoid leaking document content to the log).
- Stage 8/Stage 17 search → `search_knowledge` is a thin wrapper around the existing API; no duplicate index.

## Effort Estimate

- Tool registry + schema validation: 1d
- Six built-in tools (≈0.5d each): 3d
- Chat loop with tool_calls parsing: 2d
- UI affordance + Settings: 1.5d
- Tests + docs: 1.5d

Total ≈ 9 days (L).

## Risks & Tradeoffs

- **Model support:** not every Ollama model supports tool calling. Detect via a probe request; if unsupported, disable the toggle with a clear message. Document supported models (llama3.3, qwen2.5, mistral, command-r).
- **Tool-call loop runaway:** a confused model can call the same tool repeatedly. Mitigation: 5-round cap, plus a per-tool dedupe within a single turn.
- **Context bloat:** tool results (especially `search_knowledge` with 5 results) eat into the context window. Mitigation: cap result size per tool (e.g. 2 KB per document excerpt); surface "context budget" in the UI.
- **Privacy of tool args in logs:** the security event history records `search_knowledge(query=…)` — the query is a user input, not a leak. Document this clearly.
- **Destructive tools:** explicitly excluded. `set_tag` is additive; removing tags stays a manual UI action.

## Acceptance Criteria

- With tools enabled and a tool-calling model, asking "What's in my library about solar panels?" triggers `search_knowledge({ query: "solar panels" })`, the model receives the results, and answers with a summary citing filenames.
- The chat UI shows a "Used: search_knowledge" affordance under the assistant turn.
- A model that emits 5 consecutive tool calls in one turn triggers the recursion cap; the loop stops and surfaces a "Tool-call limit reached" message.
- Disabling the "Enable tools" toggle restores Stage 18 behaviour exactly (no `tools` parameter sent).
- A vitest case verifies `dispatchTool("search_knowledge", { query: "x" })` returns the same shape as `searchDocuments("x")`.
- A vitest case verifies the loop terminates when the model emits no further `tool_calls`.

## Open Questions

- Should `find_route` automatically start navigation, or only return the summary? Propose summary only; navigation is a user action.
- Should we expose a `read_document_chunk` tool that uses #01 chunk retrieval? Yes, but deferred until #01 lands.
