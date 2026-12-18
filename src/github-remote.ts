import { analyzeCiLog, findCiRegressionRunIds } from "./ci-analysis";
// GitHub remote workspace. Credentials are held only in this module's memory.
type GitHubUser = { login: string; name?: string | null };
type RemoteItem = { number: number; title: string; html_url: string; state: string; user?: { login?: string } };
type RemoteIssue = RemoteItem & { body?: string | null; labels?: Array<{ name: string }>; assignees?: Array<{ login: string }>; milestone?: { number: number; title: string } | null };
type RepoLabel = { name: string; color?: string; description?: string | null };
type RepoMilestone = { number: number; title: string; state: string; description?: string | null; due_on?: string | null; open_issues?: number; closed_issues?: number };
type ProjectFieldOption = { id: string; name: string };
type ProjectIteration = { id: string; title: string; startDate: string; duration: number };
type ProjectSingleSelectField = { id: string; name: string; options: ProjectFieldOption[] };
type ProjectDependency = { id: string; number: number; title: string; url: string; repository?: { nameWithOwner?: string } };
type ProjectTaskTemplate = { id: string; name: string; title: string; body: string; priority: string; dueDate: string };
type ProjectActivityEntry = { id: string; at: string; itemId: string; title: string; action: string; details: string };
type ProjectTeamSettings = { members: string[]; defaultCapacity: number; capacities: Record<string, number> };
type ProjectWorkflowRule = { id: string; name: string; enabled: boolean; condition: "overdue" | "due-soon" | "priority-is"; days: number; matchPriority: string; priorityOptionId: string; statusOptionId: string; assigneeLogin: string };
type ProjectRecurringTask = { id: string; title: string; body: string; cadence: "daily" | "weekly" | "monthly"; nextDate: string; priorityOptionId: string };
let projectTaskTemplates: ProjectTaskTemplate[] = [];
let projectActivity: ProjectActivityEntry[] = [];
let projectTeamSettings: ProjectTeamSettings = { members: [], defaultCapacity: 5, capacities: {} };
let projectActivityFilter = "";
let projectWorkflowRules: ProjectWorkflowRule[] = [];
let projectRecurringTasks: ProjectRecurringTask[] = [];
let projectArchiveFilter: "active" | "archived" = "active";
type ProjectCard = { id: string; isArchived?: boolean; content?: { __typename?: string; id?: string; number?: number; title?: string; body?: string; state?: string; url?: string; repository?: { nameWithOwner?: string }; blockedBy?: { nodes?: ProjectDependency[] }; assignees?: { nodes?: Array<{ login: string }> } } | null; fieldValues?: { nodes?: Array<{ name?: string; date?: string; text?: string; number?: number; title?: string; startDate?: string; duration?: number; users?: { nodes?: Array<{ login: string }> }; field?: { name?: string } }> } };
type GitHubProject = { id: string; number: number; title: string; shortDescription?: string | null; url: string; closed: boolean; fields: { nodes: Array<ProjectSingleSelectField & { dataType?: string; configuration?: { iterations?: ProjectIteration[] } }> }; items: { nodes: ProjectCard[] } };
let githubProjects: GitHubProject[] = [];
let selectedProjectId = "";
let projectOwner = "";
let projectOwnerType: "user" | "organization" = "user";
let projectView: "board" | "table" | "roadmap" = "board";
let projectFilter = "";
let projectPriorityFilter = "all";
let projectSprintFilter = "all";
let selectedProjectItems = new Set<string>();

let accessToken = "";
let authenticatedUser: GitHubUser | null = null;
let statusMessage = "Connect with a fine-grained GitHub token to manage remote branches, pull requests and issues.";
let busy = false;
let repository = "";
let openPullRequests: RemoteItem[] = [];
let openIssues: RemoteIssue[] = [];
let issueLabels: RepoLabel[] = [];
let issueMilestones: RepoMilestone[] = [];
let issueFilterState: "open" | "closed" | "all" = "open";
let issueFilterText = "";
let discussionComments: Array<{ id: number; body: string; user?: { login?: string }; created_at?: string }> = [];
type GitHubNotification = { id: string; unread: boolean; reason: string; updated_at: string; subject: { title: string; type: string; url?: string }; repository: { full_name: string; html_url: string } };
type GitHubReviewThread = { id: string; isResolved: boolean; path: string; line?: number | null; comments: { nodes: Array<{ databaseId: number; body: string; author?: { login?: string }; createdAt: string }> } };
let notifications: GitHubNotification[] = [];
let reviewThreads: GitHubReviewThread[] = [];
let unreadNotificationsOnly = true;
type GitHubRelease = { id: number; tag_name: string; name: string | null; draft: boolean; prerelease: boolean; published_at: string | null; html_url: string; body?: string | null };
let githubReleases: GitHubRelease[] = [];
let generatedReleaseNotes = "";
let suggestedReleaseTag = "";
let releaseCompareSummary = "";
let releaseBaseTag = "";
type GitHubActionsWorkflow = { id: number; name: string; path: string; state: string; html_url: string; updated_at?: string };
type GitHubActionsRun = { id: number; name: string; status: string; conclusion: string | null; html_url: string; head_branch: string; head_sha: string; event: string; created_at: string; updated_at: string; run_number: number; run_attempt: number; workflow_id: number };
type GitHubActionsJob = { id: number; name: string; status: string; conclusion: string | null; html_url: string; started_at?: string | null; completed_at?: string | null; steps?: Array<{ name: string; status: string; conclusion: string | null; number: number }> };
let githubActionsWorkflows: GitHubActionsWorkflow[] = [];
let githubActionsRuns: GitHubActionsRun[] = [];
let githubActionsJobs: GitHubActionsJob[] = [];
let githubActionsSelectedRun = 0;
let githubActionsSelectedWorkflow = "all";
let githubActionsStatusFilter = "all";
let githubActionsLogJob = 0;
let githubActionsLogText = "";
type GitHubActionsArtifact = { id: number; name: string; size_in_bytes: number; expired: boolean; expires_at: string | null; archive_download_url: string; workflow_run?: { id: number } };
type GitHubDeployment = { id: number; ref: string; sha: string; environment: string; description: string | null; created_at: string; updated_at: string; statuses_url: string; creator?: { login?: string } };
type GitHubDeploymentStatus = { state: string; description: string | null; environment_url: string | null; log_url: string | null; created_at: string };
let githubActionsArtifacts: GitHubActionsArtifact[] = [];
let githubDeployments: Array<{ deployment: GitHubDeployment; latestStatus: GitHubDeploymentStatus | null }> = [];
let projectCalendarMode: "day" | "month" | "week" | "list" = "month";
type GitHubDependabotAlert = { number: number; state: string; html_url: string; created_at: string; dependency?: { package?: { name?: string }; manifest_path?: string }; security_advisory?: { summary?: string; severity?: string; cve_id?: string | null }; security_vulnerability?: { vulnerable_version_range?: string; first_patched_version?: { identifier?: string } | null }; dismissed_reason?: string | null };
type GitHubCodeScanningAlert = { number: number; state: string; html_url: string; created_at: string; rule?: { description?: string; severity?: string; id?: string }; tool?: { name?: string }; most_recent_instance?: { location?: { path?: string; start_line?: number } }; dismissed_reason?: string | null };
type GitHubSecretScanningAlert = { number: number; state: string; html_url: string; created_at: string; secret_type?: string; secret_type_display_name?: string; resolution?: string | null; locations_url?: string };
type GitHubSecurityFeatures = { [key: string]: { status?: string } | undefined };
let githubDependabotAlerts: GitHubDependabotAlert[] = [];
let githubCodeScanningAlerts: GitHubCodeScanningAlert[] = [];
let githubSecretScanningAlerts: GitHubSecretScanningAlert[] = [];
let githubSecurityFeatures: GitHubSecurityFeatures = {};
let githubSecurityErrors: Record<string, string> = {};
let githubSecuritySeverityFilter = "all";
let githubSecurityStateFilter = "open";
let projectCalendarOffset = 0;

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

