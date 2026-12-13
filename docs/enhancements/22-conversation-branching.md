# 22 — Conversation branching and forks

**Tier:** 7 · **Effort:** M (3–5 days) · **Depends on:** Stage 18 (`src/ollama-client.ts`), Stage 4 (Local AI) · **Status:** Proposed

## Problem

Stage 18 stores conversation history as a linear array of `{ role, content }` messages in `localStorage`. There is no way to rewind to an earlier message, edit the prompt, and re-generate without losing the original turn — the user must either accept the current linear thread or start a new conversation and lose context. Chat UIs that support branching (ChatGPT, LM Studio) let users fork from any point, explore alternative completions, and switch between branches without losing prior work. Astral's linear-only model is a significant usability regression for anyone using local AI for ideation or comparison.

## Goals & Non-Goals

**Goals**
- Let the user fork from any user-message in the history; the fork starts a new branch sharing all prior messages up to that point.
- Maintain a tree of branches per conversation; the UI shows a branch navigator (prev/next sibling, parent) at each fork point.
- Switch between branches without losing any of them; each branch's messages persist independently.
- Export a single branch as JSON (existing Stage 18 export); export the full tree as a structured JSON.
- Stay within the existing `localStorage` persistence model; no IndexedDB schema change required.

**Non-Goals**
- Visual tree/graph rendering of branches (a simple prev/next navigator is enough for v1).
- Merge two branches into one (CRDT-style merge is out of scope; this is explicit forking).
- Branch-level model pinning (#21 is per-message already; branches inherit the conversation's role).
- Branch-level tool-use history (#20 tool calls travel with the branch).

## Proposed Design

1. **Tree representation** — replace the linear `messages: Message[]` with `messages: MessageNode[]` where `MessageNode = { id, parentId: string | null, role, content, toolCalls?, toolResults?, createdAt, modelId? }`. A branch is a path from the root to a leaf.
2. **Active leaf** — each conversation stores `activeLeafId: string`. The displayed thread is the path from root to `activeLeafId`. Sending a new message appends a child to `activeLeafId` and advances `activeLeafId` to the new leaf.
3. **Fork** — "Edit and regenerate" on any user message creates a new child of that message's parent, with the edited content, and sets `activeLeafId` to the new child. The original branch is preserved as a sibling.
4. **Navigation** — at each fork point, a small `< 2/3 >` navigator shows the current sibling index and total sibling count. Clicking `<` or `>` swaps `activeLeafId` to the previous/next sibling, updating the displayed thread.
5. **Delete branch** — deleting a leaf removes that leaf and any descendants; the parent becomes the new `activeLeafId`. Deleting a non-leaf is rejected (must delete from leaves inward) to prevent orphan branches.
6. **Export** — Stage 18's JSON export now exports the active branch by default; a "Export full tree" option emits the tree structure with all nodes.

## New Files & Modules

- `src/ai/conversation-tree.ts` — tree operations: `append`, `fork`, `navigate`, `deleteLeaf`, `pathToRoot`, `serialize`.
- `tests/ai/conversation-tree.test.ts` — fork, navigate, delete, serialize round-trip.
- Patches to `main.ts` Local AI panel: branch navigator UI, edit-and-regenerate flow, export-tree action.

## Data Model / API Changes

- Chat history record in `localStorage` changes shape: `messages: MessageNode[]`, `activeLeafId: string`. A one-time migration on app start converts the legacy linear `Message[]` to a single-branch tree (each message's `parentId` is the previous message's `id`).
- Stage 9 vault format includes the new shape; restore handles both legacy and new shapes.

## Library Choices

- No new dependencies. The tree operations are pure TypeScript over plain objects.

## Integration Points

- `ollama-client.sendChat` — accepts a `MessageNode[]` path (not the full tree) as the message list to send to Ollama. The tree is internal to Astral.
- `main.ts` Local AI panel — render the active path; show branch navigator at fork points.
- Stage 18 prompt templates — operate on the active path; forking does not affect templates.
- `#21` multi-model routing — `role` and `modelId` travel with each `MessageNode`, so a branch can switch models mid-thread.
- `#20` tool calling — `toolCalls` and `toolResults` live on the `MessageNode`, so each branch carries its own tool history.

## Effort Estimate

- Tree module + tests: 1.5d
- Migration from linear history: 0.5d
- Branch navigator UI: 1.5d
- Edit-and-regenerate flow: 1d
- Export-tree action + tests: 0.5d
- Docs: 0.5d

Total ≈ 5.5 days (M).

## Risks & Tradeoffs

- **localStorage size:** a deep tree with many branches can exceed the 5 MB `localStorage` quota. Mitigation: cap branches per conversation at 20; surface a warning at 15. For users who need more, migrate to IndexedDB in a future tier.
- **Migration risk:** the one-time linear → tree migration is irreversible. Mitigation: write a `legacyMessages` backup field on first migration; the user can roll back manually.
- **UI complexity:** a tree navigator adds cognitive load. Mitigation: only show the navigator at fork points; linear conversations look identical to Stage 18.
- **Ollama context window:** sending the full path to root on every turn can exceed the model's context. Mitigation: Stage 18 already caps history; the cap now applies to the active path length.

## Acceptance Criteria

- Editing and regenerating from an earlier user message creates a new branch; the original branch is reachable via the navigator.
- Switching branches updates the displayed thread without losing either branch.
- Deleting a leaf removes it and its descendants; the parent becomes the new active leaf.
- Exporting the active branch produces a JSON file identical in shape to Stage 18's export.
- Exporting the full tree produces a JSON file with `nodes: MessageNode[]` and `activeLeafId`.
- A vitest case verifies the linear → tree migration produces a single-branch tree with correct `parentId` linkage.
- A vitest case verifies `fork` preserves the original branch and creates a new sibling.
- A vitest case verifies `deleteLeaf` on a non-leaf throws.

## Open Questions

- Should the branch navigator show a preview of the sibling's first user message, or just an index? Propose index for v1; preview is a future polish.
- Should branches be named (e.g. "Summary", "Detailed")? Defer; auto-generated names like "Branch 2" are sufficient.
