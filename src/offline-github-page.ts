// Offline GitHub Page -- UI for browsing cloned repos and the curated catalog.
// Repo list + file tree + code viewer + commit log + storage quota display.

import { listClonedRepos, deleteRepo, cloneRepo, listFiles, readFile, getCommitLog, deleteAllRepos, getTotalRepoStorage, type ClonedRepo } from "./git-store";
import { CURATED_REPOS, CATEGORY_LABELS, searchCuratedRepos, type RepoCategory, type CuratedRepo } from "./curated-repos";
import { getStorageEstimate, formatBytes, STORAGE_CAP_GB, canClone, type StorageEstimate } from "./storage-quota-guard";

export interface OfflineGithubState {
  clonedRepos: ClonedRepo[];
  selectedRepoId: string | null;
  currentPath: string;
  fileTree: Array<{ name: string; type: "file" | "dir" }>;
  fileContent: string;
  viewingFile: string | null;
  commitLog: Array<{ oid: string; message: string; author: { name: string; email: string; timestamp: number } }>;
  catalogFilter: RepoCategory | "all";
  catalogSearch: string;
  cloning: boolean;
  cloneProgress: string;
  storageEstimate: StorageEstimate | null;
  busy: boolean;
  status: string;
  view: "repos" | "browse" | "commits" | "catalog";
}

export interface OfflineGithubContext {
  app: HTMLDivElement;
  render: () => void;
}