async function githubGraphQL<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!accessToken) throw new Error("Connect your GitHub account first.");
  const response = await fetch("https://api.github.com/graphql", { method: "POST", headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const payload = await response.json().catch(() => ({})) as { data?: T; errors?: Array<{ message?: string }> };
  if (!response.ok || payload.errors?.length) throw new Error(payload.errors?.[0]?.message || "GitHub Projects request failed. Check the token Projects permission.");
  if (!payload.data) throw new Error("GitHub returned no Projects data.");
  return payload.data;
}

async function loadGitHubProjects(): Promise<void> {
  if (!authenticatedUser) throw new Error("Connect GitHub before loading Projects.");
  const owner = projectOwner.trim() || authenticatedUser.login;
  if (!/^[A-Za-z0-9-]{1,39}$/.test(owner)) throw new Error("Enter a valid GitHub user or organization login.");
  const query = projectOwnerType === "organization"
    ? `query($login:String!){organization(login:$login){projectsV2(first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{id number title shortDescription url closed fields(first:50){nodes{... on ProjectV2SingleSelectField{id name options{id name}} ... on ProjectV2IterationField{id name configuration{iterations{id title startDate duration}}} ... on ProjectV2Field{id name dataType}}} items(first:100,archivedStates:[NOT_ARCHIVED,ARCHIVED]){nodes{id isArchived content{... on Issue{__typename id number title body state url repository{nameWithOwner} assignees(first:10){nodes{login}} blockedBy(first:20){nodes{id number title url repository{nameWithOwner}}}} ... on PullRequest{__typename id number title body state url repository{nameWithOwner} assignees(first:10){nodes{login}}} ... on DraftIssue{__typename title body}} fieldValues(first:50){nodes{... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}} ... on ProjectV2ItemFieldIterationValue{title startDate duration field{... on ProjectV2IterationField{name}}} ... on ProjectV2ItemFieldDateValue{date field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldTextValue{text field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldNumberValue{number field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldUserValue{users(first:10){nodes{login}} field{... on ProjectV2FieldCommon{name}}}}}}}}}}}`
    : `query($login:String!){user(login:$login){projectsV2(first:50,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{id number title shortDescription url closed fields(first:50){nodes{... on ProjectV2SingleSelectField{id name options{id name}} ... on ProjectV2IterationField{id name configuration{iterations{id title startDate duration}}} ... on ProjectV2Field{id name dataType}}} items(first:100,archivedStates:[NOT_ARCHIVED,ARCHIVED]){nodes{id isArchived content{... on Issue{__typename id number title body state url repository{nameWithOwner} blockedBy(first:20){nodes{id number title url repository{nameWithOwner}}}} ... on PullRequest{__typename id number title body state url repository{nameWithOwner}} ... on DraftIssue{__typename title body}} fieldValues(first:50){nodes{... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}} ... on ProjectV2ItemFieldIterationValue{title startDate duration field{... on ProjectV2IterationField{name}}} ... on ProjectV2ItemFieldDateValue{date field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldTextValue{text field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldNumberValue{number field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldUserValue{users(first:10){nodes{login}} field{... on ProjectV2FieldCommon{name}}}}}}}}}}}`;
  const data = await githubGraphQL<{ user?: { projectsV2?: { nodes?: GitHubProject[] } | null } | null; organization?: { projectsV2?: { nodes?: GitHubProject[] } | null } | null }>(query, { login: owner });
  githubProjects = projectOwnerType === "organization" ? data.organization?.projectsV2?.nodes ?? [] : data.user?.projectsV2?.nodes ?? [];
  if (!githubProjects.some((project) => project.id === selectedProjectId)) selectedProjectId = githubProjects[0]?.id ?? "";
}
function projectFieldValue(card: ProjectCard, fieldName: string): string {
  const value = card.fieldValues?.nodes?.find((item) => item.field?.name?.toLowerCase() === fieldName.toLowerCase());
  return String(value?.name ?? value?.title ?? value?.date ?? value?.text ?? value?.number ?? value?.users?.nodes?.map((user) => user.login).join(", ") ?? "");
}

function projectTaskTemplateStorageKey(): string {
  return "astral:github-project-task-templates:" + (authenticatedUser?.login ?? "anonymous") + ":" + selectedProjectId;
}
function persistProjectTaskTemplates(): boolean {
  if (typeof localStorage === "undefined" || !selectedProjectId) return false;
  try { localStorage.setItem(projectTaskTemplateStorageKey(), JSON.stringify(projectTaskTemplates)); return true; } catch { return false; }
}
function loadProjectTaskTemplates(): void {
  if (typeof localStorage === "undefined" || !selectedProjectId) { projectTaskTemplates = []; return; }
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(projectTaskTemplateStorageKey()) ?? "[]");
    projectTaskTemplates = Array.isArray(parsed) ? parsed.filter((item): item is ProjectTaskTemplate => !!item && typeof item.id === "string" && typeof item.name === "string" && typeof item.title === "string" && typeof item.body === "string" && typeof item.priority === "string" && typeof item.dueDate === "string") : [];
  } catch { projectTaskTemplates = []; }
}
function projectTeamStorageKey(): string {
  return "astral:github-project-team:" + (authenticatedUser?.login ?? "anonymous") + ":" + selectedProjectId;
}
function loadProjectTeamSettings(): void {
  const fallback: ProjectTeamSettings = { members: [], defaultCapacity: 5, capacities: {} };
  if (typeof localStorage === "undefined" || !selectedProjectId) { projectTeamSettings = fallback; return; }
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(projectTeamStorageKey()) ?? "null");
    if (!raw || typeof raw !== "object") { projectTeamSettings = fallback; return; }
    const value = raw as Partial<ProjectTeamSettings>;
    const members = Array.isArray(value.members) ? [...new Set(value.members.filter((name): name is string => typeof name === "string" && /^[A-Za-z0-9-]{1,39}$/.test(name.trim())).map((name) => name.trim()))].slice(0, 50) : [];
    const capacities: Record<string, number> = {};
    if (value.capacities && typeof value.capacities === "object") for (const [login, capacity] of Object.entries(value.capacities)) if (/^[A-Za-z0-9-]{1,39}$/.test(login) && typeof capacity === "number" && Number.isFinite(capacity)) capacities[login.toLowerCase()] = Math.max(1, Math.min(500, Math.round(capacity)));
    const defaultCapacity = typeof value.defaultCapacity === "number" && Number.isFinite(value.defaultCapacity) ? Math.max(1, Math.min(500, Math.round(value.defaultCapacity))) : 5;
    projectTeamSettings = { members, defaultCapacity, capacities };
  } catch { projectTeamSettings = fallback; }
}
function persistProjectTeamSettings(): boolean {
  try { if (!selectedProjectId || typeof localStorage === "undefined") return false; localStorage.setItem(projectTeamStorageKey(), JSON.stringify(projectTeamSettings)); return true; } catch { return false; }
}
function projectActivityStorageKey(): string {
  return "astral:github-project-activity:" + (authenticatedUser?.login ?? "anonymous") + ":" + selectedProjectId;
}
function loadProjectActivity(): void {
  if (typeof localStorage === "undefined" || !selectedProjectId) { projectActivity = []; return; }
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(projectActivityStorageKey()) ?? "[]");
    projectActivity = Array.isArray(raw) ? raw.filter((entry): entry is ProjectActivityEntry => !!entry && typeof entry.id === "string" && typeof entry.at === "string" && typeof entry.itemId === "string" && typeof entry.title === "string" && typeof entry.action === "string" && typeof entry.details === "string").slice(0, 200) : [];
  } catch { projectActivity = []; }
}
function recordProjectActivity(itemId: string, title: string, action: string, details: string): void {
  if (!selectedProjectId) return;
  const entry: ProjectActivityEntry = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), at: new Date().toISOString(), itemId, title, action, details };
  projectActivity = [entry, ...projectActivity].slice(0, 200);
  try { if (typeof localStorage !== "undefined") localStorage.setItem(projectActivityStorageKey(), JSON.stringify(projectActivity)); } catch { /* Activity is best-effort local history. */ }
}
function projectWorkflowStorageKey(): string { return "astral:github-project-workflow-rules:" + (authenticatedUser?.login ?? "anonymous") + ":" + selectedProjectId; }
function projectRecurringStorageKey(): string { return "astral:github-project-recurring:" + (authenticatedUser?.login ?? "anonymous") + ":" + selectedProjectId; }
function loadProjectWorkflowData(): void {
  if (typeof localStorage === "undefined" || !selectedProjectId) { projectWorkflowRules = []; projectRecurringTasks = []; return; }
  try { const raw: unknown = JSON.parse(localStorage.getItem(projectWorkflowStorageKey()) ?? "[]"); projectWorkflowRules = Array.isArray(raw) ? raw.filter((rule): rule is ProjectWorkflowRule => !!rule && typeof rule.id === "string" && typeof rule.name === "string" && typeof rule.enabled === "boolean" && ["overdue", "due-soon", "priority-is"].includes(rule.condition) && typeof rule.days === "number" && typeof rule.matchPriority === "string" && typeof rule.priorityOptionId === "string" && typeof rule.statusOptionId === "string" && typeof rule.assigneeLogin === "string").slice(0, 50) : []; } catch { projectWorkflowRules = []; }
  try { const raw: unknown = JSON.parse(localStorage.getItem(projectRecurringStorageKey()) ?? "[]"); projectRecurringTasks = Array.isArray(raw) ? raw.filter((task): task is ProjectRecurringTask => !!task && typeof task.id === "string" && typeof task.title === "string" && typeof task.body === "string" && ["daily", "weekly", "monthly"].includes(task.cadence) && typeof task.nextDate === "string" && typeof task.priorityOptionId === "string").slice(0, 50) : []; } catch { projectRecurringTasks = []; }
}
function persistProjectWorkflowRules(): boolean { try { if (!selectedProjectId || typeof localStorage === "undefined") return false; localStorage.setItem(projectWorkflowStorageKey(), JSON.stringify(projectWorkflowRules)); return true; } catch { return false; } }
function persistProjectRecurringTasks(): boolean { try { if (!selectedProjectId || typeof localStorage === "undefined") return false; localStorage.setItem(projectRecurringStorageKey(), JSON.stringify(projectRecurringTasks)); return true; } catch { return false; } }
function advanceRecurringDate(value: string, cadence: ProjectRecurringTask["cadence"]): string {
  const date = new Date(value + "T12:00:00Z");
  if (cadence === "daily") date.setUTCDate(date.getUTCDate() + 1);
  else if (cadence === "weekly") date.setUTCDate(date.getUTCDate() + 7);
  else { const day = date.getUTCDate(); date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + 1); const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate(); date.setUTCDate(Math.min(day, last)); }
  return date.toISOString().slice(0, 10);
}
function renderProjectWorkflowRules(): string {
  return projectWorkflowRules.length ? projectWorkflowRules.map((rule) => `<article class="code-github-rule-row"><div><strong>${escapeHtml(rule.name)}</strong><small>${escapeHtml(rule.condition === "overdue" ? "Due date has passed" : rule.condition === "due-soon" ? "Due within " + rule.days + " day(s)" : "Priority is " + rule.matchPriority)}</small></div><span>${rule.enabled ? "Enabled" : "Paused"}</span><button type="button" class="small-action" data-rule-toggle="${escapeHtml(rule.id)}">${rule.enabled ? "Pause" : "Enable"}</button><button type="button" class="small-action" data-rule-delete="${escapeHtml(rule.id)}">Delete</button></article>`).join("") : `<small class="code-git-hint">No workflow rules saved for this project.</small>`;
}
function renderUpcomingProjectReminders(): string {
  const project = githubProjects.find((entry) => entry.id === selectedProjectId);
  const dueField = project?.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
  if (!project || !dueField) return `<small class="code-git-hint">Add a Due date, Target date, or Deadline field to see upcoming reminders.</small>`;
  const today = new Date(); today.setUTCHours(0,0,0,0); const limit = new Date(today); limit.setUTCDate(limit.getUTCDate() + 7);
  const upcoming = project.items.nodes.filter((item) => !item.isArchived && item.content?.title && (item.content.state ?? "OPEN") !== "CLOSED").map((item) => ({ item, due: projectFieldValue(item, dueField.name).slice(0,10) })).filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.due) && entry.due >= today.toISOString().slice(0,10) && entry.due <= limit.toISOString().slice(0,10)).sort((a,b) => a.due.localeCompare(b.due)).slice(0,10);
  return upcoming.length ? upcoming.map((entry) => `<div class="code-github-reminder"><span>${escapeHtml(entry.item.content?.title ?? "Task")}</span><time>${escapeHtml(entry.due)}</time></div>`).join("") : `<small class="code-git-hint">No open tasks due in the next seven days.</small>`;
}
function renderProjectIntelligence(): string {
  const project = githubProjects.find((entry) => entry.id === selectedProjectId);
  if (!project) return "";
  const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
  const active = project.items.nodes.filter((item) => !item.isArchived && item.content?.title && (item.content.state ?? "OPEN") !== "CLOSED");
  const today = new Date(); today.setUTCHours(0,0,0,0);
  const dateFor = (item: ProjectCard): string => dueField ? projectFieldValue(item, dueField.name).slice(0,10) : "";
  const assigneesFor = (item: ProjectCard): string[] => [...new Set([...(item.content?.assignees?.nodes ?? []).map((person) => person.login), ...project.fields.nodes.filter((field) => /assignee/i.test(field.name)).flatMap((field) => projectFieldValue(item, field.name).split(",").map((name) => name.trim()).filter(Boolean))])];
  const workload = new Map<string, number>();
  for (const item of active) for (const person of assigneesFor(item)) workload.set(person.toLowerCase(), (workload.get(person.toLowerCase()) ?? 0) + 1);
  const roster = [...new Set([...projectTeamSettings.members, ...workload.keys()])];
  const capacityFor = (login: string): number => projectTeamSettings.capacities[login.toLowerCase()] ?? projectTeamSettings.defaultCapacity;
  const workloadRows = roster.map((login) => ({ login, count: workload.get(login.toLowerCase()) ?? 0, capacity: capacityFor(login) })).sort((a,b) => b.count/a.capacity-a.count/b.capacity || b.count-a.count || a.login.localeCompare(b.login));
  const overloaded = workloadRows.filter((row) => row.count > row.capacity);
  const dueGroups = new Map<string, ProjectCard[]>();
  for (const item of active) { const due = dateFor(item); if (/^\d{4}-\d{2}-\d{2}$/.test(due)) dueGroups.set(due, [...(dueGroups.get(due) ?? []), item]); }
  const conflicts = [...dueGroups.entries()].filter(([,items]) => items.length > 1).sort((a,b) => a[0].localeCompare(b[0]));
  const blocked = active.filter((item) => (item.content?.blockedBy?.nodes?.length ?? 0) > 0);
  const riskRows = active.map((item) => {
    const due = dateFor(item); const days = /^\d{4}-\d{2}-\d{2}$/.test(due) ? Math.round((Date.parse(due + "T00:00:00Z") - today.getTime()) / 86400000) : null;
    const priority = projectFieldValue(item, "Priority").toLowerCase(); const blockers = item.content?.blockedBy?.nodes?.length ?? 0;
    const overdue = days !== null && days < 0; const urgent = days !== null && days >= 0 && days <= 3;
    const score = Math.min(100, (overdue ? 40 : 0) + (urgent ? 25 : 0) + Math.min(30, blockers * 15) + (/critical|urgent/.test(priority) ? 20 : /high/.test(priority) ? 15 : 0));
    const recommendation = overdue || blockers >= 2 ? "Critical" : blockers > 0 || urgent ? "High" : "";
    return { item, due, days, blockers, score, level: score >= 60 ? "Critical" : score >= 40 ? "High" : score >= 20 ? "Moderate" : "Low", recommendation };
  }).sort((a,b) => b.score-a.score || (a.days ?? 9999)-(b.days ?? 9999)).slice(0,8);
  const riskHtml = riskRows.length ? riskRows.map((entry) => `<div class="code-github-risk-row"><span class="code-github-risk-score risk-${entry.level.toLowerCase()}">${entry.score}</span><div><strong>${escapeHtml(entry.item.content?.title ?? "Task")}</strong><small>${escapeHtml(entry.level)} risk · ${entry.due ? "Due " + escapeHtml(entry.due) : "No due date"} · ${entry.blockers} blocker(s)${entry.recommendation ? " · Consider " + entry.recommendation + " priority" : ""}</small></div></div>`).join("") : `<small class="code-git-hint">No active tasks to assess.</small>`;
  const workloadHtml = workloadRows.length ? workloadRows.slice(0,16).map((row) => `<div class="code-github-workload-row"><span>@${escapeHtml(row.login)}</span><div class="code-github-workload-track"><i style="width:${Math.min(100,Math.round(row.count / Math.max(1,row.capacity) * 100))}%"></i></div><strong>${row.count}/${row.capacity}</strong></div>`).join("") : `<small class="code-git-hint">Add team members below to configure capacity.</small>`;
  const conflictHtml = conflicts.length ? conflicts.slice(0,8).map(([date,items]) => `<div class="code-github-conflict"><strong>${escapeHtml(date)} · ${items.length} tasks</strong><ul>${items.slice(0,5).map((item) => `<li>${escapeHtml(item.content?.title ?? "Task")}</li>`).join("")}${items.length > 5 ? `<li>and ${items.length - 5} more</li>` : ""}</ul></div>`).join("") : `<small class="code-git-hint">No duplicate due dates detected.</small>`;
  const teamRows = workloadRows.map((row) => `<label class="code-github-capacity-row"><span>@${escapeHtml(row.login)}</span><input type="number" min="1" max="500" value="${row.capacity}" data-team-capacity="${escapeHtml(row.login)}" aria-label="Capacity for ${escapeHtml(row.login)}"><small>${row.count > row.capacity ? "Over capacity" : row.count === row.capacity ? "At capacity" : row.count >= row.capacity * .8 ? "Near capacity" : "Available"}</small></label>`).join("");
  const recommendations = active.filter((item) => !assigneesFor(item).length && (item.content?.__typename === "Issue" || item.content?.__typename === "PullRequest")).map((item) => { const candidates = workloadRows.filter((row) => row.count < row.capacity).sort((a,b) => a.count/a.capacity-b.count/b.capacity || a.count-b.count); return { item, candidate: candidates[0] }; }).filter((entry) => entry.candidate).slice(0,8);
  const recommendationHtml = recommendations.length ? recommendations.map(({item,candidate}) => `<div class="code-github-recommendation"><div><strong>${escapeHtml(item.content?.title ?? "Task")}</strong><small>Suggested: @${escapeHtml(candidate!.login)} · ${candidate!.count}/${candidate!.capacity} tasks</small></div><button type="button" class="small-action" data-action="github-team-assign" data-item-id="${escapeHtml(item.id)}" data-login="${escapeHtml(candidate!.login)}">Assign</button></div>`).join("") : `<small class="code-git-hint">No unassigned repository Issues/PRs with available capacity. Draft Issues cannot be assigned through this action.</small>`;
  const now = Date.now(); const weekCount = projectActivity.filter((entry) => now - Date.parse(entry.at) <= 7*86400000 && Date.parse(entry.at) <= now).length; const monthCount = projectActivity.filter((entry) => now - Date.parse(entry.at) <= 30*86400000 && Date.parse(entry.at) <= now).length;
  return `<section class="code-github-intelligence"><div class="code-github-intelligence-heading"><div><strong>Project intelligence</strong><small>Team capacity, workload balance, recommendations and deadlines</small></div><button type="button" class="small-action" data-action="github-project-intelligence-export">Export report</button></div><div class="code-github-intelligence-stats"><article><strong>${active.length}</strong><small>Active tasks</small></article><article><strong>${blocked.length}</strong><small>Blocked tasks</small></article><article><strong>${conflicts.length}</strong><small>Deadline conflicts</small></article><article><strong>${overloaded.length}</strong><small>Overloaded members</small></article></div>
  <section class="code-github-team-settings"><strong>Team roster & capacity</strong><div class="code-github-team-form"><input id="github-team-members" value="${escapeHtml(projectTeamSettings.members.join(", "))}" placeholder="GitHub usernames, comma-separated" aria-label="Team GitHub usernames"><label>Default task capacity <input id="github-team-default-capacity" type="number" min="1" max="500" value="${projectTeamSettings.defaultCapacity}"></label><button type="button" class="small-action" data-action="github-team-save">Save team</button></div><div class="code-github-capacity-list">${teamRows}</div><small class="code-git-hint">Capacity is a local planning target per person, not a GitHub-enforced limit. Existing assignees are included automatically.</small></section>
  <div class="code-github-intelligence-grid"><section><strong>Workload & capacity</strong>${workloadHtml}</section><section><strong>Smart assignment suggestions</strong>${recommendationHtml}</section><section><strong>Deadline conflicts</strong>${conflictHtml}</section><section><strong>Risk assessment · top 8</strong>${riskHtml}</section></div>
  <section class="code-github-team-history"><strong>Local activity summary</strong><div><article><b>${weekCount}</b><small>Recorded actions · 7 days</small></article><article><b>${monthCount}</b><small>Recorded actions · 30 days</small></article></div><small class="code-git-hint">Counts only actions recorded by Astral in this browser; this is not a complete GitHub audit log or a measure of individual performance.</small></section>
  <small class="code-git-hint">Assignment suggestions use the lowest workload-to-capacity ratio among configured/observed team members. Only loaded active items are considered (up to 100). Risk recommendations are heuristic, not predictions; review before changing priority.</small></section>`;
}
function renderProjectControlCenter(): string {
  if (!githubProjects.length) return "";
  const portfolio = githubProjects.map((project) => {
    const active = project.items.nodes.filter((item) => !item.isArchived && item.content?.title && (item.content.state ?? "OPEN") !== "CLOSED");
    const blocked = active.filter((item) => (item.content?.blockedBy?.nodes?.length ?? 0) > 0).length;
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    const overdue = dueField ? active.filter((item) => { const due = projectFieldValue(item, dueField.name).slice(0,10); return !!dateOnly(due) && due < new Date().toISOString().slice(0,10); }).length : 0;
    return { project, active: active.length, blocked, overdue };
  });
  const portfolioHtml = portfolio.map(({project,active,blocked,overdue}) => `<button type="button" class="code-github-portfolio-card ${project.id === selectedProjectId ? "is-selected" : ""}" data-action="github-portfolio-select" data-project-id="${escapeHtml(project.id)}"><strong>${escapeHtml(project.title)}</strong><small>#${project.number} · ${active} active · ${blocked} blocked · ${overdue} overdue</small></button>`).join("");
  const project = githubProjects.find((entry) => entry.id === selectedProjectId);
  if (!project) return `<section class="code-github-control-center"><strong>Portfolio overview</strong><div class="code-github-portfolio-grid">${portfolioHtml}</div></section>`;
  const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
  const active = project.items.nodes.filter((item) => !item.isArchived && item.content?.title && (item.content.state ?? "OPEN") !== "CLOSED");
  const dueRows = active.map((item) => ({ item, due: dueField ? projectFieldValue(item, dueField.name).slice(0,10) : "", assignees: [...(item.content?.assignees?.nodes ?? []).map((person) => person.login), ...project.fields.nodes.filter((field) => /assignee/i.test(field.name)).flatMap((field) => projectFieldValue(item, field.name).split(",").map((name) => name.trim()).filter(Boolean))] })).filter((entry) => !!dateOnly(entry.due)).sort((a,b) => a.due.localeCompare(b.due));
  const calendar = renderProjectCalendar(dueRows);
  const gantt = renderProjectGantt(project, active);
  const dependencyRows = active.flatMap((item) => (item.content?.blockedBy?.nodes ?? []).map((blocker) => ({ item, blocker })));
  const dependencies = dependencyRows.length ? dependencyRows.slice(0,60).map(({item,blocker}) => `<article class="code-github-dependency-edge"><div><strong>${escapeHtml(blocker.title)}</strong><small>${escapeHtml(blocker.repository?.nameWithOwner ?? "Dependency")}${blocker.number ? " · #" + blocker.number : ""}</small></div><span>blocks</span><div><strong>${escapeHtml(item.content?.title ?? "Task")}</strong><small>${escapeHtml(item.content?.repository?.nameWithOwner ?? "Project item")}${item.content?.number ? " · #" + item.content.number : ""}</small></div>${blocker.url ? `<a href="${escapeHtml(blocker.url)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}</article>`).join("") : `<small class="code-git-hint">No blocker relationships are loaded for this project.</small>`;
  return `<section class="code-github-control-center"><div class="code-github-control-heading"><div><strong>Project control center</strong><small>Portfolio, dependency map and team schedule · based on currently loaded projects</small></div><div class="code-github-control-actions"><button type="button" class="small-action" data-action="github-project-export-csv">Export CSV</button><button type="button" class="small-action" data-action="github-project-print-report">Print / Save PDF</button><button type="button" class="small-action" data-action="github-project-export-ics">Export ICS</button></div></div><div class="code-github-portfolio-grid">${portfolioHtml}</div><section class="code-github-gantt-section"><strong>Project timeline · Gantt</strong>${gantt}</section><div class="code-github-control-grid"><section><strong>Dependency graph · blocked by</strong><div class="code-github-dependency-list">${dependencies}</div><small class="code-git-hint">Edges show “blocker → blocked task”. GitHub dependencies are read-only in this view.</small></section><section><strong>Team calendar</strong>${calendar}<small class="code-git-hint">Views use loaded active tasks with a recognized date field.</small></section></div></section>`;
}

function dateOnly(value: string): string { return /^\d{4}-\d{2}-\d{2}$/.test(value.slice(0,10)) ? value.slice(0,10) : ""; }
function addUtcDays(value: string, days: number): string { const date = new Date(value + "T12:00:00Z"); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0,10); }
function icsEscape(value: string): string { return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
function downloadProjectCalendar(): void {
  const project = githubProjects.find((entry) => entry.id === selectedProjectId); if (!project) throw new Error("Load and select a GitHub Project first.");
  const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name)); if (!dueField) throw new Error("Add a Due date, Target date or Deadline field before exporting calendar events.");
  const events = project.items.nodes.filter((item) => !item.isArchived && item.content?.title).map((item) => ({ title: item.content?.title ?? "Project task", date: dateOnly(projectFieldValue(item, dueField.name)), url: item.content?.url ?? "", description: [projectFieldValue(item,"Priority"), projectFieldValue(item,"Status")].filter(Boolean).join(" · ") })).filter((event) => !!event.date).sort((a,b) => a.date.localeCompare(b.date));
  if (!events.length) throw new Error("No active project items have a valid due date to export.");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Project Astral//Project Calendar//EN","CALSCALE:GREGORIAN","METHOD:PUBLISH"];
  for (const event of events) { lines.push("BEGIN:VEVENT","UID:astral-" + encodeURIComponent(selectedProjectId) + "-" + encodeURIComponent(event.title) + "-" + event.date + "@project-astral","DTSTAMP:" + stamp,"DTSTART;VALUE=DATE:" + event.date,"DTEND;VALUE=DATE:" + addUtcDays(event.date,1),"SUMMARY:" + icsEscape(event.title)); if (event.description) lines.push("DESCRIPTION:" + icsEscape(event.description)); if (event.url) lines.push("URL:" + event.url); lines.push("END:VEVENT"); }
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "astral-" + project.number + "-calendar.ics"; link.click(); URL.revokeObjectURL(url);
  statusMessage = "Exported " + events.length + " due-date event(s) as an ICS calendar.";
}
function renderProjectGantt(project: GitHubProject, active: ProjectCard[]): string {
  const startField = project.fields.nodes.find((field) => /start date|start|begins/i.test(field.name));
  const endField = project.fields.nodes.find((field) => /due date|target date|deadline|end date/i.test(field.name));
  if (!endField) return "<small class=\"code-git-hint\">Add a Due date or End date field to display a timeline. Tasks without a start date appear as milestones rather than receiving an invented duration.</small>";
  const rows = active.map((item) => ({ item, start: startField ? dateOnly(projectFieldValue(item,startField.name)) : "", end: dateOnly(projectFieldValue(item,endField.name)) })).filter((row) => row.end).sort((a,b) => (a.start || a.end).localeCompare(b.start || b.end)).slice(0,60);
  if (!rows.length) return "<small class=\"code-git-hint\">No active tasks have valid dates for the timeline.</small>";
  const dates = rows.flatMap((row) => [row.start || row.end,row.end]).sort(); const today = new Date().toISOString().slice(0,10); const rangeStart = dates[0] < today ? dates[0] : today; const rangeEnd = dates[dates.length-1] > addUtcDays(today,30) ? dates[dates.length-1] : addUtcDays(today,30); const span = Math.max(1,Math.round((Date.parse(rangeEnd+"T00:00:00Z")-Date.parse(rangeStart+"T00:00:00Z"))/86400000)+1);
  const bars = rows.map((row) => { const begin=row.start || row.end; const left=Math.max(0,Math.min(100,(Date.parse(begin+"T00:00:00Z")-Date.parse(rangeStart+"T00:00:00Z"))/86400000/span*100)); const right=Math.max(left,Math.min(100,(Date.parse(row.end+"T00:00:00Z")-Date.parse(rangeStart+"T00:00:00Z")+86400000)/86400000/span*100)); const milestone=!row.start || row.start===row.end; return "<div class=\"code-github-gantt-row\"><div class=\"code-github-gantt-label\" title=\""+escapeHtml(row.item.content?.title ?? "Task")+"\">"+escapeHtml(row.item.content?.title ?? "Task")+"</div><div class=\"code-github-gantt-track\"><i class=\""+(milestone?"is-milestone":"")+"\" style=\"left:"+left+"%;width:"+(milestone?"10px":Math.max(1,right-left)+"%")+"\" title=\""+escapeHtml(begin+(row.end!==begin?" → "+row.end:" · milestone"))+"\"></i></div></div>"; }).join("");
  return "<div class=\"code-github-gantt\">"+bars+"</div><small class=\"code-git-hint\">"+rows.length+" dated active items · "+escapeHtml(rangeStart)+" to "+escapeHtml(rangeEnd)+". Missing start dates are shown as milestones.</small>";
}
function renderProjectCalendar(dueRows: Array<{item:ProjectCard;due:string;assignees:string[]}>): string {
  const mode = projectCalendarMode; const base = new Date(); base.setUTCDate(1); base.setUTCMonth(base.getUTCMonth()+projectCalendarOffset); const first = base.toISOString().slice(0,10);
  let selected = dueRows;
  const today = new Date().toISOString().slice(0,10);
  if (mode === "day") { const target = addUtcDays(today,projectCalendarOffset); selected = dueRows.filter((row)=>row.due===target); }
  else if (mode === "month") { const last = new Date(Date.UTC(base.getUTCFullYear(),base.getUTCMonth()+1,0)).toISOString().slice(0,10); selected = dueRows.filter((row)=>row.due>=first&&row.due<=last); }
  else if (mode === "week") { const weekday=(new Date().getUTCDay()+6)%7; const start = addUtcDays(today,-weekday+projectCalendarOffset*7); const end=addUtcDays(start,6); selected=dueRows.filter((row)=>row.due>=start&&row.due<=end); }
  const heading = mode === "day" ? addUtcDays(today,projectCalendarOffset) : mode === "month" ? base.toLocaleDateString(undefined,{month:"long",year:"numeric",timeZone:"UTC"}) : mode === "week" ? "Week view" : "All loaded deadlines";
  const rows = selected.slice(0,100).map(({item,due,assignees})=>"<article class=\"code-github-calendar-row\"><time datetime=\""+escapeHtml(due)+"\">"+escapeHtml(due)+"</time><div><strong>"+escapeHtml(item.content?.title??"Task")+"</strong><small>"+escapeHtml(assignees.map((name)=>"@"+name).join(", ")||"Unassigned")+" · "+escapeHtml(projectFieldValue(item,"Priority")||"No priority")+"</small></div></article>").join("") || "<small class=\"code-git-hint\">No dated tasks in this view.</small>";
  return "<div class=\"code-github-calendar-toolbar\"><strong>"+escapeHtml(heading)+"</strong><div><button type=\"button\" class=\"small-action\" data-action=\"github-calendar-prev\">‹</button><button type=\"button\" class=\"small-action\" data-action=\"github-calendar-today\">Today</button><button type=\"button\" class=\"small-action\" data-action=\"github-calendar-next\">›</button></div><select id=\"github-calendar-mode\" aria-label=\"Calendar view\"><option value=\"day\" "+(mode==="day"?"selected":"")+">Day</option><option value=\"month\" "+(mode==="month"?"selected":"")+">Month</option><option value=\"week\" "+(mode==="week"?"selected":"")+">Week</option><option value=\"list\" "+(mode==="list"?"selected":"")+">List</option></select></div><div class=\"code-github-calendar-list\">"+rows+"</div>";
}

