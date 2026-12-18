export type WorkloadProfile = "balanced" | "performance" | "power-saver" | "low-resource";
export type WorkloadPriority = "low" | "normal" | "high" | "critical";
export type WorkloadStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export interface WorkloadTaskInput { id: string; label: string; priority: WorkloadPriority; run: () => Promise<void> | void; }
export interface WorkloadTaskView { id: string; label: string; priority: WorkloadPriority; status: WorkloadStatus; createdAt: number; startedAt: number | null; finishedAt: number | null; error: string | null; }
export interface WorkloadSchedulerSnapshot { profile: WorkloadProfile; paused: boolean; concurrencyLimit: number; runningCount: number; queuedCount: number; tasks: WorkloadTaskView[]; }
const priorityRank: Record<WorkloadPriority, number> = { low: 0, normal: 1, high: 2, critical: 3 };
const validProfiles: WorkloadProfile[] = ["balanced", "performance", "power-saver", "low-resource"];
const validPriorities: WorkloadPriority[] = ["low", "normal", "high", "critical"];
export function workloadConcurrency(profile: WorkloadProfile): number { return profile === "performance" ? 3 : profile === "balanced" ? 2 : 1; }
export class AdaptiveWorkloadScheduler {
  private tasks: Array<WorkloadTaskView & { run: () => Promise<void> | void }> = [];
  private active = 0;
  private paused = false;
  private profile: WorkloadProfile;
  private pumping = false;
  constructor(profile: WorkloadProfile = "balanced", private readonly onChange: () => void = () => {}) { this.profile = validProfiles.includes(profile) ? profile : "balanced"; }
  snapshot(): WorkloadSchedulerSnapshot {
    const tasks = this.tasks.map(({ run: _run, ...view }) => ({ ...view }));
    return { profile: this.profile, paused: this.paused, concurrencyLimit: workloadConcurrency(this.profile), runningCount: this.active, queuedCount: this.tasks.filter(task => task.status === "queued").length, tasks };
  }
  setProfile(profile: WorkloadProfile): void { this.profile = validProfiles.includes(profile) ? profile : "balanced"; this.changed(); this.pump(); }
  pause(): void { this.paused = true; this.changed(); }
  resume(): void { this.paused = false; this.changed(); this.pump(); }
  enqueue(input: WorkloadTaskInput, now = Date.now()): void {
    if (!input || typeof input.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.id)) throw new Error("Task ID must contain 1–80 letters, numbers, underscores or hyphens.");
    if (typeof input.label !== "string" || !input.label.trim() || input.label.length > 120) throw new Error("Task label must contain 1–120 characters.");
    if (!validPriorities.includes(input.priority) || typeof input.run !== "function" || !Number.isSafeInteger(now) || now < 0) throw new Error("Invalid workload task.");
    if (this.tasks.some(task => task.id === input.id)) throw new Error("A task with this ID already exists.");
    if (this.tasks.filter(task => task.status === "queued" || task.status === "running").length >= 100) throw new Error("The workload queue is full (100 active tasks).");
    this.tasks.push({ id: input.id, label: input.label.trim(), priority: input.priority, status: "queued", createdAt: now, startedAt: null, finishedAt: null, error: null, run: input.run });
    this.changed(); this.pump();
  }
  cancel(id: string, now = Date.now()): boolean {
    const task = this.tasks.find(item => item.id === id && item.status === "queued");
    if (!task) return false;
    task.status = "cancelled"; task.finishedAt = Number.isSafeInteger(now) && now >= 0 ? now : Date.now(); this.changed(); return true;
  }
  private changed(): void {
    const active = this.tasks.filter(task => task.status === "queued" || task.status === "running");
    const finished = this.tasks.filter(task => task.status === "completed" || task.status === "failed" || task.status === "cancelled").slice(-50);
    this.tasks = [...finished, ...active].sort((a, b) => a.createdAt - b.createdAt);
    this.onChange();
  }
  private pump(): void {
    if (this.pumping || this.paused) return;
    this.pumping = true;
    try {
      while (!this.paused && this.active < workloadConcurrency(this.profile)) {
        const next = this.tasks.filter(task => task.status === "queued").sort((a, b) => priorityRank[b.priority] - priorityRank[a.priority] || a.createdAt - b.createdAt)[0];
        if (!next) break;
        next.status = "running"; next.startedAt = Date.now(); this.active++; this.changed();
        void Promise.resolve().then(() => next.run()).then(() => { next.status = "completed"; }, error => { next.status = "failed"; next.error = error instanceof Error ? error.message.slice(0, 240) : "Task failed."; }).finally(() => { next.finishedAt = Date.now(); this.active--; this.changed(); this.pump(); });
      }
    } finally { this.pumping = false; }
  }
}
export function workloadSchedulerMarkdown(snapshot: WorkloadSchedulerSnapshot): string {
  const rows = snapshot.tasks.map(task => "- [" + task.status.toUpperCase() + "] " + task.label + " (" + task.priority + ")" + (task.error ? " — " + task.error : ""));
  return ["# Project Astral Workload Scheduler", "", "Profile: " + snapshot.profile, "Paused: " + snapshot.paused, "Concurrency limit: " + snapshot.concurrencyLimit, "Running: " + snapshot.runningCount, "Queued: " + snapshot.queuedCount, "", "## Tasks", ...(rows.length ? rows : ["- No tasks in this session."]), "", "The scheduler controls only tasks explicitly submitted by Project Astral. It does not pause or terminate external processes, change operating-system settings, or persist executable callbacks across app restarts.", ""].join("\n");
}