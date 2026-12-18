// Astral Code Git panel. Repository data and commit operations remain local.
import { cloneRepo, listClonedRepos, getBranches, getCommitLog, getWorkingTreeStatus, getCurrentBranch, checkoutBranch, commitChanges, getFileDiff, fetchRemote, pullRemote, pushRemote, getRemoteBranches, getCommitDetails, getCommitFileDiff, restoreFileFromCommit, cherryPickCommit, createLocalBranch, deleteLocalBranch, listStashes, createStash, applyStash, dropStash, previewBranchMerge, mergeLocalBranch, compareLocalBranchHistories, listGitTags, createGitTag, deleteGitTag, startGitConflictMerge, getGitMergeConflictSession, saveGitConflictResolution, continueGitConflictMerge, abortGitConflictMerge, readFile, writeRepositoryFile } from "./git-store";
import type { ClonedRepo, CommitLogEntry, GitFileStatus, GitStashEntry } from "./git-store";
import { renderGitHubRemotePanel, bindGitHubRemotePanelEvents } from "./github-remote";
import { isSafeRepairPath, previewExactReplacement, suggestRepairActions } from "./repair-assistant";
import type { RepairHint } from "./repair-assistant";

interface GitPanelState {
  repos: ClonedRepo[]; selected: string; branches: string[]; current: string;
  changes: GitFileStatus[]; log: CommitLogEntry[]; remoteBranches: string[]; stashes: GitStashEntry[];
  tags: string[]; tagName: string; tagMessage: string; branchName: string; mergeSource: string; mergePreview: string;
  mergeSession: import("./git-store").GitMergeConflictSession | null; conflictPath: string; conflictDraft: string;
  historyTarget: string; historyComparison: import("./git-store").GitBranchHistoryComparison | null;
  remoteProxy: string; url: string; message: string; busy: boolean; status: string;
  diffPath: string; diffText: string; selectedCommit: string; commitDetails: CommitLogEntry | null;
  compareOlder: string; compareNewer: string; comparePath: string; compareText: string; restorePath: string; cherryPickOid: string;
  repairLog: string; repairHints: RepairHint[]; repairPath: string; repairSearch: string; repairReplacement: string; repairPreview: string; repairReady: boolean; repairBranch: string;
}
const state: GitPanelState = {
  repos: [], selected: "", branches: [], current: "", changes: [], log: [], remoteBranches: [], stashes: [],
  tags: [], tagName: "", tagMessage: "", branchName: "", mergeSource: "", mergePreview: "",
  mergeSession: null, conflictPath: "", conflictDraft: "", historyTarget: "", historyComparison: null, remoteProxy: "", url: "", message: "",
  busy: false, status: "Git data is stored locally in this browser profile.", diffPath: "", diffText: "",
  selectedCommit: "", commitDetails: null, compareOlder: "", compareNewer: "", comparePath: "",
  compareText: "", restorePath: "", cherryPickOid: "", repairLog: "", repairHints: [], repairPath: "", repairSearch: "", repairReplacement: "", repairPreview: "", repairReady: false, repairBranch: "repair/assisted-fix"
};
const esc = (value: string): string => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c] ?? c));


function renderDiffLines(value: string): string {
  return value.split("\n").map((line) => {
    const safe = esc(line);
    const cls = line.startsWith("@@") ? "git-diff-hunk" : line.startsWith("+") && !line.startsWith("+++") ? "git-diff-add" : line.startsWith("-") && !line.startsWith("---") ? "git-diff-remove" : "git-diff-context";
    return '<span class="' + cls + '">' + safe + '</span>';
  }).join("\n");
}

