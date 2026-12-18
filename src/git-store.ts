// Git Store -- manages cloned git repositories using isomorphic-git + lightning-fs.
// Repos are stored in an IndexedDB-backed virtual filesystem.
// Tracking: new module (offline GitHub).

import http from "isomorphic-git/http/web";
import git from "isomorphic-git";
import { fs } from "./git-fs";
import { getGitHubAuth } from "./github-remote";

// lightning-fs doesn't have rm or recursive mkdir. Implement them manually.
async function rmrf(fsImpl: typeof fs, path: string): Promise<void> {
  const stat = await fsImpl.promises.stat(path).catch(() => null);
  if (!stat) return;
  if (stat.isDirectory()) {
    const entries = await fsImpl.promises.readdir(path).catch(() => [] as string[]);
    for (const name of entries) {
      await rmrf(fsImpl, path + "/" + name);
    }
    await fsImpl.promises.rmdir(path).catch(() => { /* ignore */ });
  } else {
    await fsImpl.promises.unlink(path).catch(() => { /* ignore */ });
  }
}

async function mkdirp(fsImpl: typeof fs, path: string): Promise<void> {
  const parts = path.split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current = current + "/" + part;
    await fsImpl.promises.mkdir(current).catch(() => { /* may already exist */ });
  }
}

export interface ClonedRepo {
  id: string;            // "owner/name"
  owner: string;
  name: string;
  url: string;
  clonedAt: number;
  defaultBranch: string;
  branches: string[];
  fileCount: number;
  estSizeBytes: number;
}

const META_STORE = "git-repo-metadata";
const META_DB = "project-astral-git-meta";
const META_VERSION = 1;

// -- Metadata storage (separate from lightning-fs which stores the actual git data) --

function openMetaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const req = indexedDB.open(META_DB, META_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open git metadata database."));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("A git metadata request failed."));
  });
}

export async function listClonedRepos(): Promise<ClonedRepo[]> {
  const db = await openMetaDb();
  try {
    const tx = db.transaction(META_STORE, "readonly");
    const repos = await reqResult(tx.objectStore(META_STORE).getAll()) as ClonedRepo[];
    return repos.sort((a, b) => b.clonedAt - a.clonedAt);
  } finally { db.close(); }
}

export async function getClonedRepo(id: string): Promise<ClonedRepo | undefined> {
  const db = await openMetaDb();
  try {
    const tx = db.transaction(META_STORE, "readonly");
    return await reqResult(tx.objectStore(META_STORE).get(id)) as ClonedRepo | undefined;
  } finally { db.close(); }
}

async function saveRepoMeta(repo: ClonedRepo): Promise<void> {
  const db = await openMetaDb();
  try {
    const tx = db.transaction(META_STORE, "readwrite");
    tx.objectStore(META_STORE).put(repo);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save repo metadata."));
    });
  } finally { db.close(); }
}

export async function deleteRepo(id: string): Promise<void> {
  try {
    const dir = `/git/${id}`;
    await rmrf(fs, dir);
  } catch { /* ignore fs errors during cleanup */ }
  const db = await openMetaDb();
  try {
    const tx = db.transaction(META_STORE, "readwrite");
    tx.objectStore(META_STORE).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete repo metadata."));
    });
  } finally { db.close(); }
}

export async function deleteAllRepos(): Promise<void> {
  const repos = await listClonedRepos();
  for (const repo of repos) {
    await deleteRepo(repo.id);
  }
}

export async function getTotalRepoStorage(): Promise<number> {
  const repos = await listClonedRepos();
  return repos.reduce((sum, r) => sum + r.estSizeBytes, 0);
}

// -- Clone operations --

export async function cloneRepo(url: string, owner: string, name: string, corsProxy: string, onProgress?: (event: { phase: string; loaded: number; total: number | null }) => void): Promise<ClonedRepo> {
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(name)) throw new Error("Repository owner or name contains unsupported characters.");
  const id = owner + "/" + name;
  if (await getClonedRepo(id)) throw new Error("This repository is already cloned locally. Select it from the repository list instead of cloning over it.");
  const dir = "/git/" + id;
  await rmrf(fs, dir);
  await mkdirp(fs, dir);
  try {
    await git.clone({ fs, http, dir, url, corsProxy: requireTrustedCorsProxy(corsProxy), depth: 500, singleBranch: false, onProgress: (event: { phase: string; loaded: number; total: number | null }) => onProgress?.(event) });
  } catch (error) {
    await rmrf(fs, dir);
    throw error;
  }
  const defaultBranch = await git.currentBranch({ fs, dir, fullname: false }).catch(() => "main");
  const branches = await git.listBranches({ fs, dir });
  const fileCount = await countFiles(dir);
  const estSizeBytes = await estimateDirSize(dir);
  const repo: ClonedRepo = { id, owner, name, url, clonedAt: Date.now(), defaultBranch: defaultBranch || "main", branches, fileCount, estSizeBytes };
  await saveRepoMeta(repo);
  return repo;
}

// -- Browsing operations --

