// GitHub remote workspace. Credentials are held only in this module's memory.
type GitHubUser = { login: string; name?: string | null };
type RemoteItem = { number: number; title: string; html_url: string; state: string; user?: { login?: string } };

let accessToken = "";
let authenticatedUser: GitHubUser | null = null;
let statusMessage = "Connect with a fine-grained GitHub token to manage remote branches, pull requests and issues.";
let busy = false;
let repository = "";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[char] ?? char));

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!accessToken) throw new Error("Connect your GitHub account first.");
  const response = await fetch("https://api.github.com" + path, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + accessToken,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const payload = await response.json().catch(() => ({})) as { message?: string };
  if (!response.ok) {
    const detail = payload.message || response.statusText || "GitHub request failed.";
    throw new Error(response.status === 401 ? "GitHub rejected this token. Check it and try again." : detail);
  }
  return payload as T;
}

function repoPath(): string {
  const value = repository.trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)) throw new Error("Enter a repository as owner/name.");
  return value;
}

export function renderGitHubRemotePanel(): string {
  return `<section class="code-github-remote">
    <div class="code-git-heading"><div><strong>GitHub · Remote workspace</strong><small>Remote branches · pull requests · issues</small></div>
      <span class="code-github-account">${authenticatedUser ? "Connected as @" + escapeHtml(authenticatedUser.login) : "Not connected"}</span>
    </div>
    <div class="code-github-auth">
      <input id="github-token" type="password" autocomplete="off" spellcheck="false" placeholder="Fine-grained GitHub token" aria-label="GitHub access token" ${authenticatedUser ? "disabled" : ""}>
      <button type="button" class="small-action" data-action="github-connect" ${busy || authenticatedUser ? "disabled" : ""}>Connect</button>
      <button type="button" class="small-action" data-action="github-disconnect" ${busy || !authenticatedUser ? "disabled" : ""}>Disconnect</button>
    </div>
    <small class="code-git-hint">Token stays in memory only; it is never written to browser storage. Re-enter it after restarting Astral.</small>
    <div class="code-github-repo-row">
      <input id="github-repository" value="${escapeHtml(repository)}" placeholder="owner/repository" aria-label="GitHub repository">
      <button type="button" class="small-action" data-action="github-load" ${busy || !authenticatedUser ? "disabled" : ""}>Load remote data</button>
    </div>
    <div class="code-github-actions">
      <div class="code-github-form">
        <strong>Create remote branch</strong>
        <input id="github-branch-name" placeholder="feature/my-change" aria-label="New branch name">
        <button type="button" class="small-action" data-action="github-branch" ${busy || !authenticatedUser ? "disabled" : ""}>Create branch</button>
      </div>
      <div class="code-github-form">
        <strong>Open pull request</strong>
        <input id="github-pr-title" placeholder="Pull request title">
        <input id="github-pr-head" placeholder="Head branch">
        <input id="github-pr-base" placeholder="Base branch (e.g. main)">
        <textarea id="github-pr-body" rows="2" placeholder="Description (optional)"></textarea>
        <button type="button" class="small-action" data-action="github-pr" ${busy || !authenticatedUser ? "disabled" : ""}>Create pull request</button>
      </div>
      <div class="code-github-form">
        <strong>Create issue</strong>
        <input id="github-issue-title" placeholder="Issue title">
        <textarea id="github-issue-body" rows="2" placeholder="Describe the issue"></textarea>
        <button type="button" class="small-action" data-action="github-issue" ${busy || !authenticatedUser ? "disabled" : ""}>Create issue</button>
      </div>
    </div>
    <div class="code-github-results">
      <div><strong>Open pull requests</strong><div id="github-pr-list" class="code-github-list">Connect and load a repository to view pull requests.</div></div>
      <div><strong>Open issues</strong><div id="github-issue-list" class="code-github-list">Issues will appear here.</div></div>
    </div>
    <small class="code-git-hint" id="github-remote-status" role="status">${escapeHtml(statusMessage)}</small>
  </section>`;
}

function setStatus(message: string, root: HTMLElement, render: () => void): void {
  statusMessage = message;
  const node = root.querySelector<HTMLElement>("#github-remote-status");
  if (node) node.textContent = message;
  else render();
}

