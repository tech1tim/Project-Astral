#!/usr/bin/env python3
"""Apply the Astral Code integration to src/main.ts.

Run from the repository root after checking out feat/astral-code-ui:

    python3 scripts/integrate_offline_code.py

Modifies src/main.ts in-place to wire in Astral Code, the offline code
editor (CodeMirror 6 + sandboxed JS runner + SQL engine + HTML preview).

Adds ~14 lines (no deletions). Safe to re-run: exits cleanly if the
integration is already applied, and errors out if an anchor is missing.

Works against:
  - pristine main.ts (off main / feat/offline-git)
  - post-offline-modules-expansion main.ts (EXTRA_NAVIGATION/EXTRA_MODULES spreads)

Edits applied:
  1. Imports from ./code-editor-page
  2. Extends the Section type union with "astral-code"
  3. Adds an "Astral Code" entry to the navigation array
  4. Adds an Astral Code card to the modules array
  5. Adds codeEditorState + codeEditorContext after the app root lookup
  6. Dispatches renderPage() to renderCodeEditorPage for the section
  7. Binds editor events in render() and refreshes the workspace on navigation
"""
import re
import sys
from pathlib import Path

MAIN_TS = Path("src/main.ts")

NAV_ENTRY = '  { id: "astral-code", label: "Astral Code", icon: "\\u25c8" }'

MODULE_CARD = (
    '  { id: "astral-code" as const, label: "Astral Code", title: "Offline code editor", icon: "\\u25c8", '
    'description: "Write, run and preview code entirely offline", '
    'detail: "A local development environment with an IndexedDB-backed file workspace, CodeMirror syntax '
    'highlighting, a sandboxed JavaScript runner, an SQL engine and a live HTML preview. Nothing leaves '
    'your machine.", '
    'features: ["Edit JavaScript, TypeScript, JSON, HTML, CSS, Markdown, Python and SQL", '
    '"Run JavaScript in a sandboxed Web Worker", "Execute SQLite queries offline via sql.js", '
    '"Live HTML preview and automatic local saving"], status: "In development" }'
)


def main() -> int:
    if not MAIN_TS.exists():
        print(f"error: {MAIN_TS} not found. Run this from the repo root.", file=sys.stderr)
        return 1

    content = MAIN_TS.read_text(encoding="utf-8")

    if '"astral-code"' in content:
        print("Astral Code integration already applied; nothing to do.")
        return 0

    def replace_once(old: str, new: str, label: str) -> None:
        nonlocal content
        if old not in content:
            print(f"error: cannot find anchor for {label!r}", file=sys.stderr)
            sys.exit(1)
        if content.count(old) > 1:
            print(f"warn: {label} matches {content.count(old)} times; using first", file=sys.stderr)
        content = content.replace(old, new, 1)

    # 1. Import. Try the newest module import first, then common fallbacks.
    import_line = (
        'import { bindCodeEditorEvents, createCodeEditorState, destroyEditor, refreshFiles, renderCodeEditorPage, '
        'type CodeEditorContext, type CodeEditorState } from "./code-editor-page";'
    )
    anchors = [
        'import { clearTranslationCache } from "./translate-store";',
        'import L from "leaflet";',
        'import "./style.css";',
    ]
    anchor = next((a for a in anchors if a in content), None)
    if anchor is None:
        print("error: cannot find an import anchor", file=sys.stderr)
        sys.exit(1)
    content = content.replace(anchor, anchor + "\n" + import_line, 1)

    # 2. Extend the Section union.
    match = re.search(r'type Section = [^;]+;', content)
    if not match:
        print("error: cannot find the Section type union", file=sys.stderr)
        sys.exit(1)
    union = match.group(0)
    content = content.replace(union, union[:-1] + ' | "astral-code";', 1)

    # 3. Navigation entry: after the EXTRA_NAVIGATION spread if present,
    #    otherwise after the System Monitor entry.
    if "...EXTRA_NAVIGATION" in content:
        replace_once(
            "...EXTRA_NAVIGATION",
            "...EXTRA_NAVIGATION,\n" + NAV_ENTRY + ",",
            "navigation spread",
        )
    else:
        replace_once(
            '{ id: "monitor", label: "System Monitor", icon: "\\u25a5" }\n];',
            '{ id: "monitor", label: "System Monitor", icon: "\\u25a5" },\n' + NAV_ENTRY + "\n];",
            "navigation monitor entry",
        )

    # 4. Module card: after the EXTRA_MODULES spread if present,
    #    otherwise after the Tools entry (identified by its unique feature list).
    if "...EXTRA_MODULES" in content:
        replace_once(
            "...EXTRA_MODULES",
            "...EXTRA_MODULES,\n" + MODULE_CARD + ",",
            "modules spread",
        )
    else:
        replace_once(
            'features: ["Text and data utilities", "Archive and checksum helpers", "Unit and format converters", '
            '"Extensible tool catalogue"], status: "Planned" }\n];',
            'features: ["Text and data utilities", "Archive and checksum helpers", "Unit and format converters", '
            '"Extensible tool catalogue"], status: "Planned" },\n' + MODULE_CARD + "\n];",
            "modules tools entry",
        )

    # 5. State + context after the app root lookup.
    replace_once(
        'if (!app) throw new Error("Application root element #app was not found.");',
        'if (!app) throw new Error("Application root element #app was not found.");\n\n'
        "const codeEditorState: CodeEditorState = createCodeEditorState();\n"
        "const codeEditorContext: CodeEditorContext = { app, render: () => render() };",
        "state + context",
    )

    # 6. renderPage dispatch before the generic module fallback.
    replace_once(
        "  const module = modules.find((item) => item.id === activeSection);",
        '  if (activeSection === "astral-code") return renderCodeEditorPage(codeEditorState);\n'
        "  const module = modules.find((item) => item.id === activeSection);",
        "renderPage dispatch",
    )

    # 7. Bind editor events in render(); release the editor on other sections.
    replace_once(
        "  bindKnowledgeEvents();",
        "  bindKnowledgeEvents();\n"
        '  if (activeSection === "astral-code") bindCodeEditorEvents(codeEditorState, codeEditorContext);\n'
        "  else destroyEditor();",
        "render bindings",
    )

    # 8. Refresh the workspace when navigating to the editor.
    replace_once(
        '    if (next === "monitor") void refreshSystemMonitor();',
        '    if (next === "monitor") void refreshSystemMonitor();\n'
        '    if (next === "astral-code") void refreshFiles(codeEditorState, codeEditorContext);',
        "navigation refresh",
    )

    MAIN_TS.write_text(content, encoding="utf-8")
    print("Astral Code integration applied to src/main.ts.")
    print("Next: npx tsc --noEmit && npx vite build")
    return 0


if __name__ == "__main__":
    sys.exit(main())
