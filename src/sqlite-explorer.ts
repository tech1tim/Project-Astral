// SQLite Explorer -- open and query any .db file via sql.js.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/57
//
// Wire-up: see SQLITE_EXPLORER_INTEGRATION.md at the repo root for the
// small main.ts edits that import these exports and register the page.
// The integration is applied by scripts/integrate_sqlite_explorer.py.

import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";

export interface SqliteTableInfo {
  name: string;
  rowCount: number;
  sql: string;
}

export interface SqliteQueryResult {
  columns: string[];
  rows: unknown[][];
  affectedRows?: number;
  error?: string;
  durationMs: number;
}

export interface SqliteExplorerState {
  loaded: boolean;
  loading: boolean;
  fileName: string;
  fileSize: number;
  tables: SqliteTableInfo[];
  activeTable: string | null;
  browsePage: number;
  browsePageSize: number;
  browseColumns: string[];
  browseRows: unknown[][];
  browseTotalRows: number;
  sqlInput: string;
  sqlResults: SqliteQueryResult[];
  allowWrites: boolean;
  busy: boolean;
  status: string;
  recentQueries: string[];
}

export interface SqliteExplorerContext {
  app: HTMLDivElement;
  render: () => void;
}

// sql.js is loaded once per session and cached.
let SQL: SqlJsStatic | null = null;

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (SQL) return SQL;
  // locateFile: the WASM file. For the dev server this works against the
  // sql.js CDN. For production builds, configure Vite to copy the .wasm
  // file from node_modules into the assets directory and point locateFile
  // at that path -- the maintainer should verify this before shipping.
  SQL = await initSqlJs({ locateFile: (file) => `https://sql.js.org/dist/${file}` });
  return SQL;
}

// The Database instance is held in module scope (not in state) because it's
// not serializable. State holds metadata only.
let dbInstance: Database | null = null;

export function createSqliteExplorerState(): SqliteExplorerState {
  return {
    loaded: false,
    loading: false,
    fileName: "",
    fileSize: 0,
    tables: [],
    activeTable: null,
    browsePage: 0,
    browsePageSize: 100,
    browseColumns: [],
    browseRows: [],
    browseTotalRows: 0,
    sqlInput: "",
    sqlResults: [],
    allowWrites: false,
    busy: false,
    status: "Drop a .db / .sqlite / .sqlite3 file to begin.",
    recentQueries: readRecentQueries(),
  };
}

function readRecentQueries(): string[] {
  try {
    const raw = localStorage.getItem("astral-sqlite-recent");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, 20) : [];
  } catch { return []; }
}

function writeRecentQueries(queries: string[]): void {
  try { localStorage.setItem("astral-sqlite-recent", JSON.stringify(queries.slice(0, 20))); } catch { /* optional */ }
}

function pushRecentQuery(state: SqliteExplorerState, sql: string): void {
  const trimmed = sql.trim();
  if (!trimmed) return;
  state.recentQueries = [trimmed, ...state.recentQueries.filter((q) => q !== trimmed)].slice(0, 20);
  writeRecentQueries(state.recentQueries);
}

// -- File loading -------------------------------------------------------------

export async function openSqliteFile(state: SqliteExplorerState, file: File, ctx: SqliteExplorerContext): Promise<void> {
  state.loading = true;
  state.busy = true;
  state.status = `Loading ${file.name}…`;
  ctx.render();
  try {
    const sql = await loadSqlJs();
    const buffer = await file.arrayBuffer();
    if (dbInstance) { try { dbInstance.close(); } catch { /* ignore */ } }
    dbInstance = new sql.Database(new Uint8Array(buffer));
    state.loaded = true;
    state.fileName = file.name;
    state.fileSize = file.size;
    state.activeTable = null;
    state.browsePage = 0;
    state.browseColumns = [];
    state.browseRows = [];
    state.browseTotalRows = 0;
    state.sqlResults = [];
    state.tables = listTables(dbInstance);
    state.status = `Loaded ${file.name} (${formatBytes(file.size)}). ${state.tables.length} table(s).`;
  } catch (error) {
    state.status = error instanceof Error ? `Failed to load: ${error.message}` : "Failed to load the database file.";
    state.loaded = false;
  } finally {
    state.loading = false;
    state.busy = false;
    ctx.render();
  }
}

