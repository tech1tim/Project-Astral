// Command Palette (Cmd+K / Ctrl+K) -- global fuzzy search across modules,
// documents, saved places, settings, and registered actions.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/55
//
// Wire-up: see INTEGRATION.md (section "Command Palette integration")
// for the small main.ts edits that register the Cmd+K handler and
// bind the palette to the app shell.

export interface PaletteCommand {
  id: string;            // unique id, e.g. "nav:translate", "doc:abc-123", "action:translate-clipboard"
  kind: "navigation" | "document" | "place" | "setting" | "action";
  title: string;         // primary label
  subtitle?: string;     // secondary text (tags, source, etc.)
  keywords?: string;     // space-joined extra search terms
  icon?: string;         // single-char icon (matches the existing sidebar style)
  activate: () => void;  // run when selected
}

export interface PaletteDataProvider {
  /** Return all commands available right now. Called once per palette open. */
  listCommands(): Promise<PaletteCommand[]> | PaletteCommand[];
}

export interface CommandPaletteState {
  open: boolean;
  query: string;
  commands: PaletteCommand[];
  filtered: PaletteCommand[];
  selectedIndex: number;
  loading: boolean;
  recentIds: string[];
}

export interface CommandPaletteContext {
  app: HTMLDivElement;
  render: () => void;
  /** Called when a command is activated; gives the host a chance to react
   *  (e.g. close the palette, push the recent-id into localStorage). */
  onActivated?: (cmd: PaletteCommand) => void;
}

const RECENT_KEY = "astral-palette-recent";
const RECENT_LIMIT = 10;
const RESULT_LIMIT = 12;

// -- Fuzzy matching ----------------------------------------------------------
// Subsequence scoring: a query char matches if it appears in the same order
// in the target. Consecutive matches score higher. Case-insensitive.
function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t.includes(q)) return 100 + q.length; // exact substring -> highest
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak += 1;
      score += 2 + streak; // consecutive-match bonus
      qi += 1;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return 0; // not all query chars matched
  return score;
}

function scoreCommand(query: string, cmd: PaletteCommand): number {
  const titleScore = fuzzyScore(query, cmd.title);
  const subScore = cmd.subtitle ? fuzzyScore(query, cmd.subtitle) * 0.7 : 0;
  const kwScore = cmd.keywords ? fuzzyScore(query, cmd.keywords) * 0.5 : 0;
  return Math.max(titleScore, subScore, kwScore);
}

export function rankCommands(query: string, commands: PaletteCommand[]): PaletteCommand[] {
  const trimmed = query.trim();
  if (!trimmed) {
    // Default: show recent first, then the rest by kind order.
    return commands.slice(0, RESULT_LIMIT);
  }
  const scored = commands
    .map((cmd) => ({ cmd, score: scoreCommand(trimmed, cmd) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, RESULT_LIMIT).map((entry) => entry.cmd);
}

// -- State -------------------------------------------------------------------

export function createCommandPaletteState(): CommandPaletteState {
  return {
    open: false,
    query: "",
    commands: [],
    filtered: [],
    selectedIndex: 0,
    loading: false,
    recentIds: readRecentIds(),
  };
}

function readRecentIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, RECENT_LIMIT) : [];
  } catch { return []; }
}

function writeRecentIds(ids: string[]): void {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, RECENT_LIMIT))); } catch { /* optional */ }
}

export function pushRecent(state: CommandPaletteState, id: string): void {
  state.recentIds = [id, ...state.recentIds.filter((x) => x !== id)].slice(0, RECENT_LIMIT);
  writeRecentIds(state.recentIds);
}

// -- Open / close / navigate -------------------------------------------------

export function openPalette(state: CommandPaletteState, provider: PaletteDataProvider, ctx: CommandPaletteContext): void {
  state.open = true;
  state.query = "";
  state.selectedIndex = 0;
  state.loading = true;
  state.commands = [];
  state.filtered = [];
  ctx.render();
  void Promise.resolve(provider.listCommands()).then((cmds) => {
    state.commands = cmds;
    state.loading = false;
    state.filtered = rankCommands(state.query, prioritizeRecent(cmds, state.recentIds));
    ctx.render();
    // focus after render
    const input = ctx.app.querySelector<HTMLInputElement>("#palette-input");
    input?.focus();
  });
}

export function closePalette(state: CommandPaletteState, ctx: CommandPaletteContext): void {
  state.open = false;
  state.query = "";
  state.selectedIndex = 0;
  state.filtered = [];
  ctx.render();
}

