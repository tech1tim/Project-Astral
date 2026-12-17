// Astral Code Terminal -- simulated offline shell over the code workspace.
// Commands operate on the IndexedDB-backed workspace paths. Includes a
// sandboxed `node` command (Web Worker eval) and `run` for workspace scripts.

import { listWorkspaceFiles, saveWorkspaceFile, createWorkspaceFile, deleteWorkspaceFile, formatBytes, type WorkspaceFile } from "./code-workspace";
import { runJavaScript, type RunResult } from "./code-runner";

export interface TerminalLine {
  kind: "cmd" | "out" | "err" | "sys";
  text: string;
}

export interface TerminalSession {
  lines: TerminalLine[];
  cwd: string;      // virtual path, always starts with "/"
  history: string[];
}

export function createTerminalSession(): TerminalSession {
  return {
    lines: [{ kind: "sys", text: "Astral Terminal \u2014 offline shell over the Astral Code workspace. Type 'help' for commands." }],
    cwd: "/",
    history: [],
  };
}

// -- Path helpers ---------------------------------------------------------------

function normalize(raw: string): string {
  const parts: string[] = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") { parts.pop(); continue; }
    parts.push(part);
  }
  return "/" + parts.join("/");
}

export function resolvePath(cwd: string, arg: string | undefined): string {
  if (arg === undefined || arg === "" || arg === ".") return normalize(cwd);
  if (arg === "~") return "/";
  if (arg.startsWith("/")) return normalize(arg);
  return normalize(`${cwd === "/" ? "" : cwd}/${arg}`);
}

/** Workspace paths are stored without a leading slash; terminal paths have one. */
function toStorePath(path: string): string {
  return normalize(path).slice(1);
}