export async function listFiles(repoId: string, path: string = ""): Promise<Array<{ name: string; type: "file" | "dir" }>> {
  const dir = `/git/${repoId}${path ? "/" + path : ""}`;
  const entries = await fs.promises.readdir(dir).catch(() => [] as string[]);
  const result: Array<{ name: string; type: "file" | "dir" }> = [];
  for (const name of entries) {
    if (name === ".git") continue;
    const stat = await fs.promises.stat(`${dir}/${name}`).catch(() => null);
    if (!stat) continue;
    result.push({ name, type: stat.isDirectory() ? "dir" : "file" });
  }
  return result.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function readFile(repoId: string, path: string): Promise<string> {
  const dir = `/git/${repoId}/${path}`;
  const content = await fs.promises.readFile(dir);
  return new TextDecoder().decode(content);
}

/** Write one existing repository file after strict relative-path validation. */
export async function writeRepositoryFile(repoId: string, path: string, content: string): Promise<void> {
  const segments = path.split("/");
  if (!path || path.startsWith("/") || path.includes("\\") || segments.some((part) => !part || part === "." || part === ".." || part === ".git") || /^[A-Za-z]:/.test(path)) {
    throw new Error("Enter a safe repository-relative file path.");
  }
  const fullPath = `/git/${repoId}/${path}`;
  const stat = await fs.promises.stat(fullPath).catch(() => null);
  if (!stat || stat.isDirectory()) throw new Error("The target must be an existing file inside the cloned repository.");
  await fs.promises.writeFile(fullPath, new TextEncoder().encode(content));
}

export interface CommitLogEntry {
  oid: string;
  message: string;
  author: { name: string; email: string; timestamp: number };
  parents: string[];
}

export async function getCommitLog(repoId: string, maxCount: number = 100): Promise<CommitLogEntry[]> {
  const dir = `/git/${repoId}`;
  try {
    const entries = await git.log({ fs, dir, depth: maxCount }) as Array<{ oid: string; commit: { message: string; author: { name: string; email: string; timestamp: number; timezoneOffset?: number }; parent: string[] } }>;
    return entries.map((e) => ({
      oid: e.oid,
      message: e.commit.message,
      author: { name: e.commit.author.name, email: e.commit.author.email, timestamp: e.commit.author.timestamp },
      parents: e.commit.parent ?? [],
    }));
  } catch {
    return [];
  }
}

export interface GitBranchHistoryComparison {
  baseOid: string | null;
  currentOnly: CommitLogEntry[];
  targetOnly: CommitLogEntry[];
  currentRef: string;
  targetRef: string;
}

/** Compare two local branch histories without modifying refs or the working tree. */
export async function compareLocalBranchHistories(
  repoId: string,
  currentRef: string,
  targetRef: string,
): Promise<GitBranchHistoryComparison> {
  const dir = "/git/" + repoId;
  const branches = await git.listBranches({ fs, dir });
  if (!branches.includes(currentRef) || !branches.includes(targetRef)) {
    throw new Error("Both selected branches must exist locally. Fetch remote branches first.");
  }
  if (currentRef === targetRef) throw new Error("Choose two different branches to compare.");
  const [currentLog, targetLog] = await Promise.all([
    git.log({ fs, dir, ref: currentRef, depth: 1000 }),
    git.log({ fs, dir, ref: targetRef, depth: 1000 }),
  ]) as [Array<{ oid: string; commit: { message: string; author: { name: string; email: string; timestamp: number }; parent: string[] } }>, Array<{ oid: string; commit: { message: string; author: { name: string; email: string; timestamp: number }; parent: string[] } }>];
  const targetOids = new Set(targetLog.map((entry) => entry.oid));
  const currentOids = new Set(currentLog.map((entry) => entry.oid));
  const base = currentLog.find((entry) => targetOids.has(entry.oid))?.oid ?? null;
  const toEntry = (entry: typeof currentLog[number]): CommitLogEntry => ({
    oid: entry.oid,
    message: entry.commit.message,
    author: { name: entry.commit.author.name, email: entry.commit.author.email, timestamp: entry.commit.author.timestamp },
    parents: entry.commit.parent ?? [],
  });
  return {
    baseOid: base,
    currentOnly: currentLog.filter((entry) => !targetOids.has(entry.oid)).map(toEntry),
    targetOnly: targetLog.filter((entry) => !currentOids.has(entry.oid)).map(toEntry),
    currentRef,
    targetRef,
  };
}

export async function getCommitDetails(repoId: string, oid: string): Promise<CommitLogEntry> {
  const result = await git.readCommit({ fs, dir: "/git/" + repoId, oid });
  const commit = result.commit;
  return {
    oid,
    message: commit.message,
    author: { name: commit.author.name, email: commit.author.email, timestamp: commit.author.timestamp },
    parents: commit.parent ?? [],
  };
}

export async function getBranches(repoId: string): Promise<string[]> {
  const dir = `/git/${repoId}`;
  return git.listBranches({ fs, dir }).catch(() => [] as string[]);
}

export async function checkoutBranch(repoId: string, branch: string): Promise<void> {
  await assertNoActiveGitMerge(repoId, "switch branches");
  const dir = `/git/${repoId}`;
  await git.checkout({ fs, dir, ref: branch });
  const repo = await getClonedRepo(repoId);
  if (repo) { repo.defaultBranch = branch; await saveRepoMeta(repo); }
}


export async function createLocalBranch(repoId: string, name: string): Promise<void> {
  const branch = name.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes("..") || branch.includes("//") || branch.endsWith("/") || branch.endsWith(".") || branch.includes("@{")) {
    throw new Error("Enter a valid branch name (letters, numbers, dots, hyphens, underscores and slashes).");
  }
  await git.branch({ fs, dir: "/git/" + repoId, ref: branch });
}

