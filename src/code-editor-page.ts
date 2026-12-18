// Astral Code -- offline code editor UI.
// File tree sidebar + tabbed CodeMirror editor + run console + HTML preview.
// Runs JavaScript in a sandboxed Web Worker and SQL via sql.js. Fully offline.

import { EditorView, basicSetup } from "codemirror";
import { EditorState, type Extension } from "@codemirror/state";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { sql } from "@codemirror/lang-sql";
import { python } from "@codemirror/lang-python";

import { listWorkspaceFiles, getWorkspaceFile, saveWorkspaceFile, saveWorkspaceFiles, createWorkspaceFile, deleteWorkspaceFile, seedWorkspaceIfEmpty, validatePath, formatBytes, type WorkspaceFile } from "./code-workspace";
import { runJavaScript, runSql, formatJson, type RunResult, type SqlRunResult } from "./code-runner";
import { createTerminalSession, executeCommand, TERMINAL_COMMAND_NAMES, type TerminalSession } from "./astral-code-terminal";
import { exportProjectArchive, readProjectArchive } from "./code-project-archive";
import { renderCodeGitPanel, bindCodeGitPanelEvents } from "./code-git-panel";

export interface ConsoleLine {
  kind: "log" | "error" | "info" | "sql" | "system";
  text: string;
}

export interface CodeEditorState {
  files: WorkspaceFile[];
  openTabIds: string[];
  activeTabId: string | null;
  editorContent: string;
  consoleLines: ConsoleLine[];
  showPreview: boolean;
  busy: boolean;
  status: string;
  lastSavedAt: number | null;
  searchFilter: string;
  newFileOpen: boolean;
  outputTab: "console" | "terminal";
}

export interface CodeEditorContext {
  app: HTMLDivElement;
  render: () => void;
}

// The CodeMirror view lives in module scope. Any full re-render destroys the
// editor DOM, so bindCodeEditorEvents() re-mounts it from state.editorContent.
let editorView: EditorView | null = null;
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