function exportProjectControlCsv(): void {
  const rows: string[][] = [["Project","Item","Type","State","Status","Priority","Due date","Assignees","Blocked by","URL"]];
  for (const project of githubProjects) {
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    for (const item of project.items.nodes.filter((entry) => !entry.isArchived && entry.content?.title)) {
      const assignees = [...(item.content?.assignees?.nodes ?? []).map((person) => person.login), ...project.fields.nodes.filter((field) => /assignee/i.test(field.name)).flatMap((field) => projectFieldValue(item, field.name).split(",").map((name) => name.trim()).filter(Boolean))];
      rows.push([project.title,item.content?.title ?? "",item.content?.__typename ?? "DraftIssue",item.content?.state ?? "DRAFT",projectFieldValue(item,"Status"),projectFieldValue(item,"Priority"),dueField ? projectFieldValue(item,dueField.name) : "",[...new Set(assignees)].join(", "),(item.content?.blockedBy?.nodes ?? []).map((blocker) => blocker.title).join("; "),item.content?.url ?? ""]);
    }
  }
  const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF",csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "astral-project-portfolio.csv"; link.click(); URL.revokeObjectURL(url);
  statusMessage = "Exported " + (rows.length - 1) + " project item(s) to CSV.";
}
function printProjectControlReport(): void {
  const rows = githubProjects.flatMap((project) => {
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    return project.items.nodes.filter((item) => !item.isArchived && item.content?.title).map((item) => ({ project: project.title, title: item.content?.title ?? "", state: item.content?.state ?? "DRAFT", status: projectFieldValue(item,"Status"), priority: projectFieldValue(item,"Priority"), due: dueField ? projectFieldValue(item,dueField.name) : "", assignees: [...(item.content?.assignees?.nodes ?? []).map((person) => person.login), ...project.fields.nodes.filter((field) => /assignee/i.test(field.name)).flatMap((field) => projectFieldValue(item,field.name).split(",").map((name) => name.trim()).filter(Boolean))].join(", "), blockers: (item.content?.blockedBy?.nodes ?? []).map((blocker) => blocker.title).join("; ") }));
  });
  const popup = window.open("", "_blank");
  if (!popup) { statusMessage = "Popup blocked. Allow pop-ups to print or save the report as PDF."; return; }
  const body = rows.map((row) => `<tr><td>${escapeHtml(row.project)}</td><td>${escapeHtml(row.title)}</td><td>${escapeHtml(row.state)}</td><td>${escapeHtml(row.status)}</td><td>${escapeHtml(row.priority)}</td><td>${escapeHtml(row.due)}</td><td>${escapeHtml(row.assignees)}</td><td>${escapeHtml(row.blockers)}</td></tr>`).join("");
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Project Astral report</title><style>body{font:12px Arial,sans-serif;padding:24px;color:#202124}h1{font-size:22px}p{color:#555}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px;text-align:left;vertical-align:top}th{background:#eee}@media print{body{padding:0}tr{break-inside:avoid}}</style></head><body><h1>Project Astral · Portfolio report</h1><p>Generated ${escapeHtml(new Date().toLocaleString())}. ${rows.length} loaded active/non-archived items across ${githubProjects.length} projects. Use the browser print dialog and choose “Save as PDF”.</p><table><thead><tr><th>Project</th><th>Task</th><th>State</th><th>Status</th><th>Priority</th><th>Due</th><th>Assignees</th><th>Blocked by</th></tr></thead><tbody>${body}</tbody></table><script>window.addEventListener("load",()=>window.print())</script></body></html>`);
  popup.document.close(); statusMessage = "Opened printable portfolio report; choose Save as PDF in the print dialog.";
}
function exportProjectIntelligenceReport(): void {
  const project = githubProjects.find((entry) => entry.id === selectedProjectId); if (!project) return;
  const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
  const rows = project.items.nodes.filter((item) => !item.isArchived && item.content?.title).map((item) => ({ title: item.content?.title ?? "", type: item.content?.__typename ?? "DraftIssue", state: item.content?.state ?? "DRAFT", status: projectFieldValue(item, "Status"), priority: projectFieldValue(item, "Priority"), dueDate: dueField ? projectFieldValue(item, dueField.name) : "", assignees: [...(item.content?.assignees?.nodes ?? []).map((person) => person.login), ...project.fields.nodes.filter((field) => /assignee/i.test(field.name)).flatMap((field) => projectFieldValue(item, field.name).split(",").map((name) => name.trim()).filter(Boolean))].join(", "), blockedBy: (item.content?.blockedBy?.nodes ?? []).map((blocker) => blocker.title).join("; ") }));
  const payload = JSON.stringify({ version: 1, project: project.title, generatedAt: new Date().toISOString(), itemCount: rows.length, items: rows }, null, 2);
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" })); const link = document.createElement("a"); link.href = url; link.download = "astral-project-intelligence.json"; link.click(); URL.revokeObjectURL(url);
  statusMessage = "Exported intelligence report for " + rows.length + " project item(s).";
}

type GitHubCompareCommit = { sha: string; html_url: string; commit: { message: string; author?: { name?: string | null } | null } };
type GitHubCompareResult = { total_commits: number; ahead_by: number; html_url: string; commits: GitHubCompareCommit[] };
function suggestNextReleaseVersion(tag: string, commits: GitHubCompareCommit[]): string {
  const match = tag.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return "";
  let [major,minor,patch] = match.slice(1).map(Number);
  const messages = commits.map((entry) => entry.commit.message);
  if (messages.some((message) => /BREAKING CHANGE:|^[a-z]+(?:\([^)]*\))?!:/im.test(message))) major++;
  else if (messages.some((message) => /^feat(?:\([^)]*\))?:/i.test(message))) minor++;
  else patch++;
  if (major !== Number(match[1])) { minor = 0; patch = 0; }
  else if (minor !== Number(match[2])) patch = 0;
  return "v" + major + "." + minor + "." + patch;
}
function buildReleaseChangelog(commits: GitHubCompareCommit[]): string {
  const groups: Record<string,string[]> = { Features: [], Fixes: [], Performance: [], Documentation: [], "Other changes": [] };
  for (const entry of commits) {
    const firstLine = entry.commit.message.split(/\r?\n/,1)[0].trim();
    const message = firstLine.replace(/^(feat|fix|perf|docs|refactor|test|build|chore)(\([^)]*\))?!?:\s*/i,"").trim() || firstLine;
    const category = /^feat(?:\(|:|!)/i.test(firstLine) ? "Features" : /^fix(?:\(|:|!)/i.test(firstLine) ? "Fixes" : /^perf(?:\(|:|!)/i.test(firstLine) ? "Performance" : /^docs(?:\(|:|!)/i.test(firstLine) ? "Documentation" : "Other changes";
    groups[category].push("- " + message + " (" + entry.sha.slice(0,7) + ": " + entry.html_url + ")");
  }
  return Object.entries(groups).filter(([,items])=>items.length).map(([heading,items])=>"### "+heading+"\n"+items.join("\n")).join("\n\n");
}
async function generateReleaseNotes(root: HTMLElement): Promise<void> {
  const baseTag = root.querySelector<HTMLSelectElement>("#github-release-base-tag")?.value ?? releaseBaseTag;
  if (!baseTag) throw new Error("Load releases and choose a published base release first.");
  const comparison = await api<GitHubCompareResult>("/repos/" + repoPath() + "/compare/" + encodeURIComponent(baseTag) + "...HEAD");
  if (!comparison.commits.length) throw new Error("No commits found between " + baseTag + " and the repository's default branch.");
  const commits = comparison.commits.slice(0,100);
  generatedReleaseNotes = buildReleaseChangelog(commits);
  const omitted = Math.max(0,comparison.total_commits-commits.length);
  const suggestion = suggestNextReleaseVersion(baseTag,commits);
  const tagInput = root.querySelector<HTMLInputElement>("#github-release-tag");
  if (suggestion) { suggestedReleaseTag = tagInput?.value.trim() || suggestedReleaseTag || suggestion; }
  releaseCompareSummary = comparison.total_commits + " commit(s) since " + baseTag + (omitted ? "; showing first 100, " + omitted + " omitted." : ".") + (suggestion ? " Suggested version: " + suggestion + "." : " Add a semantic version tag to enable a version suggestion.");
  statusMessage = "Generated draft release notes from commits on the default branch.";
}

function renderGitHubReleases(): string { return githubReleases.length ? githubReleases.map((release) => `<article class="code-github-release-row"><div><strong>${escapeHtml(release.name || release.tag_name)}</strong><small>${escapeHtml(release.tag_name)} · ${release.draft ? "Draft" : release.prerelease ? "Pre-release" : "Published"}${release.published_at ? " · " + escapeHtml(new Date(release.published_at).toLocaleDateString()) : ""}</small></div><a href="${escapeHtml(release.html_url)}" target="_blank" rel="noopener noreferrer">Open</a><button type="button" class="small-action" data-action="github-release-delete" data-release-id="${release.id}">Delete</button></article>`).join("") : `<small class="code-git-hint">No releases loaded. Refresh after selecting a repository.</small>`; }
function renderProjectActivity(): string {
  const query = projectActivityFilter.trim().toLowerCase();
  const entries = projectActivity.filter((entry) => !query || [entry.title, entry.action, entry.details].join(" ").toLowerCase().includes(query)).slice(0, 30);
  return entries.length ? entries.map((entry) => `<article class="code-github-activity-entry"><div><strong>${escapeHtml(entry.action)}</strong><small>${escapeHtml(entry.title)}</small></div><p>${escapeHtml(entry.details)}</p><time datetime="${escapeHtml(entry.at)}">${escapeHtml(new Date(entry.at).toLocaleString())}</time></article>`).join("") : `<small class="code-git-hint">No recorded project activity${query ? " matches this filter" : " yet"}.</small>`;
}
function renderGitHubProjectItems(): string {
  const project = githubProjects.find((item) => item.id === selectedProjectId);
  if (!project) return `<small class="code-git-hint">Choose a personal or organization owner, then load Projects.</small>`;
  const statusField = project.fields.nodes.find((field) => field.name.toLowerCase() === "status");
  const iterationField = project.fields.nodes.find((field) => field.configuration?.iterations?.length);
  const cards = project.items.nodes.filter((item) => item.content?.title && (!!item.isArchived === (projectArchiveFilter === "archived")));
  const filtered = cards.filter((card) => { const content = card.content!; const haystack = [content.title, content.repository?.nameWithOwner, content.state, projectFieldValue(card, "Status"), projectFieldValue(card, "Priority"), projectFieldValue(card, "Assignee"), projectFieldValue(card, "Assignees"), ...project.fields.nodes.filter((field) => field.configuration?.iterations?.length).map((field) => projectFieldValue(card, field.name))].join(" ").toLowerCase(); const priority = projectFieldValue(card, "Priority").toLowerCase(); const sprint = iterationField ? projectFieldValue(card, iterationField.name) : ""; return (!projectFilter.trim() || haystack.includes(projectFilter.trim().toLowerCase())) && (projectPriorityFilter === "all" || priority === projectPriorityFilter) && (projectSprintFilter === "all" || (projectSprintFilter === "unscheduled" ? !sprint : sprint === projectSprintFilter)); });
  const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
  const closedCount = filtered.filter((card) => card.content?.state === "CLOSED").length;
  const progress = filtered.length ? Math.round(closedCount / filtered.length * 100) : 0;
  const progressSummary = `<div class="code-github-project-progress"><div><strong>${closedCount} / ${filtered.length} completed</strong><span>${progress}%</span></div><div class="code-github-project-progress-track"><i style="width:${progress}%"></i></div></div>`;
  const overdue = (card: ProjectCard) => { const date = dueField ? projectFieldValue(card, dueField.name) : ""; return !!date && /^\d{4}-\d{2}-\d{2}/.test(date) && date.slice(0,10) < new Date().toISOString().slice(0,10) && (card.content?.state ?? "OPEN") !== "CLOSED"; };
  const issueCandidates = cards.filter((item) => item.content?.__typename === "Issue" && item.content.id);
  const dependencyUi = (card: ProjectCard) => {
    if (card.content?.__typename !== "Issue" || !card.content.id) return "";
    const blockers = card.content.blockedBy?.nodes ?? [];
    const list = blockers.length ? blockers.map((blocker) => `<li><a href="${escapeHtml(blocker.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(blocker.repository?.nameWithOwner ?? "")}#${blocker.number} · ${escapeHtml(blocker.title)}</a><button type="button" class="small-action" data-action="github-dependency-remove" data-issue-id="${escapeHtml(card.content!.id!)}" data-blocker-id="${escapeHtml(blocker.id)}">Remove</button></li>`).join("") : `<li><small class="code-git-hint">No blocking issues.</small></li>`;
    const options = issueCandidates.filter((candidate) => candidate.content?.id !== card.content!.id && !blockers.some((blocker) => blocker.id === candidate.content?.id)).map((candidate) => `<option value="${escapeHtml(candidate.content!.id!)}">${escapeHtml(candidate.content?.repository?.nameWithOwner ?? "")}#${candidate.content?.number} · ${escapeHtml(candidate.content?.title ?? "")}</option>`).join("");
    return `<div class="code-github-dependencies"><strong>Blocked by</strong><ul>${list}</ul><div><select aria-label="Choose blocking issue" data-dependency-select><option value="">Choose issue…</option>${options}</select><button type="button" class="small-action" data-action="github-dependency-add" data-issue-id="${escapeHtml(card.content.id)}" ${options ? "" : "disabled"}>Add blocker</button></div></div>`;
  };
  const bulkToolbar = `<div class="code-github-project-bulk"><strong>${selectedProjectItems.size} selected</strong><select id="github-project-bulk-status"><option value="">Set status…</option>${(statusField?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.name)}</option>`).join("")}</select><select id="github-project-bulk-priority"><option value="">Set priority…</option>${(project.fields.nodes.find((field) => field.name.toLowerCase() === "priority")?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.name)}</option>`).join("")}</select><input id="github-project-bulk-due" type="date" aria-label="Set due date"><button type="button" class="small-action" data-action="github-project-bulk-apply">Apply to selected</button><button type="button" class="small-action" data-action="github-project-bulk-clear">Clear selection</button></div>`;
  const cardHtml = (card: ProjectCard) => { const content = card.content!; const status = projectFieldValue(card, statusField?.name ?? "Status") || "No status"; const statusControl = statusField?.options?.length ? `<select class="code-github-project-status" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(statusField.id)}"><option value="">Choose status</option>${statusField.options.map((option) => `<option value="${escapeHtml(option.id)}" ${status === option.name ? "selected" : ""}>${escapeHtml(option.name)}</option>`).join("")}</select>` : ""; const editableFields = project.fields.nodes.filter((field) => field.name.toLowerCase() !== "status").map((field) => { const current = projectFieldValue(card, field.name); if (field.configuration?.iterations?.length) { const iteration = card.fieldValues?.nodes?.find((value) => value.field?.name?.toLowerCase() === field.name.toLowerCase()); return `<label class="code-github-project-field">${escapeHtml(field.name)}<select class="code-github-project-field-value" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(field.id)}" data-field-type="ITERATION"><option value="">No sprint</option>${field.configuration.iterations.map((option) => `<option value="${escapeHtml(option.id)}" ${iteration?.title === option.title ? "selected" : ""}>${escapeHtml(option.title)} (${escapeHtml(option.startDate)})</option>`).join("")}</select></label>`; } if (field.options?.length) return `<label class="code-github-project-field">${escapeHtml(field.name)}<select class="code-github-project-field-value" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(field.id)}" data-field-type="SINGLE_SELECT"><option value="">Not set</option>${field.options.map((option) => `<option value="${escapeHtml(option.id)}" ${current === option.name ? "selected" : ""}>${escapeHtml(option.name)}</option>`).join("")}</select></label>`; if (/date|deadline/i.test(field.name)) return `<label class="code-github-project-field">${escapeHtml(field.name)}<input type="date" class="code-github-project-field-value" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(field.id)}" data-field-type="DATE" value="${escapeHtml(current.slice(0,10))}"></label>`; if (field.dataType === "NUMBER") return `<label class="code-github-project-field">${escapeHtml(field.name)}<input type="number" class="code-github-project-field-value" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(field.id)}" data-field-type="NUMBER" value="${escapeHtml(current)}"></label>`; if (field.dataType === "TEXT") return `<label class="code-github-project-field">${escapeHtml(field.name)}<input type="text" class="code-github-project-field-value" data-project-id="${escapeHtml(project.id)}" data-item-id="${escapeHtml(card.id)}" data-field-id="${escapeHtml(field.id)}" data-field-type="TEXT" value="${escapeHtml(current)}"></label>`; return ""; }).join(""); return `<article class="code-github-project-card ${overdue(card) ? "is-overdue" : ""}"><label class="code-github-project-select"><input type="checkbox" data-project-item-select="${escapeHtml(card.id)}" ${selectedProjectItems.has(card.id) ? "checked" : ""}> Select</label><a href="${escapeHtml(content.url ?? project.url)}" target="_blank" rel="noopener noreferrer"><strong>${content.number ? "#" + content.number + " · " : ""}${escapeHtml(content.title ?? "Untitled item")}</strong></a><small>${escapeHtml(content.repository?.nameWithOwner ?? "Draft item")} · ${escapeHtml(content.state ?? "Draft")}</small><small>Priority: ${escapeHtml(projectFieldValue(card, "Priority") || "Not set")}</small>${editableFields}${overdue(card) ? `<small class="code-github-overdue">Overdue</small>` : ""}${statusControl}${dependencyUi(card)}<button type="button" class="small-action" data-action="github-project-archive" data-item-id="${escapeHtml(card.id)}">${card.isArchived ? "Restore from archive" : "Archive task"}</button></article>`; };
  if (projectView === "table") return `${progressSummary}${bulkToolbar}<div class="code-github-project-table"><table><thead><tr><th>Select</th><th>Task</th><th>Repository</th><th>Status</th><th>Priority</th><th>Due date</th><th>Blocked by</th><th>Action</th></tr></thead><tbody>${filtered.map((card) => `<tr><td><input type="checkbox" data-project-item-select="${escapeHtml(card.id)}" ${selectedProjectItems.has(card.id) ? "checked" : ""}></td><td>${card.content?.url ? `<a href="${escapeHtml(card.content.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(card.content.title ?? "")}</a>` : escapeHtml(card.content?.title ?? "Draft")}</td><td>${escapeHtml(card.content?.repository?.nameWithOwner ?? "—")}</td><td>${escapeHtml(projectFieldValue(card, "Status") || "—")}</td><td>${escapeHtml(projectFieldValue(card, "Priority") || "—")}</td><td>${escapeHtml(dueField ? projectFieldValue(card, dueField.name) : "—")}</td><td>${(card.content?.blockedBy?.nodes ?? []).map((blocker) => "#" + blocker.number + " " + blocker.title).map(escapeHtml).join(", ") || "—"}</td><td><button type="button" class="small-action" data-action="github-project-archive" data-item-id="${escapeHtml(card.id)}">${card.isArchived ? "Restore" : "Archive"}</button></td></tr>`).join("")}</tbody></table></div>`;
  if (projectView === "roadmap") { const startField = project.fields.nodes.find((field) => /start date/i.test(field.name)); const timeline = [...filtered].sort((a,b) => (startField ? projectFieldValue(a,startField.name) : dueField ? projectFieldValue(a,dueField.name) : "").localeCompare(startField ? projectFieldValue(b,startField.name) : dueField ? projectFieldValue(b,dueField.name) : "")); return `${progressSummary}${bulkToolbar}<div class="code-github-roadmap">${timeline.map((card) => `<article class="code-github-roadmap-item ${overdue(card) ? "is-overdue" : ""}"><label class="code-github-project-select"><input type="checkbox" data-project-item-select="${escapeHtml(card.id)}" ${selectedProjectItems.has(card.id) ? "checked" : ""}> Select</label><strong>${escapeHtml(card.content?.title ?? "Draft item")}</strong><small>${escapeHtml(card.content?.repository?.nameWithOwner ?? "Draft")} · ${escapeHtml(projectFieldValue(card, "Status") || "No status")}</small><span>${escapeHtml(startField ? projectFieldValue(card,startField.name) : "No start date")} → ${escapeHtml(dueField ? projectFieldValue(card,dueField.name) : "No due date")}</span>${dependencyUi(card)}<button type="button" class="small-action" data-action="github-project-archive" data-item-id="${escapeHtml(card.id)}">${card.isArchived ? "Restore from archive" : "Archive task"}</button></article>`).join("") || `<small class="code-git-hint">No matching project items.</small>`}</div>`; }
  const columns = statusField?.options?.length ? statusField.options.map((option) => ({ name: option.name, cards: filtered.filter((card) => projectFieldValue(card, "Status") === option.name) })) : [{ name: "All items", cards: filtered }];
  const board = columns.map((column) => `<section class="code-github-project-column"><strong>${escapeHtml(column.name)} <small>${column.cards.length}</small></strong>${column.cards.length ? column.cards.map(cardHtml).join("") : `<small class="code-git-hint">No cards in this column.</small>`}</section>`).join("");
  return `${progressSummary}${bulkToolbar}<div class="code-github-project-board">${board}</div>`;
}
function repoPath(): string {
  const value = repository.trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)) throw new Error("Enter a repository as owner/name.");
  return value;
}