function showItems(root: HTMLElement, selector: string, items: RemoteItem[], empty: string): void {
  const target = root.querySelector<HTMLElement>(selector);
  if (!target) return;
  target.innerHTML = items.length ? items.slice(0, 20).map((item) =>
    `<a class="code-github-item" href="${escapeHtml(item.html_url)}" target="_blank" rel="noopener noreferrer"><span>#${item.number} · ${escapeHtml(item.title)}</span><small>${escapeHtml(item.user?.login ?? "")}</small></a>`,
  ).join("") : `<small class="code-git-hint">${escapeHtml(empty)}</small>`;
}

async function withBusy(root: HTMLElement, render: () => void, action: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  render();
  try { await action(); }
  catch (error) { statusMessage = error instanceof Error ? error.message : "GitHub operation failed."; }
  finally { busy = false; render(); }
}

export function bindGitHubRemotePanelEvents(root: HTMLElement, render: () => void): void {
  root.querySelector<HTMLInputElement>("#github-repository")?.addEventListener("input", (event) => {
    repository = (event.currentTarget as HTMLInputElement).value;
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-connect"]')?.addEventListener("click", () => void withBusy(root, render, async () => {
    const token = root.querySelector<HTMLInputElement>("#github-token")?.value.trim() ?? "";
    if (!token) throw new Error("Paste a fine-grained GitHub token.");
    accessToken = token;
    try {
      authenticatedUser = await api<GitHubUser>("/user");
      statusMessage = "Connected to GitHub as @" + authenticatedUser.login + ".";
    } catch (error) {
      accessToken = "";
      authenticatedUser = null;
      throw error;
    }
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-disconnect"]')?.addEventListener("click", () => {
    accessToken = "";
    authenticatedUser = null;
    statusMessage = "Disconnected. The in-memory token has been cleared.";
    render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-load"]')?.addEventListener("click", () => void withBusy(root, render, async () => {
    const slug = repoPath();
    const [prs, issues] = await Promise.all([
      api<RemoteItem[]>(`/repos/${slug}/pulls?state=open&per_page=20`),
      api<RemoteItem[]>(`/repos/${slug}/issues?state=open&per_page=20`),
    ]);
    showItems(root, "#github-pr-list", prs, "No open pull requests.");
    showItems(root, "#github-issue-list", issues.filter((item) => !("pull_request" in (item as object))), "No open issues.");
    statusMessage = `Loaded ${prs.length} pull request(s) and ${issues.filter((item) => !("pull_request" in (item as object))).length} issue(s) from ${slug}.`;
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-branch"]')?.addEventListener("click", () => void withBusy(root, render, async () => {
    const slug = repoPath();
    const branchName = root.querySelector<HTMLInputElement>("#github-branch-name")?.value.trim() ?? "";
    if (!/^[A-Za-z0-9._/-]+$/.test(branchName) || branchName.startsWith("/") || branchName.endsWith("/") || branchName.includes("..")) {
      throw new Error("Enter a valid branch name (letters, numbers, dot, underscore, slash or hyphen).");
    }
    const repoInfo = await api<{ default_branch: string }>(`/repos/${slug}`);
    const ref = await api<{ object: { sha: string } }>(`/repos/${slug}/git/ref/heads/${encodeURIComponent(repoInfo.default_branch).replace(/%2F/g, "/")}`);
    await api(`/repos/${slug}/git/refs`, { method: "POST", body: JSON.stringify({ ref: "refs/heads/" + branchName, sha: ref.object.sha }) });
    statusMessage = "Created remote branch " + branchName + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-pr"]')?.addEventListener("click", () => void withBusy(root, render, async () => {
    const slug = repoPath();
    const title = root.querySelector<HTMLInputElement>("#github-pr-title")?.value.trim() ?? "";
    const head = root.querySelector<HTMLInputElement>("#github-pr-head")?.value.trim() ?? "";
    const base = root.querySelector<HTMLInputElement>("#github-pr-base")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-pr-body")?.value ?? "";
    if (!title || !head || !base) throw new Error("PR title, head branch and base branch are required.");
    const pr = await api<RemoteItem>(`/repos/${slug}/pulls`, { method: "POST", body: JSON.stringify({ title, head, base, body }) });
    statusMessage = "Created pull request #" + pr.number + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-issue"]')?.addEventListener("click", () => void withBusy(root, render, async () => {
    const slug = repoPath();
    const title = root.querySelector<HTMLInputElement>("#github-issue-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-issue-body")?.value ?? "";
    if (!title) throw new Error("Issue title is required.");
    const issue = await api<RemoteItem>(`/repos/${slug}/issues`, { method: "POST", body: JSON.stringify({ title, body }) });
    statusMessage = "Created issue #" + issue.number + ".";
  }));
}
