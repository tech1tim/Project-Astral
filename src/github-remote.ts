// GitHub remote workspace. Credentials are held only in this module's memory.
type GitHubUser = { login: string; name?: string | null };
type RemoteItem = { number: number; title: string; html_url: string; state: string; user?: { login?: string } };

let accessToken = "";
let authenticatedUser: GitHubUser | null = null;
let statusMessage = "Connect with a fine-grained GitHub token to manage remote branches, pull requests and issues.";
let busy = false;
let repository = "";
let openPullRequests: RemoteItem[] = [];
let openIssues: RemoteItem[] = [];
let discussionComments: Array<{ id: number; body: string; user?: { login?: string }; created_at?: string }> = [];

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[char] ?? char));

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!accessToken) throw new Error("Connect your GitHub account first.");
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/vnd.github+json");
  headers.set("Authorization", "Bearer " + accessToken);
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch("https://api.github.com" + path, { ...init, headers });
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
    <div class="code-github-actions"><button type="button" class="small-action" data-action="github-repositories" ${busy || !authenticatedUser ? "disabled" : ""}>Discover repositories</button><button type="button" class="small-action" data-action="github-actions" ${busy || !authenticatedUser ? "disabled" : ""}>Refresh Actions</button></div>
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
      <div><strong>Open pull requests</strong><div id="github-pr-list" class="code-github-list">${renderItems(openPullRequests, "No open pull requests.")}</div></div>
      <div><strong>Open issues</strong><div id="github-issue-list" class="code-github-list">${renderItems(openIssues, "No open issues.")}</div></div>
    </div>
    <div class="code-github-form"><strong>Pull request discussion & review</strong><input id="github-discussion-number" type="number" min="1" step="1" placeholder="Pull request number"><button type="button" class="small-action" data-action="github-discussion-load">Load comments</button><div id="github-discussion-list" class="code-github-list">${renderDiscussionComments()}</div><textarea id="github-comment-body" rows="2" placeholder="Write a comment"></textarea><button type="button" class="small-action" data-action="github-comment-post">Post comment</button><textarea id="github-review-body" rows="2" placeholder="Review summary"></textarea><select id="github-review-event"><option value="COMMENT">Comment</option><option value="APPROVE">Approve</option><option value="REQUEST_CHANGES">Request changes</option></select><button type="button" class="small-action" data-action="github-review-post">Submit review</button></div>
    <small class="code-git-hint" id="github-remote-status" role="status">${escapeHtml(statusMessage)}</small>
  </section>`;
}

function renderDiscussionComments(): string {
  return discussionComments.length ? discussionComments.map((comment) => `<article class="code-github-item"><strong>${escapeHtml(comment.user?.login ?? "Unknown")} · ${escapeHtml(comment.created_at ?? "")}</strong><p>${escapeHtml(comment.body)}</p></article>`).join("") : `<small class="code-git-hint">Load a pull request to view its conversation.</small>`;
}

function renderItems(items: RemoteItem[], empty: string): string {
  return items.length ? items.slice(0, 20).map((item) =>
    `<a class="code-github-item" href="${escapeHtml(item.html_url)}" target="_blank" rel="noopener noreferrer"><span>#${item.number} · ${escapeHtml(item.title)}</span><small>${escapeHtml(item.user?.login ?? "")}</small></a>`,
  ).join("") : `<small class="code-git-hint">${escapeHtml(empty)}</small>`;
}

async function withBusy(render: () => void, action: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  try { await action(); }
  catch (error) { statusMessage = error instanceof Error ? error.message : "GitHub operation failed."; }
  finally { busy = false; render(); }
}