export function renderCodeGitPanel(): string {
  return `<section class="code-git-panel">
    <div class="code-git-heading"><div><strong>Git · Version Control</strong><small>Local repositories · branches · commits</small></div><button class="small-action" data-action="git-refresh" ${state.busy ? "disabled" : ""}>Refresh</button></div>
    <div class="code-git-clone"><input id="git-repo-url" type="url" placeholder="https://github.com/owner/repository.git" value="${esc(state.url)}" aria-label="Git repository HTTPS URL"><button class="small-action" data-action="git-clone" ${state.busy ? "disabled" : ""}>Clone public repo</button></div>
    <small class="code-git-hint">Public HTTPS repositories only. Configure your trusted CORS proxy below before cloning or syncing.</small>
    <div class="code-git-controls"><label>Repository<select id="git-repo-select" ${state.busy ? "disabled" : ""}><option value="">Select repository</option>${state.repos.map((repo) => `<option value="${esc(repo.id)}" ${repo.id === state.selected ? "selected" : ""}>${esc(repo.id)}</option>`).join("")}</select></label>
    <label>Branch<select id="git-branch-select" ${!state.selected || state.busy ? "disabled" : ""}>${state.branches.map((name) => `<option value="${esc(name)}" ${name === state.current ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>
    <button class="small-action" data-action="git-checkout" ${!state.selected || state.busy || !state.branches.length ? "disabled" : ""}>Switch branch</button></div>
    <div class="code-git-branch-tools">
      <strong>Local branch management</strong>
      <div class="code-git-branch-create"><input id="git-new-branch" placeholder="New branch name" value="${esc(state.branchName)}"><button class="small-action" data-action="git-branch-create" ${!state.selected || state.busy ? "disabled" : ""}>Create branch</button><button class="small-action" data-action="git-branch-delete" ${!state.selected || state.busy || !state.current ? "disabled" : ""}>Delete selected branch</button></div>
    </div>
    <div class="code-git-stash">
      <div class="code-git-heading"><strong>Release tags</strong><small>${state.tags.length} tag(s)</small></div>
      <div class="code-git-branch-create">
        <input id="git-tag-name" placeholder="v1.5.0" value="${esc(state.tagName)}" aria-label="New tag name">
        <input id="git-tag-message" placeholder="Release notes / tag message" value="${esc(state.tagMessage)}" aria-label="Tag message">
        <button class="small-action" data-action="git-tag-create" ${!state.selected || state.busy ? "disabled" : ""}>Create annotated tag</button>
      </div>
      <small class="code-git-hint">Tags point to the current commit. Creating a tag never moves a branch. Deleting a tag does not delete commits.</small>
      ${state.tags.length ? state.tags.map((tag) => `<div class="code-git-stash-row"><span><strong>${esc(tag)}</strong></span><button class="small-action danger-action" data-action="git-tag-delete" data-tag-name="${esc(tag)}" ${state.busy ? "disabled" : ""}>Delete tag…</button></div>`).join("") : `<small class="code-git-hint">No tags in this local repository.</small>`}
    </div>
    <div class="code-git-sync">
      <div class="code-git-heading"><div><strong>Remote synchronization</strong><small>Fetch · Pull · Push</small></div><span class="code-git-hint">${state.remoteBranches.length} remote branch(es)</span></div>
      <label class="code-git-proxy-label">Trusted Git CORS proxy
        <input id="git-cors-proxy" type="url" placeholder="https://your-own-git-proxy.example" value="${esc(state.remoteProxy)}" autocomplete="url">
      </label>
      <small class="code-git-hint">GitHub blocks browser Git Smart HTTP CORS. Use only a proxy you operate and trust: GitHub access tokens pass through it. Never use a public proxy with a token.</small>
      <div class="code-git-sync-actions">
        <button class="small-action" data-action="git-fetch" ${!state.selected || state.busy ? "disabled" : ""}>Fetch remote</button>
        <button class="small-action" data-action="git-pull" ${!state.selected || state.busy ? "disabled" : ""}>Pull current branch</button>
        <button class="small-action" data-action="git-push" ${!state.selected || state.busy ? "disabled" : ""}>Push current branch</button>
      </div>
      <small class="code-git-hint">${state.remoteBranches.length ? state.remoteBranches.map(esc).join(" · ") : "Fetch to discover remote branches. Connect GitHub above before authenticated operations."}</small>
    </div>
    <div class="code-git-stash">
      <div class="code-git-heading"><strong>Safe branch merge</strong><small>Preview · Merge · Conflict protection</small></div>
      <div class="code-git-branch-create">
        <select id="git-merge-source" aria-label="Source branch" ${!state.selected || state.busy ? "disabled" : ""}>
          <option value="">Select source branch</option>
          ${state.branches.filter((name) => name !== state.current).map((name) => `<option value="${esc(name)}" ${name === state.mergeSource ? "selected" : ""}>${esc(name)}</option>`).join("")}
        </select>
        <button class="small-action" data-action="git-merge-preview" ${!state.selected || state.busy ? "disabled" : ""}>Preview merge</button>
        <button class="small-action" data-action="git-merge-run" ${!state.selected || state.busy ? "disabled" : ""}>Merge branch…</button>
      </div>
      <small class="code-git-hint">Requires a clean working tree. A preview never changes files. If Git detects conflicts, the merge is aborted without changing the index or working files.</small>
      ${state.mergePreview ? `<pre class="code-git-merge-preview">${esc(state.mergePreview)}</pre>` : ""}
      <button class="small-action" data-action="git-merge-resolve" ${!state.selected || state.busy || !state.mergeSource ? "disabled" : ""}>Start interactive conflict resolution…</button>
    </div>
    ${state.mergeSession ? `<div class="code-git-stash code-git-conflict-resolver">
      <div class="code-git-heading"><strong>Merge conflict resolver</strong><small>${esc(state.mergeSession.ours)} ← ${esc(state.mergeSession.theirs)}</small></div>
      ${state.mergeSession.files.length ? `
        <div class="code-git-conflict-files">${state.mergeSession.files.map((file) => `<button type="button" class="small-action ${file.path === state.conflictPath ? "is-selected" : ""}" data-action="git-conflict-select" data-conflict-path="${esc(file.path)}">${esc(file.path)}${file.resolved ? " · saved" : " · unresolved"}</button>`).join("")}</div>
        ${(() => { const file = state.mergeSession!.files.find((entry) => entry.path === state.conflictPath) ?? state.mergeSession!.files[0]!; return `
          <strong>${esc(file.path)}</strong>
          <div class="code-git-conflict-columns">
            <div><strong>BASE</strong><pre>${esc(file.base)}</pre></div>
            <div><strong>OURS</strong><pre>${esc(file.ours)}</pre><button type="button" class="small-action" data-action="git-conflict-use-ours">Use OURS</button></div>
            <div><strong>THEIRS</strong><pre>${esc(file.theirs)}</pre><button type="button" class="small-action" data-action="git-conflict-use-theirs">Use THEIRS</button></div>
          </div>
          <label>Final merged content<textarea id="git-conflict-editor" rows="12" spellcheck="false">${esc(state.conflictDraft || file.resolution || file.ours)}</textarea></label>
          <div class="code-git-sync-actions">
            <button type="button" class="small-action" data-action="git-conflict-use-base">Use BASE</button>
            <button type="button" class="small-action" data-action="git-conflict-save" ${state.busy ? "disabled" : ""}>Save resolution</button>
            <button type="button" class="primary-button" data-action="git-conflict-continue" ${state.busy ? "disabled" : ""}>Continue merge</button>
            <button type="button" class="small-action danger-action" data-action="git-conflict-abort" ${state.busy ? "disabled" : ""}>Abort merge…</button>
          </div>`; })()}
      ` : `<p>A merge operation was interrupted before conflict details were saved. You can safely abort it to restore the original branch.</p><button type="button" class="small-action danger-action" data-action="git-conflict-abort">Abort interrupted merge…</button>`}
      <small class="code-git-hint">The merge session is stored in IndexedDB so it survives reloads. Each file must be saved without conflict-marker lines before continuing.</small>
    </div>` : ""}
    <div class="code-git-stash">
      <div class="code-git-heading"><strong>Stash</strong><button class="small-action" data-action="git-stash-create" ${!state.selected || state.busy || !state.changes.length ? "disabled" : ""}>Stash changes</button></div>
      <small class="code-git-hint">Stores unstaged working-tree changes locally. Staged changes must be committed or unstaged first.</small>
      ${state.stashes.length ? state.stashes.map((entry) => `<div class="code-git-stash-row"><span><strong>${esc(entry.id.slice(0, 14))}</strong><small>${esc(entry.branch)} · ${new Date(entry.createdAt).toLocaleString()}</small></span><button class="small-action" data-action="git-stash-apply" data-stash-id="${esc(entry.id)}">Apply</button><button class="small-action" data-action="git-stash-drop" data-stash-id="${esc(entry.id)}">Drop</button></div>`).join("") : `<small class="code-git-hint">No saved stashes.</small>`}
    </div>
    <div class="code-git-changes"><strong>Working tree changes (${state.changes.length})</strong>${state.changes.length ? state.changes.map((item) => `<button type="button" class="code-git-file" data-action="git-diff" data-path="${esc(item.path)}"><span>${esc(item.path)}</span><small class="git-state-${item.state}">${item.state}</small></button>`).join("") : `<small class="code-git-hint">No uncommitted changes, or no repository selected.</small>`}</div>
    ${state.diffPath ? `<div class="code-git-diff"><div class="code-git-heading"><strong>Unified Diff · ${esc(state.diffPath)}</strong><small>Context: 3 lines</small></div><pre>${renderDiffLines(state.diffText)}</pre></div>` : ""}
    <div class="code-git-commit"><input id="git-author-name" placeholder="Commit author name" autocomplete="name"><input id="git-author-email" type="email" placeholder="Commit author email" autocomplete="email"><input id="git-commit-message" placeholder="Commit message" value="${esc(state.message)}"><button class="primary-button" data-action="git-commit" ${!state.selected || state.busy || !state.changes.length ? "disabled" : ""}>Commit changes</button></div>
    <div class="code-git-history"><div class="code-git-heading"><strong>Commit history graph</strong><small>${state.log.length} recent commits</small></div>${state.log.length ? state.log.slice(0, 30).map((entry, index) => `<button type="button" class="code-git-graph-row ${entry.oid === state.selectedCommit ? "is-selected" : ""}" data-action="git-commit-select" data-commit-oid="${esc(entry.oid)}"><svg viewBox="0 0 28 42" aria-hidden="true"><path d="M14 0 V42" class="git-graph-line git-graph-lane-${index % 5}"/><circle cx="14" cy="21" r="5" class="git-graph-node git-graph-lane-${index % 5}"/></svg><span class="code-git-graph-copy"><strong>${esc(entry.message.split("\n")[0] ?? "")}</strong><small>${esc(entry.oid.slice(0, 10))} · ${esc(entry.author.name)} · ${new Date(entry.author.timestamp * 1000).toLocaleString()}</small></span></button>`).join("") : `<small class="code-git-hint">Commit history will appear here.</small>`}${state.commitDetails ? `<div class="code-git-commit-details"><strong>${esc(state.commitDetails.message.split("\n")[0] ?? "")}</strong><small>${esc(state.commitDetails.oid)}</small><small>Author: ${esc(state.commitDetails.author.name)} · ${esc(state.commitDetails.author.email)}</small><small>Parents: ${state.commitDetails.parents.length ? state.commitDetails.parents.map((parent) => esc(parent.slice(0, 12))).join(" · ") : "Root commit (no parents)"}</small></div>` : ""}</div>
    <div class="code-git-compare code-git-history-manager">
      <div class="code-git-heading"><strong>Branch history comparison</strong><small>Read-only · no refs or files are changed</small></div>
      <label>Compare current branch <strong>${esc(state.current || "—")}</strong> with
        <select id="git-history-target">${state.branches.filter((name) => name !== state.current).map((name) => `<option value="${esc(name)}" ${name === state.historyTarget ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>
      </label>
      <button type="button" class="small-action" data-action="git-history-compare" ${!state.selected || !state.current || state.branches.length < 2 || state.busy ? "disabled" : ""}>Compare branch histories</button>
      ${state.historyComparison ? `<div class="code-git-history-summary">
        <strong>${esc(state.historyComparison.currentRef)}: ${state.historyComparison.currentOnly.length} unique commit(s)</strong>
        <strong>${esc(state.historyComparison.targetRef)}: ${state.historyComparison.targetOnly.length} unique commit(s)</strong>
        <small>Shared commit in loaded history: ${state.historyComparison.baseOid ? esc(state.historyComparison.baseOid.slice(0, 12)) : "not found in the loaded history"}</small>
        <div class="code-git-history-columns">
          <div><strong>Current only</strong>${state.historyComparison.currentOnly.slice(0, 20).map((entry) => `<small>${esc(entry.oid.slice(0, 8))} · ${esc(entry.message.split("\n")[0] ?? "")}</small>`).join("") || "<small>None</small>"}</div>
          <div><strong>Target only</strong>${state.historyComparison.targetOnly.slice(0, 20).map((entry) => `<small>${esc(entry.oid.slice(0, 8))} · ${esc(entry.message.split("\n")[0] ?? "")}</small>`).join("") || "<small>None</small>"}</div>
        </div>
      </div>` : ""}
      <small class="code-git-hint">The comparison loads up to 1,000 commits per branch. A missing common ancestor may mean the repository is shallow or the histories do not share a base.</small>
    </div>
    <div class="code-git-compare"><strong>Compare two commits</strong>
      <select id="git-compare-older">${state.log.map((entry) => `<option value="${esc(entry.oid)}" ${entry.oid === (state.compareOlder || state.log[state.log.length - 1]?.oid) ? "selected" : ""}>${esc(entry.oid.slice(0, 8))} · ${esc(entry.message.split("\n")[0] ?? "")}</option>`).join("")}</select>
      <select id="git-compare-newer">${state.log.map((entry) => `<option value="${esc(entry.oid)}" ${entry.oid === (state.compareNewer || state.log[0]?.oid) ? "selected" : ""}>${esc(entry.oid.slice(0, 8))} · ${esc(entry.message.split("\n")[0] ?? "")}</option>`).join("")}</select>
      <input id="git-compare-path" placeholder="File path to compare" value="${esc(state.comparePath)}">
      <button type="button" class="small-action" data-action="git-compare" ${state.log.length < 2 ? "disabled" : ""}>Compare file</button>
      ${state.compareText ? `<pre>${renderDiffLines(state.compareText)}</pre>` : ""}
    </div>
    <div class="code-git-compare"><strong>Restore file from selected commit</strong>
      <input id="git-restore-path" placeholder="Repository file path" value="${esc(state.restorePath)}">
      <button type="button" class="small-action danger-action" data-action="git-restore" ${!state.selectedCommit ? "disabled" : ""}>Restore from selected commit…</button>
      <small>Requires a clean working tree. The selected file will be replaced.</small>
    </div>
    <div class="code-git-compare"><strong>Cherry-pick commit</strong>
      <input id="git-cherry-pick-oid" placeholder="Full commit SHA (40 characters)" value="${esc(state.cherryPickOid)}">
      <button type="button" class="small-action" data-action="git-cherry-pick" ${!state.selected || state.busy ? "disabled" : ""}>Cherry-pick onto current branch…</button>
      <small>Requires a clean working tree. A dry-run checks for conflicts first. Root and merge commits are not supported.</small>
    </div>
    <div class="code-git-repair">
      <div class="code-git-heading"><strong>Assisted Code Repair</strong><small>Review-first · local repository only</small></div>
      <label>CI error log<textarea id="git-repair-log" rows="5" placeholder="Paste the relevant GitHub Actions error lines and stack trace…">${esc(state.repairLog)}</textarea></label>
      <button type="button" class="small-action" data-action="git-repair-analyze" ${state.busy ? "disabled" : ""}>Analyze errors</button>
      ${state.repairHints.length ? `<div class="code-git-repair-hints">${state.repairHints.map((hint) => `<article data-severity="${hint.severity}"><strong>${esc(hint.category)} · ${hint.matches} match(es)</strong><p>${esc(hint.advice)}</p></article>`).join("")}</div>` : ""}
      <div class="code-git-repair-editor">
        <label>Target file path<input id="git-repair-path" placeholder="src/example.ts" value="${esc(state.repairPath)}"></label>
        <label>Exact text to replace<textarea id="git-repair-search" rows="3" placeholder="Paste the exact existing code…">${esc(state.repairSearch)}</textarea></label>
        <label>Reviewed replacement<textarea id="git-repair-replacement" rows="3" placeholder="Enter the replacement code…">${esc(state.repairReplacement)}</textarea></label>
        <label>New local branch<input id="git-repair-branch" value="${esc(state.repairBranch)}" placeholder="repair/assisted-fix"></label>
      </div>
      <button type="button" class="small-action" data-action="git-repair-preview" ${!state.selected || state.busy ? "disabled" : ""}>Preview exact change</button>
      ${state.repairPreview ? `<pre class="code-git-repair-preview">${esc(state.repairPreview)}</pre>` : ""}
      <button type="button" class="primary-button" data-action="git-repair-apply" ${!state.selected || state.busy || !state.repairReady ? "disabled" : ""}>Create branch & apply reviewed change</button>
      <small>Applying requires a clean working tree, an existing file, and exactly one exact-text match. Astral creates and checks out a new local branch; it does not commit or push the change. Inspect the diff before committing.</small>
    </div>
    <small class="code-git-hint" id="git-panel-status">${esc(state.status)}</small>
    ${renderGitHubRemotePanel()}
  </section>`;
}

export function bindCodeGitPanelEvents(root: HTMLElement, render: () => void): void {
  bindGitHubRemotePanelEvents(root, render);
  root.querySelector<HTMLInputElement>("#git-repo-url")?.addEventListener("input", (event) => { state.url = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-commit-message")?.addEventListener("input", (event) => { state.message = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-cors-proxy")?.addEventListener("input", (event) => { state.remoteProxy = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-new-branch")?.addEventListener("input", (event) => { state.branchName = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLSelectElement>("#git-merge-source")?.addEventListener("change", (event) => { state.mergeSource = (event.currentTarget as HTMLSelectElement).value; state.mergePreview = ""; });
  root.querySelector<HTMLButtonElement>('[data-action="git-merge-preview"]')?.addEventListener("click", () => void previewMerge(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-merge-run"]')?.addEventListener("click", () => void runMerge(root, render));
  root.querySelector<HTMLButtonElement>('[data-action="git-merge-resolve"]')?.addEventListener("click", () => void beginConflictMerge(render));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-conflict-select"]').forEach((button) => button.addEventListener("click", () => {
    const file = state.mergeSession?.files.find((entry) => entry.path === button.dataset.conflictPath);
    if (file) { state.conflictPath = file.path; state.conflictDraft = file.resolution || file.ours; render(); }
  }));
  root.querySelector<HTMLTextAreaElement>("#git-conflict-editor")?.addEventListener("input", (event) => { state.conflictDraft = (event.currentTarget as HTMLTextAreaElement).value; });
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-use-ours"]')?.addEventListener("click", () => setConflictDraft("ours", render));
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-use-theirs"]')?.addEventListener("click", () => setConflictDraft("theirs", render));
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-use-base"]')?.addEventListener("click", () => setConflictDraft("base", render));
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-save"]')?.addEventListener("click", () => void saveConflictDraft(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-continue"]')?.addEventListener("click", () => void continueConflictMerge(root, render));
  root.querySelector<HTMLButtonElement>('[data-action="git-conflict-abort"]')?.addEventListener("click", () => void abortConflictMerge(render));
  root.querySelector<HTMLInputElement>("#git-tag-name")?.addEventListener("input", (event) => { state.tagName = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-tag-message")?.addEventListener("input", (event) => { state.tagMessage = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLButtonElement>('[data-action="git-tag-create"]')?.addEventListener("click", () => void createReleaseTag(root, render));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-tag-delete"]').forEach((button) => button.addEventListener("click", () => void deleteReleaseTag(button.dataset.tagName ?? "", render)));
  root.querySelector<HTMLButtonElement>('[data-action="git-branch-create"]')?.addEventListener("click", () => void createBranch(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-branch-delete"]')?.addEventListener("click", () => void deleteBranch(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-stash-create"]')?.addEventListener("click", () => void stashChanges(render));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-stash-apply"]').forEach((button) => button.addEventListener("click", () => void applySavedStash(button.dataset.stashId ?? "", render)));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-stash-drop"]').forEach((button) => button.addEventListener("click", () => void dropSavedStash(button.dataset.stashId ?? "", render)));
  root.querySelector<HTMLInputElement>("#git-compare-path")?.addEventListener("input", (event) => { state.comparePath = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-restore-path")?.addEventListener("input", (event) => { state.restorePath = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLInputElement>("#git-cherry-pick-oid")?.addEventListener("input", (event) => { state.cherryPickOid = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLTextAreaElement>("#git-repair-log")?.addEventListener("input", (event) => { state.repairLog = (event.currentTarget as HTMLTextAreaElement).value; });
  root.querySelector<HTMLInputElement>("#git-repair-path")?.addEventListener("input", (event) => { state.repairPath = (event.currentTarget as HTMLInputElement).value; state.repairReady = false; });
  root.querySelector<HTMLTextAreaElement>("#git-repair-search")?.addEventListener("input", (event) => { state.repairSearch = (event.currentTarget as HTMLTextAreaElement).value; state.repairReady = false; });
  root.querySelector<HTMLTextAreaElement>("#git-repair-replacement")?.addEventListener("input", (event) => { state.repairReplacement = (event.currentTarget as HTMLTextAreaElement).value; state.repairReady = false; });
  root.querySelector<HTMLInputElement>("#git-repair-branch")?.addEventListener("input", (event) => { state.repairBranch = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLButtonElement>('[data-action="git-repair-analyze"]')?.addEventListener("click", () => { state.repairHints = suggestRepairActions(state.repairLog); state.status = state.repairHints.length ? "Repair guidance generated. Review the diagnostic hints before editing." : "No known error pattern matched. Paste the relevant error lines and stack trace."; render(); });
  root.querySelector<HTMLButtonElement>('[data-action="git-repair-preview"]')?.addEventListener("click", () => void previewRepairChange(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-repair-apply"]')?.addEventListener("click", () => void applyRepairChange(render));
  root.querySelector<HTMLSelectElement>("#git-compare-older")?.addEventListener("change", (event) => { state.compareOlder = (event.currentTarget as HTMLSelectElement).value; });
  root.querySelector<HTMLSelectElement>("#git-compare-newer")?.addEventListener("change", (event) => { state.compareNewer = (event.currentTarget as HTMLSelectElement).value; });
  root.querySelector<HTMLSelectElement>("#git-history-target")?.addEventListener("change", (event) => { state.historyTarget = (event.currentTarget as HTMLSelectElement).value; state.historyComparison = null; });
  root.querySelector<HTMLButtonElement>('[data-action="git-history-compare"]')?.addEventListener("click", () => void compareBranchHistories(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-compare"]')?.addEventListener("click", () => void compareCommits(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-restore"]')?.addEventListener("click", () => void restoreHistoricalFile(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-cherry-pick"]')?.addEventListener("click", () => void runCherryPick(root, render));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-commit-select"]').forEach((button) => button.addEventListener("click", () => void selectCommit(button.dataset.commitOid ?? "", render)));
  root.querySelectorAll<HTMLButtonElement>('[data-action="git-diff"]').forEach((button) => button.addEventListener("click", () => void showDiff(button.dataset.path ?? "", render)));
  root.querySelector<HTMLButtonElement>('[data-action="git-refresh"]')?.addEventListener("click", () => void refresh(render));
  root.querySelector<HTMLSelectElement>("#git-repo-select")?.addEventListener("change", (event) => { state.selected = (event.currentTarget as HTMLSelectElement).value; void refresh(render); });
  root.querySelector<HTMLButtonElement>('[data-action="git-clone"]')?.addEventListener("click", () => void clone(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-checkout"]')?.addEventListener("click", () => void checkout(root, render));
  root.querySelector<HTMLButtonElement>('[data-action="git-commit"]')?.addEventListener("click", () => void commit(root, render));
  root.querySelector<HTMLButtonElement>('[data-action="git-fetch"]')?.addEventListener("click", () => void fetchAndRefresh(render));
  root.querySelector<HTMLButtonElement>('[data-action="git-pull"]')?.addEventListener("click", () => void pullAndRefresh(root, render));
  root.querySelector<HTMLButtonElement>('[data-action="git-push"]')?.addEventListener("click", () => void pushAndRefresh(render));
  if (!initialized) { initialized = true; void refresh(render); }
}

async function previewRepairChange(render: () => void): Promise<void> {
  state.repairReady = false;
  const path = state.repairPath.trim();
  if (!state.selected || !isSafeRepairPath(path)) { state.repairPreview = "Select a repository and enter a safe relative file path."; state.status = "Repair preview needs a valid target file."; render(); return; }
  try {
    const source = await readFile(state.selected, path);
    const result = previewExactReplacement(source, state.repairSearch, state.repairReplacement);
    state.repairPreview = result.preview;
    state.repairReady = result.ok;
    state.status = result.ok ? "Preview ready: exactly one occurrence will change. Review it before applying." : result.preview;
  } catch (error) {
    state.repairPreview = error instanceof Error ? error.message : "Could not read the target file.";
    state.status = state.repairPreview;
  }
  render();
}

async function applyRepairChange(render: () => void): Promise<void> {
  const path = state.repairPath.trim();
  const branch = state.repairBranch.trim();
  if (!state.selected || !state.repairReady || !isSafeRepairPath(path)) return;
  if (!window.confirm("Create and switch to local branch '" + branch + "' and apply the reviewed replacement to '" + path + "'? No commit or push will be made.")) return;
  state.busy = true;
  state.status = "Checking repository state and preparing repair branch…";
  render();
  let branchCreated = false;
  try {
    const dirty = await getWorkingTreeStatus(state.selected);
    if (dirty.length) throw new Error("The working tree is not clean. Commit or stash existing changes before applying a repair.");
    const existingBranches = await getBranches(state.selected);
    if (!branch || existingBranches.includes(branch)) throw new Error("Enter a new local branch name that does not already exist.");
    const source = await readFile(state.selected, path);
    const patch = previewExactReplacement(source, state.repairSearch, state.repairReplacement);
    if (!patch.ok) throw new Error("The file no longer matches the preview. Generate a new preview before applying.");
    await createLocalBranch(state.selected, branch);
    branchCreated = true;
    await checkoutBranch(state.selected, branch);
    await writeRepositoryFile(state.selected, path, patch.content);
    state.repairReady = false;
    state.repairPreview = patch.preview;
    state.status = "Reviewed change applied to local branch '" + branch + "'. No commit or push was created.";
  } catch (error) {
    state.status = (error instanceof Error ? error.message : "Could not apply the repair.") + (branchCreated ? " The new branch may already exist; check the branch selector." : "");
  } finally {
    state.busy = false;
    await refresh(render);
  }
}

let initialized = false;

async function compareCommits(render: () => void): Promise<void> {
  if (!state.selected) return;
  const older = state.compareOlder || state.log[state.log.length - 1]?.oid || "";
  const newer = state.compareNewer || state.log[0]?.oid || "";
  if (!older || !newer || older === newer || !state.comparePath.trim()) { state.status = "Choose two different commits and enter a file path."; render(); return; }
  state.busy = true; state.status = "Comparing committed file versions…"; render();
  try { state.compareText = await getCommitFileDiff(state.selected, older, newer, state.comparePath.trim()); state.status = "Commit comparison ready."; }
  catch (error) { state.compareText = error instanceof Error ? error.message : "Could not compare commits."; }
  finally { state.busy = false; render(); }
}

async function restoreHistoricalFile(render: () => void): Promise<void> {
  if (!state.selected || !state.selectedCommit || !state.restorePath.trim()) return;
  if (!window.confirm("Replace " + state.restorePath.trim() + " with its contents from commit " + state.selectedCommit.slice(0, 8) + "? This requires a clean working tree.")) return;
  state.busy = true; state.status = "Restoring historical file version…"; render();
  try { await restoreFileFromCommit(state.selected, state.selectedCommit, state.restorePath.trim()); state.status = "Restored file from commit " + state.selectedCommit.slice(0, 8) + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not restore file."; }
  finally { state.busy = false; await refresh(render); }
}
async function runCherryPick(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected) return;
  const oid = root.querySelector<HTMLInputElement>("#git-cherry-pick-oid")?.value.trim() ?? "";
  const name = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const email = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  if (!/^[0-9a-f]{40}$/i.test(oid)) { state.status = "Enter a full 40-character commit SHA."; render(); return; }
  if (!window.confirm("Cherry-pick " + oid.slice(0, 12) + " onto " + state.current + "? This creates a new commit. Continue?")) return;
  state.busy = true; state.status = "Checking cherry-pick and conflict safety…"; render();
  try { const result = await cherryPickCommit(state.selected, oid, { name, email }); state.cherryPickOid = ""; state.status = "Cherry-picked " + oid.slice(0, 8) + " as " + result.slice(0, 8) + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Cherry-pick failed."; }
  finally { state.busy = false; await refresh(render); }
}

async function compareBranchHistories(render: () => void): Promise<void> {
  if (!state.selected || !state.current || !state.historyTarget) {
    state.status = "Select a second local branch to compare.";
    render();
    return;
  }
  state.busy = true;
  state.status = "Comparing local branch histories…";
  render();
  try {
    state.historyComparison = await compareLocalBranchHistories(state.selected, state.current, state.historyTarget);
    state.status = "Branch history comparison completed. No repository data was changed.";
  } catch (error) {
    state.historyComparison = null;
    state.status = error instanceof Error ? error.message : "Could not compare branch histories.";
  } finally {
    state.busy = false;
    render();
  }
}

async function selectCommit(oid: string, render: () => void): Promise<void> {
  if (!state.selected || !oid) return;
  try { state.selectedCommit = oid; state.commitDetails = await getCommitDetails(state.selected, oid); }
  catch (error) { state.commitDetails = null; state.status = error instanceof Error ? error.message : "Could not load commit details."; }
  render();
}

async function showDiff(path: string, render: () => void): Promise<void> {
  if (!state.selected || !path) return;
  try { state.diffPath = path; state.diffText = await getFileDiff(state.selected, path); }
  catch (error) { state.diffPath = path; state.diffText = error instanceof Error ? error.message : "Could not read diff."; }
  render();
}

async function previewMerge(render: () => void): Promise<void> {
  if (!state.selected || !state.mergeSource) { state.status = "Choose a source branch to preview."; render(); return; }
  state.busy = true; state.status = "Checking merge without changing repository files…"; render();
  try {
    const result = await previewBranchMerge(state.selected, state.mergeSource);
    state.mergePreview = result.alreadyMerged
      ? result.theirs + " is already contained in " + result.ours + ". No merge is needed."
      : result.fastForward
        ? "Safe fast-forward: " + result.ours + " can advance to " + result.theirs + "."
        : result.mergeCommit
          ? "Merge commit required: " + result.theirs + " will be merged into " + result.ours + "."
          : "Merge preview completed.";
    state.status = "Merge preview completed. No files or refs were changed.";
  } catch (error) {
    state.mergePreview = error instanceof Error ? error.message : "Merge preview failed.";
    state.status = "Merge preview could not complete. Repository was not changed.";
  } finally { state.busy = false; render(); }
}

async function runMerge(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected || !state.mergeSource) { state.status = "Choose a source branch to merge."; render(); return; }
  const name = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const email = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  if (!name || !email) { state.status = "Enter your Git name and email before merging."; render(); return; }
  if (!window.confirm("Merge '" + state.mergeSource + "' into '" + state.current + "'? The working tree must be clean. Conflicts will abort without changing files.")) return;
  state.busy = true; state.status = "Merging branches…"; render();
  try {
    const result = await mergeLocalBranch(state.selected, state.mergeSource, { name, email });
    state.mergePreview = result.alreadyMerged ? "Already up to date." : result.fastForward ? "Fast-forward merge completed." : "Merge commit created: " + result.oid;
    state.status = "Merge completed at " + result.oid.slice(0, 10) + ".";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Merge failed.";
    const details = error && typeof error === "object" && "data" in error ? String((error as { data?: unknown }).data ?? "") : "";
    state.mergePreview = details ? message + "\nConflicting paths: " + details : message;
    state.status = "Merge stopped safely. No conflict files were written.";
  } finally { state.busy = false; await refresh(render); }
}


function setConflictDraft(side: "base" | "ours" | "theirs", render: () => void): void {
  const file = state.mergeSession?.files.find((entry) => entry.path === state.conflictPath) ?? state.mergeSession?.files[0];
  if (!file) return;
  state.conflictPath = file.path;
  state.conflictDraft = side === "base" ? file.base : side === "ours" ? file.ours : file.theirs;
  render();
}
async function beginConflictMerge(render: () => void): Promise<void> {
  if (!state.selected || !state.mergeSource) return;
  if (!window.confirm("Start an interactive merge of '" + state.mergeSource + "' into '" + state.current + "'? The working tree must be clean. Conflicting files will be written with markers and saved for recovery.")) return;
  state.busy = true; state.status = "Starting recoverable merge…"; render();
  try {
    state.mergeSession = await startGitConflictMerge(state.selected, state.mergeSource);
    if (state.mergeSession) {
      state.conflictPath = state.mergeSession.files[0]?.path ?? "";
      state.conflictDraft = state.mergeSession.files[0]?.ours ?? "";
      state.status = state.mergeSession.files.length + " conflict file(s) need review.";
    } else {
      state.conflictPath = ""; state.conflictDraft = "";
      state.status = "Merge completed without unresolved conflicts.";
    }
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not start conflict resolution."; }
  finally { state.busy = false; await refresh(render); }
}
async function saveConflictDraft(render: () => void): Promise<void> {
  if (!state.selected || !state.conflictPath) return;
  state.busy = true; state.status = "Saving conflict resolution…"; render();
  try {
    await saveGitConflictResolution(state.selected, state.conflictPath, state.conflictDraft);
    state.mergeSession = await getGitMergeConflictSession(state.selected);
    state.status = "Saved resolution for " + state.conflictPath + ".";
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not save resolution."; }
  finally { state.busy = false; render(); }
}
async function continueConflictMerge(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected || !state.mergeSession) return;
  const name = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const email = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  if (!window.confirm("Create a merge commit using the saved resolutions and both original branch tips?")) return;
  state.busy = true; state.status = "Validating and completing merge…"; render();
  try {
    if (state.conflictPath) await saveGitConflictResolution(state.selected, state.conflictPath, state.conflictDraft);
    const oid = await continueGitConflictMerge(state.selected, { name, email }, "Merge branch '" + state.mergeSession.theirs + "' into " + state.mergeSession.ours);
    state.mergeSession = null; state.conflictPath = ""; state.conflictDraft = "";
    state.status = "Merge completed: " + oid.slice(0, 10) + ".";
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not complete merge."; }
  finally { state.busy = false; await refresh(render); }
}
async function abortConflictMerge(render: () => void): Promise<void> {
  if (!state.selected || !state.mergeSession) return;
  if (!window.confirm("Abort this merge and restore the checked-out branch? Saved conflict edits will be discarded.")) return;
  state.busy = true; state.status = "Aborting merge…"; render();
  try {
    await abortGitConflictMerge(state.selected);
    state.mergeSession = null; state.conflictPath = ""; state.conflictDraft = "";
    state.status = "Merge aborted. The original branch has been restored.";
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not abort merge."; }
  finally { state.busy = false; await refresh(render); }
}

async function createReleaseTag(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected) return;
  const name = root.querySelector<HTMLInputElement>("#git-tag-name")?.value.trim() ?? "";
  const message = root.querySelector<HTMLInputElement>("#git-tag-message")?.value.trim() ?? "";
  const authorName = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const authorEmail = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  if (!message) { state.status = "Enter a message for the annotated release tag."; render(); return; }
  if (!authorName || !authorEmail) { state.status = "Enter your Git author name and email before creating a tag."; render(); return; }
  state.busy = true; state.status = "Creating release tag…"; render();
  try {
    await createGitTag(state.selected, name, message, { name: authorName, email: authorEmail });
    state.tagName = ""; state.tagMessage = ""; state.status = "Created tag " + name + " at the current commit.";
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not create tag."; }
  finally { state.busy = false; await refresh(render); }
}

async function deleteReleaseTag(name: string, render: () => void): Promise<void> {
  if (!state.selected || !name) return;
  if (!window.confirm("Delete local tag '" + name + "'? This removes only the tag reference; commits remain unchanged.")) return;
  state.busy = true; state.status = "Deleting tag " + name + "…"; render();
  try { await deleteGitTag(state.selected, name); state.status = "Deleted local tag " + name + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not delete tag."; }
  finally { state.busy = false; await refresh(render); }
}

async function refresh(render: () => void): Promise<void> {
  try {
    state.repos = await listClonedRepos();
    if (!state.selected || !state.repos.some((repo) => repo.id === state.selected)) state.selected = state.repos[0]?.id ?? "";
    if (state.selected) {
      if (state.diffPath && !state.changes.some((item) => item.path === state.diffPath)) { state.diffPath = ""; state.diffText = ""; }
      const [branches, current, changes, log, remoteBranches, stashes, tags, mergeSession] = await Promise.all([getBranches(state.selected), getCurrentBranch(state.selected), getWorkingTreeStatus(state.selected), getCommitLog(state.selected, 30), getRemoteBranches(state.selected), listStashes(state.selected), listGitTags(state.selected), getGitMergeConflictSession(state.selected)]);
      state.branches = branches; state.current = current; if (!state.historyTarget || state.historyTarget === current || !branches.includes(state.historyTarget)) state.historyTarget = branches.find((name) => name !== current) ?? ""; if (state.historyComparison && (state.historyComparison.currentRef !== current || !branches.includes(state.historyComparison.targetRef))) state.historyComparison = null; state.changes = changes; state.log = log; if (!log.some((entry) => entry.oid === state.selectedCommit)) { state.selectedCommit = log[0]?.oid ?? ""; state.commitDetails = null; } state.remoteBranches = remoteBranches; state.stashes = stashes; state.tags = tags; state.mergeSession = mergeSession; if (mergeSession && !mergeSession.files.some((file) => file.path === state.conflictPath)) { state.conflictPath = mergeSession.files[0]?.path ?? ""; state.conflictDraft = mergeSession.files[0]?.resolution || mergeSession.files[0]?.ours || ""; }
    } else { state.branches = []; state.current = ""; state.historyTarget = ""; state.historyComparison = null; state.changes = []; state.log = []; state.remoteBranches = []; state.stashes = []; state.tags = []; state.mergeSession = null; state.conflictPath = ""; state.conflictDraft = ""; }
  } catch (error) { state.status = error instanceof Error ? error.message : "Could not refresh Git data."; }
  render();
}

async function clone(render: () => void): Promise<void> {
  let parsed: URL;
  try { parsed = new URL(state.url.trim()); } catch { state.status = "Enter a valid HTTPS Git URL."; render(); return; }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) { state.status = "Use a credential-free HTTPS URL without query strings or fragments."; render(); return; }
  const parts = parsed.pathname.replace(/\/+$/, "").replace(/\.git$/i, "").split("/").filter(Boolean);
  if (parts.length !== 2) { state.status = "Use a repository clone URL ending in /owner/repository or /owner/repository.git."; render(); return; }
  let owner = "", name = "";
  try { owner = decodeURIComponent(parts[parts.length - 2] ?? ""); name = decodeURIComponent(parts[parts.length - 1] ?? ""); } catch { state.status = "Invalid URL encoding in repository path."; render(); return; }
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(name)) { state.status = "Unsupported repository owner or name."; render(); return; }
  state.busy = true; state.status = "Cloning " + owner + "/" + name + "…"; render();
  try { const repo = await cloneRepo(state.url.trim(), owner, name, state.remoteProxy); state.selected = repo.id; state.url = ""; state.status = "Cloned " + repo.id + " locally."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Git clone failed."; }
  finally { state.busy = false; await refresh(render); }
}

async function checkout(root: HTMLElement, render: () => void): Promise<void> {
  const branch = root.querySelector<HTMLSelectElement>("#git-branch-select")?.value ?? "";
  if (!state.selected || !branch) return;
  if (state.changes.length && !window.confirm("Switching branches may replace uncommitted changes. Continue?")) return;
  state.busy = true; render();
  try { await checkoutBranch(state.selected, branch); state.status = "Switched to branch " + branch + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Branch switch failed."; }
  finally { state.busy = false; await refresh(render); }
}

async function commit(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected) return;
  const name = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const email = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  state.busy = true; render();
  try { const oid = await commitChanges(state.selected, state.message, { name, email }); state.message = ""; state.status = "Created commit " + oid.slice(0, 8) + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Commit failed."; }
  finally { state.busy = false; await refresh(render); }
}


async function fetchAndRefresh(render: () => void): Promise<void> {
  if (!state.selected) return;
  state.busy = true; state.status = "Fetching remote references…"; render();
  try {
    const result = await fetchRemote(state.selected, state.remoteProxy);
    state.remoteBranches = result.branches;
    state.status = "Fetched origin. Found " + result.branches.length + " remote branch(es).";
  } catch (error) { state.status = error instanceof Error ? error.message : "Git fetch failed."; }
  finally { state.busy = false; await refresh(render); }
}

async function pullAndRefresh(root: HTMLElement, render: () => void): Promise<void> {
  if (!state.selected) return;
  const name = root.querySelector<HTMLInputElement>("#git-author-name")?.value.trim() ?? "";
  const email = root.querySelector<HTMLInputElement>("#git-author-email")?.value.trim() ?? "";
  state.busy = true; state.status = "Pulling current branch…"; render();
  try {
    const result = await pullRemote(state.selected, { name, email }, state.remoteProxy);
    state.status = "Pulled " + result.branch + " at " + result.oid.slice(0, 8) + ".";
  } catch (error) { state.status = error instanceof Error ? error.message : "Git pull failed."; }
  finally { state.busy = false; await refresh(render); }
}

async function pushAndRefresh(render: () => void): Promise<void> {
  if (!state.selected) return;
  state.busy = true; state.status = "Pushing current branch…"; render();
  try {
    const result = await pushRemote(state.selected, state.remoteProxy);
    state.status = "Pushed " + result.branch + " to origin.";
  } catch (error) { state.status = error instanceof Error ? error.message : "Git push failed."; }
  finally { state.busy = false; await refresh(render); }
}


async function createBranch(render: () => void): Promise<void> {
  if (!state.selected) return;
  state.busy = true; render();
  try { await createLocalBranch(state.selected, state.branchName); state.status = "Created local branch " + state.branchName + "."; state.branchName = ""; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not create branch."; }
  finally { state.busy = false; await refresh(render); }
}
async function deleteBranch(render: () => void): Promise<void> {
  const select = document.querySelector<HTMLSelectElement>("#git-branch-select");
  const target = select?.value ?? "";
  if (!state.selected || !target || target === state.current) { state.status = "Select a different local branch before deleting it."; render(); return; }
  if (!window.confirm("Delete local branch '" + target + "'? This cannot be undone.")) return;
  state.busy = true; render();
  try { await deleteLocalBranch(state.selected, target); state.status = "Deleted local branch " + target + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not delete branch."; }
  finally { state.busy = false; await refresh(render); }
}
async function stashChanges(render: () => void): Promise<void> {
  if (!state.selected) return;
  state.busy = true; render();
  try { const entry = await createStash(state.selected); state.status = "Saved stash " + entry.id.slice(0, 14) + "."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not create stash."; }
  finally { state.busy = false; await refresh(render); }
}
async function applySavedStash(id: string, render: () => void): Promise<void> {
  if (!state.selected || !id) return;
  state.busy = true; render();
  try { await applyStash(state.selected, id); state.status = "Applied stash. It remains saved until you drop it."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not apply stash."; }
  finally { state.busy = false; await refresh(render); }
}
async function dropSavedStash(id: string, render: () => void): Promise<void> {
  if (!state.selected || !id) return;
  if (!window.confirm("Permanently delete this saved stash?")) return;
  state.busy = true; render();
  try { await dropStash(state.selected, id); state.status = "Deleted saved stash."; }
  catch (error) { state.status = error instanceof Error ? error.message : "Could not delete stash."; }
  finally { state.busy = false; await refresh(render); }
}