export async function deleteLocalBranch(repoId: string, name: string): Promise<void> {
  const dir = "/git/" + repoId;
  const current = await git.currentBranch({ fs, dir, fullname: false });
  if (current === name) throw new Error("Switch to another branch before deleting the current branch.");
  await git.deleteBranch({ fs, dir, ref: name });
}

interface StashChange { path: string; content: Uint8Array | null; }
export interface GitStashEntry { id: string; repoId: string; branch: string; createdAt: number; changes: StashChange[]; }

const STASH_DB = "project-astral-git-stash";
const STASH_STORE = "stashes";

function openStashDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const request = indexedDB.open(STASH_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STASH_STORE)) request.result.createObjectStore(STASH_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the Git stash database."));
  });
}

async function stashTransaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStashDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STASH_STORE, mode);
    const request = run(tx.objectStore(STASH_STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Git stash storage failed."));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Git stash transaction failed.")); };
  });
}

export async function listStashes(repoId: string): Promise<GitStashEntry[]> {
  const entries = await stashTransaction<GitStashEntry[]>("readonly", (store) => store.getAll());
  return entries.filter((entry) => entry.repoId === repoId).sort((a, b) => b.createdAt - a.createdAt);
}

export async function createStash(repoId: string): Promise<GitStashEntry> {
  await assertNoActiveGitMerge(repoId, "create a stash");
  const dir = "/git/" + repoId;
  const branch = await git.currentBranch({ fs, dir, fullname: false });
  if (!branch) throw new Error("Check out a branch before creating a stash.");
  const matrix = await git.statusMatrix({ fs, dir });
  const changed = matrix.filter((row) => row[1] !== row[2]);
  if (!changed.length) throw new Error("There are no working-tree changes to stash.");
  if (changed.some((row) => row[1] !== row[3])) throw new Error("Commit or unstage staged changes first. Stash currently preserves working-tree changes only.");
  const changes: StashChange[] = [];
  for (const [filepath, , workdir] of changed) {
    const content = workdir === 0 ? null : new Uint8Array(await fs.promises.readFile(dir + "/" + filepath));
    changes.push({ path: filepath, content });
  }
  const entry: GitStashEntry = { id: "stash-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), repoId, branch, createdAt: Date.now(), changes };
  await stashTransaction("readwrite", (store) => store.add(entry));
  try {
    const tracked = changed.filter((row) => row[1] !== 0).map((row) => row[0]);
    if (tracked.length) await git.checkout({ fs, dir, ref: "HEAD", force: true, filepaths: tracked });
    for (const [filepath, head] of changed) if (head === 0) await fs.promises.unlink(dir + "/" + filepath).catch(() => undefined);
  } catch (error) {
    await stashTransaction("readwrite", (store) => store.delete(entry.id));
    throw error;
  }
  return entry;
}

export async function applyStash(repoId: string, stashId: string): Promise<void> {
  await assertNoActiveGitMerge(repoId, "apply a stash");
  const entry = await stashTransaction<GitStashEntry | undefined>("readonly", (store) => store.get(stashId));
  if (!entry || entry.repoId !== repoId) throw new Error("The selected stash does not belong to this repository.");
  const branch = await git.currentBranch({ fs, dir: "/git/" + repoId, fullname: false });
  if (branch !== entry.branch) throw new Error("Switch to stash branch '" + entry.branch + "' before applying this stash.");
  if ((await getWorkingTreeStatus(repoId)).length) throw new Error("The working tree must be clean before applying a stash.");
  const dir = "/git/" + repoId;
  for (const change of entry.changes) {
    const path = dir + "/" + change.path;
    if (change.content === null) await fs.promises.unlink(path).catch(() => undefined);
    else {
      const slash = change.path.lastIndexOf("/");
      if (slash > 0) await mkdirp(fs, dir + "/" + change.path.slice(0, slash));
      await fs.promises.writeFile(path, change.content);
    }
  }
}

export async function dropStash(repoId: string, stashId: string): Promise<void> {
  const entry = await stashTransaction<GitStashEntry | undefined>("readonly", (store) => store.get(stashId));
  if (!entry || entry.repoId !== repoId) throw new Error("The selected stash does not belong to this repository.");
  await stashTransaction("readwrite", (store) => store.delete(stashId));
}

// -- Helpers --

async function countFiles(dir: string): Promise<number> {
  let count = 0;
  async function walk(d: string): Promise<void> {
    const entries = await fs.promises.readdir(d).catch(() => [] as string[]);
    for (const name of entries) {
      if (name === ".git") continue;
      const stat = await fs.promises.stat(`${d}/${name}`).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) await walk(`${d}/${name}`);
      else count++;
    }
  }
  await walk(dir);
  return count;
}

async function estimateDirSize(dir: string): Promise<number> {
  let size = 0;
  async function walk(d: string): Promise<void> {
    const entries = await fs.promises.readdir(d).catch(() => [] as string[]);
    for (const name of entries) {
      if (name === ".git") continue;
      const stat = await fs.promises.stat(`${d}/${name}`).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) await walk(`${d}/${name}`);
      else size += stat.size;
    }
  }
  await walk(dir);
  const gitDir = `${dir}/.git`;
  let gitSize = 0;
  async function walkGit(d: string): Promise<void> {
    const entries = await fs.promises.readdir(d).catch(() => [] as string[]);
    for (const name of entries) {
      const stat = await fs.promises.stat(`${d}/${name}`).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) await walkGit(`${d}/${name}`);
      else gitSize += stat.size;
    }
  }
  await walkGit(gitDir);
  return size + gitSize;
}