export function bindGitHubRemotePanelEvents(root: HTMLElement, render: () => void): void {
  root.querySelector<HTMLButtonElement>('[data-action="github-repositories"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const repos = await listAccessibleGitHubRepositories();
    statusMessage = "Accessible repositories (" + repos.length + "): " + repos.slice(0, 8).map((repo) => repo.full_name).join(", ");
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-actions"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const runs = await listRecentGitHubActionsRuns(repoPath());
    statusMessage = "Recent GitHub Actions: " + runs.slice(0, 8).map((run) => run.name + " — " + (run.conclusion || run.status)).join("; ");
  }));


  const getDiscussionNumber = () => Number(root.querySelector<HTMLInputElement>("#github-discussion-number")?.value);
  root.querySelector<HTMLButtonElement>('[data-action="github-discussion-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const number = getDiscussionNumber();
    discussionComments = await fetchPullRequestConversation(repoPath(), number);
    statusMessage = "Loaded " + discussionComments.length + " comments for PR #" + number + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-comment-post"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const body = root.querySelector<HTMLTextAreaElement>("#github-comment-body")?.value ?? "";
    await postPullRequestComment(repoPath(), getDiscussionNumber(), body);
    discussionComments = await fetchPullRequestConversation(repoPath(), getDiscussionNumber());
    statusMessage = "Comment posted to PR #" + getDiscussionNumber() + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-review-post"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const event = root.querySelector<HTMLSelectElement>("#github-review-event")?.value as "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
    const body = root.querySelector<HTMLTextAreaElement>("#github-review-body")?.value ?? "";
    await submitPullRequestReview(repoPath(), getDiscussionNumber(), event, body);
    statusMessage = "Review submitted for PR #" + getDiscussionNumber() + ".";
  }));
  root.querySelector<HTMLInputElement>("#github-repository")?.addEventListener("input", (event) => {
    repository = (event.currentTarget as HTMLInputElement).value;
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-connect"]')?.addEventListener("click", () => void withBusy(render, async () => {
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
    openPullRequests = [];
    openIssues = [];
    discussionComments = [];
    statusMessage = "Disconnected. The in-memory token has been cleared.";
    render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const [prs, issues] = await Promise.all([
      api<RemoteItem[]>(`/repos/${slug}/pulls?state=open&per_page=20`),
      api<RemoteItem[]>(`/repos/${slug}/issues?state=open&per_page=20`),
    ]);
    openPullRequests = prs;
    openIssues = issues.filter((item) => !("pull_request" in (item as object)));
    statusMessage = `Loaded ${openPullRequests.length} pull request(s) and ${openIssues.length} issue(s) from ${slug}.`;
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-branch"]')?.addEventListener("click", () => void withBusy(render, async () => {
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
  root.querySelector<HTMLButtonElement>('[data-action="github-pr"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const title = root.querySelector<HTMLInputElement>("#github-pr-title")?.value.trim() ?? "";
    const head = root.querySelector<HTMLInputElement>("#github-pr-head")?.value.trim() ?? "";
    const base = root.querySelector<HTMLInputElement>("#github-pr-base")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-pr-body")?.value ?? "";
    if (!title || !head || !base) throw new Error("PR title, head branch and base branch are required.");
    const pr = await api<RemoteItem>(`/repos/${slug}/pulls`, { method: "POST", body: JSON.stringify({ title, head, base, body }) });
    statusMessage = "Created pull request #" + pr.number + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-issue"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const title = root.querySelector<HTMLInputElement>("#github-issue-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-issue-body")?.value ?? "";
    if (!title) throw new Error("Issue title is required.");
    const issue = await api<RemoteItem>(`/repos/${slug}/issues`, { method: "POST", body: JSON.stringify({ title, body }) });
    statusMessage = "Created issue #" + issue.number + ".";
  }));
}


/** Credentials are exposed only to the Git transport adapter and remain in memory. */
export function getGitHubAuth(): { username: string; password: string } | undefined {
  return accessToken ? { username: accessToken, password: "" } : undefined;
}


/** List repositories visible to the connected account. Results are not persisted. */
export async function listAccessibleGitHubRepositories(): Promise<Array<{ full_name: string; private: boolean; default_branch: string; html_url: string }>> {
  return api<Array<{ full_name: string; private: boolean; default_branch: string; html_url: string }>>("/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member");
}

/** Read recent Actions runs for the selected repository. */
export async function listRecentGitHubActionsRuns(slug: string): Promise<Array<{ id: number; name: string; status: string; conclusion: string | null; html_url: string; head_branch: string; created_at: string }>> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug)) throw new Error("Enter a repository as owner/name.");
  const result = await api<{ workflow_runs: Array<{ id: number; name: string; status: string; conclusion: string | null; html_url: string; head_branch: string; created_at: string }> }>("/repos/" + slug + "/actions/runs?per_page=20");
  return result.workflow_runs ?? [];
}

/** Fetch top-level conversation comments for a pull request. */
export async function fetchPullRequestConversation(slug: string, number: number): Promise<Array<{ id: number; body: string; user?: { login?: string }; created_at?: string }>> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) || !Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid repository and pull request number.");
  return api<Array<{ id: number; body: string; user?: { login?: string }; created_at?: string }>>("/repos/" + slug + "/issues/" + number + "/comments?per_page=100");
}

/** Post a top-level conversation comment on a pull request. */
export async function postPullRequestComment(slug: string, number: number, body: string): Promise<void> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) || !Number.isSafeInteger(number) || number < 1 || !body.trim()) throw new Error("A valid repository, pull request number and comment are required.");
  await api("/repos/" + slug + "/issues/" + number + "/comments", { method: "POST", body: JSON.stringify({ body: body.trim() }) });
}

/** Submit a pull request review. GitHub enforces the token's repository permissions. */
export async function submitPullRequestReview(slug: string, number: number, event: "COMMENT" | "APPROVE" | "REQUEST_CHANGES", body = ""): Promise<void> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) || !Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid repository and pull request number.");
  if (event !== "APPROVE" && !body.trim()) throw new Error("A review body is required for comments and change requests.");
  await api("/repos/" + slug + "/pulls/" + number + "/reviews", { method: "POST", body: JSON.stringify({ event, body: body.trim() }) });
}
