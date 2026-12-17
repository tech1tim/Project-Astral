# Astral Code — offline code editor for Project Astral

Astral Code is a fully offline programming environment inside Project Astral:
a VS Code-style editor with a file workspace, tabs, syntax highlighting, a
sandboxed JavaScript runner, an SQL engine, a live HTML preview, and a
simulated terminal. Files persist in IndexedDB on this device; nothing is
uploaded anywhere.

## Files in this PR

| File | Purpose |
| --- | --- |
| `src/code-workspace.ts` | IndexedDB-backed file workspace (create/open/save/delete, language detection, seeded starter files) — merged via #93 |
| `src/code-runner.ts` | Sandboxed JavaScript execution in a Web Worker (5s timeout, console capture), SQL via sql.js, JSON tools — merged via #93 |
| `src/code-editor-page.ts` | The IDE: file tree, tabs, CodeMirror 6 editor (One Dark), run console, HTML preview, autosave |
| `src/astral-code-terminal.ts` | Simulated terminal: 21 shell commands over the workspace, sandboxed `node`, workspace-aware cd/ls/grep/tree |
| `scripts/integrate_offline_code.py` | Idempotent script that wires everything into `src/main.ts` (+13 lines) |

## Apply the integration

```bash
git checkout feat/astral-code-ui
python3 scripts/integrate_offline_code.py
npx tsc --noEmit && npx vite build
```

The script adds ~13 lines to `src/main.ts`:

1. `import { ... } from "./code-editor-page";`
2. `"astral-code"` added to the `Section` union
3. An "Astral Code" entry in the `navigation` array
4. An Astral Code card in the `modules` array
5. `codeEditorState` + `codeEditorContext` after the app root lookup
6. A `renderPage()` dispatch to `renderCodeEditorPage(...)`
7. Editor bindings in `render()`, workspace refresh on navigation, and
   editor teardown when navigating away

## Editor features

- Syntax highlighting for JavaScript, TypeScript (incl. JSX), HTML, CSS,
  JSON, Markdown, SQL and Python; plain text for everything else
- Multi-tab editing with dirty indicators and unsaved-content preservation
  across tab switches
- Debounced autosave (800 ms) plus explicit Save (`Ctrl/Cmd+S`)
- Run (`Ctrl/Cmd+Enter`): JavaScript/TypeScript execute in a sandboxed
  Web Worker with console capture and a 5-second timeout; SQL scripts run
  through sql.js; JSON validates; HTML opens a sandboxed live preview
- File tree with folder grouping, inline "New file" form (no `window.prompt`
  — it is unsupported in Tauri webviews), per-file delete, filter box

## Terminal features

- Commands: `help ls cd pwd cat head tail wc grep find tree touch mkdir rm
  cp mv echo node run du date whoami history about clear`
- `node <expr>` evaluates JavaScript through the same sandboxed runner
- `run file.js` executes a workspace script
- Redirects: `echo hello > notes.txt`, `echo more >> notes.txt`
- Path normalization (`.` `..` `~`), quoted arguments, `↑`/`↓` history
- Mutating commands (`touch mkdir rm cp mv echo`) automatically refresh
  the file tree

## Notes

- CodeMirror 6 packages in `package.json` add roughly 240 KB gzipped to the
  vendor bundle. The rest of the app is unaffected.
- The workspace database is `project-astral-code`; three starter files
  (`welcome.js`, `demo.sql`, `index.html`) are seeded on first run.
- Keyboard: `Ctrl/Cmd+S` saves, `Ctrl/Cmd+Enter` runs, `Enter` in the
  terminal executes a command, `Esc` cancels the new-file form.
