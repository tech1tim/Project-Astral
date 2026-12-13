# 15 — Conflict resolution UI for sync & restore

**Tier:** 5 · **Effort:** M (3–5 days) · **Depends on:** #13 (peer sync), #14 (WebDAV sync), Stage 9 (`src/backup-manager.ts`) · **Status:** Proposed

## Problem

Stage 9's restore is documented as a "record-level merge, not a full transactional replacement": matching IDs are overwritten, unrelated local records are retained, and records absent from the backup are not deleted. The README's Stage 9 limitations also note the lack of "conflict resolution" as part of the missing sync story. With #13 and #14 adding live and scheduled sync paths, the number of merge operations will rise sharply, and the current silent overwrite behaviour becomes a footgun: a user editing a note on two devices will lose one side silently as soon as the second vault restores.

## Goals & Non-Goals

**Goals**
- Detect conflicting versions of the same record ID across local state and incoming vault/sync payload.
- Present a three-way merge UI per conflict: local version, remote version, and (where available) common-ancestor version.
- Offer per-conflict choices: keep local, keep remote, keep both (creates a duplicate with a `-conflict-<ts>` suffix), or edit a merged version inline.
- Apply choices atomically; an aborted merge leaves local state unchanged.
- Log every resolved conflict to the Stage 13 security event history.

**Non-Goals**
- Real-time collaborative editing (that is Yjs's job in #13).
- Automatic semantic merging (no "intelligently combine two paragraphs").
- Conflict resolution for MBTiles binary blobs — those are treated as keep-local-or-replace, no inline merge.

## Proposed Design

Add a `src/sync/conflict-resolver.ts` module plus a UI panel:

1. **Diff engine** — for text fields (`extractedText`, `notes`, `tags` array joined by `,`), use a line-based diff (`diff-lines` from the `diff` package, ~10 KB). For scalar fields (numbers, booleans, enums), show side-by-side values without diff.
2. **Three-way merge** — when the sync payload carries a `commonAncestor` (Yjs snapshot from #13, or the previously-known vault version from #14), the UI shows `local | ancestor | remote`. Without an ancestor, it falls back to two-way.
3. **Resolution choices** — per conflict, four buttons (Keep local / Keep remote / Keep both / Edit merged). "Edit merged" opens a textarea pre-filled with the diff-merged result, editable before apply.
4. **Atomic apply** — accumulate all per-conflict choices into a single `ConflictResolution` object; on "Apply all", run a single IndexedDB transaction per store. If any write fails, the whole apply is rolled back.
5. **Both-copy naming** — when "Keep both" is chosen for a record with a `name` field, the remote copy is inserted with `name = `${originalName} (conflict ${ISO date})`` and a new ID. For stores without a `name` field, the ID is suffixed instead.
6. **Skip list** — the user can mark a conflict as "decide later"; it is preserved in a `pendingConflicts` store and re-surfaced on next launch.

## New Files & Modules

- `src/sync/conflict-resolver.ts` — diff, three-way merge, apply.
- `src/sync/conflict-ui.ts` — DOM panel builder (matches existing Astral UI patterns).
- `src/sync/pending-conflicts-store.ts` — IndexedDB store for deferred decisions.
- `tests/sync/conflict-resolver.test.ts` — text diff, scalar diff, apply atomicity, both-copy naming.

## Data Model / API Changes

- New IndexedDB store `pendingConflicts` in the `astral-sync` database (created by #13) with shape `{ id, store, recordId, local, remote, ancestor?, createdAt }`.
- The Stage 9 restore path is extended to optionally route through the resolver instead of overwriting silently. A Settings toggle "Ask before overwrite on restore" controls this; default ON once #15 ships.
- No changes to the on-disk vault format.

## Library Choices

- **Diff:** `diff` npm package (used by `jest` and VS Code, mature, ~10 KB gzipped). Lazy-loaded only when the resolver panel opens.
- **Three-way merge:** the `diff` package's `diffMerge` is sufficient; no need for `node-merge` or similar.
- **UI:** vanilla DOM, matching Astral's existing pattern — no React/Vue.

## Integration Points

- `backup-manager.ts` → after the manifest is parsed but before records are written, call `conflictResolver.collect(localStore, remoteRecords)` and, if non-empty, route to the UI panel.
- `#13` peer sync → on Yjs update, the bridge calls the same collector.
- `#14` WebDAV sync → on download, route through the same restore path.
- Stage 13 security event history → log "conflict resolved: store=knowledge id=abc choice=remote" entries.

## Effort Estimate

- Diff + three-way merge logic: 1.5d
- UI panel (DOM, no framework): 1.5d
- Atomic apply + both-copy naming: 1d
- Pending conflicts store + relaunch re-surface: 0.5d
- Tests + docs: 1d

Total ≈ 5.5 days (M).

## Risks & Tradeoffs

- **UI complexity:** a per-conflict panel can feel heavy when there are 50 conflicts after a long sync gap. Mitigation: bulk actions ("Keep all local", "Keep all remote", "Newest wins") at the top.
- **Diff noise:** line-based diff on minified text (PDF extraction) can produce noisy merges. Mitigation: collapse unchanged runs >5 lines.
- **Performance:** the diff is computed only for conflicted IDs (not all records), so cost is bounded by conflict count.
- **Atomic apply across stores:** IndexedDB does not support cross-database transactions. The apply is per-store atomic; a failure mid-stores leaves partial state. Document this and recommend a vault export before bulk-apply.

## Acceptance Criteria

- Restoring a vault with one conflicting note opens the panel with local and remote versions side by side.
- Choosing "Keep both" creates a second record with a `(conflict 2026-12-14)` suffix on the name and a new ID.
- Choosing "Edit merged" prefills the textarea with the diff-merged text; editing and applying writes the edited version.
- "Decide later" persists the conflict to `pendingConflicts` and re-surfaces it on next launch.
- A vitest case verifies that a failed write rolls back the per-store transaction (no half-applied state).
- The Stage 13 security event history records each resolved conflict with store, record ID, and chosen resolution.
- The README's Stage 9 limitations entry is updated to note that conflict resolution is available when sync is enabled.

## Open Questions

- Should the panel support undo (revert to pre-apply state)? Propose no for v1 — a fresh vault export before apply is the documented safety net.
- Default bulk action when there are >20 conflicts: prompt the user, or default to "newest wins"? Propose prompt.
