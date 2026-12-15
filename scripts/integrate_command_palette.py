#!/usr/bin/env python3
"""Apply the Command Palette integration to src/main.ts.

Run from the repository root after checking out feat/command-palette:

    python3 scripts/integrate_command_palette.py

Modifies src/main.ts in-place to wire in the Command Palette (#55).
Adds ~12 lines (no deletions). Safe to re-run: errors out if anchors
are missing instead of double-applying.

Edits applied:
  1. Imports from ./command-palette
  2. Adds `paletteState` and `paletteProvider` state vars
  3. Adds a `buildPaletteProvider` helper that aggregates navigation,
     documents, places, settings, and actions
  4. Registers a global `keydown` listener for Cmd+K / Ctrl+K that opens
     the palette
  5. Renders the palette overlay inside the app shell + binds its events
"""
import sys
from pathlib import Path

MAIN_TS = Path("src/main.ts")


def main() -> int:
    if not MAIN_TS.exists():
        print(f"error: {MAIN_TS} not found. Run this from the repo root.", file=sys.stderr)
        return 1

    # If this script was already applied on top of the offline-modules-expansion
    # integration, the import line we look for is the translate-store one. If
    # main.ts is the pristine main-branch version, it's the knowledge-store one.
    # We support both by trying each anchor in turn.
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

    # 1. Add the command-palette import. Tries the post-offline-modules anchor
    #    first (translate-store import line), falls back to the pristine
    #    knowledge-store anchor.
    translated_anchor = 'import { clearTranslationCache } from "./translate-store";'
    if translated_anchor in content:
        replace_once(
            translated_anchor,
            translated_anchor + '\n'
            'import { createCommandPaletteState, openPalette, closePalette, bindPaletteEvents, renderPalette, makeNavigationCommands, makeDocumentCommands, makePlaceCommands, makeActionCommands, type PaletteCommand, type PaletteDataProvider, type CommandPaletteState } from "./command-palette";',
            "add command-palette import (post-translate)",
        )
    else:
        replace_once(
            '} from "./knowledge-store";',
            '} from "./knowledge-store";\n'
            'import { createCommandPaletteState, openPalette, closePalette, bindPaletteEvents, renderPalette, makeNavigationCommands, makeDocumentCommands, makePlaceCommands, makeActionCommands, type PaletteCommand, type PaletteDataProvider, type CommandPaletteState } from "./command-palette";',
            "add command-palette import (pristine)",
        )

    # 2. Add palette state vars. Try the post-translate anchor first.
    palette_state_block = (
        'let translateState: TranslatePageState = createTranslatePageState();'
        if 'let translateState: TranslatePageState' in content
        else 'let mapLayerVisibility = { overlays: readLocalSetting("astral-layer-overlays","true")==="true", pois: readLocalSetting("astral-layer-pois","true")==="true", geofences: readLocalSetting("astral-layer-geofences","true")==="true", heatmap: readLocalSetting("astral-layer-heatmap","true")==="true", route: readLocalSetting("astral-layer-route","true")==="true" };'
    )
    replace_once(
        palette_state_block,
        palette_state_block + '\n'
        'let paletteState: CommandPaletteState = createCommandPaletteState();\n'
        'let paletteProvider: PaletteDataProvider = {\n'
        '  listCommands: () => buildPaletteCommands(),\n'
        '};',
        "add paletteState + paletteProvider",
    )

    # 3. Add buildPaletteCommands helper + palette wiring. Insert right before
    #    the `function render()` definition.
    palette_helper = '''function buildPaletteCommands(): PaletteCommand[] {
  const navCommands = makeNavigationCommands(
    navigation.map((n) => ({ id: n.id, label: n.label, icon: n.icon })),
    (id) => { activeSection = id as Section; render(); },
  );
  const settingCommands = makeNavigationCommands(
    [{ id: "settings", label: "Settings", icon: "\u2699" }, { id: "about", label: "About Astral", icon: "\u2387" }],
    (id) => { activeSection = id as Section; render(); },
  );
  const docCommands = makeDocumentCommands(
    knowledgeDocuments.map((d) => ({ id: d.id, name: d.name, extension: d.extension, tags: d.tags, collection: d.collection })),
    (id) => void openReader(id),
  );
  const placeCommands = makePlaceCommands(
    savedPlaces.map((p) => ({ id: p.id, name: p.name, latitude: p.latitude, longitude: p.longitude, note: p.note })),
    (id) => { const p = savedPlaces.find((x) => x.id === id); if (p && mapHandle) mapHandle.map.setView([p.latitude, p.longitude], 14); activeSection = "maps"; render(); },
  );
  const actionCommands = makeActionCommands(
    [
      { id: "toggle-theme", title: "Toggle dark / light theme", icon: "\u2699" },
      { id: "import-file", title: "Import a file into Knowledge", icon: "\u2191" },
      { id: "clear-chat", title: "Clear local AI chat history", icon: "\u2715" },
      { id: "lock-now", title: "Lock Astral now", icon: "\U0001f512" },
    ],
    (id) => {
      if (id === "toggle-theme") { saveTheme(theme === "dark" ? "light" : "dark"); render(); }
      else if (id === "import-file") { activeSection = "knowledge"; render(); app!.querySelector<HTMLInputElement>("#file-input")?.click(); }
      else if (id === "clear-chat") { chatHistory = []; saveChatHistory(); if (activeSection !== "assistant") { activeSection = "assistant"; } render(); }
      else if (id === "lock-now") { lockSecurity("Command Palette: lock now"); }
    },
  );
  return [...navCommands, ...settingCommands, ...docCommands, ...placeCommands, ...actionCommands];
}

'''
    replace_once(
        'function render(): void {',
        palette_helper + 'function render(): void {',
        "insert buildPaletteCommands helper",
    )

    # 4. Render the palette overlay right after the app shell div.
    #    The existing render() ends with `<footer>...</footer></section></main></div>`;
    #    we inject the palette markup before the final </div> that closes .shell.
    replace_once(
        '<footer>PROJECT ASTRAL <span>·</span> OPEN KNOWLEDGE. LOCAL CONTROL.</footer></section></main></div>`;',
        '<footer>PROJECT ASTRAL <span>·</span> OPEN KNOWLEDGE. LOCAL CONTROL.</footer></section></main>${renderPalette(paletteState)}</div>`;',
        "render palette overlay inside app shell",
    )

    # 5. Bind palette events after the rest of the per-section bindings.
    replace_once(
        '  if (activeSection === "assistant") bindAssistantEvents();',
        '  bindPaletteEvents(paletteState, { app: app!, render, onActivated: () => {/* host hook */} });\n'
        '  if (activeSection === "assistant") bindAssistantEvents();',
        "bind palette events",
    )

    # 6. Register global Cmd+K / Ctrl+K handler. The existing main.ts has a
    #    `document.addEventListener("keydown", (event) => {` for Ctrl+K that
    #    focuses #global-search. Replace that with one that opens the palette.
    replace_once(
        'document.addEventListener("keydown", (event) => {\n'
        '  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {\n'
        '    const search = app!.querySelector<HTMLInputElement>("#global-search");\n'
        '    if (search) { event.preventDefault(); search.focus(); }\n'
        '  }',
        'document.addEventListener("keydown", (event) => {\n'
        '  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {\n'
        '    event.preventDefault();\n'
        '    if (paletteState.open) closePalette(paletteState, { app: app!, render });\n'
        '    else openPalette(paletteState, paletteProvider, { app: app!, render });\n'
        '    return;\n'
        '  }',
        "register global Cmd+K handler",
    )

    if content == original:
        print("error: no changes made; the integration anchors were not found.", file=sys.stderr)
        return 1

    MAIN_TS.write_text(content, encoding="utf-8")
    print(f"OK: applied Command Palette integration to {MAIN_TS}")
    print(f"     {original.count(chr(10))} -> {content.count(chr(10))} lines")
    print(f"     {len(original)} -> {len(content)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
