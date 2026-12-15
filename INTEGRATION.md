# Offline Modules Expansion -- main.ts integration

This PR ships 18 new files: 15 module stubs/implementations under `src/`, the
extracted Translate UI in `src/translate-page.ts`, the navigation/modules
registry in `src/modules-extra.ts`, this doc, and a Python script that wires
it all into `src/main.ts`.

The Translate page is **fully implemented** in `src/translate-page.ts`; the
other 13 modules are TypeScript stubs that document the planned API surface
and point at their GitHub issues (#39 through #51).

`src/main.ts` is intentionally **not** modified by this PR. The file is
~1808 lines / ~188 KB, and updating it via the GitHub REST API exceeded the
practical inline-content limit of the MCP file-write tools used to assemble
this PR. Instead, this PR ships `scripts/integrate_offline_modules.py` -- a
small Python script that modifies `src/main.ts` in-place. The script adds 8
lines (no deletions) and applies cleanly against the current `main` branch.

## Apply the integration

```bash
git checkout feat/offline-modules-expansion
python3 scripts/integrate_offline_modules.py
npm run build
git add src/main.ts
git commit -m "Wire offline-modules-expansion into main.ts"
```

The script is idempotent-safe: it errors out if any of its 8 anchors are
missing, rather than double-applying.

## What the script changes (8 edits, all additions)

1. **Imports** (after the `knowledge-store` import block):
   ```ts
   import { renderTranslatePage, bindTranslateEvents, createTranslatePageState, type TranslatePageState } from "./translate-page";
   import { EXTRA_NAVIGATION, EXTRA_MODULES, type ExtraSection } from "./modules-extra";
   ```

2. **Section type** -- append `| ExtraSection`:
   ```ts
   type Section = "overview" | ... | "about" | ExtraSection;
   ```

3. **Navigation array** -- spread `EXTRA_NAVIGATION` after the `monitor` entry:
   ```ts
   ...EXTRA_NAVIGATION as Array<{ id: Section; label: string; icon: string }>
   ```

4. **Modules array** -- spread `EXTRA_MODULES` after the `tools` entry:
   ```ts
   ...EXTRA_MODULES as Array<typeof modules[number]>
   ```

5. **State** -- add `translateState` after `mapLayerVisibility`:
   ```ts
   let translateState: TranslatePageState = createTranslatePageState();
   ```

6. **renderModule** -- dispatch `translate` to `renderTranslatePage`:
   ```ts
   if (module.id === "translate") return renderTranslatePage(translateState, escapeHtml);
   ```

7. **render()** -- bind translate events:
   ```ts
   if (activeSection === "translate") bindTranslateEvents(translateState, { app: app!, ollamaBaseUrl, ollamaModel: selectedOllamaModel, escapeHtml, render });
   ```

8. **Click handler** -- refresh the translate page on navigation:
   ```ts
   if (next === "translate") render();
   ```

## What lands after the integration is applied

| Module | Issue | Status |
| --- | --- | --- |
| Offline Translation | #38 | **Implemented** (Translate page works today via Ollama fallback; Bergamot WASM pack installer is the follow-up) |
| Spaced Repetition / Flashcards | #39 | Stub (types only) |
| Markdown Notes | #40 | Stub (types only) |
| Voice Transcription (Whisper.cpp) | #41 | Stub (types only) |
| Media Library | #42 | Stub (types only) |
| Password Vault + TOTP | #43 | Stub (types only) |
| Calendar / Tasks / Habits | #44 | Stub (types only) |
| Topo + Satellite + GPS Tracks | #45 | Stub (types only) |
| Image Gallery + OCR | #46 | Stub (types only) |
| Local Image Generation (SDXL Turbo) | #47 | Stub (types only) |
| Mesh / Peer Sync | #48 | Stub (types only) |
| Emergency Reference Pack | #49 | Stub (types only) |
| Cheat Sheets (DevDocs-style) | #50 | Stub (types only) |
| RSS Aggregator | #51 | Stub (types only) |

## Why not modify main.ts in this PR

`src/main.ts` is currently 1808 lines / ~188 KB. The GitHub MCP
`create_or_update_file` and `push_files` tools require the full file content
inline in a single tool call. The authoring agent that assembled this PR
could not reliably inline 188 KB+ of TypeScript in one tool call, so the
integration is shipped as a small Python script instead. Running it takes one
command and gives you a working Translate page on top of the 14 module stubs.

A follow-up PR can refactor `src/main.ts` into smaller per-feature modules
(each ~200-400 lines) so future additions don't require touching the big file
at all.

## Files added by this PR

```
src/translate-engine.ts        (full implementation -- cache + Bergamot-WASM-planned + Ollama fallback)
src/translate-store.ts         (full implementation -- IndexedDB cache + pack metadata)
src/translate-page.ts          (full implementation -- Translate page UI, state, events)
src/modules-extra.ts           (EXTRA_NAVIGATION + EXTRA_MODULES + ExtraSection type)
src/flashcards-store.ts        (stub -- #39)
src/notes-store.ts             (stub -- #40)
src/transcription-store.ts     (stub -- #41)
src/media-store.ts             (stub -- #42)
src/password-vault.ts          (stub -- #43)
src/calendar-store.ts          (stub -- #44)
src/topo-gps.ts                (stub -- #45)
src/image-gallery.ts          (stub -- #46)
src/image-generation.ts        (stub -- #47)
src/mesh-sync.ts               (stub -- #48)
src/emergency-pack.ts          (stub -- #49)
src/cheat-sheets.ts            (stub -- #50)
src/rss-aggregator.ts          (stub -- #51)
scripts/integrate_offline_modules.py  (the integration script)
INTEGRATION.md                  (this file)
```