export function renderGitHubRemotePanel(): string {
  loadProjectTaskTemplates();
  loadProjectActivity();
  loadProjectTeamSettings();
  loadProjectWorkflowData();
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
    ${renderGitHubActionsCenter()}
    ${renderGitHubSecurityCenter()}
    <section class="code-github-form code-github-releases"><div class="code-github-release-heading"><strong>GitHub Releases</strong><button type="button" class="small-action" data-action="github-releases-refresh" ${busy || !authenticatedUser ? "disabled" : ""}>Refresh releases</button></div><div class="code-github-release-planner"><label>Compare from published release<select id="github-release-base-tag"><option value="">Choose base release</option>${githubReleases.filter((release)=>!release.draft&&!release.prerelease).map((release)=>`<option value="${escapeHtml(release.tag_name)}" ${release.tag_name===releaseBaseTag?"selected":""}>${escapeHtml(release.name||release.tag_name)} (${escapeHtml(release.tag_name)})</option>`).join("")}</select></label><button type="button" class="small-action" data-action="github-release-generate-notes" ${busy || !authenticatedUser ? "disabled" : ""}>Generate changelog + suggest version</button><small class="code-git-hint">${escapeHtml(releaseCompareSummary || "Compares the selected release with the repository default branch using GitHub commit history.")}</small></div><div class="code-github-release-create"><input id="github-release-tag" value="${escapeHtml(suggestedReleaseTag)}" placeholder="Tag (e.g. v1.5.0)"><input id="github-release-title" placeholder="Release title"><textarea id="github-release-notes" rows="7" placeholder="Release notes">${escapeHtml(generatedReleaseNotes)}</textarea><label><input id="github-release-draft" type="checkbox" checked> Create as draft (recommended)</label><label><input id="github-release-prerelease" type="checkbox"> Pre-release</label><button type="button" class="small-action" data-action="github-release-create" ${busy || !authenticatedUser ? "disabled" : ""}>Create release</button></div><div id="github-release-list" class="code-github-list">${renderGitHubReleases()}</div><small class="code-git-hint">Drafts remain unpublished until explicitly published in GitHub. Creating a published release is an explicit choice.</small></section>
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
        <input id="github-issue-labels" list="github-label-options" placeholder="Labels (comma-separated)">
        <input id="github-issue-assignees" placeholder="Assignees (usernames, comma-separated)">
        <input id="github-issue-milestone" list="github-milestone-options" type="number" min="1" placeholder="Milestone number (optional)">
        <datalist id="github-label-options">${issueLabels.map((label) => `<option value="${escapeHtml(label.name)}"></option>`).join("")}</datalist><datalist id="github-milestone-options">${issueMilestones.map((milestone) => `<option value="${milestone.number}">${escapeHtml(milestone.title)}</option>`).join("")}</datalist><small class="code-git-hint">Repository labels and open milestones load with remote data.</small>
        <button type="button" class="small-action" data-action="github-issue" ${busy || !authenticatedUser ? "disabled" : ""}>Create issue</button>
      </div>
    </div>
    <div class="code-github-results">
      <div><strong>Open pull requests</strong><div id="github-pr-list" class="code-github-list">${renderItems(openPullRequests, "No open pull requests.")}</div></div>
      <div><strong>Issues</strong>
        <div class="code-github-issue-filters"><select id="github-issue-state"><option value="open" ${issueFilterState === "open" ? "selected" : ""}>Open</option><option value="closed" ${issueFilterState === "closed" ? "selected" : ""}>Closed</option><option value="all" ${issueFilterState === "all" ? "selected" : ""}>All</option></select><input id="github-issue-filter" value="${escapeHtml(issueFilterText)}" placeholder="Filter title, label or assignee"><button type="button" class="small-action" data-action="github-issues-refresh">Refresh</button></div>
        <div id="github-issue-list" class="code-github-list">${renderIssueItems(openIssues, "No matching issues.")}</div></div>
    </div>
    <div class="code-github-form"><strong>Edit issue</strong>
      <input id="github-edit-issue-number" type="number" min="1" placeholder="Issue number">
      <input id="github-edit-issue-title" placeholder="New title">
      <textarea id="github-edit-issue-body" rows="2" placeholder="Replace description"></textarea>
      <input id="github-edit-issue-labels" placeholder="Replace labels (comma-separated)">
      <input id="github-edit-issue-assignees" placeholder="Replace assignees (usernames, comma-separated)">
      <input id="github-edit-issue-milestone" type="number" min="1" placeholder="Milestone number">
      <select id="github-edit-issue-state"><option value="">Keep current state</option><option value="open">Open</option><option value="closed">Close</option></select>
      <button type="button" class="small-action" data-action="github-issue-update">Save issue changes</button>
    </div>
    <div class="code-github-form code-github-management">
      <strong>Milestones & labels</strong>
      <div class="code-github-issue-filters"><button type="button" class="small-action" data-action="github-metadata-refresh">Refresh milestones & labels</button></div>
      <div class="code-github-management-grid">
        <section><strong>Milestones</strong><input id="github-milestone-title" placeholder="Milestone title"><textarea id="github-milestone-description" rows="2" placeholder="Description (optional)"></textarea><input id="github-milestone-due" type="date" aria-label="Milestone due date"><button type="button" class="small-action" data-action="github-milestone-create">Create milestone</button><div id="github-milestone-list" class="code-github-list">${renderMilestoneItems()}</div></section>
        <section><strong>Labels</strong><input id="github-label-name" placeholder="Label name"><input id="github-label-color" value="ededed" maxlength="6" placeholder="Hex color (without #)"><input id="github-label-description" placeholder="Description (optional)"><button type="button" class="small-action" data-action="github-label-create">Create label</button><div id="github-repo-label-list" class="code-github-list">${renderRepoLabels()}</div></section>
      </div>
      <div class="code-github-form"><strong>Attach / detach issue milestone</strong><input id="github-milestone-issue-number" type="number" min="1" placeholder="Issue number"><select id="github-milestone-issue-select"><option value="">No milestone (detach)</option>${issueMilestones.map((m) => `<option value="${m.number}">#${m.number} · ${escapeHtml(m.title)}</option>`).join("")}</select><button type="button" class="small-action" data-action="github-milestone-assign">Save issue milestone</button></div>
    </div>
    <div class="code-github-form code-github-projects">
      <strong>GitHub Projects · Kanban</strong>
      <div class="code-github-project-tools"><select id="github-project-owner-type"><option value="user" ${projectOwnerType === "user" ? "selected" : ""}>Personal account</option><option value="organization" ${projectOwnerType === "organization" ? "selected" : ""}>Organization</option></select><input id="github-project-owner" value="${escapeHtml(projectOwner)}" placeholder="Owner login (blank = me)"><button type="button" class="small-action" data-action="github-projects-load">Load Projects</button><select id="github-project-select"><option value="">Select a project</option>${githubProjects.map((project) => `<option value="${escapeHtml(project.id)}" ${selectedProjectId === project.id ? "selected" : ""}>#${project.number} · ${escapeHtml(project.title)}</option>`).join("")}</select></div>
      <div class="code-github-project-tools"><input id="github-project-create-title" placeholder="New project title"><input id="github-project-create-description" placeholder="Short description"><button type="button" class="small-action" data-action="github-project-create">Create project</button></div>
      <div class="code-github-project-tools"><input id="github-project-edit-title" placeholder="Rename selected project"><input id="github-project-edit-description" placeholder="Update short description"><button type="button" class="small-action" data-action="github-project-edit">Save project details</button></div>
      <div class="code-github-project-tools"><input id="github-project-issue-number" type="number" min="1" placeholder="Issue number from selected repository"><button type="button" class="small-action" data-action="github-project-add-issue">Add issue</button><input id="github-project-draft-title" placeholder="Draft issue title"><input id="github-project-draft-body" placeholder="Draft issue description"><button type="button" class="small-action" data-action="github-project-draft-create">Create Draft Issue</button></div>
      <div class="code-github-project-tools"><input id="github-task-template-name" placeholder="Template name"><input id="github-task-template-title" placeholder="Task title"><textarea id="github-task-template-body" rows="2" placeholder="Task description"></textarea><input id="github-task-template-priority" placeholder="Priority (e.g. High)"><input id="github-task-template-due" type="date" aria-label="Template due date"><button type="button" class="small-action" data-action="github-task-template-save">Save task template</button><select id="github-task-template-select"><option value="">Choose saved template</option>${projectTaskTemplates.map((template) => `<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)}</option>`).join("")}</select><button type="button" class="small-action" data-action="github-task-template-create">Create task from template</button><button type="button" class="small-action" data-action="github-task-template-delete">Delete selected</button><button type="button" class="small-action" data-action="github-task-template-export">Export JSON</button><label class="code-github-template-import">Import JSON<input id="github-task-template-import" type="file" accept=".json,application/json"></label></div>
      <div class="code-github-project-tools"><select id="github-project-view"><option value="board" ${projectView === "board" ? "selected" : ""}>Kanban</option><option value="table" ${projectView === "table" ? "selected" : ""}>Table</option><option value="roadmap" ${projectView === "roadmap" ? "selected" : ""}>Roadmap</option></select><input id="github-project-filter" value="${escapeHtml(projectFilter)}" placeholder="Filter title, repo, priority or assignee"><select id="github-project-priority-filter"><option value="all">All priorities</option><option value="critical" ${projectPriorityFilter === "critical" ? "selected" : ""}>Critical</option><option value="high" ${projectPriorityFilter === "high" ? "selected" : ""}>High</option><option value="medium" ${projectPriorityFilter === "medium" ? "selected" : ""}>Medium</option><option value="low" ${projectPriorityFilter === "low" ? "selected" : ""}>Low</option></select><select id="github-project-sprint-filter"><option value="all">All sprints</option><option value="unscheduled" ${projectSprintFilter === "unscheduled" ? "selected" : ""}>Unscheduled</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.configuration?.iterations?.length)?.configuration?.iterations ?? []).map((iteration) => `<option value="${escapeHtml(iteration.title)}" ${projectSprintFilter === iteration.title ? "selected" : ""}>${escapeHtml(iteration.title)}</option>`).join("")}</select><select id="github-project-archive-filter"><option value="active" ${projectArchiveFilter === "active" ? "selected" : ""}>Active tasks</option><option value="archived" ${projectArchiveFilter === "archived" ? "selected" : ""}>Archived tasks</option></select></div>
      <div class="code-github-project-tools code-github-automation"><strong>Overdue automation</strong><select id="github-overdue-priority"><option value="">Choose priority…</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.name.toLowerCase() === "priority")?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}" ${option.name.toLowerCase() === "high" ? "selected" : ""}>${escapeHtml(option.name)}</option>`).join("")}</select><button type="button" class="small-action" data-action="github-overdue-automation">Apply to overdue tasks</button><small>Manual run: active, overdue items with a Priority field are updated in GitHub.</small></div>
      <section class="code-github-workflows">
        <strong>Workflow rules</strong>
        <div class="code-github-project-tools">
          <input id="github-workflow-name" placeholder="Rule name">
          <select id="github-workflow-condition"><option value="overdue">When overdue</option><option value="due-soon">Due within days</option><option value="priority-is">When priority matches</option></select>
          <input id="github-workflow-days" type="number" min="0" max="365" value="3" aria-label="Days before due date">
          <select id="github-workflow-match-priority"><option value="">Match priority…</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.name.toLowerCase() === "priority")?.options ?? []).map((option) => `<option value="${escapeHtml(option.name)}">${escapeHtml(option.name)}</option>`).join("")}</select>
          <select id="github-workflow-set-priority"><option value="">Set priority (optional)…</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.name.toLowerCase() === "priority")?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.name)}</option>`).join("")}</select>
          <select id="github-workflow-set-status"><option value="">Set status (optional)…</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.name.toLowerCase() === "status")?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.name)}</option>`).join("")}</select>
          <input id="github-workflow-assignee" placeholder="Assign to GitHub login (optional)">
          <button type="button" class="small-action" data-action="github-workflow-save">Save rule</button>
          <button type="button" class="small-action" data-action="github-workflow-run">Run enabled rules</button>
        </div>
        <div id="github-workflow-rule-list">${renderProjectWorkflowRules()}</div>
        <div class="code-github-reminders"><strong>Upcoming reminders · next 7 days</strong><div>${renderUpcomingProjectReminders()}</div></div>
      </section>
      <section class="code-github-workflows code-github-recurring">
        <strong>Recurring task templates</strong>
        <div class="code-github-project-tools">
          <input id="github-recurring-title" placeholder="Recurring task title">
          <input id="github-recurring-body" placeholder="Task description">
          <select id="github-recurring-cadence"><option value="daily">Daily</option><option value="weekly" selected>Weekly</option><option value="monthly">Monthly</option></select>
          <input id="github-recurring-next-date" type="date" aria-label="Next run date">
          <select id="github-recurring-priority"><option value="">Priority (optional)…</option>${(githubProjects.find((item) => item.id === selectedProjectId)?.fields.nodes.find((field) => field.name.toLowerCase() === "priority")?.options ?? []).map((option) => `<option value="${escapeHtml(option.id)}">${escapeHtml(option.name)}</option>`).join("")}</select>
          <button type="button" class="small-action" data-action="github-recurring-save">Save recurring task</button>
          <button type="button" class="small-action" data-action="github-recurring-run">Create due tasks</button>
        </div>
        <div id="github-recurring-list">${projectRecurringTasks.length ? projectRecurringTasks.map((task) => `<article class="code-github-rule-row"><div><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.cadence)} · next ${escapeHtml(task.nextDate)}</small></div><button type="button" class="small-action" data-recurring-delete="${escapeHtml(task.id)}">Delete</button></article>`).join("") : `<small class="code-git-hint">No recurring tasks saved.</small>`}</div>
        <small class="code-git-hint">Recurring tasks are created as GitHub Project Draft Issues when you manually run due tasks. They do not run in the background.</small>
      </section>\n      <div class="code-github-project-tools"><input id="github-project-field-name" placeholder="New field name (e.g. Priority)"><select id="github-project-field-type"><option value="SINGLE_SELECT">Single select</option><option value="TEXT">Text</option><option value="DATE">Date</option><option value="NUMBER">Number</option></select><input id="github-project-field-options" placeholder="Options for select: Low, Medium, High, Critical"><button type="button" class="small-action" data-action="github-project-field-create">Create custom field</button></div>
      <div id="github-project-board">${renderGitHubProjectItems()}</div>
      ${renderProjectIntelligence()}
      ${renderProjectControlCenter()}
      <section class="code-github-activity"><div class="code-github-activity-heading"><strong>Project activity history</strong><input id="github-project-activity-filter" placeholder="Filter activity"><button type="button" class="small-action" data-action="github-project-activity-clear">Clear local history</button></div><div id="github-project-activity-list">${renderProjectActivity()}</div></section>
      <small class="code-git-hint">Projects are loaded on demand (up to 50 per owner and 100 items per project). Add date fields named Start date and Due date, and a Priority single-select field to unlock planning and overdue views. Organization access depends on your GitHub membership and token permissions.</small>
    </div>
    <div class="code-github-form"><strong>GitHub notifications</strong><button type="button" class="small-action" data-action="github-notifications-load">Refresh notifications</button><label class="code-git-hint"><input id="github-notifications-unread" type="checkbox" ${unreadNotificationsOnly ? "checked" : ""}> Unread only</label><div id="github-notifications-list" class="code-github-list">${renderNotifications()}</div></div>
    <div class="code-github-form"><strong>Inline review threads</strong><input id="github-thread-number" type="number" min="1" step="1" placeholder="Pull request number"><button type="button" class="small-action" data-action="github-threads-load">Load review threads</button><div id="github-threads-list" class="code-github-list">${renderReviewThreads()}</div></div>
    <div class="code-github-form"><strong>Pull request discussion & review</strong><input id="github-discussion-number" type="number" min="1" step="1" placeholder="Pull request number"><button type="button" class="small-action" data-action="github-discussion-load">Load comments</button><div id="github-discussion-list" class="code-github-list">${renderDiscussionComments()}</div><textarea id="github-comment-body" rows="2" placeholder="Write a comment"></textarea><button type="button" class="small-action" data-action="github-comment-post">Post comment</button><textarea id="github-review-body" rows="2" placeholder="Review summary"></textarea><select id="github-review-event"><option value="COMMENT">Comment</option><option value="APPROVE">Approve</option><option value="REQUEST_CHANGES">Request changes</option></select><button type="button" class="small-action" data-action="github-review-post">Submit review</button></div>
    <small class="code-git-hint" id="github-remote-status" role="status">${escapeHtml(statusMessage)}</small>
  </section>`;
}

function bindProjectStatusEvents(root: HTMLElement, render: () => void): void {
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-portfolio-select"]').forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.projectId ?? ""; if (!githubProjects.some((project) => project.id === id)) return;
    selectedProjectId = id; projectCalendarOffset = 0; loadProjectTaskTemplates(); loadProjectActivity(); loadProjectTeamSettings(); render();
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-project-export-csv"]')?.addEventListener("click", () => exportProjectControlCsv());
  root.querySelector<HTMLButtonElement>('[data-action="github-project-print-report"]')?.addEventListener("click", () => printProjectControlReport());
  root.querySelector<HTMLButtonElement>('[data-action="github-project-export-ics"]')?.addEventListener("click", () => { try { downloadProjectCalendar(); } catch (error) { statusMessage = error instanceof Error ? error.message : "Could not export calendar."; render(); } });
  root.querySelector<HTMLButtonElement>('[data-action="github-calendar-prev"]')?.addEventListener("click", () => { projectCalendarOffset--; render(); });
  root.querySelector<HTMLButtonElement>('[data-action="github-calendar-next"]')?.addEventListener("click", () => { projectCalendarOffset++; render(); });
  root.querySelector<HTMLButtonElement>('[data-action="github-calendar-today"]')?.addEventListener("click", () => { projectCalendarOffset = 0; render(); });
  root.querySelector<HTMLSelectElement>("#github-calendar-mode")?.addEventListener("change", (event) => { projectCalendarMode = (event.currentTarget as HTMLSelectElement).value as "day" | "month" | "week" | "list"; render(); });
  root.querySelector<HTMLButtonElement>('[data-action="github-project-intelligence-export"]')?.addEventListener("click", () => exportProjectIntelligenceReport());
  root.querySelector<HTMLButtonElement>('[data-action="github-team-save"]')?.addEventListener("click", () => {
    const rawMembers = root.querySelector<HTMLInputElement>("#github-team-members")?.value ?? "";
    const members = [...new Set(rawMembers.split(",").map((name) => name.trim()).filter((name) => /^[A-Za-z0-9-]{1,39}$/.test(name)))].slice(0,50);
    const rawDefault = Number(root.querySelector<HTMLInputElement>("#github-team-default-capacity")?.value ?? 5);
    if (!Number.isFinite(rawDefault) || rawDefault < 1 || rawDefault > 500) { statusMessage = "Default capacity must be between 1 and 500 tasks."; render(); return; }
    const capacities: Record<string, number> = { ...projectTeamSettings.capacities };
    root.querySelectorAll<HTMLInputElement>("[data-team-capacity]").forEach((input) => { const login = input.dataset.teamCapacity ?? ""; const value = Number(input.value); if (/^[A-Za-z0-9-]{1,39}$/.test(login) && Number.isFinite(value) && value >= 1 && value <= 500) capacities[login.toLowerCase()] = Math.round(value); });
    projectTeamSettings = { members, defaultCapacity: Math.round(rawDefault), capacities };
    statusMessage = persistProjectTeamSettings() ? "Saved project team roster and capacity targets locally." : "Could not save team settings in browser storage."; render();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-team-assign"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const itemId = button.dataset.itemId ?? ""; const login = button.dataset.login ?? "";
    const project = githubProjects.find((entry) => entry.id === selectedProjectId); const item = project?.items.nodes.find((entry) => entry.id === itemId);
    if (!item?.content?.id || (item.content.__typename !== "Issue" && item.content.__typename !== "PullRequest")) throw new Error("Only loaded repository Issues and Pull Requests can be assigned.");
    if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) throw new Error("Invalid GitHub username.");
    const user = await githubGraphQL<{ user?: { id?: string } | null }>("query($login:String!){user(login:$login){id}}", { login });
    if (!user.user?.id) throw new Error("GitHub user @" + login + " was not found.");
    await githubGraphQL("mutation($item:ID!,$assignee:ID!){addAssigneesToAssignable(input:{assignableId:$item,assigneeIds:[$assignee]}){assignable{id}}}", { item: item.content.id, assignee: user.user.id });
    recordProjectActivity(item.id, item.content.title ?? "Task", "Assignee added", "Assigned to @" + login + " from a workload recommendation.");
    await loadGitHubProjects(); statusMessage = "Assigned task to @" + login + ".";
  })));
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".code-github-project-field-value").forEach((control) => control.addEventListener("change", () => void withBusy(render, async () => {
    const value = control.value;
    const projectId = control.dataset.projectId ?? "";
    const itemId = control.dataset.itemId ?? "";
    const fieldId = control.dataset.fieldId ?? "";
    const fieldType = control.dataset.fieldType ?? "DATE";
    const project = githubProjects.find((entry) => entry.id === projectId);
    const item = project?.items.nodes.find((entry) => entry.id === itemId);
    const fieldName = project?.fields.nodes.find((entry) => entry.id === fieldId)?.name ?? "Project field";
    const previousValue = item ? projectFieldValue(item, fieldName) : "";
    if (!value) { await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!){clearProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field}){projectV2Item{id}}}", { project: projectId, item: itemId, field: fieldId }); await loadGitHubProjects(); recordProjectActivity(itemId, item?.content?.title ?? "Project item", "Field cleared", fieldName + (previousValue ? ": " + previousValue : "")); statusMessage = "Cleared project field."; return; }
    const valueInput: Record<string, unknown> = fieldType === "SINGLE_SELECT" ? { singleSelectOptionId: value } : fieldType === "ITERATION" ? { iterationId: value } : fieldType === "DATE" ? { date: value } : fieldType === "NUMBER" ? { number: Number(value) } : { text: value };
    await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$value:ProjectV2FieldValue!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:$value}){projectV2Item{id}}}", { project: projectId, item: itemId, field: fieldId, value: valueInput });
    await loadGitHubProjects();
    recordProjectActivity(itemId, item?.content?.title ?? "Project item", "Field updated", fieldName + ": " + (previousValue || "—") + " → " + value);
    statusMessage = "Updated project field.";
  })));

  root.querySelectorAll<HTMLSelectElement>(".code-github-project-status").forEach((select) => select.addEventListener("change", () => void withBusy(render, async () => {
    const optionId = select.value;
    const projectId = select.dataset.projectId ?? "";
    const itemId = select.dataset.itemId ?? "";
    const fieldId = select.dataset.fieldId ?? "";
    if (!optionId) return;
    const project = githubProjects.find((entry) => entry.id === projectId);
    const item = project?.items.nodes.find((entry) => entry.id === itemId);
    const oldStatus = item ? projectFieldValue(item, "Status") : "";
    const newStatus = project?.fields.nodes.find((field) => field.id === fieldId)?.options.find((option) => option.id === optionId)?.name ?? optionId;
    await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: projectId, item: itemId, field: fieldId, option: optionId });
    await loadGitHubProjects();
    recordProjectActivity(itemId, item?.content?.title ?? "Project item", "Status changed", (oldStatus || "Unassigned") + " → " + newStatus);
    statusMessage = "Moved project item to " + (githubProjects.find((project) => project.id === projectId)?.title ?? "the selected project") + ".";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-project-archive"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const itemId = button.dataset.itemId ?? "";
    if (!selectedProjectId || !itemId) throw new Error("Select a project item first.");
    const item = githubProjects.find((project) => project.id === selectedProjectId)?.items.nodes.find((entry) => entry.id === itemId);
    if (!item) throw new Error("The selected project item is no longer loaded.");
    const mutation = item.isArchived ? "unarchiveProjectV2Item" : "archiveProjectV2Item";
    await githubGraphQL("mutation($project:ID!,$item:ID!){"+mutation+"(input:{projectId:$project,itemId:$item}){item{id}}}", { project: selectedProjectId, item: itemId });
    selectedProjectItems.delete(itemId);
    await loadGitHubProjects();
    recordProjectActivity(itemId, item.content?.title ?? "Project item", item.isArchived ? "Restored from archive" : "Archived", "Project item archive state changed.");
    statusMessage = item.isArchived ? "Restored project item from archive." : "Archived project item.";
  })));
  root.querySelector<HTMLButtonElement>('[data-action="github-task-template-save"]')?.addEventListener("click", () => {
    const name = root.querySelector<HTMLInputElement>("#github-task-template-name")?.value.trim() ?? "";
    const title = root.querySelector<HTMLInputElement>("#github-task-template-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-task-template-body")?.value ?? "";
    const priority = root.querySelector<HTMLInputElement>("#github-task-template-priority")?.value.trim() ?? "";
    const dueDate = root.querySelector<HTMLInputElement>("#github-task-template-due")?.value ?? "";
    if (!name || !title) { statusMessage = "Template name and task title are required."; render(); return; }
    if (typeof localStorage === "undefined") { statusMessage = "This environment does not support local browser storage."; render(); return; }
    const template: ProjectTaskTemplate = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8), name, title, body, priority, dueDate };
    projectTaskTemplates = [...projectTaskTemplates, template];
    if (persistProjectTaskTemplates()) statusMessage = "Saved task template locally in this browser."; else { projectTaskTemplates = projectTaskTemplates.filter((item) => item.id !== template.id); statusMessage = "Could not save the template. Check browser storage availability."; }
    render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-task-template-delete"]')?.addEventListener("click", () => {
    const id = root.querySelector<HTMLSelectElement>("#github-task-template-select")?.value ?? "";
    const template = projectTaskTemplates.find((item) => item.id === id);
    if (!template) { statusMessage = "Choose a saved template to delete."; render(); return; }
    if (!window.confirm("Delete the task template “" + template.name + "”?")) return;
    projectTaskTemplates = projectTaskTemplates.filter((item) => item.id !== id);
    statusMessage = persistProjectTaskTemplates() ? "Deleted task template." : "Could not update browser storage."; render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-task-template-export"]')?.addEventListener("click", () => {
    const payload = JSON.stringify({ version: 1, templates: projectTaskTemplates }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "astral-project-task-templates.json"; link.click(); URL.revokeObjectURL(url);
    statusMessage = "Exported " + projectTaskTemplates.length + " task template(s).";
  });
  root.querySelector<HTMLInputElement>("#github-task-template-import")?.addEventListener("change", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0]; if (!file) return;
    if (file.size > 256 * 1024) { statusMessage = "Template import is limited to 256 KB."; input.value = ""; render(); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw: unknown = JSON.parse(String(reader.result ?? ""));
        const list = Array.isArray(raw) ? raw : (raw && typeof raw === "object" && "templates" in raw && Array.isArray((raw as { templates?: unknown }).templates) ? (raw as { templates: unknown[] }).templates : null);
        if (!list || list.length > 100) throw new Error("Expected a JSON array with at most 100 templates.");
        const imported = list.filter((item): item is ProjectTaskTemplate => !!item && typeof item === "object" && typeof (item as ProjectTaskTemplate).name === "string" && typeof (item as ProjectTaskTemplate).title === "string" && typeof (item as ProjectTaskTemplate).body === "string" && typeof (item as ProjectTaskTemplate).priority === "string" && typeof (item as ProjectTaskTemplate).dueDate === "string").map((item) => ({ ...item, id: typeof item.id === "string" ? item.id : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) }));
        if (!imported.length) throw new Error("No valid task templates were found in the file.");
        const byId = new Map(projectTaskTemplates.map((item) => [item.id, item]));
        for (const item of imported) byId.set(item.id, item);
        projectTaskTemplates = [...byId.values()].slice(0, 100);
        statusMessage = persistProjectTaskTemplates() ? "Imported " + imported.length + " task template(s)." : "Import parsed, but browser storage could not be updated.";
      } catch (error) { statusMessage = error instanceof Error ? "Template import failed: " + error.message : "Template import failed."; }
      input.value = ""; render();
    };
    reader.onerror = () => { statusMessage = "Could not read the selected JSON file."; input.value = ""; render(); };
    reader.readAsText(file);
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-task-template-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const templateId = root.querySelector<HTMLSelectElement>("#github-task-template-select")?.value ?? "";
    const template = projectTaskTemplates.find((item) => item.id === templateId);
    if (!template || !selectedProjectId) throw new Error("Choose a saved task template first.");
    const created = await githubGraphQL<{ addProjectV2DraftIssue?: { projectItem?: { id?: string } } }>("mutation($project:ID!,$title:String!,$body:String!){addProjectV2DraftIssue(input:{projectId:$project,title:$title,body:$body}){projectItem{id}}}", { project: selectedProjectId, title: template.title, body: template.body });
    const itemId = created.addProjectV2DraftIssue?.projectItem?.id;
    if (!itemId) throw new Error("GitHub did not return the new Draft Issue.");
    const project = githubProjects.find((entry) => entry.id === selectedProjectId);
    const priorityField = project?.fields.nodes.find((field) => field.name.toLowerCase() === "priority");
    const priorityOption = priorityField?.options?.find((option) => option.name.toLowerCase() === template.priority.toLowerCase());
    if (priorityField && priorityOption) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: selectedProjectId, item: itemId, field: priorityField.id, option: priorityOption.id });
    const dueField = project?.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    if (dueField && template.dueDate) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$date:Date!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{date:$date}}){projectV2Item{id}}}", { project: selectedProjectId, item: itemId, field: dueField.id, date: template.dueDate });
    await loadGitHubProjects();
    statusMessage = "Created Draft Issue from template.";
  }));
  root.querySelector<HTMLSelectElement>("#github-project-archive-filter")?.addEventListener("change", (event) => { projectArchiveFilter = (event.currentTarget as HTMLSelectElement).value === "archived" ? "archived" : "active"; selectedProjectItems.clear(); render(); });
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-dependency-add"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const issueId = button.dataset.issueId ?? "";
    const blockerId = button.closest<HTMLElement>(".code-github-project-card, .code-github-roadmap-item")?.querySelector<HTMLSelectElement>("[data-dependency-select]")?.value ?? "";
    if (!issueId || !blockerId || issueId === blockerId) throw new Error("Choose a different issue to act as the blocker.");
    await githubGraphQL("mutation($issue:ID!,$blocking:ID!){addBlockedBy(input:{issueId:$issue,blockingIssueId:$blocking}){issue{id number} blockingIssue{id number}}}", { issue: issueId, blocking: blockerId });
    const beforeProject = githubProjects.find((project) => project.id === selectedProjectId);
    const target = beforeProject?.items.nodes.find((entry) => entry.content?.id === issueId);
    const blocker = beforeProject?.items.nodes.find((entry) => entry.content?.id === blockerId);
    await loadGitHubProjects();
    recordProjectActivity(issueId, target?.content?.title ?? "Issue", "Dependency added", "Blocked by " + (blocker?.content?.title ?? "another issue") + ".");
    statusMessage = "Added blocking dependency.";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-dependency-remove"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const issueId = button.dataset.issueId ?? "";
    const blockerId = button.dataset.blockerId ?? "";
    if (!issueId || !blockerId) throw new Error("Dependency identifiers are missing.");
    await githubGraphQL("mutation($issue:ID!,$blocking:ID!){removeBlockedBy(input:{issueId:$issue,blockingIssueId:$blocking}){issue{id number} blockingIssue{id number}}}", { issue: issueId, blocking: blockerId });
    const target = githubProjects.find((project) => project.id === selectedProjectId)?.items.nodes.find((entry) => entry.content?.id === issueId);
    await loadGitHubProjects();
    recordProjectActivity(issueId, target?.content?.title ?? "Issue", "Dependency removed", "Removed blocker relationship.");
    statusMessage = "Removed blocking dependency.";
  })));
  root.querySelectorAll<HTMLInputElement>("[data-project-item-select]").forEach((checkbox) => checkbox.addEventListener("change", () => {
    const itemId = checkbox.dataset.projectItemSelect ?? "";
    if (checkbox.checked) selectedProjectItems.add(itemId); else selectedProjectItems.delete(itemId);
    const toolbar = root.querySelector<HTMLElement>(".code-github-project-bulk");
    const count = toolbar?.querySelector("strong");
    if (count) count.textContent = selectedProjectItems.size + " selected";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-project-bulk-clear"]')?.addEventListener("click", () => { selectedProjectItems.clear(); const board = root.querySelector<HTMLDivElement>("#github-project-board"); if (board) board.innerHTML = renderGitHubProjectItems(); bindProjectStatusEvents(root, render); });
  root.querySelector<HTMLButtonElement>('[data-action="github-project-bulk-apply"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((item) => item.id === selectedProjectId);
    if (!project || !selectedProjectItems.size) throw new Error("Select one or more project items first.");
    const statusField = project.fields.nodes.find((field) => field.name.toLowerCase() === "status");
    const priorityField = project.fields.nodes.find((field) => field.name.toLowerCase() === "priority");
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    const status = root.querySelector<HTMLSelectElement>("#github-project-bulk-status")?.value ?? "";
    const priority = root.querySelector<HTMLSelectElement>("#github-project-bulk-priority")?.value ?? "";
    const due = root.querySelector<HTMLInputElement>("#github-project-bulk-due")?.value ?? "";
    if (!status && !priority && !due) throw new Error("Choose at least one field to update.");
    if (status && !statusField) throw new Error("This project has no Status field.");
    if (priority && !priorityField) throw new Error("This project has no Priority field.");
    if (due && !dueField) throw new Error("Add a Due date, Target date, or Deadline date field first.");
    const itemIds = [...selectedProjectItems];
    for (const itemId of itemIds) {
      if (status) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: itemId, field: statusField!.id, option: status });
      if (priority) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: itemId, field: priorityField!.id, option: priority });
      if (due) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$date:Date!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{date:$date}}){projectV2Item{id}}}", { project: project.id, item: itemId, field: dueField!.id, date: due });
      const card = project.items.nodes.find((entry) => entry.id === itemId);
      recordProjectActivity(itemId, card?.content?.title ?? "Project item", "Bulk update", [status ? "Status" : "", priority ? "Priority" : "", due ? "Due date " + due : ""].filter(Boolean).join(", "));
    }
    selectedProjectItems.clear();
    await loadGitHubProjects();
    statusMessage = "Updated " + itemIds.length + " project item(s).";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-workflow-save"]')?.addEventListener("click", () => {
    const name = root.querySelector<HTMLInputElement>("#github-workflow-name")?.value.trim() ?? "";
    const condition = root.querySelector<HTMLSelectElement>("#github-workflow-condition")?.value ?? "overdue";
    const days = Math.max(0, Math.min(365, Number(root.querySelector<HTMLInputElement>("#github-workflow-days")?.value ?? 3)));
    const matchPriority = root.querySelector<HTMLSelectElement>("#github-workflow-match-priority")?.value ?? "";
    const priorityOptionId = root.querySelector<HTMLSelectElement>("#github-workflow-set-priority")?.value ?? "";
    const statusOptionId = root.querySelector<HTMLSelectElement>("#github-workflow-set-status")?.value ?? "";
    const assigneeLogin = root.querySelector<HTMLInputElement>("#github-workflow-assignee")?.value.trim().replace(/^@/, "") ?? "";
    if (!name) { statusMessage = "Enter a name for this workflow rule."; render(); return; }
    if (condition === "priority-is" && !matchPriority) { statusMessage = "Choose the priority that this rule should match."; render(); return; }
    if (!priorityOptionId && !statusOptionId && !assigneeLogin) { statusMessage = "Choose at least one action: set priority, status, or assignee."; render(); return; }
    if (assigneeLogin && !/^[A-Za-z0-9-]{1,39}$/.test(assigneeLogin)) { statusMessage = "Enter a valid GitHub username for assignment."; render(); return; }
    if (projectWorkflowRules.length >= 50) { statusMessage = "A project can have up to 50 local workflow rules."; render(); return; }
    projectWorkflowRules.push({ id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8), name, enabled: true, condition: condition as ProjectWorkflowRule["condition"], days, matchPriority, priorityOptionId, statusOptionId, assigneeLogin });
    statusMessage = persistProjectWorkflowRules() ? "Saved workflow rule." : "Could not save workflow rule in browser storage."; render();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-rule-toggle]").forEach((button) => button.addEventListener("click", () => { const rule = projectWorkflowRules.find((entry) => entry.id === button.dataset.ruleToggle); if (!rule) return; rule.enabled = !rule.enabled; persistProjectWorkflowRules(); render(); }));
  root.querySelectorAll<HTMLButtonElement>("[data-rule-delete]").forEach((button) => button.addEventListener("click", () => { projectWorkflowRules = projectWorkflowRules.filter((entry) => entry.id !== button.dataset.ruleDelete); persistProjectWorkflowRules(); render(); }));
  root.querySelector<HTMLButtonElement>('[data-action="github-workflow-run"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((entry) => entry.id === selectedProjectId); if (!project) throw new Error("Load and select a project first.");
    const rules = projectWorkflowRules.filter((rule) => rule.enabled); if (!rules.length) throw new Error("Enable at least one workflow rule first.");
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    const priorityField = project.fields.nodes.find((field) => field.name.toLowerCase() === "priority");
    const statusField = project.fields.nodes.find((field) => field.name.toLowerCase() === "status");
    if (rules.some((rule) => rule.condition !== "priority-is") && !dueField) throw new Error("Date-based rules require a Due date, Target date, or Deadline field.");
    if (rules.some((rule) => rule.condition === "priority-is") && !priorityField) throw new Error("Priority-match rules require a Priority field.");
    if (rules.some((rule) => rule.priorityOptionId) && !priorityField) throw new Error("Rules that set priority require a Priority field.");
    if (rules.some((rule) => rule.statusOptionId) && !statusField) throw new Error("Rules that set status require a Status field.");
    const assigneeIds = new Map<string, string>();
    for (const login of [...new Set(rules.map((rule) => rule.assigneeLogin).filter(Boolean))]) { const user = await githubGraphQL<{ user?: { id: string } | null }>("query($login:String!){user(login:$login){id}}", { login }); if (!user.user?.id) throw new Error("GitHub user not found: " + login); assigneeIds.set(login.toLowerCase(), user.user.id); }
    const today = new Date(); today.setUTCHours(0,0,0,0); const todayText = today.toISOString().slice(0,10); let updates = 0;
    for (const rule of rules) {
      const limit = new Date(today); limit.setUTCDate(limit.getUTCDate() + rule.days); const limitText = limit.toISOString().slice(0,10);
      const candidates = project.items.nodes.filter((item) => {
        if (item.isArchived || !item.content?.title || (item.content.state ?? "OPEN") === "CLOSED") return false;
        const priority = projectFieldValue(item, "Priority"); const due = dueField ? projectFieldValue(item, dueField.name).slice(0,10) : "";
        if (rule.condition === "priority-is") return priority.toLowerCase() === rule.matchPriority.toLowerCase();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return false;
        return rule.condition === "overdue" ? due < todayText : due >= todayText && due <= limitText;
      });
      for (const item of candidates) {
        let changed = false;
        if (rule.priorityOptionId && priorityField) { const option = priorityField.options.find((entry) => entry.id === rule.priorityOptionId); if (option && projectFieldValue(item, priorityField.name) !== option.name) { await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: item.id, field: priorityField.id, option: option.id }); changed = true; } }
        if (rule.statusOptionId && statusField) { const option = statusField.options.find((entry) => entry.id === rule.statusOptionId); if (option && projectFieldValue(item, statusField.name) !== option.name) { await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: item.id, field: statusField.id, option: option.id }); changed = true; } }
        if (rule.assigneeLogin && item.content?.id && (item.content.__typename === "Issue" || item.content.__typename === "PullRequest")) { const assigneeId = assigneeIds.get(rule.assigneeLogin.toLowerCase()); if (assigneeId) { await githubGraphQL("mutation($item:ID!,$assignee:ID!){addAssigneesToAssignable(input:{assignableId:$item,assigneeIds:[$assignee]}){assignable{id}}}", { item: item.content.id, assignee: assigneeId }); changed = true; } }
        if (changed) { updates++; recordProjectActivity(item.id, item.content?.title ?? "Project item", "Workflow rule: " + rule.name, "Applied configured status, priority, and/or assignee actions."); }
      }
    }
    await loadGitHubProjects(); statusMessage = "Workflow rules completed. Updated " + updates + " task(s).";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-recurring-save"]')?.addEventListener("click", () => {
    const title = root.querySelector<HTMLInputElement>("#github-recurring-title")?.value.trim() ?? ""; const body = root.querySelector<HTMLInputElement>("#github-recurring-body")?.value ?? "";
    const cadence = root.querySelector<HTMLSelectElement>("#github-recurring-cadence")?.value ?? "weekly"; const nextDate = root.querySelector<HTMLInputElement>("#github-recurring-next-date")?.value ?? ""; const priorityOptionId = root.querySelector<HTMLSelectElement>("#github-recurring-priority")?.value ?? "";
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) { statusMessage = "Enter a recurring task title and valid next date."; render(); return; }
    if (projectRecurringTasks.length >= 50) { statusMessage = "A project can have up to 50 recurring task templates."; render(); return; }
    projectRecurringTasks.push({ id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8), title, body, cadence: cadence as ProjectRecurringTask["cadence"], nextDate, priorityOptionId });
    statusMessage = persistProjectRecurringTasks() ? "Saved recurring task template." : "Could not save recurring task in browser storage."; render();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-recurring-delete]").forEach((button) => button.addEventListener("click", () => { projectRecurringTasks = projectRecurringTasks.filter((task) => task.id !== button.dataset.recurringDelete); persistProjectRecurringTasks(); render(); }));
  root.querySelector<HTMLButtonElement>('[data-action="github-recurring-run"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((entry) => entry.id === selectedProjectId); if (!project) throw new Error("Load and select a project first.");
    const today = new Date().toISOString().slice(0,10); const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name)); let createdCount = 0;
    for (const task of projectRecurringTasks) {
      if (task.nextDate > today) continue;
      const created = await githubGraphQL<{ addProjectV2DraftIssue?: { projectItem?: { id?: string } } }>("mutation($project:ID!,$title:String!,$body:String!){addProjectV2DraftIssue(input:{projectId:$project,title:$title,body:$body}){projectItem{id}}}", { project: project.id, title: task.title, body: task.body });
      const itemId = created.addProjectV2DraftIssue?.projectItem?.id; if (!itemId) throw new Error("GitHub did not return the recurring Draft Issue ID.");
      if (task.priorityOptionId) { const priorityField = project.fields.nodes.find((field) => field.name.toLowerCase() === "priority"); if (priorityField?.options.some((option) => option.id === task.priorityOptionId)) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: itemId, field: priorityField.id, option: task.priorityOptionId }); }
      if (dueField) await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$date:Date!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{date:$date}}){projectV2Item{id}}}", { project: project.id, item: itemId, field: dueField.id, date: task.nextDate });
      recordProjectActivity(itemId, task.title, "Recurring task created", "Created Draft Issue; next occurrence scheduled for " + advanceRecurringDate(task.nextDate, task.cadence) + ".");
      let next = advanceRecurringDate(task.nextDate, task.cadence); while (next <= today) next = advanceRecurringDate(next, task.cadence); task.nextDate = next; createdCount++;
      persistProjectRecurringTasks();
    }
    await loadGitHubProjects(); statusMessage = "Created " + createdCount + " recurring Draft Issue(s).";
  }));
  const automationButton = root.querySelector<HTMLButtonElement>('[data-action="github-overdue-automation"]');
  if (automationButton && !automationButton.dataset.bound) { automationButton.dataset.bound = "true"; automationButton.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((entry) => entry.id === selectedProjectId);
    if (!project) throw new Error("Load and select a project first.");
    const dueField = project.fields.nodes.find((field) => /due date|target date|deadline/i.test(field.name));
    const priorityField = project.fields.nodes.find((field) => field.name.toLowerCase() === "priority");
    const optionId = root.querySelector<HTMLSelectElement>("#github-overdue-priority")?.value ?? "";
    if (!dueField) throw new Error("Add a Due date, Target date, or Deadline date field first.");
    if (!priorityField || !optionId) throw new Error("Add a Priority single-select field and choose a priority.");
    const option = priorityField.options.find((entry) => entry.id === optionId);
    if (!option) throw new Error("The selected priority option is no longer available.");
    const today = new Date().toISOString().slice(0, 10);
    const overdueItems = project.items.nodes.filter((item) => !item.isArchived && item.content?.title && (item.content.state ?? "OPEN") !== "CLOSED" && /^\d{4}-\d{2}-\d{2}/.test(projectFieldValue(item, dueField.name)) && projectFieldValue(item, dueField.name).slice(0, 10) < today && projectFieldValue(item, "Priority") !== option.name);
    if (!overdueItems.length) { statusMessage = "No overdue active items need this priority."; return; }
    for (const item of overdueItems) {
      await githubGraphQL("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}", { project: project.id, item: item.id, field: priorityField.id, option: optionId });
      recordProjectActivity(item.id, item.content?.title ?? "Project item", "Overdue automation", "Priority set to " + option.name + " because the due date has passed.");
    }
    await loadGitHubProjects();
    statusMessage = "Applied " + option.name + " priority to " + overdueItems.length + " overdue item(s).";
  })); }
  const activityFilterInput = root.querySelector<HTMLInputElement>("#github-project-activity-filter");
  if (activityFilterInput && !activityFilterInput.dataset.bound) { activityFilterInput.dataset.bound = "true"; activityFilterInput.addEventListener("input", (event) => {
    projectActivityFilter = (event.currentTarget as HTMLInputElement).value;
    const list = root.querySelector<HTMLDivElement>("#github-project-activity-list"); if (list) list.innerHTML = renderProjectActivity();
  }); }
  const activityClearButton = root.querySelector<HTMLButtonElement>('[data-action="github-project-activity-clear"]');
  if (activityClearButton && !activityClearButton.dataset.bound) { activityClearButton.dataset.bound = "true"; activityClearButton.addEventListener("click", () => {
    if (!window.confirm("Clear the local activity history for this project? This does not change GitHub data.")) return;
    projectActivity = [];
    try { if (typeof localStorage !== "undefined" && selectedProjectId) localStorage.removeItem(projectActivityStorageKey()); } catch { /* ignore storage errors */ }
    const list = root.querySelector<HTMLDivElement>("#github-project-activity-list"); if (list) list.innerHTML = renderProjectActivity();
    statusMessage = "Cleared local project activity history.";
  }); }
}

function renderMilestoneItems(): string {
  return issueMilestones.length ? issueMilestones.map((item) => {
    const total = (item.open_issues ?? 0) + (item.closed_issues ?? 0);
    const percent = total ? Math.round((item.closed_issues ?? 0) / total * 100) : 0;
    return `<article class="code-github-item"><strong>#${item.number} · ${escapeHtml(item.title)}</strong><small>${escapeHtml(item.state)} · ${item.closed_issues ?? 0}/${total} closed · ${percent}% complete${item.due_on ? " · Due " + escapeHtml(item.due_on.slice(0, 10)) : ""}</small><div class="code-github-issue-filters"><button type="button" class="small-action" data-action="github-milestone-edit" data-number="${item.number}">Edit</button><button type="button" class="small-action" data-action="github-milestone-toggle" data-number="${item.number}" data-state="${item.state}">${item.state === "open" ? "Close" : "Reopen"}</button><button type="button" class="small-action" data-action="github-milestone-delete" data-number="${item.number}">Delete</button></div></article>`;
  }).join("") : `<small class="code-git-hint">No milestones loaded. Refresh repository metadata.</small>`;
}

