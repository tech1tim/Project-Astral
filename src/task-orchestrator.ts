export type OrchestrationProfile = "balanced" | "performance" | "power-saver" | "low-resource";
export type OrchestrationPriority = "low" | "normal" | "high" | "critical";
export type OrchestrationUrgency = "interactive" | "maintenance" | "background";
export type BuiltInTaskType = "system-diagnostics";
export type OrchestrationStatus = "queued" | "running" | "completed" | "failed" | "blocked";
export interface OrchestrationStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export interface OrchestrationTaskInput { id: string; label: string; taskType: BuiltInTaskType; args?: Record<string, unknown>; dependencies?: string[]; urgency?: OrchestrationUrgency; priority?: OrchestrationPriority | "auto"; maxAttempts?: number; }
export interface OrchestrationTaskView { id: string; label: string; taskType: BuiltInTaskType; args: Record<string, unknown>; dependencies: string[]; urgency: OrchestrationUrgency; priority: OrchestrationPriority; status: OrchestrationStatus; attempts: number; maxAttempts: number; createdAt: number; startedAt: number | null; finishedAt: number | null; retryAt: number | null; error: string | null; }
export interface OrchestrationSnapshot { profile: OrchestrationProfile; concurrencyLimit: number; runningCount: number; queuedCount: number; tasks: OrchestrationTaskView[]; }
export const ORCHESTRATION_STORAGE_KEY = "astral-task-orchestration-v1";
const profiles: OrchestrationProfile[] = ["balanced", "performance", "power-saver", "low-resource"];
const priorities: OrchestrationPriority[] = ["low", "normal", "high", "critical"];
const urgencies: OrchestrationUrgency[] = ["interactive", "maintenance", "background"];
const taskTypes: BuiltInTaskType[] = ["system-diagnostics"];
export function orchestrationConcurrency(profile: OrchestrationProfile): number { return profile === "performance" ? 3 : profile === "balanced" ? 2 : 1; }
export function selectTaskPriority(urgency: OrchestrationUrgency, profile: OrchestrationProfile): OrchestrationPriority {
  if (!urgencies.includes(urgency) || !profiles.includes(profile)) throw new Error("Invalid scheduling input.");
  if (urgency === "interactive") return "high";
  if (urgency === "background") return profile === "performance" ? "normal" : "low";
  return profile === "low-resource" || profile === "power-saver" ? "low" : "normal";
}
function isPlainRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype; }
function safeArgs(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!isPlainRecord(value)) throw new Error("Task arguments must be a plain object.");
  const encoded = JSON.stringify(value); if (encoded.length > 8_000) throw new Error("Task arguments exceed the 8 KB limit.");
  return JSON.parse(encoded) as Record<string, unknown>;
}
function validStoredTask(value: unknown): value is OrchestrationTaskView {
  if (!isPlainRecord(value)) return false; const task = value as unknown as OrchestrationTaskView;
  return typeof task.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(task.id) && typeof task.label === "string" && task.label.length > 0 && task.label.length <= 120 && taskTypes.includes(task.taskType) && isPlainRecord(task.args) && Array.isArray(task.dependencies) && task.dependencies.length <= 30 && task.dependencies.every(id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id)) && urgencies.includes(task.urgency) && priorities.includes(task.priority) && ["queued", "running", "completed", "failed", "blocked"].includes(task.status) && Number.isSafeInteger(task.attempts) && task.attempts >= 0 && Number.isSafeInteger(task.maxAttempts) && task.maxAttempts >= 1 && task.maxAttempts <= 4 && Number.isSafeInteger(task.createdAt) && (task.startedAt === null || Number.isSafeInteger(task.startedAt)) && (task.finishedAt === null || Number.isSafeInteger(task.finishedAt)) && (task.retryAt === null || Number.isSafeInteger(task.retryAt)) && (task.error === null || typeof task.error === "string");
}
export function readOrchestrationQueue(storage: OrchestrationStorage | null): OrchestrationTaskView[] {
  if (!storage) return [];
  try { const raw = storage.getItem(ORCHESTRATION_STORAGE_KEY); if (!raw) return []; const parsed: unknown = JSON.parse(raw); if (!Array.isArray(parsed)) return [];
    return parsed.filter(validStoredTask).filter(task => task.status === "queued").slice(-100).map(task => ({ ...task, args: safeArgs(task.args), dependencies: [...task.dependencies], status: "queued", attempts: 0, startedAt: null, finishedAt: null, retryAt: null, error: null }));
  } catch { return []; }
}
export function writeOrchestrationQueue(storage: OrchestrationStorage | null, tasks: OrchestrationTaskView[]): boolean {
  if (!storage) return false;
  try { const byId = new Map(tasks.map(task => [task.id, task])); const candidates = new Set(tasks.filter(validStoredTask).filter(task => task.status === "queued").map(task => task.id)); let changed = true; while (changed) { changed = false; for (const id of [...candidates]) { const task = byId.get(id)!; if (task.dependencies.some(depId => byId.get(depId)?.status !== "completed" && !candidates.has(depId))) { candidates.delete(id); changed = true; } } } const safe = tasks.filter(task => candidates.has(task.id)).slice(-100).map(task => ({ ...task, dependencies: task.dependencies.filter(id => byId.get(id)?.status !== "completed") })); storage.setItem(ORCHESTRATION_STORAGE_KEY, JSON.stringify(safe)); return true; } catch { return false; }
}
export class IntelligentTaskOrchestrator {
  private tasks: OrchestrationTaskView[] = [];
  private handlers = new Map<BuiltInTaskType, (args: Record<string, unknown>) => Promise<void> | void>();
  private active = 0;
  private pumping = false;
  private profile: OrchestrationProfile;
  constructor(private readonly storage: OrchestrationStorage | null, handlers: Partial<Record<BuiltInTaskType, (args: Record<string, unknown>) => Promise<void> | void>>, private readonly onChange: () => void = () => {}, private readonly sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))) {
    this.profile = "balanced";
    for (const [type, handler] of Object.entries(handlers)) if (taskTypes.includes(type as BuiltInTaskType) && typeof handler === "function") this.handlers.set(type as BuiltInTaskType, handler);
    this.tasks = readOrchestrationQueue(storage);
    this.persist();
  }
  snapshot(): OrchestrationSnapshot { return { profile: this.profile, concurrencyLimit: orchestrationConcurrency(this.profile), runningCount: this.active, queuedCount: this.tasks.filter(task => task.status === "queued").length, tasks: this.tasks.map(task => ({ ...task, args: { ...task.args }, dependencies: [...task.dependencies] })) }; }
  setProfile(profile: OrchestrationProfile): void { if (!profiles.includes(profile)) throw new Error("Invalid workload profile."); this.profile = profile; this.changed(); this.pump(); }
  enqueue(input: OrchestrationTaskInput, now = Date.now()): void {
    if (!input || typeof input.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.id) || typeof input.label !== "string" || !input.label.trim() || input.label.length > 120 || !taskTypes.includes(input.taskType) || !Number.isSafeInteger(now) || now < 0) throw new Error("Invalid orchestration task.");
    if (!this.handlers.has(input.taskType)) throw new Error("No registered handler exists for this built-in task type.");
    if (this.tasks.some(task => task.id === input.id)) throw new Error("Task ID already exists.");
    const dependencies = [...new Set(input.dependencies ?? [])];
    if (dependencies.length > 30 || dependencies.includes(input.id) || dependencies.some(id => !this.tasks.some(task => task.id === id))) throw new Error("Dependencies must reference existing tasks and cannot contain the task itself.");
    if (this.tasks.filter(task => task.status === "queued" || task.status === "running").length >= 100) throw new Error("The orchestration queue is full.");
    const urgency = input.urgency ?? "maintenance"; const priority = input.priority === "auto" || input.priority === undefined ? selectTaskPriority(urgency, this.profile) : input.priority;
    const maxAttempts = input.maxAttempts ?? 2;
    if (!urgencies.includes(urgency) || !priorities.includes(priority) || !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 4) throw new Error("Invalid urgency, priority or retry limit.");
    this.tasks.push({ id: input.id, label: input.label.trim(), taskType: input.taskType, args: safeArgs(input.args), dependencies, urgency, priority, status: "queued", attempts: 0, maxAttempts, createdAt: now, startedAt: null, finishedAt: null, retryAt: null, error: null });
    if (this.hasDependencyCycle()) { this.tasks = this.tasks.filter(task => task.id !== input.id); throw new Error("Task dependencies must be acyclic."); }
    this.changed(); this.pump();
  }
  private hasDependencyCycle(): boolean {
    const byId = new Map(this.tasks.map(task => [task.id, task])); const visiting = new Set<string>(); const visited = new Set<string>();
    const visit = (id: string): boolean => { if (visiting.has(id)) return true; if (visited.has(id)) return false; visiting.add(id); for (const dep of byId.get(id)?.dependencies ?? []) if (visit(dep)) return true; visiting.delete(id); visited.add(id); return false; };
    return this.tasks.some(task => visit(task.id));
  }
  private persist(): void { writeOrchestrationQueue(this.storage, this.tasks); }
  private changed(): void { this.tasks = this.tasks.slice(-150); this.persist(); this.onChange(); }
  private pump(): void {
    if (this.pumping) return; this.pumping = true;
    try {
      for (const task of this.tasks) {
        if (task.status !== "queued") continue;
        const dependencies = task.dependencies.map(id => this.tasks.find(candidate => candidate.id === id));
        if (dependencies.some(dep => dep && (dep.status === "failed" || dep.status === "blocked"))) { task.status = "blocked"; task.finishedAt = Date.now(); task.error = "A prerequisite task did not complete."; }
      }
      while (this.active < orchestrationConcurrency(this.profile)) {
        const ready = this.tasks.filter(task => task.status === "queued" && task.dependencies.every(id => this.tasks.some(dep => dep.id === id && dep.status === "completed"))).sort((a, b) => priorities.indexOf(b.priority) - priorities.indexOf(a.priority) || a.createdAt - b.createdAt)[0];
        if (!ready) break;
        this.active++; ready.status = "running"; ready.startedAt = Date.now(); ready.attempts++; this.changed();
        void this.execute(ready);
      }
    } finally { this.pumping = false; }
  }
  private async execute(task: OrchestrationTaskView): Promise<void> {
    try { await this.handlers.get(task.taskType)!(safeArgs(task.args)); task.status = "completed"; task.error = null; task.retryAt = null; task.finishedAt = Date.now(); }
    catch (error) {
      const message = (error instanceof Error ? error.message : "Task failed.").slice(0, 240); task.error = message;
      if (task.attempts < task.maxAttempts) { task.status = "queued"; const delay = Math.min(30_000, 1_000 * (2 ** (task.attempts - 1))); task.retryAt = Date.now() + delay; this.changed(); await this.sleep(delay); task.retryAt = null; }
      else { task.status = "failed"; task.finishedAt = Date.now(); task.retryAt = null; }
    } finally { this.active--; this.changed(); this.pump(); }
  }
  }
}
export function orchestrationMarkdown(snapshot: OrchestrationSnapshot): string {
  const rows = snapshot.tasks.map(task => "- [" + task.status.toUpperCase() + "] " + task.label + " — " + task.priority + " — attempts " + task.attempts + "/" + task.maxAttempts + (task.dependencies.length ? " — depends on " + task.dependencies.join(", ") : "") + (task.error ? " — " + task.error : ""));
  return ["# Project Astral Intelligent Task Orchestration", "", "Profile: " + snapshot.profile, "Concurrency limit: " + snapshot.concurrencyLimit, "Running: " + snapshot.runningCount, "Queued: " + snapshot.queuedCount, "", "## Tasks", ...(rows.length ? rows : ["- No tasks configured."]), "", "Only registered built-in task types are restored. Executable callbacks are never serialized; running tasks are not resumed after restart. No shell commands or arbitrary scripts are supported.", ""].join("\n");
}