// -- Working tree and local commits -------------------------------------------

export interface GitFileStatus { path: string; state: "added" | "modified" | "deleted"; }

export async function getWorkingTreeStatus(repoId: string): Promise<GitFileStatus[]> {
  const dir = "/git/" + repoId;
  const matrix = await git.statusMatrix({ fs, dir });
  return matrix.map(([filepath, head, workdir]) => ({
    path: filepath,
    state: workdir === 0 && head !== 0 ? "deleted" as const : head === 0 && workdir !== 0 ? "added" as const : "modified" as const,
  })).filter((_, index) => { const row = matrix[index]; return !!row && (row[1] !== row[2] || row[2] !== row[3]); }).sort((a, b) => a.path.localeCompare(b.path));
}

export async function getCurrentBranch(repoId: string): Promise<string> {
  return (await git.currentBranch({ fs, dir: "/git/" + repoId, fullname: false })) ?? "";
}

export async function commitChanges(repoId: string, message: string, author: { name: string; email: string }): Promise<string> {
  await assertNoActiveGitMerge(repoId, "create a regular commit");
  const trimmed = message.trim();
  if (!trimmed) throw new Error("Enter a commit message.");
  if (!author.name.trim() || !author.email.trim()) throw new Error("Enter your Git author name and email.");
  const dir = "/git/" + repoId;
  const matrix = await git.statusMatrix({ fs, dir });
  const changed = matrix.filter((row) => row[1] !== row[2] || row[2] !== row[3]);
  if (!changed.length) throw new Error("There are no changes to commit.");
  for (const [filepath, head, workdir] of changed) {
    if (workdir === 0 && head !== 0) await git.remove({ fs, dir, filepath });
    else await git.add({ fs, dir, filepath });
  }
  return git.commit({ fs, dir, message: trimmed, author: { name: author.name.trim(), email: author.email.trim() } });
}


export async function getCommitFileDiff(repoId: string, olderOid: string, newerOid: string, filepath: string): Promise<string> {
  const dir = "/git/" + repoId;
  const readText = async (oid: string): Promise<string> => {
    const blob = await git.readBlob({ fs, dir, oid, filepath });
    if (blob.blob.includes(0)) throw new Error("Binary file — text comparison is unavailable.");
    return new TextDecoder("utf-8", { fatal: true }).decode(blob.blob).replace(/\r\n/g, "\n");
  };
  const oldLines = (await readText(olderOid)).split("\n");
  const newLines = (await readText(newerOid)).split("\n");
  if (oldLines.length * newLines.length > 250000) throw new Error("Comparison exceeds the 250,000 line-pair safety limit.");
  const cols = newLines.length + 1;
  const dp = new Uint32Array((oldLines.length + 1) * cols);
  for (let i = oldLines.length - 1; i >= 0; i--) for (let j = newLines.length - 1; j >= 0; j--) dp[i * cols + j] = oldLines[i] === newLines[j] ? dp[(i + 1) * cols + j + 1] + 1 : Math.max(dp[(i + 1) * cols + j], dp[i * cols + j + 1]);
  const lines = ["--- " + olderOid.slice(0, 12) + ":" + filepath, "+++ " + newerOid.slice(0, 12) + ":" + filepath];
  let i = 0, j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) { lines.push(" " + oldLines[i]); i++; j++; }
    else if (j < newLines.length && (i >= oldLines.length || dp[i * cols + j + 1] >= dp[(i + 1) * cols + j])) lines.push("+" + newLines[j++]);
    else lines.push("-" + oldLines[i++]);
  }
  return lines.join("\n");
}