function renderRepoLabels(): string {
  return issueLabels.length ? issueLabels.map((item) => `<article class="code-github-item"><strong><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#${escapeHtml(item.color ?? "ededed")}"></span> ${escapeHtml(item.name)}</strong><small>${escapeHtml(item.description ?? "No description")}</small><div class="code-github-issue-filters"><button type="button" class="small-action" data-action="github-label-edit" data-name="${escapeHtml(item.name)}">Edit</button><button type="button" class="small-action" data-action="github-label-delete" data-name="${escapeHtml(item.name)}">Delete</button></div></article>`).join("") : `<small class="code-git-hint">No labels loaded. Refresh repository metadata.</small>`;
}
function renderDiscussionComments(): string {
  return discussionComments.length ? discussionComments.map((comment) => `<article class="code-github-item"><strong>${escapeHtml(comment.user?.login ?? "Unknown")} · ${escapeHtml(comment.created_at ?? "")}</strong><p>${escapeHtml(comment.body)}</p></article>`).join("") : `<small class="code-git-hint">Load a pull request to view its conversation.</small>`;
}

function renderNotifications(): string {
  const visible = notifications.filter((item) => !unreadNotificationsOnly || item.unread);
  return visible.length ? visible.map((item) => `<article class="code-github-item"><a href="${escapeHtml(item.repository.html_url)}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(item.subject.title)}</strong></a><small>${escapeHtml(item.repository.full_name)} · ${escapeHtml(item.subject.type)} · ${escapeHtml(item.reason)} · ${escapeHtml(item.updated_at)}</small><button type="button" class="small-action" data-action="github-notification-read" data-thread-id="${escapeHtml(item.id)}" ${item.unread ? "" : "disabled"}>Mark read</button></article>`).join("") : `<small class="code-git-hint">No notifications to show. Refresh after connecting.</small>`;
}
function renderReviewThreads(): string {
  return reviewThreads.length ? reviewThreads.map((thread) => `<article class="code-github-item"><strong>${escapeHtml(thread.path)}${thread.line ? ":" + thread.line : ""} · ${thread.isResolved ? "Resolved" : "Unresolved"}</strong>${thread.comments.nodes.map((comment) => `<p><b>${escapeHtml(comment.author?.login ?? "Unknown")}</b>: ${escapeHtml(comment.body)}</p>`).join("")}${thread.isResolved ? "" : `<button type="button" class="small-action" data-action="github-thread-resolve" data-thread-id="${escapeHtml(thread.id)}">Resolve thread</button>`}</article>`).join("") : `<small class="code-git-hint">Load a pull request to inspect inline review threads.</small>`;
}

