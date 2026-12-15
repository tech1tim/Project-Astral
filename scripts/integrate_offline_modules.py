#!/usr/bin/env python3
"""Apply the offline-modules-expansion integration to src/main.ts.

Run from the repository root after checking out feat/offline-modules-expansion:

    python3 scripts/integrate_offline_modules.py

Modifies src/main.ts in-place to wire in the new modules. Adds 8 lines
(no deletions). Safe to re-run: errors out if anchors are missing instead
of double-applying.

Edits applied:
  1. Imports from ./translate-page and ./modules-extra
  2. Extends the Section type with ExtraSection
  3. Spreads EXTRA_NAVIGATION into the navigation array
  4. Spreads EXTRA_MODULES into the modules array
  5. Adds `let translateState: TranslatePageState = createTranslatePageState();`
  6. Dispatches renderModule("translate") to renderTranslatePage
  7. Binds translate events in render()
  8. Refreshes the translate page on sidebar navigation
"""
import sys
from pathlib import Path

MAIN_TS = Path("src/main.ts")


def main() -> int:
    if not MAIN_TS.exists():
        print(f"error: {MAIN_TS} not found. Run this from the repo root.", file=sys.stderr)
        return 1

    content = MAIN_TS.read_text(encoding="utf-8")
    original = content

    def replace_once(old: str, new: str, label: str) -> None:
        nonlocal content
        if old not in content:
            print(f"error: cannot find anchor for {label!r}", file=sys.stderr)
            sys.exit(1)
        if content.count(old) > 1:
            print(f"warn: {label} matches {content.count(old)} times; using first", file=sys.stderr)
        content = content.replace(old, new, 1)

    # 1. Add imports after knowledge-store import block.
    replace_once(
        '} from "./knowledge-store";\n\ntype Section = ',
        '} from "./knowledge-store";\n'
        'import { renderTranslatePage, bindTranslateEvents, createTranslatePageState, type TranslatePageState } from "./translate-page";\n'
        'import { EXTRA_NAVIGATION, EXTRA_MODULES, type ExtraSection } from "./modules-extra";\n\n'
        'type Section = ',
        "add imports",
    )

    # 2. Extend Section type with ExtraSection.
    replace_once(
        'type Section = "overview" | "knowledge" | "library" | "graph" | "maps" | '
        '"assistant" | "tools" | "monitor" | "settings" | "about";',
        'type Section = "overview" | "knowledge" | "library" | "graph" | "maps" | '
        '"assistant" | "tools" | "monitor" | "settings" | "about" | ExtraSection;',
        "extend Section type",
    )

    # 3. Spread EXTRA_NAVIGATION into the navigation array.
    replace_once(
        '  { id: "monitor", label: "System Monitor", icon: "\u25a5" }\n];',
        '  { id: "monitor", label: "System Monitor", icon: "\u25a5" },\n'
        '  ...EXTRA_NAVIGATION as Array<{ id: Section; label: string; icon: string }>\n'
        '];',
        "spread EXTRA_NAVIGATION",
    )

    # 4. Spread EXTRA_MODULES into the modules array (after the "tools" entry).
    replace_once(
        'catalogue"], status: "Planned" }\n];',
        'catalogue"], status: "Planned" },\n'
        '  ...EXTRA_MODULES as Array<typeof modules[number]>\n'
        '];',
        "spread EXTRA_MODULES",
    )

    # 5. Add translateState near the other state vars (after mapLayerVisibility).
    replace_once(
        'let mapLayerVisibility = { overlays: readLocalSetting("astral-layer-overlays","true")==="true", '
        'pois: readLocalSetting("astral-layer-pois","true")==="true", '
        'geofences: readLocalSetting("astral-layer-geofences","true")==="true", '
        'heatmap: readLocalSetting("astral-layer-heatmap","true")==="true", '
        'route: readLocalSetting("astral-layer-route","true")==="true" };',
        'let mapLayerVisibility = { overlays: readLocalSetting("astral-layer-overlays","true")==="true", '
        'pois: readLocalSetting("astral-layer-pois","true")==="true", '
        'geofences: readLocalSetting("astral-layer-geofences","true")==="true", '
        'heatmap: readLocalSetting("astral-layer-heatmap","true")==="true", '
        'route: readLocalSetting("astral-layer-route","true")==="true" };\n'
        'let translateState: TranslatePageState = createTranslatePageState();',
        "add translateState",
    )

    # 6. Dispatch translate in renderModule.
    replace_once(
        'function renderModule(module: typeof modules[number]): string {\n'
        '  if (module.id === "assistant") return renderAssistantPage();\n'
        '  return `<div class="page-heading">',
        'function renderModule(module: typeof modules[number]): string {\n'
        '  if (module.id === "assistant") return renderAssistantPage();\n'
        '  if (module.id === "translate") return renderTranslatePage(translateState, escapeHtml);\n'
        '  return `<div class="page-heading">',
        "dispatch translate in renderModule",
    )

    # 7. Bind translate events in render().
    replace_once(
        '  if (activeSection === "assistant") bindAssistantEvents();\n'
        '  if (activeSection === "maps") { void initialiseMap(); bindMapEvents(); }',
        '  if (activeSection === "assistant") bindAssistantEvents();\n'
        '  if (activeSection === "translate") bindTranslateEvents(translateState, '
        '{ app: app!, ollamaBaseUrl, ollamaModel: selectedOllamaModel, escapeHtml, render });\n'
        '  if (activeSection === "maps") { void initialiseMap(); bindMapEvents(); }',
        "bind translate events in render()",
    )

    # 8. Refresh translate page on navigation.
    replace_once(
        '    if (next === "monitor") void refreshSystemMonitor();\n  }));',
        '    if (next === "monitor") void refreshSystemMonitor();\n'
        '    if (next === "translate") render();\n'
        '  }));',
        "refresh translate page on navigation",
    )

    if content == original:
        print("error: no changes made; the integration anchors were not found.", file=sys.stderr)
        return 1

    MAIN_TS.write_text(content, encoding="utf-8")
    print(f"OK: applied integration to {MAIN_TS}")
    print(f"     {original.count(chr(10))} -> {content.count(chr(10))} lines")
    print(f"     {len(original)} -> {len(content)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