export async function restoreFileFromCommit(repoId: string, oid: string, filepath: string): Promise<void> {
  const dir = "/git/" + repoId;
  const matrix = await git.statusMatrix({ fs, dir });
  if (matrix.some((row) => row[1] !== row[2] || row[2] !== row[3])) throw new Error("Restore is blocked: commit or stash all working-tree and staged changes first.");
  if (!filepath || filepath.startsWith("/") || filepath.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("Invalid repository file path.");
  const blob = await git.readBlob({ fs, dir, oid, filepath });
  await fs.promises.writeFile(dir + "/" + filepath, blob.blob);
}
export async function getFileDiff(repoId: string, filepath: string, context = 3): Promise<string> {
  const dir = "/git/" + repoId;
  let before = "";
  try {
    const oid = await git.resolveRef({ fs, dir, ref: "HEAD" });
    const blob = await git.readBlob({ fs, dir, oid, filepath });
    before = new TextDecoder("utf-8", { fatal: true }).decode(blob.blob);
  } catch { /* new file or absent from HEAD */ }
  let after = "";
  try { after = new TextDecoder("utf-8", { fatal: true }).decode(await fs.promises.readFile(dir + "/" + filepath)); }
  catch { /* deleted file */ }
  if (before.includes("\0") || after.includes("\0")) return "Binary file — text diff is unavailable.";
  const oldLines = before.replace(/\r\n/g, "\n").split("\n");
  const newLines = after.replace(/\r\n/g, "\n").split("\n");
  if (oldLines.length * newLines.length > 250000) {
    return "Diff is too large for the in-browser contextual algorithm (maximum 250,000 line-pairs).\\nOld: " + oldLines.length + " lines\\nNew: " + newLines.length + " lines";
  }
  const rows = oldLines.length + 1;
  const cols = newLines.length + 1;
  const dp = new Uint32Array(rows * cols);
  for (let i = oldLines.length - 1; i >= 0; i--) {
    for (let j = newLines.length - 1; j >= 0; j--) {
      dp[i * cols + j] = oldLines[i] === newLines[j]
        ? dp[(i + 1) * cols + j + 1] + 1
        : Math.max(dp[(i + 1) * cols + j], dp[i * cols + j + 1]);
    }
  }
  const edits: Array<{ kind: " " | "+" | "-"; line: string; oldNo: number; newNo: number }> = [];
  let i = 0, j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      edits.push({ kind: " ", line: oldLines[i] ?? "", oldNo: i + 1, newNo: j + 1 }); i++; j++;
    } else if (j < newLines.length && (i >= oldLines.length || dp[i * cols + j + 1] >= dp[(i + 1) * cols + j])) {
      edits.push({ kind: "+", line: newLines[j] ?? "", oldNo: i + 1, newNo: j + 1 }); j++;
    } else {
      edits.push({ kind: "-", line: oldLines[i] ?? "", oldNo: i + 1, newNo: j + 1 }); i++;
    }
  }
  const changed = edits.map((edit, index) => edit.kind === " " ? -1 : index).filter(index => index >= 0);
  if (!changed.length) return "No textual differences.";
  const ranges: Array<[number, number]> = [];
  for (const index of changed) {
    const from = Math.max(0, index - Math.max(0, context));
    const to = Math.min(edits.length - 1, index + Math.max(0, context));
    const last = ranges[ranges.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  }
  const output = ["--- a/" + filepath, "+++ b/" + filepath];
  for (const [from, to] of ranges) {
    const slice = edits.slice(from, to + 1);
    const oldStart = slice.find(edit => edit.kind !== "+")?.oldNo ?? 1;
    const newStart = slice.find(edit => edit.kind !== "-")?.newNo ?? 1;
    const oldCount = slice.filter(edit => edit.kind !== "+").length;
    const newCount = slice.filter(edit => edit.kind !== "-").length;
    output.push("@@ -" + oldStart + "," + oldCount + " +" + newStart + "," + newCount + " @@");
    for (const edit of slice) output.push(edit.kind + edit.line);
  }
  return output.join("\n");
}