export function listTables(db: Database): SqliteTableInfo[] {
  const result = db.exec("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name");
  if (!result.length) return [];
  const tables: SqliteTableInfo[] = [];
  for (const row of result[0].values) {
    const name = String(row[0]);
    const sql = String(row[1] ?? "");
    let rowCount = 0;
    try {
      const countResult = db.exec(`SELECT COUNT(*) FROM "${name.replace(/"/g, '""')}"`);
      if (countResult.length) rowCount = Number(countResult[0].values[0][0]);
    } catch { /* skip tables we can't count */ }
    tables.push({ name, rowCount, sql });
  }
  return tables;
}

// -- Browsing -----------------------------------------------------------------

export function browseTable(state: SqliteExplorerState, tableName: string, ctx: SqliteExplorerContext): void {
  if (!dbInstance) return;
  state.busy = true;
  state.activeTable = tableName;
  state.browsePage = 0;
  state.status = `Browsing ${tableName}…`;
  ctx.render();
  try {
    const escaped = tableName.replace(/"/g, '""');
    const countResult = dbInstance.exec(`SELECT COUNT(*) FROM "${escaped}"`);
    state.browseTotalRows = countResult.length ? Number(countResult[0].values[0][0]) : 0;
    loadBrowsePage(state);
    state.status = `Showing ${state.browseRows.length} of ${state.browseTotalRows} rows from ${tableName}.`;
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not browse this table.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export function browsePage(state: SqliteExplorerState, page: number, ctx: SqliteExplorerContext): void {
  if (!dbInstance || !state.activeTable) return;
  const maxPage = Math.max(0, Math.ceil(state.browseTotalRows / state.browsePageSize) - 1);
  state.browsePage = Math.max(0, Math.min(page, maxPage));
  state.busy = true;
  ctx.render();
  try {
    loadBrowsePage(state);
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not load this page.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

function loadBrowsePage(state: SqliteExplorerState): void {
  if (!dbInstance || !state.activeTable) return;
  const escaped = state.activeTable.replace(/"/g, '""');
  const offset = state.browsePage * state.browsePageSize;
  const dataResult = dbInstance.exec(`SELECT * FROM "${escaped}" LIMIT ${state.browsePageSize} OFFSET ${offset}`);
  if (dataResult.length) {
    state.browseColumns = dataResult[0].columns;
    state.browseRows = dataResult[0].values;
  } else {
    state.browseColumns = [];
    state.browseRows = [];
  }
}

// -- SQL console --------------------------------------------------------------

export function runSql(state: SqliteExplorerState, ctx: SqliteExplorerContext): void {
  if (!dbInstance) return;
  const sql = state.sqlInput.trim();
  if (!sql) return;
  if (!state.allowWrites && /^\s*(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE|ATTACH|DETACH)\b/i.test(sql)) {
    state.sqlResults = [{ columns: [], rows: [], affectedRows: 0, error: "Write operations are disabled. Enable 'Allow writes' to run this query.", durationMs: 0 }];
    ctx.render();
    return;
  }
  state.busy = true;
  state.status = "Running query…";
  ctx.render();
  const startedAt = performance.now();
  try {
    pushRecentQuery(state, sql);
    const results: SqliteQueryResult[] = [];
    const trimmedLower = sql.toLowerCase();
    const isReadOnlySelect = trimmedLower.startsWith("select") || trimmedLower.startsWith("with") || trimmedLower.startsWith("explain") || trimmedLower.startsWith("pragma");
    if (isReadOnlySelect) {
      const execResults = dbInstance.exec(sql);
      for (const r of execResults) {
        results.push({ columns: r.columns, rows: r.values, durationMs: performance.now() - startedAt });
      }
    } else {
      dbInstance.run(sql);
      const changes = dbInstance.getRowsModified();
      results.push({ columns: [], rows: [], affectedRows: changes, durationMs: performance.now() - startedAt });
      // Refresh tables in case schema changed
      state.tables = listTables(dbInstance);
    }
    if (!results.length) results.push({ columns: [], rows: [], durationMs: performance.now() - startedAt });
    state.sqlResults = results;
    state.status = `Query completed in ${Math.round(results[0].durationMs)} ms.`;
  } catch (error) {
    state.sqlResults = [{ columns: [], rows: [], error: error instanceof Error ? error.message : "Query failed.", durationMs: performance.now() - startedAt }];
    state.status = "Query failed.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

// -- Export -------------------------------------------------------------------

export function exportResultAsCsv(result: SqliteQueryResult): string {
  if (!result.columns.length) return "";
  const escape = (val: unknown) => {
    const s = val === null || val === undefined ? "" : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [result.columns.join(","), ...result.rows.map((r) => r.map(escape).join(","))].join("\n");
}

export function exportResultAsJson(result: SqliteQueryResult): string {
  if (!result.columns.length) return "[]";
  const objects = result.rows.map((r) => {
    const obj: Record<string, unknown> = {};
    result.columns.forEach((c, i) => { obj[c] = r[i]; });
    return obj;
  });
  return JSON.stringify(objects, null, 2);
}

export function downloadExport(name: string, content: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// -- Close --------------------------------------------------------------------

export function closeDatabase(state: SqliteExplorerState, ctx: SqliteExplorerContext): void {
  if (dbInstance) {
    try { dbInstance.close(); } catch { /* ignore */ }
    dbInstance = null;
  }
  const fresh = createSqliteExplorerState();
  Object.assign(state, fresh);
  ctx.render();
}

// -- Formatting helpers -------------------------------------------------------

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

// -- Rendering ----------------------------------------------------------------

export function renderSqliteExplorerPage(state: SqliteExplorerState, escapeHtml: (s: string) => string): string {
  return `<div class="page-heading"><div><p class="eyebrow">ASTRAL MODULE / SQLITE EXPLORER · ISSUE #57</p><h1>SQLite Explorer</h1><p class="lead">Open any .db / .sqlite / .sqlite3 file and inspect tables, browse rows, and run SQL — all locally via the existing sql.js dependency.</p></div><span class="module-icon large-icon">▤</span></div>
    ${renderFilePanel(state, escapeHtml)}
    ${state.loaded ? renderTablesPanel(state, escapeHtml) : ""}
    ${state.activeTable ? renderBrowsePanel(state, escapeHtml) : ""}
    ${state.loaded ? renderSqlConsolePanel(state, escapeHtml) : ""}
    <p class="helper-copy">Powered by <a href="https://github.com/sql-js/sql.js" target="_blank" rel="noreferrer">sql.js</a> (already a dependency of the Maps module). The database is loaded into memory; nothing is uploaded.</p>`;
}

function renderFilePanel(state: SqliteExplorerState, escapeHtml: (s: string) => string): string {
  if (state.loaded) {
    return `<section class="panel sqlite-file-panel"><div class="panel-heading"><div><h3>Loaded database</h3><p>${escapeHtml(state.fileName)} · ${formatBytes(state.fileSize)} · ${state.tables.length} table(s)</p></div><button type="button" class="small-action danger-action" data-action="sqlite-close">Close database</button></div><p class="helper-copy" role="status">${escapeHtml(state.status)}</p></section>`;
  }
  return `<section class="panel sqlite-file-panel"><div class="panel-heading"><div><h3>Open a database</h3><p>Drop a .db / .sqlite / .sqlite3 file here, or click to choose.</p></div></div>
    <label class="drop-zone" id="sqlite-drop-zone"><input id="sqlite-file-input" type="file" accept=".db,.sqlite,.sqlite3,application/octet-stream" /><span class="upload-symbol">↑</span><strong>Choose a database file</strong><small>Loaded into memory locally · nothing uploaded</small><span class="upload-button">Choose file</span></label>
    <p class="helper-copy" role="status">${escapeHtml(state.status)}</p></section>`;
}

function renderTablesPanel(state: SqliteExplorerState, escapeHtml: (s: string) => string): string {
  const rows = state.tables.map((t) => `<tr><td><button class="small-action" data-action="sqlite-browse-table" data-table="${escapeHtml(t.name)}">${escapeHtml(t.name)}</button></td><td>${t.rowCount.toLocaleString()}</td><td><code>${escapeHtml(t.sql)}</code></td></tr>`).join("");
  return `<section class="panel sqlite-tables-panel"><div class="panel-heading"><div><h3>Tables</h3><p>Click a table name to browse its rows.</p></div></div><table class="sqlite-tables"><thead><tr><th>Name</th><th>Rows</th><th>Schema</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function renderBrowsePanel(state: SqliteExplorerState, escapeHtml: (s: string) => string): string {
  const totalPages = Math.max(1, Math.ceil(state.browseTotalRows / state.browsePageSize));
  const currentPage = state.browsePage + 1;
  const headerCells = state.browseColumns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
  const bodyRows = state.browseRows.map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(v === null || v === undefined ? "NULL" : String(v))}</td>`).join("")}</tr>`).join("");
  return `<section class="panel sqlite-browse-panel"><div class="panel-heading"><div><h3>Browsing: ${escapeHtml(state.activeTable ?? "")}</h3><p>${state.browseRows.length} rows on this page · ${state.browseTotalRows.toLocaleString()} total · page ${currentPage} of ${totalPages}</p></div><div><button type="button" class="small-action" data-action="sqlite-browse-prev" ${state.browsePage === 0 ? "disabled" : ""}>← Prev</button><button type="button" class="small-action" data-action="sqlite-browse-next" ${state.browsePage >= totalPages - 1 ? "disabled" : ""}>Next →</button></div></div><div class="sqlite-table-wrap"><table class="sqlite-browse"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div></section>`;
}

function renderSqlConsolePanel(state: SqliteExplorerState, escapeHtml: (s: string) => string): string {
  const results = state.sqlResults.map((r, i) => renderQueryResult(r, i, escapeHtml)).join("");
  const recentButtons = state.recentQueries.slice(0, 10).map((q, i) => `<button type="button" class="small-action" data-action="sqlite-recent" data-index="${i}" title="${escapeHtml(q)}">${escapeHtml(q.slice(0, 60))}${q.length > 60 ? "…" : ""}</button>`).join("");
  return `<section class="panel sqlite-console-panel"><div class="panel-heading"><div><h3>SQL console</h3><p>Run any SQL against the loaded database. Ctrl+Enter to execute.</p></div><label class="semantic-toggle"><input id="sqlite-allow-writes" type="checkbox" ${state.allowWrites ? "checked" : ""} /><span>Allow write operations (INSERT / UPDATE / DELETE / DDL)</span></label></div>
    <textarea id="sqlite-sql-input" rows="6" placeholder="SELECT * FROM sqlite_master LIMIT 10;" ${state.busy ? "disabled" : ""}>${escapeHtml(state.sqlInput)}</textarea>
    <div class="sqlite-console-actions"><button type="button" class="primary-button" data-action="sqlite-run" ${state.busy ? "disabled" : ""}>Run query</button><button type="button" class="small-action" data-action="sqlite-clear-sql">Clear</button></div>
    ${state.recentQueries.length ? `<div class="sqlite-recent"><strong>Recent:</strong>${recentButtons}</div>` : ""}
    <p class="helper-copy" role="status">${escapeHtml(state.status)}</p>
    <div class="sqlite-results">${results}</div></section>`;
}

function renderQueryResult(result: SqliteQueryResult, index: number, escapeHtml: (s: string) => string): string {
  if (result.error) {
    return `<div class="sqlite-result-error"><strong>Error:</strong> ${escapeHtml(result.error)}</div>`;
  }
  if (result.affectedRows !== undefined) {
    return `<div class="sqlite-result-info"><strong>${result.affectedRows} row(s) affected.</strong> Query completed in ${Math.round(result.durationMs)} ms.</div>`;
  }
  if (!result.columns.length) {
    return `<div class="sqlite-result-info">Query completed in ${Math.round(result.durationMs)} ms. No rows returned.</div>`;
  }
  const headerCells = result.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
  const bodyRows = result.rows.map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(v === null || v === undefined ? "NULL" : String(v))}</td>`).join("")}</tr>`).join("");
  return `<div class="sqlite-result"><div class="sqlite-result-bar"><strong>${result.rows.length} row(s)</strong> · ${Math.round(result.durationMs)} ms<button type="button" class="small-action" data-action="sqlite-export-csv" data-index="${index}">Export CSV</button><button type="button" class="small-action" data-action="sqlite-export-json" data-index="${index}">Export JSON</button></div><div class="sqlite-table-wrap"><table class="sqlite-result-table"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div></div>`;
}

// -- Event binding ------------------------------------------------------------

export function bindSqliteExplorerEvents(state: SqliteExplorerState, ctx: SqliteExplorerContext): void {
  const { app } = ctx;
  // File input + drop zone
  const fileInput = app.querySelector<HTMLInputElement>("#sqlite-file-input");
  fileInput?.addEventListener("change", () => {
    if (fileInput.files?.[0]) void openSqliteFile(state, fileInput.files[0], ctx);
  });
  const dropZone = app.querySelector<HTMLLabelElement>("#sqlite-drop-zone");
  dropZone?.addEventListener("dragover", (event) => { event.preventDefault(); dropZone.classList.add("drag-over"); });
  dropZone?.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone?.addEventListener("drop", (event) => {
    event.preventDefault(); dropZone.classList.remove("drag-over");
    const file = event.dataTransfer?.files?.[0];
    if (file) void openSqliteFile(state, file, ctx);
  });

  // Close database
  app.querySelector<HTMLButtonElement>('[data-action="sqlite-close"]')?.addEventListener("click", () => closeDatabase(state, ctx));

  // Browse table
  app.querySelectorAll<HTMLButtonElement>('[data-action="sqlite-browse-table"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const tableName = btn.dataset.table;
      if (tableName) browseTable(state, tableName, ctx);
    });
  });

  // Pagination
  app.querySelector<HTMLButtonElement>('[data-action="sqlite-browse-prev"]')?.addEventListener("click", () => browsePage(state, state.browsePage - 1, ctx));
  app.querySelector<HTMLButtonElement>('[data-action="sqlite-browse-next"]')?.addEventListener("click", () => browsePage(state, state.browsePage + 1, ctx));

  // SQL input
  const sqlInput = app.querySelector<HTMLTextAreaElement>("#sqlite-sql-input");
  sqlInput?.addEventListener("input", () => { state.sqlInput = sqlInput.value; });
  sqlInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      runSql(state, ctx);
    }
  });

  // Allow writes toggle
  app.querySelector<HTMLInputElement>("#sqlite-allow-writes")?.addEventListener("change", (event) => {
    state.allowWrites = (event.currentTarget as HTMLInputElement).checked;
  });

  // Run query
  app.querySelector<HTMLButtonElement>('[data-action="sqlite-run"]')?.addEventListener("click", () => runSql(state, ctx));

  // Clear SQL
  app.querySelector<HTMLButtonElement>('[data-action="sqlite-clear-sql"]')?.addEventListener("click", () => {
    state.sqlInput = "";
    state.sqlResults = [];
    ctx.render();
  });

  // Recent queries
  app.querySelectorAll<HTMLButtonElement>('[data-action="sqlite-recent"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index);
      if (Number.isInteger(idx) && state.recentQueries[idx]) {
        state.sqlInput = state.recentQueries[idx];
        ctx.render();
      }
    });
  });

  // Export
  app.querySelectorAll<HTMLButtonElement>('[data-action="sqlite-export-csv"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index);
      const result = state.sqlResults[idx];
      if (result) downloadExport(`${state.fileName}-query-${idx + 1}.csv`, exportResultAsCsv(result), "text/csv");
    });
  });
  app.querySelectorAll<HTMLButtonElement>('[data-action="sqlite-export-json"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index);
      const result = state.sqlResults[idx];
      if (result) downloadExport(`${state.fileName}-query-${idx + 1}.json`, exportResultAsJson(result), "application/json");
    });
  });
}