function tokenize(input: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (const ch of input) {
    if (ch === '"') { quoted = !quoted; continue; }
    if (ch === " " && !quoted) {
      if (current) out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current) out.push(current);
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function fileByPath(path: string): Promise<WorkspaceFile | undefined> {
  const storePath = toStorePath(path);
  const files = await listWorkspaceFiles();
  return files.find((f) => f.path === storePath);
}

interface DirListing {
  dirs: string[];
  files: WorkspaceFile[];
}

async function listDir(dir: string): Promise<DirListing> {
  const files = await listWorkspaceFiles();
  const prefix = dir === "/" ? "" : toStorePath(dir) + "/";
  const dirs = new Set<string>();
  const direct: WorkspaceFile[] = [];
  for (const f of files) {
    if (!f.path.startsWith(prefix)) continue;
    const rest = f.path.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash === -1) direct.push(f);
    else dirs.add(rest.slice(0, slash));
  }
  return { dirs: [...dirs].sort(), files: direct.sort((a, b) => a.path.localeCompare(b.path)) };
}

async function dirExists(path: string): Promise<boolean> {
  if (path === "/") return true;
  const listing = await listDir(path);
  return listing.dirs.length > 0 || listing.files.length > 0;
}

function truncate(text: string, limit = 4000): string {
  if (text.length <= limit) return text;
  return text.slice(0, limit) + `\n\u2026 (${formatBytes(text.length - limit)} more truncated)`;
}

// -- Command registry ------------------------------------------------------------

type CommandHandler = (args: string[], session: TerminalSession) => Promise<string | void>;

interface CommandDef {
  desc: string;
  run: CommandHandler;
}

const COMMANDS: Record<string, CommandDef> = {
  help: {
    desc: "list available commands",
    run: async () => Object.keys(COMMANDS).sort().map((name) => `  ${name.padEnd(10)} ${COMMANDS[name].desc}`).join("\n"),
  },
  ls: {
    desc: "list workspace entries in a directory",
    run: async (args, session) => {
      const dir = resolvePath(session.cwd, args[0]);
      const listing = await listDir(dir);
      const prefixLen = dir === "/" ? 0 : toStorePath(dir).length + 1;
      const lines = [
        ...listing.dirs.map((d) => `${d}/`),
        ...listing.files.map((f) => `${f.path.slice(prefixLen)}  (${formatBytes(f.content.length)})`),
      ];
      return lines.length ? lines.join("\n") : "(empty)";
    },
  },
  cd: {
    desc: "change the current directory",
    run: async (args, session) => {
      const target = resolvePath(session.cwd, args[0] ?? "~");
      if (!(await dirExists(target))) throw new Error(`cd: no such directory: ${args[0] ?? target}`);
      session.cwd = target;
    },
  },
  pwd: {
    desc: "print the current directory",
    run: async (_args, session) => session.cwd,
  },
  cat: {
    desc: "print file contents",
    run: async (args) => {
      if (!args.length) throw new Error("cat: missing file argument");
      const out: string[] = [];
      for (const arg of args) {
        const file = await fileByPath(arg);
        if (!file) throw new Error(`cat: no such file: ${arg}`);
        if (out.length) out.push("");
        out.push(truncate(file.content));
      }
      return out.join("\n");
    },
  },
  head: {
    desc: "print the first lines of a file (head [-n N] file)",
    run: async (args) => {
      let count = 10;
      let target = "";
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-n") { count = Math.max(1, Number(args[i + 1]) || 10); i++; continue; }
        target = args[i];
      }
      const file = await fileByPath(target);
      if (!file) throw new Error(`head: no such file: ${target}`);
      return file.content.split("\n").slice(0, count).join("\n");
    },
  },
  tail: {
    desc: "print the last lines of a file (tail [-n N] file)",
    run: async (args) => {
      let count = 10;
      let target = "";
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "-n") { count = Math.max(1, Number(args[i + 1]) || 10); i++; continue; }
        target = args[i];
      }
      const file = await fileByPath(target);
      if (!file) throw new Error(`tail: no such file: ${target}`);
      const lines = file.content.split("\n");
      return lines.slice(Math.max(0, lines.length - count)).join("\n");
    },
  },
  wc: {
    desc: "count lines, words and characters of a file",
    run: async (args) => {
      const file = await fileByPath(args[0] ?? "");
      if (!file) throw new Error(`wc: no such file: ${args[0] ?? ""}`);
      const lines = file.content.split("\n").length;
      const words = file.content.split(/\s+/).filter(Boolean).length;
      return `${lines} lines  ${words} words  ${file.content.length} chars  ${file.path}`;
    },
  },
  grep: {
    desc: "search a pattern in files (grep [-i] pattern [file...])",
    run: async (args) => {
      let caseInsensitive = false;
      const rest: string[] = [];
      for (const arg of args) {
        if (arg === "-i") { caseInsensitive = true; continue; }
        rest.push(arg);
      }
      const pattern = rest.shift();
      if (!pattern) throw new Error("grep: missing pattern");
      const all = await listWorkspaceFiles();
      const targets = rest.length
        ? (await Promise.all(rest.map((r) => fileByPath(r)))).filter((f): f is WorkspaceFile => !!f)
        : all;
      if (!targets.length) throw new Error("grep: no matching files");
      const matcher = new RegExp(escapeRegExp(pattern), caseInsensitive ? "i" : "");
      const out: string[] = [];
      for (const file of targets) {
        const hits = file.content.split("\n")
          .map((line, idx) => ({ line, idx }))
          .filter((entry) => matcher.test(entry.line))
          .slice(0, 50)
          .map((entry) => `${file.path}:${entry.idx + 1}: ${entry.line.trim()}`);
        out.push(...hits);
      }
      return out.length ? out.join("\n") : "no matches";
    },
  },
  find: {
    desc: "find workspace paths containing text",
    run: async (args) => {
      const needle = (args[0] ?? "").toLowerCase();
      if (!needle) throw new Error("find: missing search text");
      const all = await listWorkspaceFiles();
      const hits = all.filter((f) => f.path.toLowerCase().includes(needle)).map((f) => f.path);
      return hits.length ? hits.join("\n") : "no matches";
    },
  },
  tree: {
    desc: "print the workspace as a tree",
    run: async (args) => {
      const root = resolvePath("/", args[0]);
      const all = await listWorkspaceFiles();
      const rootPrefix = root === "/" ? "" : toStorePath(root) + "/";
      const relevant = all.filter((f) => f.path.startsWith(rootPrefix)).sort((a, b) => a.path.localeCompare(b.path));
      if (!relevant.length) return "(empty)";
      const out: string[] = [];
      const drawn = new Set<string>();
      for (const f of relevant) {
        const segments = f.path.slice(rootPrefix.length).split("/");
        let cumulative = rootPrefix;
        for (let i = 0; i < segments.length; i++) {
          cumulative += segments[i];
          const isFile = i === segments.length - 1;
          const label = `${"\u2502  ".repeat(i)}\u251c\u2500 ${segments[i]}${isFile ? "" : "/"}${isFile ? ` (${formatBytes(f.content.length)})` : ""}`;
          if (!drawn.has(cumulative)) { out.push(label); drawn.add(cumulative); }
          cumulative += "/";
        }
      }
      return out.join("\n");
    },
  },
  touch: {
    desc: "create empty files",
    run: async (args) => {
      if (!args.length) throw new Error("touch: missing file argument");
      for (const arg of args) {
        const path = toStorePath(arg);
        if (!path) throw new Error("touch: invalid path");
        if (await fileByPath(arg)) continue;
        await createWorkspaceFile(path, "");
      }
    },
  },
  mkdir: {
    desc: "create a directory (via a .gitkeep marker file)",
    run: async (args) => {
      if (!args.length) throw new Error("mkdir: missing directory argument");
      for (const arg of args) {
        const dir = resolvePath("/", arg);
        const marker = toStorePath(dir) + "/.gitkeep";
        if (await fileByPath(marker)) continue;
        await createWorkspaceFile(marker, "");
      }
    },
  },
  rm: {
    desc: "delete files, or a whole directory tree",
    run: async (args) => {
      if (!args.length) throw new Error("rm: missing file argument");
      const all = await listWorkspaceFiles();
      for (const arg of args) {
        const target = resolvePath("/", arg);
        if (target === "/") throw new Error("rm: refusing to remove the workspace root");
        const file = await fileByPath(target);
        if (file) { await deleteWorkspaceFile(file.id); continue; }
        const prefix = toStorePath(target) + "/";
        const under = all.filter((f) => f.path.startsWith(prefix));
        if (!under.length) throw new Error(`rm: no such file or directory: ${arg}`);
        for (const f of under) await deleteWorkspaceFile(f.id);
      }
    },
  },
  cp: {
    desc: "copy a file to a new path",
    run: async (args) => {
      if (args.length < 2) throw new Error("cp: usage: cp <source> <destination>");
      const source = await fileByPath(args[0]);
      if (!source) throw new Error(`cp: no such file: ${args[0]}`);
      if (await fileByPath(args[1])) throw new Error(`cp: destination already exists: ${args[1]}`);
      await createWorkspaceFile(toStorePath(args[1]), source.content);
    },
  },
  mv: {
    desc: "move/rename a file",
    run: async (args) => {
      if (args.length < 2) throw new Error("mv: usage: mv <source> <destination>");
      const source = await fileByPath(args[0]);
      if (!source) throw new Error(`mv: no such file: ${args[0]}`);
      if (await fileByPath(args[1])) throw new Error(`mv: destination already exists: ${args[1]}`);
      await createWorkspaceFile(toStorePath(args[1]), source.content);
      await deleteWorkspaceFile(source.id);
    },
  },
  echo: {
    desc: "print text, or write it to a file (echo hi > notes.txt)",
    run: async (args) => {
      let redirect = "";
      let append = false;
      const parts: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === ">") { redirect = args[i + 1] ?? ""; append = false; i++; continue; }
        if (args[i] === ">>") { redirect = args[i + 1] ?? ""; append = true; i++; continue; }
        parts.push(args[i]);
      }
      const text = parts.join(" ");
      if (redirect) {
        const storePath = toStorePath(redirect);
        const existing = await fileByPath(redirect);
        const next = append && existing ? `${existing.content}\n${text}` : text;
        if (existing) { existing.content = next; await saveWorkspaceFile(existing); }
        else await createWorkspaceFile(storePath, next);
      }
      return text;
    },
  },
  node: {
    desc: "evaluate JavaScript in the sandboxed runner (node 1 + 2)",
    run: async (args) => {
      const code = args.join(" ");
      if (!code) throw new Error("node: missing expression");
      const result: RunResult = await runJavaScript(code);
      const out: string[] = [...result.logs];
      if (result.ok) out.push(result.result === undefined || result.result === "undefined" ? "undefined" : result.result);
      else throw new Error(result.error ?? "Evaluation failed.");
      return out.join("\n");
    },
  },
  run: {
    desc: "execute a workspace .js file in the sandbox (run welcome.js)",
    run: async (args) => {
      const file = await fileByPath(args[0] ?? "");
      if (!file) throw new Error(`run: no such file: ${args[0] ?? ""}`);
      if (!/\.(js|mjs|cjs)$/.test(file.path)) throw new Error("run: only .js/.mjs/.cjs files can be executed");
      const result: RunResult = await runJavaScript(file.content);
      const out: string[] = [...result.logs];
      if (result.ok) out.push(`\u2713 finished in ${result.durationMs.toFixed(1)} ms`);
      else throw new Error(result.error ?? "Execution failed.");
      return out.join("\n");
    },
  },
  du: {
    desc: "show total workspace size",
    run: async () => {
      const all = await listWorkspaceFiles();
      const total = all.reduce((sum, f) => sum + f.content.length, 0);
      return `${all.length} file(s), ${formatBytes(total)} total`;
    },
  },
  date: {
    desc: "print the current local date and time",
    run: async () => new Date().toString(),
  },
  whoami: {
    desc: "print the current user",
    run: async () => "astral",
  },
  history: {
    desc: "list previously entered commands",
    run: async (_args, session) => session.history.length
      ? session.history.map((cmd, idx) => `  ${idx + 1}  ${cmd}`).join("\n")
      : "(no history yet)",
  },
  about: {
    desc: "about this terminal",
    run: async () => "Astral Terminal \u2014 part of Astral Code. A simulated shell over the offline workspace: no network, no real filesystem, everything stays on this device.",
  },
  clear: {
    desc: "clear the terminal screen",
    run: async () => undefined,
  },
};

export const TERMINAL_COMMAND_NAMES = Object.keys(COMMANDS).sort();

/** Execute one input line against the session, appending output lines. */
export async function executeCommand(session: TerminalSession, input: string): Promise<void> {
  const trimmed = input.trim();
  session.lines.push({ kind: "cmd", text: `${session.cwd} $ ${trimmed}` });
  if (!trimmed) return;
  session.history.push(trimmed);
  const tokens = tokenize(trimmed);
  const name = tokens[0].toLowerCase();
  const args = tokens.slice(1);
  if (name === "clear") { session.lines = []; return; }
  const def = COMMANDS[name];
  if (!def) {
    session.lines.push({ kind: "err", text: `command not found: ${name}. Type 'help' for the list.` });
    return;
  }
  try {
    const output = await def.run(args, session);
    if (output !== undefined && output !== "") session.lines.push({ kind: "out", text: output });
    else if (output === "") session.lines.push({ kind: "out", text: "" });
  } catch (error) {
    session.lines.push({ kind: "err", text: error instanceof Error ? error.message : "Command failed." });
  }
}