// GitHub's smart-HTTP endpoints do not expose browser CORS headers. Require a
// proxy controlled by the user; never silently relay a PAT through a public proxy.
function requireTrustedCorsProxy(value: string): string {
  let parsed: URL;
  try { parsed = new URL(value.trim()); } catch { throw new Error("GitHub Git transport needs a trusted CORS proxy URL. GitHub does not enable browser CORS for Smart HTTP."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Use a trusted HTTPS CORS proxy URL without credentials, query strings or fragments.");
  }
  const normalized = parsed.toString();
  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
}
// -- Remote synchronization ----------------------------------------------------

export interface GitRemoteSummary {
  name: string;
  url: string;
}

async function ensureOrigin(repoId: string): Promise<void> {
  const dir = "/git/" + repoId;
  const repo = await getClonedRepo(repoId);
  if (!repo) throw new Error("The selected repository is not cloned locally.");
  const remotes = await git.listRemotes({ fs, dir });
  const origin = remotes.find((remote) => remote.remote === "origin");
  if (!origin) {
    await git.addRemote({ fs, dir, remote: "origin", url: repo.url });
  } else if (origin.url !== repo.url) {
    await git.setConfig({ fs, dir, path: "remote.origin.url", value: repo.url });
  }
}

function authOptions(): { onAuth?: () => { username: string; password: string } } {
  const credentials = getGitHubAuth();
  return credentials ? { onAuth: () => credentials } : {};
}

export async function getGitRemotes(repoId: string): Promise<GitRemoteSummary[]> {
  const dir = "/git/" + repoId;
  return (await git.listRemotes({ fs, dir })).map((remote) => ({ name: remote.remote, url: remote.url }));
}

export async function getRemoteBranches(repoId: string, remote = "origin"): Promise<string[]> {
  const dir = "/git/" + repoId;
  await ensureOrigin(repoId);
  return git.listBranches({ fs, dir, remote }).catch(() => [] as string[]);
}

export async function fetchRemote(repoId: string, corsProxy: string): Promise<{ branches: string[] }> {
  const dir = "/git/" + repoId;
  await ensureOrigin(repoId);
  await git.fetch({ fs, http, dir, remote: "origin", prune: true, corsProxy: requireTrustedCorsProxy(corsProxy), ...authOptions() });
  const branches = await git.listBranches({ fs, dir, remote: "origin" });
  return { branches };
}

export async function pushRemote(repoId: string, corsProxy: string): Promise<{ branch: string; ok: boolean }> {
  await assertNoActiveGitMerge(repoId, "push the repository");
  const dir = "/git/" + repoId;
  await ensureOrigin(repoId);
  const credentials = getGitHubAuth();
  if (!credentials) throw new Error("Connect GitHub with a token that has Contents: read/write permission before pushing.");
  const branch = await git.currentBranch({ fs, dir, fullname: false });
  if (!branch) throw new Error("A branch must be checked out before pushing.");
  const result = await git.push({
    fs, http, dir, remote: "origin", ref: branch, remoteRef: branch,
    force: false, corsProxy: requireTrustedCorsProxy(corsProxy), onAuth: () => credentials,
  });
  if (!result.ok) throw new Error("GitHub rejected the push. Fetch first and check whether the remote branch has new commits.");
  await git.setConfig({ fs, dir, path: "branch." + branch + ".remote", value: "origin" });
  await git.setConfig({ fs, dir, path: "branch." + branch + ".merge", value: "refs/heads/" + branch });
  return { branch, ok: true };
}

export async function pullRemote(
  repoId: string,
  author: { name: string; email: string },
  corsProxy: string,
): Promise<{ branch: string; oid: string }> {
  await assertNoActiveGitMerge(repoId, "pull the repository");
  const dir = "/git/" + repoId;
  await ensureOrigin(repoId);
  if (!getGitHubAuth()) throw new Error("Connect GitHub with a token that has Contents: read permission before pulling.");
  if (!author.name.trim() || !author.email.trim()) throw new Error("Enter your Git author name and email before pulling.");
  const changes = await getWorkingTreeStatus(repoId);
  if (changes.length) throw new Error("Commit or discard local changes before pulling. The working tree must be clean.");
  const branch = await git.currentBranch({ fs, dir, fullname: false });
  if (!branch) throw new Error("A branch must be checked out before pulling.");
  const proxy = requireTrustedCorsProxy(corsProxy);
  await git.fetch({ fs, http, dir, remote: "origin", prune: true, corsProxy: proxy, onAuth: () => getGitHubAuth()! });
  const branches = await git.listBranches({ fs, dir, remote: "origin" });
  if (!branches.includes(branch)) throw new Error("The remote branch '" + branch + "' does not exist. Fetch and select a branch that exists remotely.");
  await git.pull({
    fs, http, dir, remote: "origin", ref: branch, remoteRef: branch, singleBranch: true,
    corsProxy: proxy, fastForwardOnly: true,
    author: { name: author.name.trim(), email: author.email.trim() },
    onAuth: () => getGitHubAuth()!,
  });
  const oid = await git.resolveRef({ fs, dir, ref: "HEAD" });
  await git.setConfig({ fs, dir, path: "branch." + branch + ".remote", value: "origin" });
  await git.setConfig({ fs, dir, path: "branch." + branch + ".merge", value: "refs/heads/" + branch });
  return { branch, oid };
}


/** Cherry-pick one ordinary commit onto the checked-out branch. */
export async function cherryPickCommit(repoId: string, oid: string, committer: { name: string; email: string }): Promise<string> {
  await assertNoActiveGitMerge(repoId, "cherry-pick a commit");
  const dir = "/git/" + repoId;
  const target = oid.trim();
  if (!/^[0-9a-f]{40}$/i.test(target)) throw new Error("Enter a full 40-character commit SHA.");
  if (!committer.name.trim() || !committer.email.trim()) throw new Error("Enter your Git committer name and email.");
  const branch = await git.currentBranch({ fs, dir, fullname: false });
  if (!branch) throw new Error("Check out a branch before cherry-picking.");
  const matrix = await git.statusMatrix({ fs, dir });
  if (matrix.some((row) => row[1] !== row[2] || row[2] !== row[3])) throw new Error("Cherry-pick requires a clean working tree and index. Commit, stash, or discard local changes first.");
  const selected = await git.readCommit({ fs, dir, oid: target });
  if (selected.commit.parent.length === 0) throw new Error("The initial commit cannot be cherry-picked.");
  if (selected.commit.parent.length > 1) throw new Error("Merge commits are not supported by this cherry-pick workflow.");
  const identity = { name: committer.name.trim(), email: committer.email.trim() };
  await git.cherryPick({ fs, dir, oid: target, dryRun: true, abortOnConflict: true, committer: identity });
  return git.cherryPick({ fs, dir, oid: target, abortOnConflict: true, committer: identity });
}


export interface GitMergePreview {
  ours: string;
  theirs: string;
  fastForward: boolean;
  alreadyMerged: boolean;
  mergeCommit: boolean;
}

/** Simulate a merge without changing the working tree, index, or branch refs. */
export async function previewBranchMerge(repoId: string, sourceBranch: string): Promise<GitMergePreview> {
  const dir = "/git/" + repoId;
  const ours = await git.currentBranch({ fs, dir, fullname: false });
  const theirs = sourceBranch.trim();
  if (!ours || !theirs) throw new Error("Select a current branch and a source branch.");
  if (ours === theirs) throw new Error("The source branch is already checked out.");
  const branches = await git.listBranches({ fs, dir });
  if (!branches.includes(theirs)) throw new Error("The selected source branch does not exist locally. Fetch remote branches first.");
  const matrix = await git.statusMatrix({ fs, dir });
  if (matrix.some((row) => row[1] !== row[2] || row[2] !== row[3])) {
    throw new Error("Merge preview requires a clean working tree and index. Commit or stash local changes first.");
  }
  const result = await git.merge({ fs, dir, ours, theirs, dryRun: true, abortOnConflict: true });
  return {
    ours,
    theirs,
    fastForward: result.fastForward === true,
    alreadyMerged: result.alreadyMerged === true,
    mergeCommit: result.mergeCommit === true,
  };
}

/** Merge a local branch only after a clean-tree check; conflicts abort without touching files or index. */
export async function mergeLocalBranch(
  repoId: string,
  sourceBranch: string,
  identity: { name: string; email: string },
): Promise<{ oid: string; fastForward: boolean; alreadyMerged: boolean; mergeCommit: boolean }> {
  await assertNoActiveGitMerge(repoId, "start another merge");
  const dir = "/git/" + repoId;
  const preview = await previewBranchMerge(repoId, sourceBranch);
  if (!identity.name.trim() || !identity.email.trim()) throw new Error("Enter your Git name and email before merging.");
  const result = await git.merge({
    fs, dir, ours: preview.ours, theirs: preview.theirs,
    abortOnConflict: true,
    fastForward: true,
    message: "Merge branch '" + preview.theirs.replace(/'/g, "") + "' into " + preview.ours,
    author: { name: identity.name.trim(), email: identity.email.trim() },
    committer: { name: identity.name.trim(), email: identity.email.trim() },
  });
  const oid = await git.resolveRef({ fs, dir, ref: "HEAD" });
  return {
    oid,
    fastForward: result.fastForward === true,
    alreadyMerged: result.alreadyMerged === true,
    mergeCommit: result.mergeCommit === true,
  };
}


export interface GitMergeConflictFile {
  path: string;
  base: string;
  ours: string;
  theirs: string;
  resolution: string;
  resolved: boolean;
}

export interface GitMergeConflictSession {
  repoId: string;
  ours: string;
  theirs: string;
  oursOid: string;
  theirsOid: string;
  createdAt: number;
  files: GitMergeConflictFile[];
}

const MERGE_DB = "project-astral-git-merge";
const MERGE_STORE = "sessions";

function openMergeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const request = indexedDB.open(MERGE_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(MERGE_STORE)) request.result.createObjectStore(MERGE_STORE, { keyPath: "repoId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open merge recovery storage."));
  });
}

