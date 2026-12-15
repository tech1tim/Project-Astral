# Command Palette integration

This branch (`feat/command-palette`, off `feat/offline-modules-expansion`) ships:

- `src/command-palette.ts` — full Cmd+K palette implementation: fuzzy
  scoring, keyboard navigation (↑/↓/Enter/Escape), recent-commands
  persistence, optional data-provider registration, and built-in command
  factories (`makeNavigationCommands`, `makeDocumentCommands`,
  `makePlaceCommands`, `makeActionCommands`).
- Tracking: #55

`src/main.ts` is **not** modified on this branch, for the same reason as
the parent PR: the file is ~1808 lines / ~188 KB, and the GitHub MCP
file-write tools require the full file content inline in one call.

To wire the palette into `main.ts`, apply the integration script
`scripts/integrate_command_palette.py` (shipped on this branch):

```bash
git checkout feat/command-palette
python3 scripts/integrate_command_palette.py
npm run build
git add src/main.ts
git commit -m "Wire Command Palette into main.ts"
```

The script adds ~12 lines and makes 3 surgical edits:

1. Import the palette module + types after the existing `knowledge-store` import.
2. Add `paletteState` and `paletteProvider` near the other state vars.
3. Register a global `keydown` listener for Cmd+K / Ctrl+K that opens the palette,
   render the palette overlay inside the app shell, and bind its events.

Once wired, Cmd+K / Ctrl+K opens an overlay with fuzzy search across:

- All navigation entries (Overview, Knowledge, Library, Maps, etc.)
- All imported Knowledge documents (filename, tags, collection)
- All saved places from the Map Store
- Settings shortcuts (Security, Performance, Data Vault)
- Actions ("Import file", "Clear chat", "Toggle theme")

Recent selections are persisted to `localStorage` and pinned to the top
of the empty-query view.