export function createCodeEditorState(): CodeEditorState {
  return {
    files: [],
    openTabIds: [],
    activeTabId: null,
    editorContent: "",
    consoleLines: [],
    showPreview: false,
    busy: false,
    status: "Create or open a file to start coding. Everything runs and saves locally.",
    lastSavedAt: null,
    searchFilter: "",
    newFileOpen: false,
    outputTab: "console",
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}

function languageExtension(language: string): Extension[] {
  switch (language) {
    case "javascript": return [javascript()];
    case "typescript": return [javascript({ typescript: true, jsx: true })];
    case "html": return [html()];
    case "css": return [css()];
    case "json": return [json()];
    case "markdown": return [markdown()];
    case "sql": return [sql()];
    case "python": return [python()];
    default: return [];
  }
}

function activeFile(state: CodeEditorState): WorkspaceFile | undefined {
  return state.files.find((f) => f.id === state.activeTabId);
}

// -- Data operations -----------------------------------------------------------

export async function refreshFiles(state: CodeEditorState, ctx: CodeEditorContext, seed = true): Promise<void> {
  state.busy = true;
  ctx.render();
  try {
    if (seed) await seedWorkspaceIfEmpty();
    state.files = await listWorkspaceFiles();
    state.openTabIds = state.openTabIds.filter((id) => state.files.some((f) => f.id === id));
    if (state.activeTabId && !state.files.some((f) => f.id === state.activeTabId)) {
      state.activeTabId = state.openTabIds[0] ?? null;
      const next = activeFile(state);
      state.editorContent = next?.content ?? "";
    }
    state.status = state.files.length
      ? `${state.files.length} file(s) in workspace.`
      : "Workspace is empty. Create a file to start.";
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not load the workspace.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export async function openFile(state: CodeEditorState, id: string, ctx: CodeEditorContext): Promise<void> {
  const file = await getWorkspaceFile(id);
  if (!file) { state.status = "File not found."; ctx.render(); return; }
  if (!state.openTabIds.includes(id)) state.openTabIds.push(id);
  state.activeTabId = id;
  state.editorContent = file.content;
  state.showPreview = false;
  state.status = `Opened ${file.path}`;
  ctx.render();
}

export function closeTab(state: CodeEditorState, id: string, ctx: CodeEditorContext): void {
  state.openTabIds = state.openTabIds.filter((t) => t !== id);
  if (state.activeTabId === id) {
    state.activeTabId = state.openTabIds[0] ?? null;
    const next = activeFile(state);
    state.editorContent = next?.content ?? "";
  }
  ctx.render();
}

export function toggleNewFileForm(state: CodeEditorState, ctx: CodeEditorContext): void {
  state.newFileOpen = !state.newFileOpen;
  ctx.render();
}

export async function handleCreateFile(state: CodeEditorState, ctx: CodeEditorContext): Promise<void> {
  const path = ctx.app.querySelector<HTMLInputElement>("#code-new-path")?.value ?? "";
  const check = validatePath(path);
  if (!check.ok) { state.status = check.error ?? "Invalid path."; ctx.render(); return; }
  if (state.files.some((f) => f.path === path.trim())) { state.status = "A file with that path already exists."; ctx.render(); return; }
  try {
    const file = await createWorkspaceFile(path, "");
    state.newFileOpen = false;
    await refreshFiles(state, ctx, false);
    await openFile(state, file.id, ctx);
    state.status = `Created ${file.path}`;
    ctx.render();
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not create the file.";
    ctx.render();
  }
}

export async function handleDeleteFile(state: CodeEditorState, id: string, ctx: CodeEditorContext): Promise<void> {
  const file = state.files.find((f) => f.id === id);
  if (!file) return;
  if (!window.confirm(`Delete ${file.path}? This cannot be undone.`)) return;
  try {
    await deleteWorkspaceFile(id);
    closeTab(state, id, ctx);
    await refreshFiles(state, ctx, false);
    state.status = `Deleted ${file.path}`;
    ctx.render();
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not delete the file.";
    ctx.render();
  }
}

async function persistActiveFile(state: CodeEditorState, quiet: boolean): Promise<void> {
  const file = activeFile(state);
  if (!file) return;
  file.content = state.editorContent;
  file.updatedAt = Date.now();
  try {
    await saveWorkspaceFile(file);
    state.lastSavedAt = file.updatedAt;
    if (!quiet) state.status = `Saved ${file.path}`;
    const badge = document.querySelector<HTMLElement>("#code-save-badge");
    if (badge) badge.textContent = `Saved ${new Date(file.updatedAt).toLocaleTimeString()}`;
  } catch { /* keep editing even if autosave fails */ }
}

function scheduleAutosave(state: CodeEditorState): void {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => { void persistActiveFile(state, true); }, 800);
}

export async function handleSave(state: CodeEditorState, ctx: CodeEditorContext): Promise<void> {
  await persistActiveFile(state, false);
  ctx.render();
}

export async function handleRun(state: CodeEditorState, ctx: CodeEditorContext): Promise<void> {
  const file = activeFile(state);
  if (!file) { state.status = "Open a file first."; ctx.render(); return; }
  state.editorContent = readEditorIntoState(state);
  await persistActiveFile(state, true);
  state.busy = true;
  state.consoleLines = [{ kind: "system", text: `Running ${file.path} (${file.language})\u2026` }];
  ctx.render();
  try {
    if (file.language === "javascript" || file.language === "typescript") {
      const result: RunResult = await runJavaScript(state.editorContent);
      const lines: ConsoleLine[] = result.logs.map((l) => ({ kind: l.startsWith("error") ? "error" : l.startsWith("warn") ? "info" : "log", text: l }));
      if (result.ok) {
        lines.push({ kind: "system", text: `\u2713 Finished in ${result.durationMs.toFixed(1)} ms${result.result !== undefined && result.result !== "undefined" ? ` \u00b7 result: ${result.result}` : ""}` });
      } else {
        lines.push({ kind: "error", text: result.error ?? "Unknown error." });
      }
      state.consoleLines = [...state.consoleLines, ...lines];
    } else if (file.language === "sql") {
      const result: SqlRunResult = await runSql(state.editorContent);
      const lines: ConsoleLine[] = [];
      if (result.ok) {
        for (const stmt of result.statements) {
          lines.push({ kind: "sql", text: `${stmt.columns.join(" | ")}` });
          for (const row of stmt.rows.slice(0, 100)) lines.push({ kind: "log", text: row.map((v) => v === null ? "NULL" : String(v)).join(" | ") });
        }
        lines.push({ kind: "system", text: `\u2713 ${result.statements.length} statement result(s) in ${result.durationMs.toFixed(1)} ms` });
      } else {
        lines.push({ kind: "error", text: result.error ?? "SQL error." });
      }
      state.consoleLines = [...state.consoleLines, ...lines];
    } else if (file.language === "json") {
      const result = formatJson(state.editorContent);
      state.consoleLines = [...state.consoleLines, result.ok
        ? { kind: "system", text: "\u2713 Valid JSON. Use Format to rewrite the file." }
        : { kind: "error", text: result.error ?? "Invalid JSON." }];
    } else if (file.language === "html") {
      state.showPreview = true;
      state.consoleLines = [...state.consoleLines, { kind: "system", text: "Opened HTML preview." }];
    } else {
      state.consoleLines = [...state.consoleLines, { kind: "info", text: `Running ${file.language} is not supported offline yet. Supported: JavaScript, TypeScript (eval as JS), SQL, JSON validation, HTML preview.` }];
    }
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export async function handleFormatJson(state: CodeEditorState, ctx: CodeEditorContext): Promise<void> {
  const file = activeFile(state);
  if (!file) return;
  state.editorContent = readEditorIntoState(state);
  const result = formatJson(state.editorContent);
  if (result.ok) {
    state.editorContent = result.output;
    await persistActiveFile(state, true);
    state.status = "JSON formatted.";
  } else {
    state.status = result.error ?? "Invalid JSON.";
  }
  ctx.render();
}

export function togglePreview(state: CodeEditorState, ctx: CodeEditorContext): void {
  state.showPreview = !state.showPreview;
  ctx.render();
}

function readEditorIntoState(state: CodeEditorState): string {
  if (editorView) state.editorContent = editorView.state.doc.toString();
  return state.editorContent;
}

// -- Terminal ------------------------------------------------------------------

let terminalSession: TerminalSession | null = null;

function terminal(): TerminalSession {
  if (!terminalSession) terminalSession = createTerminalSession();
  return terminalSession;
}

export function toggleOutputTab(state: CodeEditorState, tab: "console" | "terminal", ctx: CodeEditorContext): void {
  state.outputTab = tab;
  ctx.render();
  if (tab === "terminal") ctx.app.querySelector<HTMLInputElement>("#code-terminal-input")?.focus();
}

const MUTATING_COMMANDS = new Set(["touch", "mkdir", "rm", "cp", "mv", "echo"]);

function terminalLinesHtml(sess: TerminalSession): string {
  return sess.lines.map((l) => `<div class="code-terminal-line ${l.kind}">${escapeHtml(l.text)}</div>`).join("");
}

function refreshTerminalDom(): void {
  const sess = terminal();
  const linesEl = document.getElementById("code-terminal-lines");
  if (linesEl) {
    linesEl.innerHTML = terminalLinesHtml(sess);
    linesEl.scrollTop = linesEl.scrollHeight;
  }
  const promptEl = document.getElementById("code-terminal-prompt");
  if (promptEl) promptEl.textContent = `${sess.cwd} $`;
}

function mountEditor(state: CodeEditorState, container: HTMLElement): void {
  if (editorView) { editorView.destroy(); editorView = null; }
  const file = activeFile(state);
  editorView = new EditorView({
    state: EditorState.create({
      doc: state.editorContent,
      extensions: [
        basicSetup,
        ...languageExtension(file?.language ?? "text"),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            state.editorContent = update.state.doc.toString();
            const badge = document.querySelector<HTMLElement>("#code-save-badge");
            if (badge) badge.textContent = "Unsaved changes\u2026";
            scheduleAutosave(state);
          }
        }),
      ],
    }),
    parent: container,
  });
  editorView.focus();
}

export function destroyEditor(): void {
  if (editorView) { editorView.destroy(); editorView = null; }
}


// -- Project archive portability ------------------------------------------------

async function importProjectArchive(state: CodeEditorState, ctx: CodeEditorContext, archive: File): Promise<void> {
  if (!archive.name.toLowerCase().endsWith(".zip")) {
    state.status = "Choose a .zip project archive.";
    ctx.render();
    return;
  }
  state.busy = true;
  state.status = `Checking ${archive.name}…`;
  ctx.render();
  try {
    const imported = await readProjectArchive(archive);
    if (!imported.files.length) throw new Error("The archive contains no supported text files.");
    const existingByPath = new Map(state.files.map((file) => [file.path, file]));
    const conflicts = imported.files.filter((file) => existingByPath.has(file.path));
    if (conflicts.length && !window.confirm(`The archive contains ${conflicts.length} file(s) that already exist. Replace those files? Choose Cancel to keep the current workspace unchanged.`)) {
      state.status = "Import cancelled. Your workspace was not changed.";
      return;
    }
    const now = Date.now();
    const records: WorkspaceFile[] = imported.files.map((entry) => {
      const existing = existingByPath.get(entry.path);
      return {
        id: existing?.id ?? `import-${now}-${Math.random().toString(36).slice(2)}`,
        path: entry.path,
        content: entry.content,
        language: entry.language,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
    });
    await saveWorkspaceFiles(records);
    await refreshFiles(state, ctx, false);
    const first = state.files.find((file) => file.path === records[0]?.path);
    if (first) await openFile(state, first.id, ctx);
    state.status = `Imported ${records.length} file(s)${conflicts.length ? `; replaced ${conflicts.length}` : ""}${imported.skipped ? `; skipped ${imported.skipped} unsupported/binary file(s)` : ""}. The import was saved atomically.`;
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Project import failed.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

async function exportCurrentProject(state: CodeEditorState, ctx: CodeEditorContext): Promise<void> {
  try {
    await persistActiveFile(state, true);
    const files = await listWorkspaceFiles();
    if (!files.length) { state.status = "There are no files to export."; ctx.render(); return; }
    const blob = await exportProjectArchive(files);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `astral-code-project-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    state.status = `Exported ${files.length} file(s) to a ZIP archive.`;
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Project export failed.";
  }
  ctx.render();
}

// -- Rendering -----------------------------------------------------------------

export function renderCodeEditorPage(state: CodeEditorState): string {
  const file = activeFile(state);
  const filter = state.searchFilter.trim().toLowerCase();
  const visibleFiles = filter ? state.files.filter((f) => f.path.toLowerCase().includes(filter)) : state.files;
  const folders = new Map<string, WorkspaceFile[]>();
  for (const f of visibleFiles) {
    const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    if (!folders.has(dir)) folders.set(dir, []);
    folders.get(dir)!.push(f);
  }
  const folderNames = [...folders.keys()].sort((a, b) => a.localeCompare(b));
  const treeHtml = folderNames.map((dir) => `<div class="code-folder">${dir ? `\u{1f4c1} ${escapeHtml(dir)}` : "\u{1f4c1} /"}${(folders.get(dir) ?? []).map((f) => `<button class="code-file ${f.id === state.activeTabId ? "active" : ""}" data-action="code-open-file" data-id="${escapeHtml(f.id)}">\u{1f4c4} ${escapeHtml(f.path.slice(dir.length ? dir.length + 1 : 0))}<small>${formatBytes(f.content.length)}</small></button>`).join("")}</div>`).join("");

  const tabsHtml = state.openTabIds.map((id) => {
    const f = state.files.find((x) => x.id === id);
    if (!f) return "";
    return `<button class="code-tab ${id === state.activeTabId ? "active" : ""}" data-action="code-tab" data-id="${escapeHtml(id)}">${escapeHtml(f.path.split("/").pop() ?? f.path)}<span class="code-tab-close" data-action="code-close-tab" data-id="${escapeHtml(id)}" role="button" aria-label="Close tab">\u00d7</span></button>`;
  }).join("");

  const consoleHtml = state.consoleLines.length
    ? state.consoleLines.map((l) => `<div class="code-console-line ${l.kind}">${escapeHtml(l.text)}</div>`).join("")
    : '<div class="code-console-line system">Console output will appear here after you press Run.</div>';

  const sess = terminal();
  const terminalHtml = terminalLinesHtml(sess);

  const canRun = !!file && ["javascript", "typescript", "sql", "json", "html"].includes(file.language);

  return `<div class="page-heading"><div><p class="eyebrow">ASTRAL CODE \u00b7 OFFLINE EDITOR</p><h1>Astral Code</h1><p class="lead">An offline code editor with a sandboxed JavaScript runner, an SQL engine, and an HTML preview. Files are stored in this device's IndexedDB. Nothing leaves your machine.</p></div></div>
  <div class="code-ide">
    <aside class="code-sidebar">
      <div class="code-sidebar-actions">
        <button type="button" class="primary-button" data-action="code-new-file" aria-expanded="${state.newFileOpen}">${state.newFileOpen ? "\u00d7 Cancel" : "+ New file"}</button>
        <button type="button" class="small-action" data-action="code-save" ${file ? "" : "disabled"}>Save</button>
        <button type="button" class="small-action" data-action="code-refresh">Refresh</button>
        <button type="button" class="small-action" data-action="code-import-project">Import ZIP</button>
        <button type="button" class="small-action" data-action="code-export-project" ${state.files.length ? "" : "disabled"}>Export ZIP</button>
        <input id="code-project-import" type="file" accept=".zip,application/zip" hidden />
      </div>
      <input id="code-file-search" type="search" value="${escapeHtml(state.searchFilter)}" placeholder="Filter files\u2026" autocomplete="off" />
      ${state.newFileOpen ? '<div class="code-new-form"><input id="code-new-path" type="text" placeholder="src/app.js" autocomplete="off" spellcheck="false" /><button type="button" class="small-action" data-action="code-create-file">Create</button></div><small class="code-hint">Extensions: .js .ts .html .css .json .md .sql .py</small>' : ""}
      <div class="code-tree">${treeHtml || '<div class="empty-state compact-empty"><strong>No files.</strong><p>Create one to start.</p></div>'}</div>
    </aside>
    <section class="code-main">
      <div class="code-tab-bar">${tabsHtml || '<span class="code-tab-empty">No open tabs</span>'}</div>
      <div class="code-toolbar">
        <button type="button" class="primary-button" data-action="code-run" ${canRun && !state.busy ? "" : "disabled"}>${state.busy ? "Running\u2026" : "\u25b6 Run"}</button>
        ${file?.language === "json" ? '<button type="button" class="small-action" data-action="code-format-json">Format JSON</button>' : ""}
        ${file?.language === "html" ? `<button type="button" class="small-action" data-action="code-toggle-preview">${state.showPreview ? "\u270e Editor" : "\u{1f441} Preview"}</button>` : ""}
        ${file ? `<button type="button" class="small-action danger-action" data-action="code-delete-file" data-id="${escapeHtml(file.id)}">Delete</button>` : ""}
        <span class="code-status">${file ? `${escapeHtml(file.language)} \u00b7 ${formatBytes(state.editorContent.length)}` : ""}</span>
        <span class="code-save-badge" id="code-save-badge">${state.lastSavedAt ? `Saved ${new Date(state.lastSavedAt).toLocaleTimeString()}` : ""}</span>
      </div>
      ${state.activeTabId ? (state.showPreview && file?.language === "html"
        ? `<iframe class="code-preview" sandbox="allow-scripts" title="HTML preview"></iframe>`
        : '<div id="cm-editor" class="code-editor-container"></div>') : '<div class="empty-state"><strong>No file open.</strong><p>Create a file or select one from the sidebar.</p></div>'}
      ${renderCodeGitPanel()}
      <div class="code-panel">
        <div class="code-panel-tabs" role="tablist">
          <button type="button" class="code-panel-tab ${state.outputTab === "console" ? "active" : ""}" data-action="code-panel-console">Console</button>
          <button type="button" class="code-panel-tab ${state.outputTab === "terminal" ? "active" : ""}" data-action="code-panel-terminal">Terminal</button>
          <span class="code-panel-spacer"></span>
          <span class="code-status">${state.outputTab === "terminal" ? `${TERMINAL_COMMAND_NAMES.length} commands \u00b7 'help' lists them` : ""}</span>
        </div>
        <div class="code-console" id="code-console" ${state.outputTab === "console" ? "" : "hidden"}>${consoleHtml}</div>
        <div class="code-terminal" id="code-terminal" ${state.outputTab === "terminal" ? "" : "hidden"}>
          <div class="code-terminal-lines" id="code-terminal-lines">${terminalHtml}</div>
          <div class="code-terminal-input-row">
            <span class="code-terminal-prompt" id="code-terminal-prompt">${escapeHtml(sess.cwd)} $</span>
            <input id="code-terminal-input" type="text" autocomplete="off" spellcheck="false" placeholder="help" aria-label="Terminal input" />
          </div>
        </div>
      </div>
    </section>
  </div>
  <p class="helper-copy" role="status">${escapeHtml(state.status)}</p>`;
}

// -- Event binding -------------------------------------------------------------

export function bindCodeEditorEvents(state: CodeEditorState, ctx: CodeEditorContext): void {
  ensureStyles();
  bindCodeGitPanelEvents(ctx.app, ctx.render);
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-new-file"]')?.addEventListener("click", () => toggleNewFileForm(state, ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-create-file"]')?.addEventListener("click", () => void handleCreateFile(state, ctx));
  ctx.app.querySelector<HTMLInputElement>("#code-new-path")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); void handleCreateFile(state, ctx); }
    if (e.key === "Escape") toggleNewFileForm(state, ctx);
  });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-save"]')?.addEventListener("click", () => void handleSave(state, ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-refresh"]')?.addEventListener("click", () => void refreshFiles(state, ctx, false));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-import-project"]')?.addEventListener("click", () => ctx.app.querySelector<HTMLInputElement>("#code-project-import")?.click());
  ctx.app.querySelector<HTMLInputElement>("#code-project-import")?.addEventListener("change", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const selected = input.files?.[0];
    input.value = "";
    if (selected) void importProjectArchive(state, ctx, selected);
  });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-export-project"]')?.addEventListener("click", () => void exportCurrentProject(state, ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-run"]')?.addEventListener("click", () => void handleRun(state, ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-format-json"]')?.addEventListener("click", () => void handleFormatJson(state, ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-toggle-preview"]')?.addEventListener("click", () => togglePreview(state, ctx));

  ctx.app.querySelector<HTMLInputElement>("#code-file-search")?.addEventListener("input", (e) => {
    state.searchFilter = (e.currentTarget as HTMLInputElement).value;
    // Re-render only the tree to avoid destroying the editor.
    const tree = ctx.app.querySelector<HTMLDivElement>(".code-tree");
    if (tree) {
      const filter = state.searchFilter.trim().toLowerCase();
      const visibleFiles = filter ? state.files.filter((f) => f.path.toLowerCase().includes(filter)) : state.files;
      const folders = new Map<string, WorkspaceFile[]>();
      for (const f of visibleFiles) {
        const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
        if (!folders.has(dir)) folders.set(dir, []);
        folders.get(dir)!.push(f);
      }
      const folderNames = [...folders.keys()].sort((a, b) => a.localeCompare(b));
      tree.innerHTML = folderNames.map((dir) => `<div class="code-folder">${dir ? `\u{1f4c1} ${escapeHtml(dir)}` : "\u{1f4c1} /"}${(folders.get(dir) ?? []).map((f) => `<button class="code-file ${f.id === state.activeTabId ? "active" : ""}" data-action="code-open-file" data-id="${escapeHtml(f.id)}">\u{1f4c4} ${escapeHtml(f.path.slice(dir.length ? dir.length + 1 : 0))}<small>${formatBytes(f.content.length)}</small></button>`).join("")}</div>`).join("") || '<div class="empty-state compact-empty"><strong>No files.</strong></div>';
      bindFileButtons(state, ctx);
    }
  });

  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="code-tab"]').forEach((btn) => {
    btn.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest('[data-action="code-close-tab"]')) return;
      void openFile(state, btn.dataset.id ?? "", ctx);
    });
  });
  ctx.app.querySelectorAll<HTMLElement>('[data-action="code-close-tab"]').forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      readEditorIntoState(state);
      closeTab(state, el.dataset.id ?? "", ctx);
    });
  });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="code-delete-file"]').forEach((btn) => {
    btn.addEventListener("click", () => void handleDeleteFile(state, btn.dataset.id ?? "", ctx));
  });

  bindFileButtons(state, ctx);

  // Mount CodeMirror after the DOM exists; drop any orphaned view first.
  const container = ctx.app.querySelector<HTMLElement>("#cm-editor");
  if (container) mountEditor(state, container);
  else if (editorView) { editorView.destroy(); editorView = null; }

  // HTML preview iframe: fill with current content.
  const previewFrame = ctx.app.querySelector<HTMLIFrameElement>(".code-preview");
  if (previewFrame) {
    readEditorIntoState(state);
    previewFrame.srcdoc = state.editorContent;
  }

  // Keyboard shortcuts inside the editor: Ctrl/Cmd+S save, Ctrl/Cmd+Enter run.
  const container2 = ctx.app.querySelector<HTMLElement>(".code-main");
  container2?.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void handleSave(state, ctx); }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void handleRun(state, ctx); }
  });

  // Output panel tabs + terminal input.
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-panel-console"]')?.addEventListener("click", () => toggleOutputTab(state, "console", ctx));
  ctx.app.querySelector<HTMLButtonElement>('[data-action="code-panel-terminal"]')?.addEventListener("click", () => toggleOutputTab(state, "terminal", ctx));

  const terminalInput = ctx.app.querySelector<HTMLInputElement>("#code-terminal-input");
  if (terminalInput) {
    let historyIndex = terminal().history.length;
    terminalInput.addEventListener("keydown", (e) => {
      const sess = terminal();
      if (e.key === "Enter") {
        e.preventDefault();
        const value = terminalInput.value;
        terminalInput.value = "";
        historyIndex = sess.history.length;
        const firstWord = value.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
        void executeCommand(sess, value).then(() => {
          refreshTerminalDom();
          if (MUTATING_COMMANDS.has(firstWord)) {
            void refreshFiles(state, ctx, false).then(() => {
              ctx.app.querySelector<HTMLInputElement>("#code-terminal-input")?.focus();
            });
          }
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (sess.history.length && historyIndex > 0) { historyIndex--; terminalInput.value = sess.history[historyIndex] ?? ""; }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (historyIndex < sess.history.length - 1) { historyIndex++; terminalInput.value = sess.history[historyIndex] ?? ""; }
        else { historyIndex = sess.history.length; terminalInput.value = ""; }
      }
    });
    ctx.app.querySelector<HTMLElement>("#code-terminal")?.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).tagName !== "INPUT") terminalInput.focus();
    });
  }
}

function bindFileButtons(state: CodeEditorState, ctx: CodeEditorContext): void {
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="code-open-file"]').forEach((btn) => {
    btn.replaceWith(btn.cloneNode(true));
  });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="code-open-file"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      if (editorView) state.editorContent = editorView.state.doc.toString();
      void openFile(state, btn.dataset.id ?? "", ctx);
    });
  });
}

// -- Styles ---------------------------------------------------------------------

const STYLES = `
.code-git-panel{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--border-color,#33334d);border-radius:12px;background:var(--panel-bg,rgba(128,128,160,.08))}
.code-git-heading,.code-git-controls,.code-git-clone{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.code-git-heading{justify-content:space-between}.code-git-heading>div{display:flex;flex-direction:column;gap:3px}
.code-git-hint{color:var(--muted-color,#9a9ab8);font-size:11px}
.code-git-clone input,.code-git-commit input,.code-git-controls select{min-width:0;padding:8px;border:1px solid var(--border-color,#33334d);border-radius:8px;background:var(--panel-bg);color:inherit;font:inherit}
.code-git-clone input{flex:1 1 240px}.code-git-controls label{display:flex;flex-direction:column;gap:4px;flex:1 1 150px;font-size:11px;color:var(--muted-color,#9a9ab8)}
.code-git-controls select{width:100%;font-size:12px}.code-git-commit{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.code-git-commit input:nth-child(3){grid-column:1/-1}
.code-git-changes,.code-git-history{display:flex;flex-direction:column;gap:6px}.code-git-file,.code-git-commit-row{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;background:rgba(128,128,160,.08);font-size:11px}
.code-git-file span,.code-git-commit-row span{flex:1;min-width:0;overflow-wrap:anywhere}.code-git-file small,.code-git-commit-row small{color:var(--muted-color,#9a9ab8)}
.git-state-added{color:#45b77a}.git-state-modified{color:#d99a38}.git-state-deleted{color:#e46b75}.code-git-commit-row code{color:var(--accent);font-size:10px}
.code-github-remote{display:flex;flex-direction:column;gap:9px;margin-top:10px;padding:12px;border:1px solid var(--border-color,#33334d);border-radius:10px;background:rgba(128,128,160,.045)}
.code-github-account{font-size:11px;color:var(--muted-color,#9a9ab8)}
.code-github-auth,.code-github-repo-row{display:flex;gap:7px;flex-wrap:wrap}
.code-github-auth input,.code-github-repo-row input,.code-github-form input,.code-github-form textarea{box-sizing:border-box;min-width:0;width:100%;padding:8px;border:1px solid var(--border-color,#33334d);border-radius:7px;background:var(--panel-bg);color:inherit;font:inherit;font-size:12px}
.code-github-auth input,.code-github-repo-row input{flex:1 1 220px}
.code-github-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.code-github-form{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px;border-radius:8px;background:rgba(128,128,160,.06)}
.code-github-form strong,.code-github-results strong{font-size:11px}
.code-github-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.code-github-results>div{display:flex;flex-direction:column;gap:6px;min-width:0}
.code-github-list{display:flex;flex-direction:column;gap:5px}
.code-github-item{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:6px;background:rgba(128,128,160,.08);color:inherit;text-decoration:none;font-size:11px}
.code-github-item span{min-width:0;overflow-wrap:anywhere}.code-github-item small{flex-shrink:0;color:var(--muted-color,#9a9ab8)}
@media(max-width:760px){.code-github-actions{grid-template-columns:1fr}}
.code-git-branch-tools,.code-git-stash{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--border-color,#33334d);border-radius:9px}
.code-git-branch-create{display:flex;gap:7px;flex-wrap:wrap}.code-git-branch-create input{flex:1 1 150px;min-width:0;padding:8px;border:1px solid var(--border-color,#33334d);border-radius:7px;background:var(--panel-bg);color:inherit;font:inherit}
.code-git-compare{display:flex;flex-direction:column;gap:7px;padding:10px;margin-top:8px;border:1px solid var(--border-color,#33334d);border-radius:8px}.code-git-compare input,.code-git-compare select{box-sizing:border-box;width:100%;min-width:0;padding:7px;border:1px solid var(--border-color,#33334d);border-radius:7px;background:var(--panel-bg);color:inherit;font:inherit;font-size:12px}.code-git-compare pre{max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:11px/1.5 ui-monospace,monospace}.code-git-graph-row{display:flex;align-items:center;gap:10px;width:100%;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:inherit;text-align:left;cursor:pointer}.code-git-graph-row:hover,.code-git-graph-row.is-selected{background:rgba(128,128,160,.13)}.code-git-graph-row svg{width:28px;height:42px;flex:0 0 28px}.git-graph-line{stroke-width:2.5;fill:none}.git-graph-node{stroke-width:2;fill:var(--panel-bg,#171725)}.git-graph-lane-0{stroke:#4f9cf9}.git-graph-lane-1{stroke:#35b779}.git-graph-lane-2{stroke:#d89b42}.git-graph-lane-3{stroke:#b17be8}.git-graph-lane-4{stroke:#e56d83}.code-git-graph-copy{display:flex;min-width:0;flex-direction:column;gap:3px}.code-git-graph-copy strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.code-git-graph-copy small,.code-git-commit-details small{color:var(--muted-color,#999);font-size:10px}.code-git-commit-details{display:flex;flex-direction:column;gap:5px;padding:10px;margin-top:8px;border:1px solid var(--border-color,#33334d);border-radius:8px;overflow-wrap:anywhere}.code-git-stash-row{display:flex;align-items:center;gap:7px;padding:7px 0;border-top:1px solid var(--border-color,#33334d)}
.code-git-diff pre{overflow:auto;max-height:420px;padding:10px;border-radius:8px;background:var(--panel-bg,#111);font:12px/1.55 ui-monospace,SFMono-Regular,monospace;white-space:pre}.code-git-diff pre span{display:block;min-height:1.55em}.git-diff-add{color:#4ade80;background:rgba(34,197,94,.10)}.git-diff-remove{color:#fb7185;background:rgba(244,63,94,.10)}.git-diff-hunk{color:#60a5fa;background:rgba(59,130,246,.10)}.git-diff-context{color:var(--muted-color,#aaa)}.code-git-stash-row span{display:flex;flex:1;min-width:0;flex-direction:column;gap:3px}.code-git-stash-row small{color:var(--muted-color,#999);font-size:10px}
.code-git-sync{display:flex;flex-direction:column;gap:7px;padding:10px;border:1px solid var(--border-color,#33334d);border-radius:9px;background:rgba(128,128,160,.04)}
.code-git-proxy-label{display:flex;flex-direction:column;gap:5px;font-size:11px;color:var(--muted-color,#9a9ab8)}.code-git-proxy-label input{box-sizing:border-box;width:100%;min-width:0;padding:8px;border:1px solid var(--border-color,#33334d);border-radius:7px;background:var(--panel-bg);color:inherit;font:inherit;font-size:12px}
.code-git-sync-actions{display:flex;gap:7px;flex-wrap:wrap}
.code-git-sync-actions button{flex:1 1 130px}
@media(max-width:600px){.code-git-sync-actions{display:grid;grid-template-columns:1fr}}
@media(max-width:600px){.code-github-results{grid-template-columns:1fr}}
@media(max-width:600px){.code-git-commit{grid-template-columns:1fr}.code-git-commit input:nth-child(3){grid-column:auto}}
.code-ide { display: grid; grid-template-columns: 250px minmax(0, 1fr); gap: 12px; align-items: stretch; }
.code-sidebar, .code-main { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--border-color, #33334d); border-radius: 12px; background: var(--panel-bg, rgba(128,128,160,0.08)); min-width: 0; }
.code-sidebar-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.code-sidebar input[type="search"], .code-sidebar input[type="text"] { padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border-color, #33334d); background: rgba(0,0,0,0.2); color: inherit; font: inherit; min-width: 0; }
.code-new-form { display: flex; gap: 6px; }
.code-new-form input { flex: 1 1 auto; }
.code-hint { color: var(--muted-color, #9a9ab8); font-size: 11px; }
.code-tree { flex: 1 1 auto; overflow-y: auto; max-height: 300px; display: flex; flex-direction: column; gap: 2px; }
.code-folder { font-size: 12px; color: var(--muted-color, #9a9ab8); padding-top: 6px; }
.code-file { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; text-align: left; background: none; border: 1px solid transparent; border-radius: 8px; padding: 6px 8px; color: inherit; cursor: pointer; font: inherit; }
.code-file:hover { background: rgba(155,140,255,0.12); }
.code-file.active { background: rgba(155,140,255,0.2); border-color: rgba(155,140,255,0.4); }
.code-file small { color: var(--muted-color, #9a9ab8); flex-shrink: 0; }
.code-tab-bar { display: flex; gap: 6px; overflow-x: auto; min-height: 32px; align-items: center; }
.code-tab { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px 8px 0 0; border: 1px solid var(--border-color, #33334d); background: none; color: inherit; cursor: pointer; font: inherit; white-space: nowrap; }
.code-tab.active { background: rgba(155,140,255,0.18); border-color: rgba(155,140,255,0.5); }
.code-tab-close { opacity: 0.6; padding: 0 2px; }
.code-tab-close:hover { opacity: 1; color: #ff6b81; }
.code-tab-empty { color: var(--muted-color, #9a9ab8); font-size: 12px; }
.code-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.code-status, .code-save-badge { color: var(--muted-color, #9a9ab8); font-size: 12px; }
.code-save-badge { margin-left: auto; }
.code-editor-container { height: 420px; overflow: hidden; border: 1px solid var(--border-color, #33334d); border-radius: 10px; background: #1e1e2e; }
.code-editor-container .cm-editor { height: 100%; font-size: 13px; }
.code-editor-container .cm-scroller { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; }
.code-preview { width: 100%; height: 420px; border: 1px solid var(--border-color, #33334d); border-radius: 10px; background: #fff; }
.code-console { border: 1px solid var(--border-color, #33334d); border-radius: 10px; background: #16161f; color: #d5d5e4; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; padding: 10px; max-height: 200px; overflow-y: auto; white-space: pre-wrap; word-break: break-word; }
.code-panel { display: flex; flex-direction: column; gap: 0; }
.code-panel-tabs { display: flex; align-items: center; gap: 6px; }
.code-panel-tab { padding: 4px 12px; border-radius: 8px 8px 0 0; border: 1px solid var(--border-color, #33334d); border-bottom: none; background: none; color: var(--muted-color, #9a9ab8); cursor: pointer; font: inherit; font-size: 12px; }
.code-panel-tab.active { color: inherit; background: rgba(155,140,255,0.14); border-color: rgba(155,140,255,0.5); }
.code-panel-spacer { flex: 1 1 auto; }
.code-panel .code-console { border-top-left-radius: 0; margin-top: -1px; }
.code-terminal { border: 1px solid var(--border-color, #33334d); border-radius: 0 10px 10px 10px; background: #101018; color: #d5d5e4; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; overflow: hidden; margin-top: -1px; }
.code-terminal-lines { max-height: 170px; overflow-y: auto; padding: 10px 10px 4px; white-space: pre-wrap; word-break: break-word; }
.code-terminal-line.cmd { color: #9b8cff; }
.code-terminal-line.err { color: #ff7b93; }
.code-terminal-line.sys { color: #7ee2a8; }
.code-terminal-line.out { color: #d5d5e4; }
.code-terminal-input-row { display: flex; align-items: center; gap: 6px; border-top: 1px solid var(--border-color, #33334d); padding: 6px 10px; }
.code-terminal-prompt { color: #7ee2a8; white-space: nowrap; }
.code-terminal-input-row input { flex: 1 1 auto; min-width: 0; background: none; border: none; outline: none; color: inherit; font: inherit; font-family: inherit; }
.code-console-line.error { color: #ff7b93; }
.code-console-line.info { color: #ffd166; }
.code-console-line.sql { color: #9b8cff; font-weight: 600; }
.code-console-line.system { color: #7ee2a8; }
.danger-action { color: #ff7b93; }
.compact-empty { padding: 16px; }
@media (max-width: 900px) { .code-ide { grid-template-columns: 1fr; } .code-editor-container, .code-preview { height: 320px; } }
`;

function ensureStyles(): void {
  if (document.getElementById("astral-code-styles")) return;
  const style = document.createElement("style");
  style.id = "astral-code-styles";
  style.textContent = STYLES;
  document.head.appendChild(style);
}