async function writeMergeSession(session: GitMergeConflictSession): Promise<void> {
  const db = await openMergeDb();
  try {
    const tx = db.transaction(MERGE_STORE, "readwrite");
    tx.objectStore(MERGE_STORE).put(session);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not persist merge recovery state."));
    });
  } finally { db.close(); }
}

async function removeMergeSession(repoId: string): Promise<void> {
  const db = await openMergeDb();
  try {
    const tx = db.transaction(MERGE_STORE, "readwrite");
    tx.objectStore(MERGE_STORE).delete(repoId);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear merge recovery state."));
    });
  } finally { db.close(); }
}

export async function getGitMergeConflictSession(repoId: string): Promise<GitMergeConflictSession | null> {
  const db = await openMergeDb();
  try {
    const tx = db.transaction(MERGE_STORE, "readonly");
    const value = await reqResult(tx.objectStore(MERGE_STORE).get(repoId)) as GitMergeConflictSession | undefined;
    return value ?? null;
  } finally { db.close(); }
}

async function assertNoActiveGitMerge(repoId: string, operation: string): Promise<void> {
  if (await getGitMergeConflictSession(repoId)) {
    throw new Error("Cannot " + operation + " while a merge conflict session is active. Continue or abort the merge first.");
  }
}

/** Start a merge that leaves explicit, recoverable conflict markers for manual resolution. */
export async function startGitConflictMerge(
  repoId: string,
  sourceBranch: string,
): Promise<GitMergeConflictSession | null> {
  const dir = "/git/" + repoId;
  const ours = await git.currentBranch({ fs, dir, fullname: false });
  const theirs = sourceBranch.trim();
  if (!ours || !theirs || ours === theirs) throw new Error("Choose a different source branch.");
  const branches = await git.listBranches({ fs, dir });
  if (!branches.includes(theirs)) throw new Error("The source branch does not exist locally. Fetch remote branches first.");
  const matrix = await git.statusMatrix({ fs, dir });
  if (matrix.some((row) => row[1] !== row[2] || row[2] !== row[3])) {
    throw new Error("Conflict resolution requires a clean working tree and index. Commit or stash local changes first.");
  }
  if (await getGitMergeConflictSession(repoId)) throw new Error("A merge recovery session already exists. Continue or abort it first.");
  const session: GitMergeConflictSession = {
    repoId, ours, theirs,
    oursOid: await git.resolveRef({ fs, dir, ref: ours }),
    theirsOid: await git.resolveRef({ fs, dir, ref: theirs }),
    createdAt: Date.now(), files: [],
  };
  // Persist before touching the working tree so a reload can still identify an in-progress merge.
  await writeMergeSession(session);
  const mergeDriver = async ({ branches: names, contents, path }: { branches: string[]; contents: string[]; path: string }) => {
    const base = contents[0] ?? "";
    const ourText = contents[1] ?? "";
    const theirText = contents[2] ?? "";
    const oursName = names[1] ?? ours;
    const theirsName = names[2] ?? theirs;
    const ensureNewline = (value: string) => value.endsWith("\n") || value.length === 0 ? value : value + "\n";
    const markerText = "<<<<<<< " + oursName + "\n" + ensureNewline(ourText)
      + "||||||| BASE\n" + ensureNewline(base)
      + "=======\n" + ensureNewline(theirText)
      + ">>>>>>> " + theirsName + "\n";
    const existing = session.files.findIndex((file) => file.path === path);
    const file: GitMergeConflictFile = { path, base, ours: ourText, theirs: theirText, resolution: "", resolved: false };
    if (existing >= 0) session.files[existing] = file;
    else session.files.push(file);
    await writeMergeSession(session);
    return { cleanMerge: false, mergedText: markerText };
  };
  try {
    await git.merge({ fs, dir, ours, theirs, abortOnConflict: false, mergeDriver });
    await removeMergeSession(repoId);
    return null;
  } catch (error) {
    if (session.files.length) {
      await writeMergeSession(session);
      return session;
    }
    await removeMergeSession(repoId);
    throw error;
  }
}

