#!/usr/bin/env python3
"""Apply the SQLite Explorer integration to src/main.ts.

Run from the repository root after checking out feat/sqlite-explorer:

    python3 scripts/integrate_sqlite_explorer.py

Modifies src/main.ts in-place to wire in the SQLite Explorer (#57).
Adds ~12 lines (no deletions). Safe to re-run: errors out if anchors
are missing instead of double-applying.

Works against:
  - pristine main.ts (off main)
  - post-offline-modules-expansion main.ts (with EXTRA_NAVIGATION/EXTRA_MODULES spreads)
  - post-command-palette main.ts (with palette state + handlers)

Edits applied:
  1. Imports from ./sqlite-explorer and ./sqlite-explorer-modules
  2. Extends the Section type union with SqliteSection
  3. Spreads SQLITE_NAVIGATION into the navigation array (after the
     EXTRA_NAVIGATION spread if present, otherwise after the monitor entry)
  4. Spreads SQLITE_MODULES into the modules array (after the
     EXTRA_MODULES spread if present, otherwise after the tools entry)
  5. Adds `sqliteExplorerState` near the other state vars
  6. Dispatches renderModule("sqlite-explorer") to renderSqliteExplorerPage
  7. Binds SQLite Explorer events in render() + refreshes on navigation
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

    # 1. Add the sqlite-explorer import. Try multiple anchors.
    command_palette_anchor = 'import { createCommandPaletteState, openPalette, closePalette, bindPaletteEvents, renderPalette, makeNavigationCommands, makeDocumentCommands, makePlaceCommands, makeActionCommands, type PaletteCommand, type PaletteDataProvider, type CommandPaletteState } from "./command-palette";'
    translate_anchor = 'import { clearTranslationCache } from "./translate-store";'
    knowledge_anchor = '} from "./knowledge-store";'

    sqlite_import = (
        'import { createSqliteExplorerState, renderSqliteExplorerPage, bindSqliteExplorerEvents, type SqliteExplorerState } from "./sqlite-explorer";\n'
        'import { SQLITE_NAVIGATION, SQLITE_MODULES, type SqliteSection } from "./sqlite-explorer-modules";'
    )
    if command_palette_anchor in content:
        replace_once(command_palette_anchor, command_palette_anchor + "\n" + sqlite_import, "add sqlite import (post-command-palette)")
    elif translate_anchor in content:
        replace_once(translate_anchor, translate_anchor + "\n" + sqlite_import, "add sqlite import (post-translate)")
    elif knowledge_anchor in content:
        replace_once(knowledge_anchor, knowledge_anchor + "\n" + sqlite_import, "add sqlite import (pristine)")
    else:
        print("error: cannot find any known import anchor for sqlite-explorer", file=sys.stderr)
        return 1

    # 2. Extend Section type. Try multiple anchors.
    section_post_palette = '"about" | ExtraSection | SqliteSection;'
    section_post_translate = '"about" | ExtraSection;'
    section_pristine = '"about";'

    if section_post_translate in content and section_post_palette not in content:
        replace_once(section_post_translate, '"about" | ExtraSection | SqliteSection;', "extend Section type (post-translate)")
    elif section_pristine in content:
        replace_once(section_pristine, '"about" | SqliteSection;', "extend Section type (pristine)")
    elif section_post_palette in content:
        print("info: Section type already includes SqliteSection (palette integration likely already ran a sqlite integration). Skipping.")
    else:
        print("error: cannot find Section type anchor", file=sys.stderr)
        return 1

    # 3. Spread SQLITE_NAVIGATION into the navigation array.
    # Try post-translate (with EXTRA_NAVIGATION spread) first, then pristine.
    # When inserting after a spread, we need to add a trailing comma to the
    # spread line first (spread expressions don't end with a comma themselves).
    nav_post_translate = '...EXTRA_NAVIGATION as Array<{ id: Section; label: string; icon: string }>'
    nav_pristine = '  { id: "monitor", label: "System Monitor", icon: "\u25a5" }'

    if nav_post_translate in content:
        replace_once(
            nav_post_translate,
            nav_post_translate + ",\n  ...SQLITE_NAVIGATION as Array<{ id: Section; label: string; icon: string }>",
            "spread SQLITE_NAVIGATION (post-translate)",
        )
    elif nav_pristine in content:
        replace_once(
            nav_pristine + "\n];",
            nav_pristine + ",\n  ...SQLITE_NAVIGATION as Array<{ id: Section; label: string; icon: string }>\n];",
            "spread SQLITE_NAVIGATION (pristine)",
        )
    else:
        print("error: cannot find navigation array anchor", file=sys.stderr)
        return 1

    # 4. Spread SQLITE_MODULES into the modules array.
    mod_post_translate = '...EXTRA_MODULES as Array<typeof modules[number]>'
    mod_pristine = 'catalogue"], status: "Planned" }'

    if mod_post_translate in content:
        replace_once(
            mod_post_translate,
            mod_post_translate + ",\n  ...SQLITE_MODULES as Array<typeof modules[number]>",
            "spread SQLITE_MODULES (post-translate)",
        )
    elif mod_pristine in content:
        replace_once(
            mod_pristine + "\n];",
            mod_pristine + ",\n  ...SQLITE_MODULES as Array<typeof modules[number]>\n];",
            "spread SQLITE_MODULES (pristine)",
        )
    else:
        print("error: cannot find modules array anchor", file=sys.stderr)
        return 1

    # 5. Add sqliteExplorerState. Try post-palette (paletteState) first, then post-translate (translateState), then pristine (mapLayerVisibility).
    palette_state_anchor = "let paletteState: CommandPaletteState = createCommandPaletteState();"
    translate_state_anchor = "let translateState: TranslatePageState = createTranslatePageState();"
    mapvis_anchor = 'let mapLayerVisibility = { overlays: readLocalSetting("astral-layer-overlays","true")==="true", pois: readLocalSetting("astral-layer-pois","true")==="true", geofences: readLocalSetting("astral-layer-geofences","true")==="true", heatmap: readLocalSetting("astral-layer-heatmap","true")==="true", route: readLocalSetting("astral-layer-route","true")==="true" };'

    sqlite_state = "\nlet sqliteExplorerState: SqliteExplorerState = createSqliteExplorerState();"
    if palette_state_anchor in content:
        replace_once(palette_state_anchor, palette_state_anchor + sqlite_state, "add sqliteExplorerState (post-palette)")
    elif translate_state_anchor in content:
        replace_once(translate_state_anchor, translate_state_anchor + sqlite_state, "add sqliteExplorerState (post-translate)")
    elif mapvis_anchor in content:
        replace_once(mapvis_anchor, mapvis_anchor + sqlite_state, "add sqliteExplorerState (pristine)")
    else:
        print("error: cannot find state-var anchor", file=sys.stderr)
        return 1

    # 6. Dispatch renderModule("sqlite-explorer"). Try post-translate (has translate dispatch) first, then pristine.
    dispatch_post_translate = 'if (module.id === "translate") return renderTranslatePage(translateState, escapeHtml);'
    dispatch_pristine = 'function renderModule(module: typeof modules[number]): string {\n  if (module.id === "assistant") return renderAssistantPage();'

    sqlite_dispatch = '  if (module.id === "sqlite-explorer") return renderSqliteExplorerPage(sqliteExplorerState, escapeHtml);'
    if dispatch_post_translate in content:
        replace_once(dispatch_post_translate, dispatch_post_translate + "\n" + sqlite_dispatch.lstrip(), "dispatch renderModule (post-translate)")
    elif dispatch_pristine in content:
        replace_once(dispatch_pristine, dispatch_pristine + "\n" + sqlite_dispatch, "dispatch renderModule (pristine)")
    else:
        print("error: cannot find renderModule anchor", file=sys.stderr)
        return 1

    # 7a. Bind events in render(). Try post-translate first, then pristine.
    bind_post_translate = 'if (activeSection === "translate") bindTranslateEvents(translateState, { app: app!, ollamaBaseUrl, ollamaModel: selectedOllamaModel, escapeHtml, render });'
    bind_pristine = 'if (activeSection === "assistant") bindAssistantEvents();'

    sqlite_bind = 'if (activeSection === "sqlite-explorer") bindSqliteExplorerEvents(sqliteExplorerState, { app: app!, render });'
    if bind_post_translate in content:
        replace_once(bind_post_translate, bind_post_translate + "\n  " + sqlite_bind, "bind events (post-translate)")
    elif bind_pristine in content:
        replace_once(bind_pristine, "  " + sqlite_bind + "\n" + bind_pristine, "bind events (pristine)")
    else:
        print("error: cannot find render() binding anchor", file=sys.stderr)
        return 1

    # 7b. Refresh on navigation. Try post-translate first, then pristine.
    nav_handler_post_translate = 'if (next === "translate") void refreshTranslationPage();'
    nav_handler_pristine = 'if (next === "monitor") void refreshSystemMonitor();'

    sqlite_refresh = 'if (next === "sqlite-explorer") render();'
    if nav_handler_post_translate in content:
        replace_once(nav_handler_post_translate, nav_handler_post_translate + "\n    " + sqlite_refresh, "refresh on nav (post-translate)")
    elif nav_handler_pristine in content:
        replace_once(nav_handler_pristine, nav_handler_pristine + "\n    " + sqlite_refresh, "refresh on nav (pristine)")
    else:
        print("error: cannot find navigation handler anchor", file=sys.stderr)
        return 1

    if content == original:
        print("error: no changes made; the integration anchors were not found.", file=sys.stderr)
        return 1

    MAIN_TS.write_text(content, encoding="utf-8")
    print(f"OK: applied SQLite Explorer integration to {MAIN_TS}")
    print(f"     {original.count(chr(10))} -> {content.count(chr(10))} lines")
    print(f"     {len(original)} -> {len(content)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
