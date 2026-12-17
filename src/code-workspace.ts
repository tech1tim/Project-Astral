// Code Workspace -- IndexedDB-backed file storage for the offline code editor.
// Files are organized by path (e.g. "src/main.js") with language auto-detected.

export interface WorkspaceFile {
  id: string;
  path: string;        // e.g. "src/main.js" or "notes/hello.md"
  content: string;
  language: string;    // detected from extension
  createdAt: number;
  updatedAt: number;
}

const DATABASE_NAME = "project-astral-code";
export const DATABASE_VERSION = 1;
const FILE_STORE = "files";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const req = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        const store = db.createObjectStore(FILE_STORE, { keyPath: "id" });
        store.createIndex("path", "path", { unique: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open the code workspace database."));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("A workspace request failed."));
  });
}

function newId(): string {
  return (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `file-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const EXT_LANGUAGE: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", tsx: "typescript",
  html: "html", htm: "html",
  css: "css", scss: "css", less: "css",
  json: "json",
  md: "markdown", markdown: "markdown",
  sql: "sql",
  py: "python",
  txt: "text", sh: "text", bash: "text", yml: "text", yaml: "text", toml: "text", xml: "text",
};

export function detectLanguage(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return EXT_LANGUAGE[ext] ?? "text";
}

export const LANGUAGE_EXTENSIONS = ".js,.mjs,.cjs,.jsx,.ts,.tsx,.html,.htm,.css,.scss,.less,.json,.md,.markdown,.sql,.py,.txt,.sh,.bash,.yml,.yaml,.toml,.xml";

export function validatePath(path: string): { ok: boolean; error?: string } {
  const trimmed = path.trim();
  if (!trimmed) return { ok: false, error: "Enter a file path." };
  if (trimmed.length > 200) return { ok: false, error: "Path is too long." };
  if (!/^[a-zA-Z0-9_\-./]+$/.test(trimmed)) return { ok: false, error: "Path may only contain letters, numbers, _ - . and /" };
  if (trimmed.startsWith("/") || trimmed.includes("//") || trimmed.endsWith("/") || trimmed.includes("\\\\")) return { ok: false, error: "Path must be relative and must not contain empty segments or backslashes." };
  if (trimmed.split("/").some((segment) => segment === "." || segment === "..")) return { ok: false, error: "Path must not contain . or .. path segments." };
  if (!trimmed.includes(".")) return { ok: false, error: "Path must include a file extension (e.g. .js)." };
  return { ok: true };
}

export async function listWorkspaceFiles(): Promise<WorkspaceFile[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILE_STORE, "readonly");
    const files = await reqResult(tx.objectStore(FILE_STORE).getAll()) as WorkspaceFile[];
    return files.sort((a, b) => a.path.localeCompare(b.path));
  } finally { db.close(); }
}

export async function getWorkspaceFile(id: string): Promise<WorkspaceFile | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILE_STORE, "readonly");
    return await reqResult(tx.objectStore(FILE_STORE).get(id)) as WorkspaceFile | undefined;
  } finally { db.close(); }
}

export async function saveWorkspaceFile(file: WorkspaceFile): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILE_STORE, "readwrite");
    tx.objectStore(FILE_STORE).put(file);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save the file."));
    });
  } finally { db.close(); }
}


/** Save a batch of files in one IndexedDB transaction. Either every file is stored or none is. */
export async function saveWorkspaceFiles(files: WorkspaceFile[]): Promise<void> {
  const paths = new Set<string>();
  for (const file of files) {
    const check = validatePath(file.path);
    if (!check.ok) throw new Error(check.error ?? "Invalid file path.");
    if (paths.has(file.path)) throw new Error(`Duplicate path in import: ${file.path}`);
    paths.add(file.path);
  }
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILE_STORE, "readwrite");
    const store = tx.objectStore(FILE_STORE);
    for (const file of files) store.put(file);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("The project import was rolled back."));
      tx.onerror = () => reject(tx.error ?? new Error("Could not save the imported project."));
    });
  } finally { db.close(); }
}

export async function createWorkspaceFile(path: string, content: string = ""): Promise<WorkspaceFile> {
  const now = Date.now();
  const file: WorkspaceFile = { id: newId(), path: path.trim(), content, language: detectLanguage(path), createdAt: now, updatedAt: now };
  await saveWorkspaceFile(file);
  return file;
}

export async function deleteWorkspaceFile(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILE_STORE, "readwrite");
    tx.objectStore(FILE_STORE).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete the file."));
    });
  } finally { db.close(); }
}

/** Seed the workspace with example files the first time the editor is opened. */
export async function seedWorkspaceIfEmpty(): Promise<void> {
  const files = await listWorkspaceFiles();
  if (files.length > 0) return;
  await createWorkspaceFile("welcome.js", [
    "// Welcome to Astral Code -- a fully offline code editor.",
    "// Press Run (\u25b6) to execute this file in a sandboxed Web Worker.",
    "",
    "const fibonacci = (n) => n <= 1 ? n : fibonacci(n - 1) + fibonacci(n - 2);",
    "",
    "for (let i = 1; i <= 10; i++) {",
    "  console.log(`fib(${i}) = ${fibonacci(i)}`);",
    "}",
    "",
    "console.log('Everything runs locally. No network needed.');",
    "",
  ].join("\n"));
  await createWorkspaceFile("demo.sql", [
    "-- Astral Code runs SQL offline via sql.js (SQLite compiled to WASM).",
    "-- Press Run (\u25b6) to execute this script.",
    "",
    "CREATE TABLE planets (id INTEGER PRIMARY KEY, name TEXT, moons INTEGER);",
    "INSERT INTO planets (name, moons) VALUES ('Earth', 1), ('Mars', 2), ('Jupiter', 95);",
    "",
    "SELECT name, moons FROM planets WHERE moons > 1 ORDER BY moons DESC;",
    "",
  ].join("\n"));
  await createWorkspaceFile("index.html", [
    "<!DOCTYPE html>",
    "<html>",
    "<head>",
    "  <title>Astral Code Preview</title>",
    "  <style>",
    "    body { font-family: system-ui; background: #12121f; color: #e8e8f5; padding: 40px; }",
    "    h1 { color: #9b8cff; }",
    "  </style>",
    "</head>",
    "<body>",
    "  <h1>Hello from offline HTML preview</h1>",
    "  <p>Toggle Editor / Preview in the toolbar. Everything is local.</p>",
    "</body>",
    "</html>",
    "",
  ].join("\n"));
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}