function hasGitConflictMarkers(content: string): boolean {
  return content.split("\n").some((line) => line.startsWith("<<<<<<< ") || line === "=======" || line.startsWith(">>>>>>> ") || line === "||||||| BASE");
}

/** Save a manual resolution only for a path recorded in the active merge session. */
export async function saveGitConflictResolution(repoId: string, filepath: string, content: string): Promise<void> {
  const session = await getGitMergeConflictSession(repoId);
  if (!session) throw new Error("There is no active merge conflict session.");
  if (!filepath || filepath.startsWith("/") || filepath.split("/").includes("..") || filepath.split("/").includes(".git")) {
    throw new Error("The conflict file path is not a safe repository-relative path.");
  }
  const file = session.files.find((entry) => entry.path === filepath);
  if (!file) throw new Error("The selected file is not part of this merge session.");
  if (hasGitConflictMarkers(content)) {
    throw new Error("Remove all unresolved conflict marker lines before saving the resolution.");
  }
  await fs.promises.writeFile("/git/" + repoId + "/" + filepath, content);
  file.resolution = content;
  file.resolved = true;
  await writeMergeSession(session);
}

/** Commit the resolved merge with both original branch tips as parents. */
export async function continueGitConflictMerge(
  repoId: string,
  identity: { name: string; email: string },
  message: string,
): Promise<string> {
  const dir = "/git/" + repoId;
  const session = await getGitMergeConflictSession(repoId);
  if (!session || !session.files.length) throw new Error("No recoverable merge conflicts were found.");
  if (!identity.name.trim() || !identity.email.trim()) throw new Error("Enter your Git name and email.");
  if (!message.trim()) throw new Error("Enter a merge commit message.");
  for (const file of session.files) {
    if (!file.resolved) throw new Error("Resolve and save " + file.path + " before continuing.");
    const actual = new TextDecoder().decode(await fs.promises.readFile(dir + "/" + file.path));
    if (actual !== file.resolution) throw new Error("The working file changed after saving: " + file.path + ". Save it again.");
    if (hasGitConflictMarkers(actual)) throw new Error("Unresolved conflict markers remain in " + file.path + ".");
  }
  await git.add({ fs, dir, filepath: "." });
  const oid = await git.commit({
    fs, dir, ref: session.ours,
    message: message.trim(),
    parent: [session.oursOid, session.theirsOid],
    author: { name: identity.name.trim(), email: identity.email.trim() },
    committer: { name: identity.name.trim(), email: identity.email.trim() },
  });
  await removeMergeSession(repoId);
  return oid;
}

/** Abort an active conflict merge and restore the original checked-out branch state. */
export async function abortGitConflictMerge(repoId: string): Promise<void> {
  const session = await getGitMergeConflictSession(repoId);
  if (!session) throw new Error("There is no active merge session to abort.");
  await git.abortMerge({ fs, dir: "/git/" + repoId });
  await removeMergeSession(repoId);
}

/** List local tag names in a cloned repository. */
export async function listGitTags(repoId: string): Promise<string[]> {
  return git.listTags({ fs, dir: "/git/" + repoId });
}

function validateGitTagName(value: string): string {
  const name = value.trim();
  const segments = name.split("/");
  if (!name || name.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name)
    || name.includes("..") || name.includes("@{") || name.includes("//")
    || name.endsWith("/") || name.endsWith(".")
    || segments.some((part) => !part || part.startsWith(".") || part.endsWith(".lock"))) {
    throw new Error("Enter a valid tag name, for example v1.5.0 or release/1.5.0.");
  }
  return name;
}

/** Create an annotated tag at the current commit; existing tags are never overwritten. */
export async function createGitTag(
  repoId: string,
  value: string,
  message: string,
  tagger: { name: string; email: string },
): Promise<void> {
  const dir = "/git/" + repoId;
  const name = validateGitTagName(value);
  if (!message.trim()) throw new Error("A tag message is required.");
  if (!tagger.name.trim() || !tagger.email.trim()) throw new Error("Git author name and email are required.");
  const existing = await git.listTags({ fs, dir });
  if (existing.includes(name)) throw new Error("Tag '" + name + "' already exists. Existing tags are not overwritten.");
  const branch = await git.currentBranch({ fs, dir, fullname: false });
  if (!branch) throw new Error("Check out a branch before creating a release tag.");
  const oid = await git.resolveRef({ fs, dir, ref: "HEAD" });
  await git.annotatedTag({
    fs, dir, ref: name, object: oid, message: message.trim(),
    tagger: { name: tagger.name.trim(), email: tagger.email.trim(), timestamp: Math.floor(Date.now() / 1000), timezoneOffset: 0 },
  });
}

/** Delete a local tag reference without changing any commit or branch. */
export async function deleteGitTag(repoId: string, value: string): Promise<void> {
  const dir = "/git/" + repoId;
  const name = validateGitTagName(value);
  const existing = await git.listTags({ fs, dir });
  if (!existing.includes(name)) throw new Error("Tag '" + name + "' does not exist in this local repository.");
  await git.deleteRef({ fs, dir, ref: "refs/tags/" + name });
}