export function createOfflineGithubState(): OfflineGithubState {
  return {
    clonedRepos: [], selectedRepoId: null, currentPath: "", fileTree: [],
    fileContent: "", viewingFile: null, commitLog: [],
    catalogFilter: "all", catalogSearch: "", cloning: false, cloneProgress: "",
    storageEstimate: null, busy: false,
    status: "Browse the curated catalog and clone repos for offline reading.",
    view: "repos",
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function renderCode(filename: string, content: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const langMap: Record<string, string> = {
    ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
    py: "python", rs: "rust", go: "go", java: "java", c: "c", cpp: "cpp",
    rb: "ruby", php: "php", sh: "bash", yml: "yaml", yaml: "yaml",
    json: "json", md: "markdown", html: "html", css: "css", scss: "scss",
    sql: "sql", xml: "xml", toml: "toml", ini: "ini", txt: "text",
  };
  const lang = langMap[ext] ?? "text";
  return `<div class="code-viewer"><div class="code-bar"><strong>${escapeHtml(filename)}</strong><span>${lang}</span></div><pre class="code-content"><code>${escapeHtml(content.slice(0, 100_000))}${content.length > 100_000 ? "\n\n… (truncated, showing first 100k chars)" : ""}</code></pre></div>`;
}

export async function refreshRepos(state: OfflineGithubState, ctx: OfflineGithubContext): Promise<void> {
  state.busy = true; ctx.render();
  try {
    state.clonedRepos = await listClonedRepos();
    const totalBytes = await getTotalRepoStorage();
    state.storageEstimate = await getStorageEstimate(totalBytes);
    state.status = state.clonedRepos.length
      ? `${state.clonedRepos.length} repo(s) cloned · ${formatBytes(totalBytes)} of ${STORAGE_CAP_GB} GB used`
      : "No repos cloned yet. Browse the catalog and clone one.";
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not load repos."; }
  finally { state.busy = false; ctx.render(); }
}

export async function openRepo(state: OfflineGithubState, repoId: string, ctx: OfflineGithubContext): Promise<void> {
  state.selectedRepoId = repoId; state.currentPath = ""; state.viewingFile = null; state.fileContent = "";
  state.view = "browse"; state.busy = true; ctx.render();
  try { state.fileTree = await listFiles(repoId, ""); state.busy = false; ctx.render(); }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not open repo."; state.busy = false; ctx.render(); }
}

export async function navigateDir(state: OfflineGithubState, path: string, ctx: OfflineGithubContext): Promise<void> {
  if (!state.selectedRepoId) return;
  state.currentPath = path; state.viewingFile = null; state.busy = true; ctx.render();
  try { state.fileTree = await listFiles(state.selectedRepoId, path); state.busy = false; ctx.render(); }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not list directory."; state.busy = false; ctx.render(); }
}

export async function viewFile(state: OfflineGithubState, path: string, ctx: OfflineGithubContext): Promise<void> {
  if (!state.selectedRepoId) return;
  state.viewingFile = path; state.busy = true; ctx.render();
  try { state.fileContent = await readFile(state.selectedRepoId, path); state.busy = false; ctx.render(); }
  catch (error) { state.fileContent = `Error: ${error instanceof Error ? error.message : "Could not read file."}`; state.busy = false; ctx.render(); }
}

export async function loadCommits(state: OfflineGithubState, ctx: OfflineGithubContext): Promise<void> {
  if (!state.selectedRepoId) return;
  state.view = "commits"; state.busy = true; ctx.render();
  try { state.commitLog = await getCommitLog(state.selectedRepoId, 100); state.busy = false; ctx.render(); }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not load commits."; state.busy = false; ctx.render(); }
}

export async function handleClone(state: OfflineGithubState, repo: CuratedRepo, ctx: OfflineGithubContext): Promise<void> {
  const totalBytes = await getTotalRepoStorage();
  const check = canClone(totalBytes, repo.estSizeKb * 1024);
  if (!check.ok) { state.status = check.reason ?? "Storage cap exceeded."; ctx.render(); return; }
  if (!window.confirm(`Clone ${repo.id}? Estimated size: ${formatBytes(repo.estSizeKb * 1024)}. This requires a network connection.`)) return;
  const corsProxy = window.prompt("Enter your trusted HTTPS Git CORS proxy URL. Do not use a public proxy with credentials.");
  if (!corsProxy?.trim()) { state.status = "Clone cancelled: a trusted HTTPS CORS proxy is required."; ctx.render(); return; }
  state.cloning = true; state.cloneProgress = "Initializing clone…"; state.status = `Cloning ${repo.id}…`; ctx.render();
  try {
    await cloneRepo(repo.url, repo.owner, repo.name, corsProxy.trim(), (event) => {
      state.cloneProgress = `${event.phase}: ${event.loaded}${event.total ? ` / ${event.total}` : ""}`;
      const statusEl = ctx.app.querySelector<HTMLElement>("#clone-progress");
      if (statusEl) statusEl.textContent = state.cloneProgress;
    });
    state.status = `Cloned ${repo.id} successfully.`; state.cloning = false; state.cloneProgress = "";
    await refreshRepos(state, ctx);
  } catch (error) {
    state.status = `Clone failed: ${error instanceof Error ? error.message : "Unknown error"}`;
    state.cloning = false; state.cloneProgress = ""; ctx.render();
  }
}

export async function handleDeleteRepo(state: OfflineGithubState, repoId: string, ctx: OfflineGithubContext): Promise<void> {
  if (!window.confirm(`Delete ${repoId}? This frees up the storage it was using.`)) return;
  state.busy = true; ctx.render();
  try {
    await deleteRepo(repoId);
    if (state.selectedRepoId === repoId) { state.selectedRepoId = null; state.view = "repos"; state.fileTree = []; state.fileContent = ""; state.viewingFile = null; }
    await refreshRepos(state, ctx);
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not delete repo."; state.busy = false; ctx.render(); }
}

export async function handleDeleteAll(state: OfflineGithubState, ctx: OfflineGithubContext): Promise<void> {
  if (!window.confirm("Delete ALL cloned repos? This frees up all git storage.")) return;
  state.busy = true; ctx.render();
  try {
    await deleteAllRepos();
    state.selectedRepoId = null; state.view = "repos"; state.fileTree = []; state.fileContent = ""; state.viewingFile = null;
    await refreshRepos(state, ctx);
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not delete repos."; state.busy = false; ctx.render(); }
}

export function renderOfflineGithubPage(state: OfflineGithubState, _escapeHtml: (s: string) => string): string {
  const storageBar = state.storageEstimate
    ? `<div class="storage-bar ${state.storageEstimate.exceeded ? "exceeded" : state.storageEstimate.warning ? "warning" : ""}"><div class="storage-bar-fill" style="width: ${state.storageEstimate.percent}%"></div><span class="storage-bar-label">${formatBytes(state.storageEstimate.usedByRepos)} / ${STORAGE_CAP_GB} GB (${state.storageEstimate.percent.toFixed(1)}%)</span></div>`
    : "";
  return `<div class="page-heading"><div><p class="eyebrow">ASTRAL GIT · OFFLINE GITHUB</p><h1>Offline GitHub</h1><p class="lead">Clone repos when online, browse code and commit history when offline. Curated catalog of ${CURATED_REPOS.length} important open-source repos. Storage capped at ${STORAGE_CAP_GB} GB.</p></div></div>${storageBar}${state.cloning ? `<div class="clone-progress-overlay"><div class="clone-progress-panel"><h3>Cloning…</h3><p id="clone-progress">${escapeHtml(state.cloneProgress)}</p></div></div>` : ""}<div class="git-tab-bar"><button class="small-action ${state.view === "repos" ? "active" : ""}" data-action="git-tab" data-tab="repos">My Repos (${state.clonedRepos.length})</button><button class="small-action ${state.view === "catalog" ? "active" : ""}" data-action="git-tab" data-tab="catalog">Catalog (${CURATED_REPOS.length})</button>${state.selectedRepoId ? `<button class="small-action ${state.view === "browse" ? "active" : ""}" data-action="git-tab" data-tab="browse">Browse</button>` : ""}${state.selectedRepoId ? `<button class="small-action ${state.view === "commits" ? "active" : ""}" data-action="git-tab" data-tab="commits">Commits</button>` : ""}</div>${renderView(state)}<p class="helper-copy" role="status">${escapeHtml(state.status)}</p>`;
}

function renderView(state: OfflineGithubState): string {
  switch (state.view) {
    case "repos": return renderReposView(state);
    case "catalog": return renderCatalogView(state);
    case "browse": return renderBrowseView(state);
    case "commits": return renderCommitsView(state);
    default: return renderReposView(state);
  }
}

function renderReposView(state: OfflineGithubState): string {
  if (!state.clonedRepos.length) return `<div class="empty-state"><strong>No repos cloned yet.</strong><p>Browse the catalog and clone a repo to start reading code offline.</p><button class="primary-button" data-action="git-tab" data-tab="catalog">Browse catalog →</button></div>`;
  const rows = state.clonedRepos.map((r) => `<article class="repo-card"><div class="repo-card-head"><strong>${escapeHtml(r.id)}</strong><button class="small-action danger-action" data-action="git-delete-repo" data-id="${escapeHtml(r.id)}">Delete</button></div><div class="repo-card-meta"><small>${r.fileCount} files · ${formatBytes(r.estSizeBytes)} · ${r.branches.length} branch(es) · cloned ${formatTime(r.clonedAt)}</small></div><div class="repo-card-actions"><button class="small-action" data-action="git-open-repo" data-id="${escapeHtml(r.id)}">Browse files</button><button class="small-action" data-action="git-view-commits" data-id="${escapeHtml(r.id)}">Commit log</button></div></article>`).join("");
  return `<div class="repo-list">${rows}</div><div class="git-actions"><button class="small-action danger-action" data-action="git-delete-all">Delete all repos</button></div>`;
}

function renderCatalogView(state: OfflineGithubState): string {
  const categories = Object.keys(CATEGORY_LABELS) as RepoCategory[];
  const filterButtons = `<button class="small-action ${state.catalogFilter === "all" ? "active" : ""}" data-action="git-filter" data-filter="all">All (${CURATED_REPOS.length})</button>` + categories.map((cat) => `<button class="small-action ${state.catalogFilter === cat ? "active" : ""}" data-action="git-filter" data-filter="${cat}">${CATEGORY_LABELS[cat]}</button>`).join("");
  const filteredRepos = state.catalogSearch.trim() ? searchCuratedRepos(state.catalogSearch) : state.catalogFilter === "all" ? CURATED_REPOS : CURATED_REPOS.filter((r) => r.category === state.catalogFilter);
  const repoRows = filteredRepos.slice(0, 200).map((r) => { const alreadyCloned = state.clonedRepos.some((c) => c.id === r.id); return `<article class="catalog-row"><div class="catalog-row-main"><strong>${escapeHtml(r.id)}</strong><small>${escapeHtml(r.description)}</small><span class="catalog-row-cat">${CATEGORY_LABELS[r.category]}</span></div><div class="catalog-row-side"><small>~${formatBytes(r.estSizeKb * 1024)}</small>${alreadyCloned ? '<span class="catalog-cloned">Cloned ✓</span>' : `<button class="small-action primary" data-action="git-clone" data-id="${escapeHtml(r.id)}">Clone</button>`}</div></article>`; }).join("");
  return `<div class="catalog-search"><input type="search" id="catalog-search-input" value="${escapeHtml(state.catalogSearch)}" placeholder="Search ${CURATED_REPOS.length} repos…" autocomplete="off" /></div><div class="catalog-filters">${filterButtons}</div><div class="catalog-list">${repoRows || '<div class="empty-state"><strong>No repos match your search.</strong></div>'}</div>${filteredRepos.length > 200 ? `<p class="helper-copy">Showing first 200 of ${filteredRepos.length} repos. Refine your search to see more.</p>` : ""}`;
}

function renderBrowseView(state: OfflineGithubState): string {
  if (!state.selectedRepoId) return "";
  const pathParts = state.currentPath ? state.currentPath.split("/") : [];
  const breadcrumbs = `<button class="small-action" data-action="git-nav-dir" data-path="">${escapeHtml(state.selectedRepoId)}</button>` + pathParts.map((part, i) => { const path = pathParts.slice(0, i + 1).join("/"); return `<span>/</span><button class="small-action" data-action="git-nav-dir" data-path="${escapeHtml(path)}">${escapeHtml(part)}</button>`; }).join("");
  if (state.viewingFile) { const fileName = state.viewingFile.split("/").pop() ?? state.viewingFile; return `<div class="git-breadcrumbs">${breadcrumbs}<span>/</span><strong>${escapeHtml(fileName)}</strong></div><button class="small-action" data-action="git-back-to-tree">← Back to file list</button>${renderCode(fileName, state.fileContent)}`; }
  const fileList = state.fileTree.map((entry) => { const fullPath = state.currentPath ? `${state.currentPath}/${entry.name}` : entry.name; return `<button class="file-tree-row ${entry.type}" data-action="${entry.type === "dir" ? "git-nav-dir" : "git-view-file"}" data-path="${escapeHtml(fullPath)}">${entry.type === "dir" ? "📁" : "📄"} ${escapeHtml(entry.name)}</button>`; }).join("");
  return `<div class="git-breadcrumbs">${breadcrumbs}</div><div class="file-tree">${fileList || '<div class="empty-state compact-empty"><strong>Empty directory.</strong></div>'}</div>`;
}

function renderCommitsView(state: OfflineGithubState): string {
  if (!state.commitLog.length) return '<div class="empty-state"><strong>No commits found.</strong></div>';
  const commits = state.commitLog.map((c) => `<article class="commit-row"><div class="commit-row-head"><strong>${escapeHtml(c.message.split("\n")[0].slice(0, 120))}</strong><small>${escapeHtml(c.author.name)} · ${formatTime(c.author.timestamp * 1000)}</small></div><code class="commit-oid">${escapeHtml(c.oid.slice(0, 8))}</code></article>`).join("");
  return `<div class="commit-list">${commits}</div>`;
}

export function bindOfflineGithubEvents(state: OfflineGithubState, ctx: OfflineGithubContext): void {
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-tab"]').forEach((btn) => {
    btn.addEventListener("click", () => { const tab = btn.dataset.tab; if (tab === "repos") { state.view = "repos"; ctx.render(); } else if (tab === "catalog") { state.view = "catalog"; ctx.render(); } else if (tab === "browse" && state.selectedRepoId) { state.view = "browse"; ctx.render(); } else if (tab === "commits" && state.selectedRepoId) { void loadCommits(state, ctx); } });
  });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-filter"]').forEach((btn) => { btn.addEventListener("click", () => { state.catalogFilter = btn.dataset.filter as RepoCategory | "all"; ctx.render(); }); });
  const searchInput = ctx.app.querySelector<HTMLInputElement>("#catalog-search-input");
  searchInput?.addEventListener("input", (e) => {
    state.catalogSearch = (e.currentTarget as HTMLInputElement).value;
    const list = ctx.app.querySelector<HTMLDivElement>(".catalog-list");
    if (list) {
      const filteredRepos = state.catalogSearch.trim() ? searchCuratedRepos(state.catalogSearch) : state.catalogFilter === "all" ? CURATED_REPOS : CURATED_REPOS.filter((r) => r.category === state.catalogFilter);
      list.innerHTML = filteredRepos.slice(0, 200).map((r) => { const alreadyCloned = state.clonedRepos.some((c) => c.id === r.id); return `<article class="catalog-row"><div class="catalog-row-main"><strong>${escapeHtml(r.id)}</strong><small>${escapeHtml(r.description)}</small><span class="catalog-row-cat">${CATEGORY_LABELS[r.category]}</span></div><div class="catalog-row-side"><small>~${formatBytes(r.estSizeKb * 1024)}</small>${alreadyCloned ? '<span class="catalog-cloned">Cloned ✓</span>' : `<button class="small-action primary" data-action="git-clone" data-id="${escapeHtml(r.id)}">Clone</button>`}</div></article>`; }).join("") || '<div class="empty-state"><strong>No repos match your search.</strong></div>';
      ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-clone"]').forEach((cloneBtn) => { cloneBtn.addEventListener("click", () => { const id = cloneBtn.dataset.id; const repo = CURATED_REPOS.find((r) => r.id === id); if (repo) void handleClone(state, repo, ctx); }); });
    }
  });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-clone"]').forEach((btn) => { btn.addEventListener("click", () => { const id = btn.dataset.id; const repo = CURATED_REPOS.find((r) => r.id === id); if (repo) void handleClone(state, repo, ctx); }); });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-open-repo"]').forEach((btn) => { btn.addEventListener("click", () => { const id = btn.dataset.id; if (id) void openRepo(state, id, ctx); }); });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-view-commits"]').forEach((btn) => { btn.addEventListener("click", () => { const id = btn.dataset.id; if (id) { state.selectedRepoId = id; void loadCommits(state, ctx); } }); });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-delete-repo"]').forEach((btn) => { btn.addEventListener("click", () => { const id = btn.dataset.id; if (id) void handleDeleteRepo(state, id, ctx); }); });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="git-delete-all"]')?.addEventListener("click", () => void handleDeleteAll(state, ctx));
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-nav-dir"]').forEach((btn) => { btn.addEventListener("click", () => { const path = btn.dataset.path ?? ""; void navigateDir(state, path, ctx); }); });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="git-view-file"]').forEach((btn) => { btn.addEventListener("click", () => { const path = btn.dataset.path ?? ""; void viewFile(state, path, ctx); }); });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="git-back-to-tree"]')?.addEventListener("click", () => { state.viewingFile = null; state.fileContent = ""; ctx.render(); });
}