function prioritizeRecent(cmds: PaletteCommand[], recentIds: string[]): PaletteCommand[] {
  if (!recentIds.length) return cmds;
  const byId = new Map(cmds.map((c) => [c.id, c]));
  const recent = recentIds.map((id) => byId.get(id)).filter((c): c is PaletteCommand => !!c);
  const rest = cmds.filter((c) => !recentIds.includes(c.id));
  return [...recent, ...rest];
}

export function setQuery(state: CommandPaletteState, query: string, ctx: CommandPaletteContext): void {
  state.query = query;
  state.selectedIndex = 0;
  state.filtered = rankCommands(query, prioritizeRecent(state.commands, state.recentIds));
  // Live-update only the result list + input value, skip full re-render
  const input = ctx.app.querySelector<HTMLInputElement>("#palette-input");
  if (input && input.value !== query) input.value = query;
  const list = ctx.app.querySelector<HTMLDivElement>("#palette-results");
  if (list) list.innerHTML = renderResults(state);
  bindResultButtons(state, ctx);
}

export function moveSelection(state: CommandPaletteState, delta: number, ctx: CommandPaletteContext): void {
  if (!state.filtered.length) return;
  const n = state.filtered.length;
  state.selectedIndex = (state.selectedIndex + delta + n) % n;
  const list = ctx.app.querySelector<HTMLDivElement>("#palette-results");
  if (list) list.innerHTML = renderResults(state);
  bindResultButtons(state, ctx);
  // scroll the selected item into view
  const sel = ctx.app.querySelector<HTMLElement>('.palette-result[aria-selected="true"]');
  sel?.scrollIntoView({ block: "nearest" });
}

export function activateSelected(state: CommandPaletteState, ctx: CommandPaletteContext): void {
  const cmd = state.filtered[state.selectedIndex];
  if (!cmd) return;
  activateCommand(state, cmd, ctx);
}

export function activateCommand(state: CommandPaletteState, cmd: PaletteCommand, ctx: CommandPaletteContext): void {
  pushRecent(state, cmd.id);
  ctx.onActivated?.(cmd);
  closePalette(state, ctx);
  // Activate AFTER close so any navigation triggered by activate() renders
  // into the main shell, not into the palette overlay.
  try { cmd.activate(); } catch (error) {
    console.error("palette command failed:", error);
  }
}

// -- Rendering ---------------------------------------------------------------

export function renderPalette(state: CommandPaletteState): string {
  if (!state.open) return "";
  return `<div class="palette-backdrop" data-action="palette-close">
    <section class="palette-panel" role="dialog" aria-modal="true" aria-labelledby="palette-title" data-palette-panel>
      <div class="palette-header">
        <span class="palette-icon" aria-hidden="true">⌕</span>
        <input id="palette-input" type="search" value="${escapeAttr(state.query)}" placeholder="Search modules, documents, places, actions…" aria-label="Command palette search" autocomplete="off" />
        <kbd>ESC</kbd>
      </div>
      <div id="palette-results" class="palette-results" role="listbox" aria-label="Command palette results">
        ${renderResults(state)}
      </div>
      <div class="palette-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
        <span><kbd>↵</kbd> activate</span>
        <span><kbd>ESC</kbd> close</span>
        <span class="palette-status">${state.loading ? "Loading…" : `${state.filtered.length} of ${state.commands.length}`}</span>
      </div>
    </section>
  </div>`;
}

function renderResults(state: CommandPaletteState): string {
  if (state.loading) return '<div class="palette-empty">Loading commands…</div>';
  if (!state.filtered.length) {
    return state.query.trim()
      ? `<div class="palette-empty">No matches for "${escapeHtml(state.query)}".</div>`
      : '<div class="palette-empty">Type to search across modules, documents, places, settings, and actions.</div>';
  }
  return state.filtered.map((cmd, i) => {
    const selected = i === state.selectedIndex;
    const icon = cmd.icon ?? kindIcon(cmd.kind);
    const subtitle = cmd.subtitle ? `<small>${escapeHtml(cmd.subtitle)}</small>` : "";
    return `<button class="palette-result" role="option" aria-selected="${selected}" data-palette-index="${i}">
      <span class="palette-result-icon" aria-hidden="true">${icon}</span>
      <span class="palette-result-body"><strong>${escapeHtml(cmd.title)}</strong>${subtitle}</span>
      <span class="palette-result-kind" aria-hidden="true">${cmd.kind}</span>
    </button>`;
  }).join("");
}