function renderIssueItems(items: RemoteIssue[], empty: string): string {
  const query = issueFilterText.trim().toLowerCase();
  const visible = items.filter((item) => !query || [item.title, item.user?.login ?? "", ...(item.labels ?? []).map((label) => label.name), ...(item.assignees ?? []).map((person) => person.login)].join(" ").toLowerCase().includes(query));
  return visible.length ? visible.slice(0, 50).map((item) => '<article class="code-github-item"><a href="' + escapeHtml(item.html_url) + '" target="_blank" rel="noopener noreferrer"><strong>#' + item.number + ' · ' + escapeHtml(item.title) + '</strong></a><small>' + escapeHtml(item.state) + ' · ' + escapeHtml(item.user?.login ?? "") + ' · Labels: ' + escapeHtml((item.labels ?? []).map((label) => label.name).join(", ") || "none") + ' · Assignees: ' + escapeHtml((item.assignees ?? []).map((person) => person.login).join(", ") || "none") + (item.milestone ? ' · Milestone: ' + escapeHtml(item.milestone.title) : "") + '</small></article>').join("") : '<small class="code-git-hint">' + escapeHtml(empty) + '</small>';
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
  root.querySelector<HTMLButtonElement>('[data-action="github-releases-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    githubReleases = await api<GitHubRelease[]>("/repos/" + repoPath() + "/releases?per_page=100");
    if (!githubReleases.some((release) => release.tag_name === releaseBaseTag && !release.draft && !release.prerelease)) releaseBaseTag = githubReleases.find((release) => !release.draft && !release.prerelease)?.tag_name ?? "";
    statusMessage = "Loaded " + githubReleases.length + " GitHub release(s).";
  }));
  root.querySelector<HTMLSelectElement>("#github-release-base-tag")?.addEventListener("change", (event) => { releaseBaseTag = (event.currentTarget as HTMLSelectElement).value; });
  root.querySelector<HTMLButtonElement>('[data-action="github-release-generate-notes"]')?.addEventListener("click", () => void withBusy(render, async () => { await generateReleaseNotes(root); }));
  root.querySelector<HTMLTextAreaElement>("#github-release-notes")?.addEventListener("input", (event) => { generatedReleaseNotes = (event.currentTarget as HTMLTextAreaElement).value; });
  root.querySelector<HTMLInputElement>("#github-release-tag")?.addEventListener("input", (event) => { suggestedReleaseTag = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLButtonElement>('[data-action="github-release-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const tag_name = root.querySelector<HTMLInputElement>("#github-release-tag")?.value.trim() ?? "";
    const name = root.querySelector<HTMLInputElement>("#github-release-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-release-notes")?.value ?? "";
    const draft = root.querySelector<HTMLInputElement>("#github-release-draft")?.checked ?? true;
    const prerelease = root.querySelector<HTMLInputElement>("#github-release-prerelease")?.checked ?? false;
    if (!/^[A-Za-z0-9._/-]{1,100}$/.test(tag_name) || tag_name.startsWith("/") || tag_name.includes("..")) throw new Error("Enter a valid release tag name.");
    const release = await api<GitHubRelease>("/repos/" + repoPath() + "/releases", { method: "POST", body: JSON.stringify({ tag_name, name: name || tag_name, body, draft, prerelease, generate_release_notes: !body.trim() }) });
    githubReleases = [release, ...githubReleases.filter((entry) => entry.id !== release.id)];
    generatedReleaseNotes = ""; suggestedReleaseTag = ""; releaseCompareSummary = ""; releaseBaseTag = "";
    statusMessage = (draft ? "Created draft release " : "Published release ") + release.tag_name + ".";
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-release-delete"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const id = Number(button.dataset.releaseId); const release = githubReleases.find((entry) => entry.id === id);
    if (!Number.isSafeInteger(id) || !release) throw new Error("Select a loaded release first.");
    if (!window.confirm("Delete GitHub release " + release.tag_name + "? This cannot be undone.")) return;
    await api("/repos/" + repoPath() + "/releases/" + id, { method: "DELETE" });
    githubReleases = githubReleases.filter((entry) => entry.id !== id);
    statusMessage = "Deleted release " + release.tag_name + ". The Git tag is not deleted.";
  })));

  root.querySelector<HTMLSelectElement>("#github-project-owner-type")?.addEventListener("change", (event) => { projectOwnerType = (event.currentTarget as HTMLSelectElement).value as "user" | "organization"; });
  root.querySelector<HTMLInputElement>("#github-project-owner")?.addEventListener("input", (event) => { projectOwner = (event.currentTarget as HTMLInputElement).value; });
  root.querySelector<HTMLSelectElement>("#github-project-view")?.addEventListener("change", (event) => { projectView = (event.currentTarget as HTMLSelectElement).value as "board" | "table" | "roadmap"; const board = root.querySelector<HTMLDivElement>("#github-project-board"); if (board) board.innerHTML = renderGitHubProjectItems(); bindProjectStatusEvents(root, render); });
  root.querySelector<HTMLInputElement>("#github-project-filter")?.addEventListener("input", (event) => { projectFilter = (event.currentTarget as HTMLInputElement).value; const board = root.querySelector<HTMLDivElement>("#github-project-board"); if (board) board.innerHTML = renderGitHubProjectItems(); bindProjectStatusEvents(root, render); });
  root.querySelector<HTMLSelectElement>("#github-project-priority-filter")?.addEventListener("change", (event) => { projectPriorityFilter = (event.currentTarget as HTMLSelectElement).value; const board = root.querySelector<HTMLDivElement>("#github-project-board"); if (board) board.innerHTML = renderGitHubProjectItems(); bindProjectStatusEvents(root, render); });
  root.querySelector<HTMLSelectElement>("#github-project-sprint-filter")?.addEventListener("change", (event) => { projectSprintFilter = (event.currentTarget as HTMLSelectElement).value; const board = root.querySelector<HTMLDivElement>("#github-project-board"); if (board) board.innerHTML = renderGitHubProjectItems(); bindProjectStatusEvents(root, render); });
  root.querySelector<HTMLButtonElement>('[data-action="github-project-draft-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((item) => item.id === selectedProjectId);
    const title = root.querySelector<HTMLInputElement>("#github-project-draft-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLInputElement>("#github-project-draft-body")?.value ?? "";
    if (!project || !title) throw new Error("Select a project and enter a draft issue title.");
    await githubGraphQL("mutation($project:ID!,$title:String!,$body:String!){addProjectV2DraftIssue(input:{projectId:$project,title:$title,body:$body}){projectItem{id}}}", { project: project.id, title, body });
    await loadGitHubProjects();
    statusMessage = "Created a draft issue in " + project.title + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-project-field-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((item) => item.id === selectedProjectId);
    const name = root.querySelector<HTMLInputElement>("#github-project-field-name")?.value.trim() ?? "";
    const dataType = root.querySelector<HTMLSelectElement>("#github-project-field-type")?.value ?? "TEXT";
    const optionsText = root.querySelector<HTMLInputElement>("#github-project-field-options")?.value ?? "";
    if (!project || !name) throw new Error("Select a project and enter a field name.");
    const input: Record<string, unknown> = { projectId: project.id, name, dataType };
    if (dataType === "SINGLE_SELECT") { const options = optionsText.split(",").map((value) => value.trim()).filter(Boolean); if (options.length < 2 || options.length > 25) throw new Error("Single-select fields need 2–25 comma-separated options."); input.singleSelectOptions = options.map((option) => ({ name: option })); }
    await githubGraphQL("mutation($input:CreateProjectV2FieldInput!){createProjectV2Field(input:$input){projectV2Field{id name}}}", { input });
    await loadGitHubProjects();
    statusMessage = "Created custom field " + name + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-projects-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    await loadGitHubProjects();
    statusMessage = "Loaded " + githubProjects.length + " GitHub Project(s).";
  }));
  root.querySelector<HTMLSelectElement>("#github-project-select")?.addEventListener("change", (event) => {
    selectedProjectId = (event.currentTarget as HTMLSelectElement).value;
    loadProjectTaskTemplates(); loadProjectActivity(); loadProjectWorkflowData();
    selectedProjectItems.clear();
    projectSprintFilter = "all";
    const board = root.querySelector<HTMLDivElement>("#github-project-board");
    if (board) board.innerHTML = renderGitHubProjectItems();
    const activityList = root.querySelector<HTMLDivElement>("#github-project-activity-list"); if (activityList) activityList.innerHTML = renderProjectActivity();
    bindProjectStatusEvents(root, render);
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-project-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const title = root.querySelector<HTMLInputElement>("#github-project-create-title")?.value.trim() ?? "";
    const description = root.querySelector<HTMLInputElement>("#github-project-create-description")?.value.trim() ?? "";
    if (!title) throw new Error("Project title is required.");
    const ownerLogin = projectOwner.trim() || authenticatedUser!.login;
    let ownerId: string | undefined;
    if (projectOwnerType === "organization") {
      const ownerData = await githubGraphQL<{ organization?: { id: string } | null }>("query($login:String!){organization(login:$login){id}}", { login: ownerLogin });
      ownerId = ownerData.organization?.id;
    } else {
      const ownerData = await githubGraphQL<{ user?: { id: string } | null }>("query($login:String!){user(login:$login){id}}", { login: ownerLogin });
      ownerId = ownerData.user?.id;
    }
    if (!ownerId) throw new Error("GitHub could not find this project owner or you lack access.");
    const result = await githubGraphQL<{ createProjectV2?: { projectV2?: { id: string; number: number; title: string; shortDescription?: string | null; url: string; closed: boolean } | null } | null }>("mutation($owner:ID!,$title:String!,$description:String!){createProjectV2(input:{ownerId:$owner,title:$title,shortDescription:$description}){projectV2{id number title shortDescription url closed}}}", { owner: ownerId, title, description });
    if (!result.createProjectV2?.projectV2) throw new Error("GitHub did not return the created project.");
    await loadGitHubProjects();
    selectedProjectId = result.createProjectV2.projectV2.id;
    statusMessage = "Created GitHub Project #" + result.createProjectV2.projectV2.number + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-project-edit"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((item) => item.id === selectedProjectId);
    if (!project) throw new Error("Load and select a project first.");
    const title = root.querySelector<HTMLInputElement>("#github-project-edit-title")?.value.trim() || project.title;
    const description = root.querySelector<HTMLInputElement>("#github-project-edit-description")?.value.trim() ?? project.shortDescription ?? "";
    await githubGraphQL("mutation($id:ID!,$title:String!,$description:String!){updateProjectV2(input:{projectId:$id,title:$title,shortDescription:$description}){projectV2{id}}}", { id: project.id, title, description });
    await loadGitHubProjects();
    statusMessage = "Updated project " + title + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-project-add-issue"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const project = githubProjects.find((item) => item.id === selectedProjectId);
    if (!project) throw new Error("Load and select a project first.");
    const number = Number(root.querySelector<HTMLInputElement>("#github-project-issue-number")?.value);
    if (!Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid issue number.");
    const issue = await api<{ node_id: string }>(`/repos/${repoPath()}/issues/${number}`);
    await githubGraphQL("mutation($project:ID!,$content:ID!){addProjectV2ItemById(input:{projectId:$project,contentId:$content}){item{id}}}", { project: project.id, content: issue.node_id });
    await loadGitHubProjects();
    statusMessage = "Added issue #" + number + " to " + project.title + ".";
  }));
  bindProjectStatusEvents(root, render);
  root.querySelector<HTMLButtonElement>('[data-action="github-repositories"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const repos = await listAccessibleGitHubRepositories();
    statusMessage = "Accessible repositories (" + repos.length + "): " + repos.slice(0, 8).map((repo) => repo.full_name).join(", ");
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-security-create-issue"]').forEach((button) => button.addEventListener("click", () => {
    const kind = button.dataset.alertKind;
    const number = Number(button.dataset.alertNumber);
    const dependabot = kind === "dependabot" ? githubDependabotAlerts.find((item) => item.number === number) : undefined;
    const code = kind === "code" ? githubCodeScanningAlerts.find((item) => item.number === number) : undefined;
    const secret = kind === "secret" ? githubSecretScanningAlerts.find((item) => item.number === number) : undefined;
    const title = dependabot ? "Remediate dependency vulnerability: " + (dependabot.dependency?.package?.name || "package") : code ? "Fix code scanning alert: " + (code.rule?.description || code.rule?.id || ("#" + number)) : secret ? "Investigate secret exposure: " + (secret.secret_type_display_name || secret.secret_type || ("alert #" + number)) : "";
    if (!title || !window.confirm("Create a GitHub issue for this security finding?")) return;
    const details = dependabot ? ["Dependabot alert #" + number, "Package: " + (dependabot.dependency?.package?.name || "unknown"), "Affected versions: " + (dependabot.security_vulnerability?.vulnerable_version_range || "unknown"), "First patched version: " + (dependabot.security_vulnerability?.first_patched_version?.identifier || "Not provided"), "Severity: " + (dependabot.security_advisory?.severity || "unknown"), "Advisory: " + (dependabot.security_advisory?.summary || "Not provided"), "Alert: " + dependabot.html_url] : code ? ["Code scanning alert #" + number, "Rule: " + (code.rule?.id || "unknown"), "Finding: " + (code.rule?.description || "Not provided"), "Tool: " + (code.tool?.name || "unknown"), "Location: " + (code.most_recent_instance?.location?.path || "unknown") + (code.most_recent_instance?.location?.start_line ? ":" + code.most_recent_instance.location.start_line : ""), "Alert: " + code.html_url] : ["Secret scanning alert #" + number, "Secret type: " + (secret?.secret_type_display_name || secret?.secret_type || "unknown"), "State: " + (secret?.state || "unknown"), "Do not copy or expose the secret value. Revoke or rotate the credential, investigate usage, and remove it from repository history where appropriate.", "Alert: " + (secret?.html_url || "")];
    const body = ["## Security finding", "", ...details.map((line) => "- " + line), "", "## Remediation checklist", "- [ ] Confirm the finding and affected scope.", "- [ ] Apply the vendor-recommended patch or rotate/revoke exposed credentials.", "- [ ] Add or update regression/security tests.", "- [ ] Verify the alert is resolved in GitHub.", "", "Created from Project Astral Security Center."].join("\n");
    void withBusy(render, async () => {
      const issue = await api<{ html_url: string }>("/repos/" + repoPath() + "/issues", { method: "POST", body: JSON.stringify({ title, body, labels: [] }) });
      statusMessage = "Created remediation issue: " + issue.html_url;
    });
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-security-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    await loadGitHubSecurityCenter(repoPath());
    statusMessage = "Loaded security data: " + githubDependabotAlerts.length + " Dependabot, " + githubCodeScanningAlerts.length + " code scanning and " + githubSecretScanningAlerts.length + " secret scanning alert(s).";
  }));
  root.querySelector<HTMLSelectElement>("#github-security-state")?.addEventListener("change", (event) => { githubSecurityStateFilter = (event.currentTarget as HTMLSelectElement).value; render(); });
  root.querySelector<HTMLSelectElement>("#github-security-severity")?.addEventListener("change", (event) => { githubSecuritySeverityFilter = (event.currentTarget as HTMLSelectElement).value; render(); });
  for (const [action, endpoint, payload, label] of [
    ["github-security-dependabot-dismiss", "dependabot/alerts", { state: "dismissed", dismissed_reason: "no_bandwidth" }, "Dismiss Dependabot alert"],
    ["github-security-dependabot-reopen", "dependabot/alerts", { state: "open" }, "Reopen Dependabot alert"],
    ["github-security-code-dismiss", "code-scanning/alerts", { state: "dismissed", dismissed_reason: "false positive" }, "Dismiss code scanning alert"],
    ["github-security-code-reopen", "code-scanning/alerts", { state: "open" }, "Reopen code scanning alert"]
  ] as Array<[string, string, Record<string, string>, string]>) {
    root.querySelectorAll<HTMLButtonElement>('[data-action="' + action + '"]').forEach((button) => button.addEventListener("click", () => {
      const number = Number(button.dataset.alertNumber);
      if (!Number.isSafeInteger(number) || number < 1 || !window.confirm(label + " #" + number + "? This changes the alert state on GitHub.")) return;
      void withBusy(render, async () => {
        await api("/repos/" + repoPath() + "/" + endpoint + "/" + number, { method: "PATCH", body: JSON.stringify(payload) });
        await loadGitHubSecurityCenter(repoPath());
        statusMessage = label + " #" + number + ".";
      });
    }));
  }
  root.querySelector<HTMLButtonElement>('[data-action="github-actions"]')?.addEventListener("click", () => void withBusy(render, async () => {
    await Promise.all([loadGitHubActionsCenter(repoPath()), loadGitHubDeployments(repoPath())]);
    statusMessage = "Loaded " + githubActionsWorkflows.length + " workflow(s), " + githubActionsRuns.length + " recent Actions run(s), and " + githubDeployments.length + " deployment(s).";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-actions-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    await Promise.all([loadGitHubActionsCenter(repoPath()), loadGitHubDeployments(repoPath())]);
    statusMessage = "Refreshed workflows, run history and deployment history.";
  }));
  root.querySelector<HTMLSelectElement>("#github-actions-workflow-filter")?.addEventListener("change", (event) => { githubActionsSelectedWorkflow = (event.currentTarget as HTMLSelectElement).value; render(); });
  root.querySelector<HTMLSelectElement>("#github-actions-status-filter")?.addEventListener("change", (event) => { githubActionsStatusFilter = (event.currentTarget as HTMLSelectElement).value; render(); });
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-actions-run"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const runId = Number(button.dataset.runId);
    if (!Number.isSafeInteger(runId) || runId < 1) throw new Error("Invalid workflow run ID.");
    const result = await api<{ jobs: GitHubActionsJob[] }>("/repos/" + repoPath() + "/actions/runs/" + runId + "/jobs?per_page=100");
    githubActionsSelectedRun = runId; githubActionsJobs = result.jobs ?? []; githubActionsLogJob = 0; githubActionsLogText = "";
    await loadGitHubActionsArtifacts(repoPath(), runId);
    statusMessage = "Loaded " + githubActionsJobs.length + " job(s) for workflow run #" + runId + ".";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-actions-log"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const jobId = Number(button.dataset.jobId);
    githubActionsLogText = await fetchGitHubActionsJobLogs(repoPath(), jobId); githubActionsLogJob = jobId;
    statusMessage = "Loaded logs for job #" + jobId + ".";
  })));
  root.querySelector<HTMLButtonElement>('[data-action="github-deployments-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    await loadGitHubDeployments(repoPath());
    statusMessage = "Loaded " + githubDeployments.length + " deployment record(s).";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-actions-log-clear"]')?.addEventListener("click", () => { githubActionsLogText = ""; githubActionsLogJob = 0; render(); });
  root.querySelector<HTMLButtonElement>('[data-action="github-actions-rerun-failed"]')?.addEventListener("click", () => {
    const runId = Number(root.querySelector<HTMLButtonElement>('[data-action="github-actions-rerun-failed"]')?.dataset.runId);
    if (!Number.isSafeInteger(runId) || runId < 1 || !window.confirm("Rerun all failed jobs in workflow run #" + runId + "?")) return;
    void withBusy(render, async () => { await api("/repos/" + repoPath() + "/actions/runs/" + runId + "/rerun-failed-jobs", { method: "POST" }); await loadGitHubActionsCenter(repoPath()); statusMessage = "Requested rerun of failed jobs for workflow run #" + runId + "."; });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-actions-rerun-job"]').forEach((button) => button.addEventListener("click", () => {
    const jobId = Number(button.dataset.jobId);
    if (!Number.isSafeInteger(jobId) || jobId < 1 || !window.confirm("Rerun failed/cancelled job #" + jobId + "?")) return;
    void withBusy(render, async () => { await api("/repos/" + repoPath() + "/actions/jobs/" + jobId + "/rerun", { method: "POST" }); statusMessage = "Requested rerun for job #" + jobId + "."; await loadGitHubActionsCenter(repoPath()); });
  }));


  root.querySelector<HTMLInputElement>("#github-notifications-unread")?.addEventListener("change", (event) => {
    unreadNotificationsOnly = (event.currentTarget as HTMLInputElement).checked;
    render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-notifications-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    notifications = await listGitHubNotifications();
    statusMessage = "Loaded " + notifications.length + " GitHub notification(s).";
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-notification-read"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const id = button.dataset.threadId ?? "";
    await markGitHubNotificationRead(id);
    notifications = notifications.map((item) => item.id === id ? { ...item, unread: false } : item);
    statusMessage = "Notification marked as read.";
  })));
  root.querySelector<HTMLButtonElement>('[data-action="github-threads-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(root.querySelector<HTMLInputElement>("#github-thread-number")?.value);
    reviewThreads = await listGitHubReviewThreads(repoPath(), number);
    statusMessage = "Loaded " + reviewThreads.length + " inline review thread(s) for PR #" + number + ".";
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-thread-resolve"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const id = button.dataset.threadId ?? "";
    await resolveGitHubReviewThread(id);
    reviewThreads = reviewThreads.map((thread) => thread.id === id ? { ...thread, isResolved: true } : thread);
    statusMessage = "Review thread resolved.";
  })));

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
  root.querySelector<HTMLButtonElement>('[data-action="github-metadata-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const [milestones, labels] = await Promise.all([
      api<RepoMilestone[]>(`/repos/${slug}/milestones?state=all&per_page=100`),
      api<RepoLabel[]>(`/repos/${slug}/labels?per_page=100`),
    ]);
    issueMilestones = milestones;
    issueLabels = labels;
    statusMessage = `Loaded ${milestones.length} milestone(s) and ${labels.length} label(s).`;
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-milestone-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const title = root.querySelector<HTMLInputElement>("#github-milestone-title")?.value.trim() ?? "";
    const description = root.querySelector<HTMLTextAreaElement>("#github-milestone-description")?.value ?? "";
    const due = root.querySelector<HTMLInputElement>("#github-milestone-due")?.value ?? "";
    if (!title) throw new Error("Milestone title is required.");
    const created = await api<RepoMilestone>("/repos/" + repoPath() + "/milestones", { method: "POST", body: JSON.stringify({ title, description, due_on: due ? new Date(due + "T23:59:59Z").toISOString() : null }) });
    issueMilestones = [created, ...issueMilestones];
    statusMessage = "Created milestone #" + created.number + ".";
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-milestone-edit"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(button.dataset.number);
    const current = issueMilestones.find((item) => item.number === number);
    if (!current) throw new Error("Milestone is no longer loaded.");
    const title = window.prompt("Milestone title", current.title);
    if (title === null) return;
    if (!title.trim()) throw new Error("Milestone title cannot be empty.");
    const description = window.prompt("Milestone description", current.description ?? "");
    if (description === null) return;
    const due = window.prompt("Due date (YYYY-MM-DD), or leave blank", current.due_on?.slice(0, 10) ?? "");
    if (due === null) return;
    const payload: Record<string, unknown> = { title: title.trim(), description };
    if (due.trim()) { if (!/^\d{4}-\d{2}-\d{2}$/.test(due.trim()) || Number.isNaN(Date.parse(due.trim()))) throw new Error("Use a valid YYYY-MM-DD due date."); payload.due_on = new Date(due.trim() + "T23:59:59Z").toISOString(); } else payload.due_on = null;
    const updated = await api<RepoMilestone>("/repos/" + repoPath() + "/milestones/" + number, { method: "PATCH", body: JSON.stringify(payload) });
    issueMilestones = issueMilestones.map((item) => item.number === number ? updated : item);
    statusMessage = "Updated milestone #" + number + ".";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-milestone-toggle"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(button.dataset.number);
    const state = button.dataset.state === "open" ? "closed" : "open";
    const updated = await api<RepoMilestone>("/repos/" + repoPath() + "/milestones/" + number, { method: "PATCH", body: JSON.stringify({ state }) });
    issueMilestones = issueMilestones.map((item) => item.number === number ? updated : item);
    statusMessage = "Milestone #" + number + " " + state + ".";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-milestone-delete"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(button.dataset.number);
    if (!window.confirm("Delete milestone #" + number + "? Issues assigned to it will become unassigned.")) return;
    await api("/repos/" + repoPath() + "/milestones/" + number, { method: "DELETE" });
    issueMilestones = issueMilestones.filter((item) => item.number !== number);
    statusMessage = "Deleted milestone #" + number + ".";
  })));
  root.querySelector<HTMLButtonElement>('[data-action="github-label-create"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const name = root.querySelector<HTMLInputElement>("#github-label-name")?.value.trim() ?? "";
    const color = (root.querySelector<HTMLInputElement>("#github-label-color")?.value.trim() ?? "ededed").replace(/^#/, "");
    const description = root.querySelector<HTMLInputElement>("#github-label-description")?.value ?? "";
    if (!name) throw new Error("Label name is required.");
    if (!/^[0-9a-fA-F]{6}$/.test(color)) throw new Error("Label color must be six hexadecimal characters.");
    const created = await api<RepoLabel>("/repos/" + repoPath() + "/labels", { method: "POST", body: JSON.stringify({ name, color, description }) });
    issueLabels = [...issueLabels.filter((item) => item.name !== created.name), created];
    statusMessage = "Created label " + created.name + ".";
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-label-edit"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const oldName = button.dataset.name ?? "";
    const current = issueLabels.find((item) => item.name === oldName);
    if (!current) throw new Error("Label is no longer loaded.");
    const name = window.prompt("Label name", current.name);
    if (name === null) return;
    if (!name.trim()) throw new Error("Label name cannot be empty.");
    const color = window.prompt("Six-digit hex color (without #)", current.color ?? "ededed");
    if (color === null) return;
    if (!/^[0-9a-fA-F]{6}$/.test(color.trim())) throw new Error("Label color must be six hexadecimal characters.");
    const description = window.prompt("Label description", current.description ?? "");
    if (description === null) return;
    const updated = await api<RepoLabel>("/repos/" + repoPath() + "/labels/" + encodeURIComponent(oldName), { method: "PATCH", body: JSON.stringify({ new_name: name.trim(), color: color.trim(), description }) });
    issueLabels = [...issueLabels.filter((item) => item.name !== oldName && item.name !== updated.name), updated];
    statusMessage = "Updated label " + updated.name + ".";
  })));
  root.querySelectorAll<HTMLButtonElement>('[data-action="github-label-delete"]').forEach((button) => button.addEventListener("click", () => void withBusy(render, async () => {
    const name = button.dataset.name ?? "";
    if (!window.confirm("Delete label “" + name + "” from this repository?")) return;
    await api("/repos/" + repoPath() + "/labels/" + encodeURIComponent(name), { method: "DELETE" });
    issueLabels = issueLabels.filter((item) => item.name !== name);
    statusMessage = "Deleted label " + name + ".";
  })));
  root.querySelector<HTMLButtonElement>('[data-action="github-milestone-assign"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(root.querySelector<HTMLInputElement>("#github-milestone-issue-number")?.value);
    const milestoneValue = root.querySelector<HTMLSelectElement>("#github-milestone-issue-select")?.value ?? "";
    if (!Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid issue number.");
    await api("/repos/" + repoPath() + "/issues/" + number, { method: "PATCH", body: JSON.stringify({ milestone: milestoneValue ? Number(milestoneValue) : null }) });
    statusMessage = milestoneValue ? "Assigned issue #" + number + " to milestone #" + milestoneValue + "." : "Detached issue #" + number + " from its milestone.";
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
    notifications = [];
    reviewThreads = [];
    issueLabels = [];
    issueMilestones = [];
    githubProjects = [];
    selectedProjectId = "";
    projectOwner = ""; projectOwnerType = "user"; projectFilter = ""; projectPriorityFilter = "all"; projectView = "board"; projectArchiveFilter = "active"; selectedProjectItems.clear();
    openIssues = [];
    githubProjects = []; selectedProjectId = "";
    statusMessage = "Disconnected. The in-memory token has been cleared.";
    render();
  });
  root.querySelector<HTMLButtonElement>('[data-action="github-load"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const [prs, issues, labels, milestones] = await Promise.all([
      api<RemoteItem[]>(`/repos/${slug}/pulls?state=open&per_page=20`),
      api<RemoteIssue[]>(`/repos/${slug}/issues?state=${issueFilterState}&per_page=100`),
      api<RepoLabel[]>(`/repos/${slug}/labels?per_page=100`),
      api<RepoMilestone[]>(`/repos/${slug}/milestones?state=all&per_page=100`),
    ]);
    openPullRequests = prs;
    openIssues = issues.filter((item) => !(item as RemoteIssue & { pull_request?: unknown }).pull_request);
    issueLabels = labels;
    issueMilestones = milestones;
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
  root.querySelector<HTMLButtonElement>('[data-action="github-issues-refresh"]')?.addEventListener("click", () => void withBusy(render, async () => {
    issueFilterState = (root.querySelector<HTMLSelectElement>("#github-issue-state")?.value || "open") as "open" | "closed" | "all";
    issueFilterText = root.querySelector<HTMLInputElement>("#github-issue-filter")?.value ?? "";
    const items = await api<RemoteIssue[]>("/repos/" + repoPath() + "/issues?state=" + issueFilterState + "&per_page=100");
    openIssues = items.filter((item) => !(item as RemoteIssue & { pull_request?: unknown }).pull_request);
    statusMessage = "Loaded " + openIssues.length + " issue(s).";
  }));
  root.querySelector<HTMLSelectElement>("#github-issue-state")?.addEventListener("change", (event) => { issueFilterState = (event.currentTarget as HTMLSelectElement).value as "open" | "closed" | "all"; });
  root.querySelector<HTMLInputElement>("#github-issue-filter")?.addEventListener("input", (event) => { issueFilterText = (event.currentTarget as HTMLInputElement).value; const list = root.querySelector<HTMLDivElement>("#github-issue-list"); if (list) list.innerHTML = renderIssueItems(openIssues, "No matching issues."); });
  root.querySelector<HTMLButtonElement>('[data-action="github-issue-update"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const number = Number(root.querySelector<HTMLInputElement>("#github-edit-issue-number")?.value);
    if (!Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid issue number.");
    const payload: Record<string, unknown> = {};
    const title = root.querySelector<HTMLInputElement>("#github-edit-issue-title")?.value.trim();
    const body = root.querySelector<HTMLTextAreaElement>("#github-edit-issue-body")?.value;
    const labels = root.querySelector<HTMLInputElement>("#github-edit-issue-labels")?.value;
    const assignees = root.querySelector<HTMLInputElement>("#github-edit-issue-assignees")?.value;
    const milestone = root.querySelector<HTMLInputElement>("#github-edit-issue-milestone")?.value;
    const state = root.querySelector<HTMLSelectElement>("#github-edit-issue-state")?.value;
    if (title) payload.title = title; if (body) payload.body = body;
    if (labels?.trim()) payload.labels = labels.trim() === "-" ? [] : labels.split(",").map((v) => v.trim()).filter(Boolean);
    if (assignees?.trim()) payload.assignees = assignees.trim() === "-" ? [] : assignees.split(",").map((v) => v.trim().replace(/^@/, "")).filter(Boolean);
    if (milestone?.trim()) payload.milestone = milestone.trim() === "-" ? null : Number(milestone); if (state) payload.state = state;
    if (!Object.keys(payload).length) throw new Error("Enter at least one field to update.");
    await api("/repos/" + repoPath() + "/issues/" + number, { method: "PATCH", body: JSON.stringify(payload) });
    statusMessage = "Updated issue #" + number + ".";
  }));
  root.querySelector<HTMLButtonElement>('[data-action="github-issue"]')?.addEventListener("click", () => void withBusy(render, async () => {
    const slug = repoPath();
    const title = root.querySelector<HTMLInputElement>("#github-issue-title")?.value.trim() ?? "";
    const body = root.querySelector<HTMLTextAreaElement>("#github-issue-body")?.value ?? "";
    if (!title) throw new Error("Issue title is required.");
    const labels = (root.querySelector<HTMLInputElement>("#github-issue-labels")?.value ?? "").split(",").map((value) => value.trim()).filter(Boolean);
    const assignees = (root.querySelector<HTMLInputElement>("#github-issue-assignees")?.value ?? "").split(",").map((value) => value.trim().replace(/^@/, "")).filter(Boolean);
    const milestone = root.querySelector<HTMLInputElement>("#github-issue-milestone")?.value ?? "";
    const payload: Record<string, unknown> = { title, body };
    if (labels.length) payload.labels = labels;
    if (assignees.length) payload.assignees = assignees;
    if (milestone) payload.milestone = Number(milestone);
    const issue = await api<RemoteIssue>(`/repos/${slug}/issues`, { method: "POST", body: JSON.stringify(payload) });
    openIssues = [issue, ...openIssues];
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

async function loadGitHubActionsArtifacts(slug: string, runId: number): Promise<void> {
  if (!Number.isSafeInteger(runId) || runId < 1) throw new Error("Select a valid workflow run first.");
  const result = await api<{ artifacts: GitHubActionsArtifact[] }>("/repos/" + slug + "/actions/runs/" + runId + "/artifacts?per_page=100");
  githubActionsArtifacts = result.artifacts ?? [];
}
async function loadGitHubDeployments(slug: string): Promise<void> {
  const result = await api<GitHubDeployment[]>("/repos/" + slug + "/deployments?per_page=30");
  const deployments = result ?? [];
  githubDeployments = await Promise.all(deployments.map(async (deployment) => {
    try {
      const statuses = await api<GitHubDeploymentStatus[]>("/repos/" + slug + "/deployments/" + deployment.id + "/statuses?per_page=1");
      return { deployment, latestStatus: statuses[0] ?? null };
    } catch { return { deployment, latestStatus: null }; }
  }));
}
async function loadGitHubSecurityCenter(slug: string): Promise<void> {
  if (!slug.includes("/") || slug.split("/").length !== 2) throw new Error("Enter a repository as owner/name.");
  const endpoints: Array<[string, () => Promise<unknown>]> = [
    ["dependabot", () => api<GitHubDependabotAlert[]>("/repos/" + slug + "/dependabot/alerts?per_page=100")],
    ["code-scanning", () => api<GitHubCodeScanningAlert[]>("/repos/" + slug + "/code-scanning/alerts?per_page=100")],
    ["secret-scanning", () => api<GitHubSecretScanningAlert[]>("/repos/" + slug + "/secret-scanning/alerts?per_page=100")],
    ["repository", () => api<{ security_and_analysis?: GitHubSecurityFeatures }>("/repos/" + slug)]
  ];
  const results = await Promise.allSettled(endpoints.map(([, load]) => load()));
  githubSecurityErrors = {};
  results.forEach((result, index) => {
    const key = endpoints[index][0];
    if (result.status === "rejected") { githubSecurityErrors[key] = result.reason instanceof Error ? result.reason.message : "GitHub did not return this security resource."; return; }
    if (key === "dependabot") githubDependabotAlerts = (result.value as GitHubDependabotAlert[]) ?? [];
    else if (key === "code-scanning") githubCodeScanningAlerts = (result.value as GitHubCodeScanningAlert[]) ?? [];
    else if (key === "secret-scanning") githubSecretScanningAlerts = (result.value as GitHubSecretScanningAlert[]) ?? [];
    else githubSecurityFeatures = (result.value as { security_and_analysis?: GitHubSecurityFeatures }).security_and_analysis ?? {};
  });
}
function renderGitHubSecurityCenter(): string {
  const severity = (value: string | undefined) => (value || "unknown").toLowerCase();
  const matches = (state: string, level: string | undefined) => (githubSecurityStateFilter === "all" || state === githubSecurityStateFilter) && (githubSecuritySeverityFilter === "all" || severity(level) === githubSecuritySeverityFilter);
  const dependabot = githubDependabotAlerts.filter((item) => matches(item.state, item.security_advisory?.severity));
  const code = githubCodeScanningAlerts.filter((item) => matches(item.state, item.rule?.severity));
  const secrets = githubSecretScanningAlerts.filter((item) => githubSecurityStateFilter === "all" || item.state === githubSecurityStateFilter);
  const featureRows = ["dependency_graph", "dependabot_alerts", "dependabot_security_updates", "secret_scanning", "secret_scanning_push_protection", "code_scanning"].map((key) => { const item = githubSecurityFeatures[key]; return "<article><span>" + escapeHtml(key.replace(/_/g, " ")) + "</span><b>" + escapeHtml(item?.status ?? "Not reported") + "</b></article>"; }).join("");
  const errorRows = Object.entries(githubSecurityErrors).map(([key, message]) => "<p class=\"code-git-hint\"><b>" + escapeHtml(key) + ":</b> " + escapeHtml(message) + "</p>").join("");
  const depRows = dependabot.length ? dependabot.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.security_advisory?.summary || item.dependency?.package?.name || ("Dependabot alert #" + item.number)) + "</strong><small>Dependabot · " + escapeHtml(item.dependency?.package?.name || "Package unknown") + " · " + escapeHtml(severity(item.security_advisory?.severity)) + " · " + escapeHtml(item.state) + "</small><small>" + escapeHtml(item.security_vulnerability?.vulnerable_version_range || "Affected range unavailable") + (item.security_vulnerability?.first_patched_version?.identifier ? " · Fix: " + escapeHtml(item.security_vulnerability.first_patched_version.identifier) : "") + "</small></div><a href=\"" + escapeHtml(item.html_url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">GitHub</a>" + (item.state === "open" ? "<button type=\"button\" class=\"small-action\" data-action=\"github-security-dependabot-dismiss\" data-alert-number=\"" + item.number + "\">Dismiss</button>" : "<button type=\"button\" class=\"small-action\" data-action=\"github-security-dependabot-reopen\" data-alert-number=\"" + item.number + "\">Reopen</button>") + "</article>").join("") : "<small class=\"code-git-hint\">No Dependabot alerts match the current filters, or the endpoint is not available.</small>";
  const codeRows = code.length ? code.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.rule?.description || item.rule?.id || ("Code scanning alert #" + item.number)) + "</strong><small>Code scanning · " + escapeHtml(item.tool?.name || "Tool unknown") + " · " + escapeHtml(severity(item.rule?.severity)) + " · " + escapeHtml(item.state) + "</small><small>" + escapeHtml(item.most_recent_instance?.location?.path || "Location unavailable") + (item.most_recent_instance?.location?.start_line ? ":" + item.most_recent_instance.location.start_line : "") + "</small></div><a href=\"" + escapeHtml(item.html_url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">GitHub</a>" + (item.state === "open" ? "<button type=\"button\" class=\"small-action\" data-action=\"github-security-code-dismiss\" data-alert-number=\"" + item.number + "\">Dismiss</button>" : "<button type=\"button\" class=\"small-action\" data-action=\"github-security-code-reopen\" data-alert-number=\"" + item.number + "\">Reopen</button>") + "</article>").join("") : "<small class=\"code-git-hint\">No code scanning alerts match the current filters, or the endpoint is not available.</small>";
  const secretRows = secrets.length ? secrets.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.secret_type_display_name || item.secret_type || ("Secret alert #" + item.number)) + "</strong><small>Secret scanning · " + escapeHtml(item.state) + " · " + escapeHtml(item.resolution || "Unresolved") + "</small><small>Detected " + escapeHtml(new Date(item.created_at).toLocaleDateString()) + " · Secret values are never displayed in Astral.</small></div><a href=\"" + escapeHtml(item.html_url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">Review on GitHub</a></article>").join("") : "<small class=\"code-git-hint\">No secret scanning alerts match the current filters, or the endpoint is not available.</small>";
  const packageGroups = new Map<string, GitHubDependabotAlert[]>();
  for (const item of dependabot.filter((alert) => alert.state === "open")) { const name = item.dependency?.package?.name || "Unknown package"; packageGroups.set(name, [...(packageGroups.get(name) || []), item]); }
  const rank = (value: string | undefined) => ({ critical: 0, high: 1, medium: 2, low: 3 }[severity(value)] ?? 4);
  const remediationGroups = [...packageGroups.entries()].sort((a, b) => Math.min(...a[1].map((item) => rank(item.security_advisory?.severity))) - Math.min(...b[1].map((item) => rank(item.security_advisory?.severity))));
  const remediationRows = remediationGroups.length ? remediationGroups.map(([name, items]) => { const first = items.slice().sort((a, b) => rank(a.security_advisory?.severity) - rank(b.security_advisory?.severity))[0]; const fix = items.map((item) => item.security_vulnerability?.first_patched_version?.identifier).find(Boolean); return "<article class=\"code-security-remediation\"><div><strong>" + escapeHtml(name) + "</strong><small>" + items.length + " open alert(s) · highest severity: " + escapeHtml(severity(first.security_advisory?.severity)) + "</small><small>" + (fix ? "Suggested patched version: " + escapeHtml(fix) : "No patched version reported; review the advisory and update path.") + "</small></div><button type=\"button\" class=\"small-action\" data-action=\"github-security-create-issue\" data-alert-kind=\"dependabot\" data-alert-number=\""+ first.number +"\">Create remediation issue</button></article>"; }).join("") : "<small class=\"code-git-hint\">No open dependency findings in the loaded results.</small>";
  const createIssueButton = (kind: string, number: number) => "<button type=\"button\" class=\"small-action\" data-action=\"github-security-create-issue\" data-alert-kind=\""+kind+"\" data-alert-number=\""+number+"\">Create issue</button>";
  const originalDepRows = depRows;
  const enhancedDepRows = dependabot.length ? dependabot.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.security_advisory?.summary || item.dependency?.package?.name || ("Dependabot alert #" + item.number)) + "</strong><small>Dependabot · " + escapeHtml(item.dependency?.package?.name || "Package unknown") + " · " + escapeHtml(severity(item.security_advisory?.severity)) + " · " + escapeHtml(item.state) + "</small><small>" + escapeHtml(item.security_vulnerability?.vulnerable_version_range || "Affected range unavailable") + (item.security_vulnerability?.first_patched_version?.identifier ? " · Fix: " + escapeHtml(item.security_vulnerability.first_patched_version.identifier) : "") + "</small></div>" + createIssueButton("dependabot", item.number) + "<a href=\""+escapeHtml(item.html_url)+"\" target=\"_blank\" rel=\"noopener noreferrer\">GitHub</a>" + (item.state === "open" ? "<button type=\"button\" class=\"small-action\" data-action=\"github-security-dependabot-dismiss\" data-alert-number=\""+item.number+"\">Dismiss</button>" : "<button type=\"button\" class=\"small-action\" data-action=\"github-security-dependabot-reopen\" data-alert-number=\""+item.number+"\">Reopen</button>") + "</article>").join("") : originalDepRows;
  const enhancedCodeRows = code.length ? code.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.rule?.description || item.rule?.id || ("Code scanning alert #" + item.number)) + "</strong><small>Code scanning · " + escapeHtml(item.tool?.name || "Tool unknown") + " · " + escapeHtml(severity(item.rule?.severity)) + " · " + escapeHtml(item.state) + "</small><small>" + escapeHtml(item.most_recent_instance?.location?.path || "Location unavailable") + (item.most_recent_instance?.location?.start_line ? ":" + item.most_recent_instance.location.start_line : "") + "</small></div>" + createIssueButton("code", item.number) + "<a href=\""+escapeHtml(item.html_url)+"\" target=\"_blank\" rel=\"noopener noreferrer\">GitHub</a></article>").join("") : codeRows;
  const enhancedSecretRows = secrets.length ? secrets.slice(0, 100).map((item) => "<article class=\"code-security-alert\"><div><strong>" + escapeHtml(item.secret_type_display_name || item.secret_type || ("Secret alert #" + item.number)) + "</strong><small>Secret scanning · " + escapeHtml(item.state) + " · " + escapeHtml(item.resolution || "Unresolved") + "</small><small>Detected " + escapeHtml(new Date(item.created_at).toLocaleDateString()) + " · Secret values are never displayed in Astral.</small></div>" + createIssueButton("secret", item.number) + "<a href=\""+escapeHtml(item.html_url)+"\" target=\"_blank\" rel=\"noopener noreferrer\">Review on GitHub</a></article>").join("") : secretRows;
  const totalOpen = githubDependabotAlerts.filter((item) => item.state === "open").length + githubCodeScanningAlerts.filter((item) => item.state === "open").length + githubSecretScanningAlerts.filter((item) => item.state === "open").length;
  const remediationPanel = "<section class=\"code-security-section\"><strong>Dependency remediation plan</strong><p class=\"code-git-hint\">Group related open alerts by package. Apply the patched version and verify lockfiles and tests; recommendations are advisory, not automatic updates.</p>" + remediationRows + "</section>";
  return remediationPanel + "<section class=\"code-github-form code-github-security\"><div class=\"code-github-release-heading\"><strong>GitHub Security Center</strong><button type=\"button\" class=\"small-action\" data-action=\"github-security-refresh\" " + (busy || !authenticatedUser ? "disabled" : "") + ">Refresh security data</button></div><p class=\"code-git-hint\">Repository security alerts and feature status. Alert dismissal is explicit; secret values are never retrieved or shown.</p><div class=\"code-security-stats\"><article><b>" + totalOpen + "</b><small>Open alerts</small></article><article><b>" + githubDependabotAlerts.length + "</b><small>Dependabot</small></article><article><b>" + githubCodeScanningAlerts.length + "</b><small>Code scanning</small></article><article><b>" + githubSecretScanningAlerts.length + "</b><small>Secret scanning</small></article></div><div class=\"code-security-features\">" + featureRows + "</div><div class=\"code-actions-toolbar\"><label>Alert state<select id=\"github-security-state\"><option value=\"open\" " + (githubSecurityStateFilter === "open" ? "selected" : "") + ">Open</option><option value=\"dismissed\" " + (githubSecurityStateFilter === "dismissed" ? "selected" : "") + ">Dismissed</option><option value=\"resolved\" " + (githubSecurityStateFilter === "resolved" ? "selected" : "") + ">Resolved</option><option value=\"all\" " + (githubSecurityStateFilter === "all" ? "selected" : "") + ">All</option></select></label><label>Severity<select id=\"github-security-severity\"><option value=\"all\">All severities</option><option value=\"critical\" " + (githubSecuritySeverityFilter === "critical" ? "selected" : "") + ">Critical</option><option value=\"high\" " + (githubSecuritySeverityFilter === "high" ? "selected" : "") + ">High</option><option value=\"medium\" " + (githubSecuritySeverityFilter === "medium" ? "selected" : "") + ">Medium</option><option value=\"low\" " + (githubSecuritySeverityFilter === "low" ? "selected" : "") + ">Low</option></select></label></div><section class=\"code-security-section\"><strong>Dependabot alerts (" + dependabot.length + ")</strong>" + enhancedDepRows + "</section><section class=\"code-security-section\"><strong>Code scanning alerts (" + code.length + ")</strong>" + enhancedCodeRows + "</section><section class=\"code-security-section\"><strong>Secret scanning alerts (" + secrets.length + ")</strong>" + enhancedSecretRows + "</section>" + (errorRows ? "<div class=\"code-security-errors\"><strong>Some security data could not be loaded</strong>" + errorRows + "</div>" : "") + "<small class=\"code-git-hint\">GitHub permissions and enabled repository features determine which alerts appear. Results are limited to the first 100 alerts per category; cursor pagination is not included.</small></section>";
}
async function loadGitHubActionsCenter(slug: string): Promise<void> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug)) throw new Error("Enter a repository as owner/name.");
  const [workflowResult, runResult] = await Promise.all([
    api<{ workflows: GitHubActionsWorkflow[] }>("/repos/" + slug + "/actions/workflows?per_page=100"),
    api<{ workflow_runs: GitHubActionsRun[] }>("/repos/" + slug + "/actions/runs?per_page=30"),
  ]);
  githubActionsWorkflows = workflowResult.workflows ?? [];
  githubActionsRuns = runResult.workflow_runs ?? [];
  if (githubActionsSelectedWorkflow !== "all" && !githubActionsWorkflows.some((workflow) => String(workflow.id) === githubActionsSelectedWorkflow)) githubActionsSelectedWorkflow = "all";
  if (!githubActionsRuns.some((run) => run.id === githubActionsSelectedRun)) { githubActionsSelectedRun = 0; githubActionsJobs = []; githubActionsLogJob = 0; githubActionsLogText = ""; }
}
function renderGitHubActionsCenter(): string {
  const regressionRunIds = new Set(findCiRegressionRunIds(githubActionsRuns));
  const filtered = githubActionsRuns.filter((run) => (githubActionsSelectedWorkflow === "all" || String(run.workflow_id) === githubActionsSelectedWorkflow) && (githubActionsStatusFilter === "all" || (githubActionsStatusFilter === "completed" ? run.status === "completed" : githubActionsStatusFilter === "in_progress" ? run.status === "in_progress" || run.status === "queued" || run.status === "waiting" : run.conclusion === githubActionsStatusFilter)));
  const selected = githubActionsRuns.find((run) => run.id === githubActionsSelectedRun);
  const completedRuns = [...githubActionsRuns].filter((run) => run.status === "completed").sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const rate = (items: GitHubActionsRun[]) => { const passed = items.filter((run) => run.conclusion === "success").length; const total = items.filter((run) => run.conclusion === "success" || run.conclusion === "failure").length; return total ? Math.round(passed / total * 100) : null; };
  const recentBatch = completedRuns.slice(0, 10), previousBatch = completedRuns.slice(10, 20);
  const recentRate = rate(recentBatch), previousRate = rate(previousBatch);
  const trend = recentRate === null ? "Not enough completed runs" : previousRate === null ? "Need 20 completed runs to compare periods" : (recentRate > previousRate ? "+" : "") + (recentRate - previousRate) + " percentage points vs previous 10";
  const insights = `<section class="code-actions-subpanel code-actions-insights"><div class="code-github-release-heading"><strong>CI health · ${completedRuns.length} completed runs loaded</strong><span>${escapeHtml(trend)}</span></div><div class="code-actions-insight-grid"><article><small>Latest 10 pass rate</small><strong>${recentRate === null ? "—" : recentRate + "%"}</strong></article><article><small>Previous 10 pass rate</small><strong>${previousRate === null ? "—" : previousRate + "%"}</strong></article><article><small>Recent failures</small><strong>${recentBatch.filter((run) => run.conclusion === "failure").length}</strong></article><article><small>Currently running</small><strong>${githubActionsRuns.filter((run) => run.status !== "completed").length}</strong></article></div><small class="code-git-hint">Pass rate counts only completed success/failure runs; cancelled and skipped runs are excluded. History is limited to the 30 runs loaded from GitHub.</small></section>`;

  const workflows = githubActionsWorkflows.length ? githubActionsWorkflows.map((workflow) => `<article class="code-actions-workflow"><div><strong>${escapeHtml(workflow.name)}</strong><small>${escapeHtml(workflow.path)} · ${escapeHtml(workflow.state)}</small></div><a href="${escapeHtml(workflow.html_url)}" target="_blank" rel="noopener noreferrer">Workflow file</a></article>`).join("") : `<small class="code-git-hint">No workflows loaded. Refresh Actions to load the repository workflows.</small>`;
  const runs = filtered.length ? filtered.map((run) => `<article class="code-actions-run ${run.id === githubActionsSelectedRun ? "selected" : ""}"><button type="button" class="code-actions-run-select" data-action="github-actions-run" data-run-id="${run.id}"><strong>${escapeHtml(run.name)} #${run.run_number}</strong><small>${escapeHtml(run.head_branch)} · ${escapeHtml(run.event)} · ${escapeHtml(new Date(run.created_at).toLocaleString())}</small><span class="code-actions-status" data-status="${escapeHtml(run.conclusion || run.status)}">${escapeHtml(run.conclusion || run.status)}</span>${regressionRunIds.has(run.id) ? '<span class="code-actions-regression">New regression</span>' : ""}</button><a href="${escapeHtml(run.html_url)}" target="_blank" rel="noopener noreferrer">Open run</a></article>`).join("") : `<small class="code-git-hint">No runs match the selected filters.</small>`;
  const jobs = githubActionsJobs.length ? githubActionsJobs.map((job) => `<article class="code-actions-job"><div><strong>${escapeHtml(job.name)}</strong><small>${escapeHtml(job.conclusion || job.status)}${job.steps?.length ? " · " + job.steps.filter((step) => step.conclusion === "success").length + "/" + job.steps.length + " steps passed" : ""}</small></div><button type="button" class="small-action" data-action="github-actions-log" data-job-id="${job.id}">View logs</button>${(job.conclusion === "failure" || job.conclusion === "cancelled") ? `<button type="button" class="small-action" data-action="github-actions-rerun-job" data-job-id="${job.id}">Rerun job</button>` : ""}<a href="${escapeHtml(job.html_url)}" target="_blank" rel="noopener noreferrer">GitHub</a></article>`).join("") : `<small class="code-git-hint">Select a workflow run to inspect its jobs and steps.</small>`;
  const failedButton = selected?.status === "completed" && selected.conclusion === "failure" ? `<button type="button" class="small-action" data-action="github-actions-rerun-failed" data-run-id="${selected.id}">Rerun failed jobs</button>` : "";
  const artifacts = githubActionsArtifacts.length ? githubActionsArtifacts.map((artifact) => `<article class="code-actions-artifact"><div><strong>${escapeHtml(artifact.name)}${/test-results|junit/i.test(artifact.name) ? " · Test report" : ""}</strong><small>${(artifact.size_in_bytes / 1048576).toFixed(2)} MB · ${artifact.expired ? "Expired" : "Available"}${artifact.expires_at ? " · expires " + escapeHtml(new Date(artifact.expires_at).toLocaleDateString()) : ""}</small></div>${artifact.expired ? `<span class="code-actions-status" data-status="failure">Expired</span>` : `<a href="${escapeHtml(selected?.html_url ?? "#")}#artifacts" target="_blank" rel="noopener noreferrer">Download on GitHub</a>`}</article>`).join("") : `<small class="code-git-hint">${selected ? "No artifacts were uploaded for this run." : "Select a run to inspect its artifacts."}</small>`;
  const deployments = githubDeployments.length ? githubDeployments.map(({ deployment, latestStatus }) => `<article class="code-actions-deployment"><div><strong>${escapeHtml(deployment.environment)}</strong><small>${escapeHtml(deployment.ref)} · ${escapeHtml(deployment.sha.slice(0, 8))} · ${escapeHtml(new Date(deployment.created_at).toLocaleString())}</small><small>${escapeHtml(latestStatus?.description || deployment.description || latestStatus?.state || "No deployment status reported")}</small></div><span class="code-actions-status" data-status="${escapeHtml(latestStatus?.state || "unknown")}">${escapeHtml(latestStatus?.state || "unknown")}</span>${latestStatus?.environment_url ? `<a href="${escapeHtml(latestStatus.environment_url)}" target="_blank" rel="noopener noreferrer">Environment</a>` : ""}${latestStatus?.log_url ? `<a href="${escapeHtml(latestStatus.log_url)}" target="_blank" rel="noopener noreferrer">Logs</a>` : ""}</article>`).join("") : `<small class="code-git-hint">No GitHub deployments found, or deployment read permission is unavailable.</small>`;
  const artifactPanel = `<section class="code-actions-subpanel"><div class="code-github-release-heading"><strong>Build artifacts · ${githubActionsArtifacts.length}</strong><a href="${selected ? escapeHtml(selected.html_url) + "#artifacts" : "#"}" target="_blank" rel="noopener noreferrer">Open run artifacts</a></div>${artifacts}</section>`;
  const deploymentPanel = `<section class="code-actions-subpanel"><div class="code-github-release-heading"><strong>Deployment history · ${githubDeployments.length}</strong><button type="button" class="small-action" data-action="github-deployments-refresh" ${busy || !authenticatedUser ? "disabled" : ""}>Refresh deployments</button></div>${deployments}</section>`;

  const logAnalysis = githubActionsLogText ? analyzeCiLog(githubActionsLogText) : null;
  const noDiagnosticFindings = '<small class="code-git-hint">No recognized error signatures. Inspect the full log for additional context.</small>';
  const diagnosticPanel = logAnalysis ? `<section class="code-actions-diagnostics"><div class="code-github-release-heading"><strong>Failure intelligence</strong><span>${logAnalysis.linesScanned} lines scanned</span></div><p>${escapeHtml(logAnalysis.summary)}</p>${logAnalysis.findings.length ? logAnalysis.findings.map((finding) => `<article class="code-actions-diagnostic" data-severity="${finding.severity}"><div><strong>${escapeHtml(finding.category)}</strong><small>Line ${finding.line} · ${finding.count} occurrence(s) · ${finding.severity}</small></div><code>${escapeHtml(finding.excerpt)}</code></article>`).join("") : noDiagnosticFindings}<small class="code-git-hint">Heuristic clues only — these patterns do not prove the root cause.</small></section>` : "";
  const logs = githubActionsLogText ? `<section class="code-actions-log"><div><strong>Job log · #${githubActionsLogJob}</strong><button type="button" class="small-action" data-action="github-actions-log-clear">Close log</button></div>${diagnosticPanel}<pre>${escapeHtml(githubActionsLogText)}</pre></section>` : "";
  return `<section class="code-github-form code-github-actions-center"><div class="code-github-release-heading"><strong>GitHub Actions · CI/CD Control Center</strong><button type="button" class="small-action" data-action="github-actions-refresh" ${busy || !authenticatedUser ? "disabled" : ""}>Refresh workflows & history</button></div><p class="code-git-hint">Inspect workflow runs, job results, logs and uploaded test-report artifacts. New regressions are flagged when a branch/workflow changes from success to failure. Loaded job logs receive heuristic error classification. Reruns are explicit and require Actions write permission.</p>${insights}<div class="code-actions-workflows">${workflows}</div><div class="code-actions-toolbar"><label>Workflow<select id="github-actions-workflow-filter"><option value="all">All workflows</option>${githubActionsWorkflows.map((workflow) => `<option value="${workflow.id}" ${githubActionsSelectedWorkflow === String(workflow.id) ? "selected" : ""}>${escapeHtml(workflow.name)}</option>`).join("")}</select></label><label>Status<select id="github-actions-status-filter"><option value="all" ${githubActionsStatusFilter === "all" ? "selected" : ""}>All statuses</option><option value="in_progress" ${githubActionsStatusFilter === "in_progress" ? "selected" : ""}>Queued / running</option><option value="success" ${githubActionsStatusFilter === "success" ? "selected" : ""}>Success</option><option value="failure" ${githubActionsStatusFilter === "failure" ? "selected" : ""}>Failure</option><option value="cancelled" ${githubActionsStatusFilter === "cancelled" ? "selected" : ""}>Cancelled</option><option value="completed" ${githubActionsStatusFilter === "completed" ? "selected" : ""}>Completed</option></select></label></div><div class="code-actions-history"><strong>Recent runs (${filtered.length})</strong>${runs}</div><div class="code-actions-job-list"><div><strong>${selected ? "Jobs · " + escapeHtml(selected.name) + " #" + selected.run_number : "Run details"}</strong>${failedButton}</div>${jobs}</div>${artifactPanel}${deploymentPanel}${logs}</section>`;
}
async function fetchGitHubActionsJobLogs(slug: string, jobId: number): Promise<string> {
  if (!Number.isSafeInteger(jobId) || jobId < 1) throw new Error("Invalid GitHub Actions job ID.");
  const response = await fetch("https://api.github.com/repos/" + slug + "/actions/jobs/" + jobId + "/logs", { headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + accessToken, "X-GitHub-Api-Version": "2022-11-28" } });
  if (!response.ok) { const message = await response.text().catch(() => ""); throw new Error(message || "GitHub could not return this job log. Open the job on GitHub instead."); }
  const content = await response.text();
  return content.length > 120000 ? content.slice(0, 120000) + "\n\n[Log truncated at 120,000 characters. Open the job on GitHub for the complete log.]" : content;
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


/** List the authenticated user's inbox notifications. GitHub requires the Notifications permission/scope. */
export async function listGitHubNotifications(): Promise<GitHubNotification[]> {
  return api<GitHubNotification[]>("/notifications?all=false&per_page=50");
}

/** Mark a notification thread as read. */
export async function markGitHubNotificationRead(threadId: string): Promise<void> {
  if (!threadId || Array.from(threadId).some((char) => char < "0" || char > "9")) throw new Error("Invalid notification thread ID.");
  await api("/notifications/threads/" + threadId, { method: "PATCH" });
}

/** Read inline review threads through GitHub GraphQL. */
export async function listGitHubReviewThreads(slug: string, number: number): Promise<GitHubReviewThread[]> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) || !Number.isSafeInteger(number) || number < 1) throw new Error("Enter a valid repository and pull request number.");
  const [owner, name] = slug.split("/");
  const query = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){reviewThreads(first:100){nodes{id isResolved path line comments(first:20){nodes{databaseId body createdAt author{login}}}}}}}}`;
  const response = await fetch("https://api.github.com/graphql", { method: "POST", headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { owner, name, number } }) });
  const payload = await response.json().catch(() => ({})) as { data?: { repository?: { pullRequest?: { reviewThreads?: { nodes?: GitHubReviewThread[] } } } }; errors?: Array<{ message?: string }> };
  if (!response.ok || payload.errors?.length) throw new Error(payload.errors?.[0]?.message || "Unable to load review threads. Check token permissions.");
  return payload.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
}

/** Resolve a review thread using its GraphQL node ID. */
export async function resolveGitHubReviewThread(threadId: string): Promise<void> {
  if (!threadId.startsWith("PRRT_")) throw new Error("Invalid review thread ID.");
  const query = `mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{id isResolved}}}`;
  const response = await fetch("https://api.github.com/graphql", { method: "POST", headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { id: threadId } }) });
  const payload = await response.json().catch(() => ({})) as { errors?: Array<{ message?: string }> };
  if (!response.ok || payload.errors?.length) throw new Error(payload.errors?.[0]?.message || "Unable to resolve review thread.");
}
