// Code Runner -- executes JavaScript in a sandboxed Web Worker and SQL via sql.js.
// Everything runs locally: no network requests, no server.

import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";

export interface RunResult {
  ok: boolean;
  logs: string[];
  error?: string;
  result?: string;
  durationMs: number;
}

// -- JavaScript sandbox (Web Worker with console capture) ----------------------

const WORKER_SOURCE = `
self.onmessage = function (e) {
  var logs = [];
  var fmt = function (value) {
    if (typeof value === "string") return value;
    try { return JSON.stringify(value, null, 2); } catch (err) { return String(value); }
  };
  var write = function (level) {
    return function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(fmt(arguments[i]));
      logs.push(level + ": " + parts.join(" "));
    };
  };
  console.log = write("log");
  console.info = write("info");
  console.warn = write("warn");
  console.error = write("error");
  try {
    var result = eval(e.data);
    self.postMessage({ ok: true, logs: logs, result: result === undefined ? "undefined" : fmt(result) });
  } catch (err) {
    self.postMessage({ ok: false, logs: logs, error: err && err.message ? err.message : String(err) });
  }
};
`;

const WORKER_TIMEOUT_MS = 5000;

export function runJavaScript(code: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const started = performance.now();
    let worker: Worker | null = null;
    let url = "";
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      resolve(result);
    };
    try {
      const blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
      url = URL.createObjectURL(blob);
      worker = new Worker(url);
      const timer = window.setTimeout(() => {
        finish({ ok: false, logs: [], error: `Execution timed out (${WORKER_TIMEOUT_MS / 1000}s limit). Possible infinite loop.`, durationMs: performance.now() - started });
      }, WORKER_TIMEOUT_MS);
      worker.onmessage = (event: MessageEvent) => {
        window.clearTimeout(timer);
        const data = event.data as { ok: boolean; logs: string[]; error?: string; result?: string };
        finish({ ok: data.ok, logs: data.logs ?? [], error: data.error, result: data.result, durationMs: performance.now() - started });
      };
      worker.onerror = (event) => {
        window.clearTimeout(timer);
        finish({ ok: false, logs: [], error: event.message || "Worker error.", durationMs: performance.now() - started });
      };
      worker.postMessage(code);
    } catch (error) {
      finish({ ok: false, logs: [], error: error instanceof Error ? error.message : "Could not start the sandbox.", durationMs: performance.now() - started });
    }
  });
}

// -- SQL runner (sql.js, same runtime as the SQLite Explorer) ------------------

let sqlJsRuntime: SqlJsStatic | null = null;

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (sqlJsRuntime) return sqlJsRuntime;
  sqlJsRuntime = await initSqlJs({ locateFile: (file) => `https://sql.js.org/dist/${file}` });
  return sqlJsRuntime;
}

export interface SqlRunResult {
  ok: boolean;
  statements: Array<{ columns: string[]; rows: unknown[][] }>;
  error?: string;
  durationMs: number;
}

export async function runSql(code: string): Promise<SqlRunResult> {
  const started = performance.now();
  try {
    const SQL = await loadSqlJs();
    const db: Database = new SQL.Database();
    try {
      const results = db.exec(code);
      const statements = results.map((r) => ({ columns: r.columns, rows: r.values as unknown[][] }));
      return { ok: true, statements, durationMs: performance.now() - started };
    } finally {
      db.close();
    }
  } catch (error) {
    return { ok: false, statements: [], error: error instanceof Error ? error.message : "SQL execution failed.", durationMs: performance.now() - started };
  }
}

// -- JSON tool ------------------------------------------------------------------

export interface JsonToolResult {
  ok: boolean;
  output: string;
  error?: string;
}

export function formatJson(code: string): JsonToolResult {
  try {
    const parsed: unknown = JSON.parse(code);
    return { ok: true, output: JSON.stringify(parsed, null, 2) };
  } catch (error) {
    return { ok: false, output: "", error: error instanceof Error ? error.message : "Invalid JSON." };
  }
}

export function minifyJson(code: string): JsonToolResult {
  try {
    const parsed: unknown = JSON.parse(code);
    return { ok: true, output: JSON.stringify(parsed) };
  } catch (error) {
    return { ok: false, output: "", error: error instanceof Error ? error.message : "Invalid JSON." };
  }
}