function kindIcon(kind: PaletteCommand["kind"]): string {
  switch (kind) {
    case "navigation": return "⌂";
    case "document": return "▤";
    case "place": return "⌖";
    case "setting": return "⚙";
    case "action": return "⌘";
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}
function escapeAttr(value: string): string {
  return value.replace(/["&<>]/g, (c) => ({ '"': "&quot;", "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] ?? c));
}

// -- Event binding -----------------------------------------------------------

export function bindPaletteEvents(state: CommandPaletteState, ctx: CommandPaletteContext): void {
  const { app } = ctx;
  // Click on backdrop closes
  app.querySelector<HTMLElement>(".palette-backdrop")?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) closePalette(state, ctx);
  });
  // Stop clicks inside the panel from bubbling to the backdrop
  app.querySelector<HTMLElement>("[data-palette-panel]")?.addEventListener("click", (event) => event.stopPropagation());
  const input = app.querySelector<HTMLInputElement>("#palette-input");
  input?.addEventListener("input", (event) => {
    setQuery(state, (event.currentTarget as HTMLInputElement).value, ctx);
  });
  input?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); moveSelection(state, 1, ctx); }
    else if (event.key === "ArrowUp") { event.preventDefault(); moveSelection(state, -1, ctx); }
    else if (event.key === "Enter") { event.preventDefault(); activateSelected(state, ctx); }
    else if (event.key === "Escape") { event.preventDefault(); closePalette(state, ctx); }
  });
  bindResultButtons(state, ctx);
}

function bindResultButtons(state: CommandPaletteState, ctx: CommandPaletteContext): void {
  ctx.app.querySelectorAll<HTMLButtonElement>("[data-palette-index]").forEach((btn) => {
    // Replace by cloning to avoid double-binding on re-render
    const fresh = btn.cloneNode(true) as HTMLButtonElement;
    btn.replaceWith(fresh);
    fresh.addEventListener("mouseenter", () => {
      const idx = Number(fresh.dataset.paletteIndex);
      if (Number.isInteger(idx) && idx !== state.selectedIndex) {
        state.selectedIndex = idx;
        // Update aria-selected without re-rendering the whole list
        ctx.app.querySelectorAll<HTMLElement>(".palette-result").forEach((el, i) => {
          el.setAttribute("aria-selected", i === idx ? "true" : "false");
        });
      }
    });
    fresh.addEventListener("click", () => {
      const idx = Number(fresh.dataset.paletteIndex);
      if (Number.isInteger(idx)) {
        state.selectedIndex = idx;
        activateSelected(state, ctx);
      }
    });
  });
}

// -- Built-in command providers ----------------------------------------------
// These give the palette something useful even before other modules register
// their own providers. The host (main.ts) can pass its own provider that
// aggregates all of these.

export interface NavigationCommandInput {
  id: string;
  label: string;
  icon?: string;
}

export function makeNavigationCommands(entries: NavigationCommandInput[], onNavigate: (id: string) => void): PaletteCommand[] {
  return entries.map((entry) => ({
    id: `nav:${entry.id}`,
    kind: "navigation",
    title: entry.label,
    icon: entry.icon,
    keywords: `navigate open ${entry.id}`,
    activate: () => onNavigate(entry.id),
  }));
}

export interface DocumentCommandInput {
  id: string;
  name: string;
  extension: string;
  tags?: string[];
  collection?: string;
}

export function makeDocumentCommands(docs: DocumentCommandInput[], onOpen: (id: string) => void): PaletteCommand[] {
  return docs.map((doc) => ({
    id: `doc:${doc.id}`,
    kind: "document",
    title: doc.name,
    subtitle: [doc.extension.toUpperCase(), doc.collection, ...(doc.tags ?? [])].filter(Boolean).join(" · "),
    icon: "▤",
    keywords: `${doc.extension} ${doc.collection ?? ""} ${(doc.tags ?? []).join(" ")}`,
    activate: () => onOpen(doc.id),
  }));
}

export interface PlaceCommandInput {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  note?: string;
}

export function makePlaceCommands(places: PlaceCommandInput[], onOpen: (id: string) => void): PaletteCommand[] {
  return places.map((p) => ({
    id: `place:${p.id}`,
    kind: "place",
    title: p.name,
    subtitle: `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}${p.note ? " · " + p.note : ""}`,
    icon: "⌖",
    keywords: `map place location ${p.note ?? ""}`,
    activate: () => onOpen(p.id),
  }));
}

export interface ActionCommandInput {
  id: string;
  title: string;
  subtitle?: string;
  icon?: string;
}

export function makeActionCommands(actions: ActionCommandInput[], onRun: (id: string) => void): PaletteCommand[] {
  return actions.map((a) => ({
    id: `action:${a.id}`,
    kind: "action",
    title: a.title,
    subtitle: a.subtitle,
    icon: a.icon ?? "⌘",
    keywords: `run action ${a.id}`,
    activate: () => onRun(a.id),
  }));
}
