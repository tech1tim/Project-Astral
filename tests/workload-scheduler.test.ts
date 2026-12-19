import { describe, expect, it, vi } from "vitest";
import { AdaptiveWorkloadScheduler, workloadConcurrency, workloadSchedulerMarkdown } from "../src/workload-scheduler";
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 0)); };
const waitFor = async (predicate: () => boolean, timeoutMs = 2_000): Promise<void> => { const deadline = Date.now() + timeoutMs; while (!predicate()) { if (Date.now() >= deadline) throw new Error("Timed out waiting for workload tasks to settle."); await new Promise(resolve => setTimeout(resolve, 10)); } };
describe("adaptive workload scheduler", () => {
  it("selects concurrency from the Astral profile", () => { expect(workloadConcurrency("performance")).toBe(3); expect(workloadConcurrency("balanced")).toBe(2); expect(workloadConcurrency("power-saver")).toBe(1); expect(workloadConcurrency("low-resource")).toBe(1); });
  it("respects the concurrency limit and drains the queue", async () => {
    let active = 0, peak = 0; const scheduler = new AdaptiveWorkloadScheduler("balanced");
    const job = () => new Promise<void>(resolve => { active++; peak = Math.max(peak, active); setTimeout(() => { active--; resolve(); }, 5); });
    for (let i = 0; i < 5; i++) scheduler.enqueue({ id: "job-" + i, label: "Job " + i, priority: "normal", run: job });
    await waitFor(() => scheduler.snapshot().tasks.length === 5 && scheduler.snapshot().tasks.every(task => task.status === "completed"));
    expect(peak).toBeLessThanOrEqual(2); expect(scheduler.snapshot().queuedCount).toBe(0); expect(scheduler.snapshot().tasks.every(task => task.status === "completed")).toBe(true);
  });
  it("pauses dispatch and resumes queued work", async () => {
    const run = vi.fn(); const scheduler = new AdaptiveWorkloadScheduler(); scheduler.pause(); scheduler.enqueue({ id: "paused", label: "Paused task", priority: "normal", run });
    await flush(); expect(run).not.toHaveBeenCalled(); scheduler.resume(); await flush(); expect(run).toHaveBeenCalledOnce(); expect(scheduler.snapshot().tasks[0].status).toBe("completed");
  });
  it("dispatches higher priority tasks before lower priority queued tasks", async () => {
    const order: string[] = []; let release!: () => void; const blocker = new Promise<void>(resolve => { release = resolve; });
    const scheduler = new AdaptiveWorkloadScheduler("balanced"); scheduler.enqueue({ id: "blocker", label: "Blocker", priority: "critical", run: () => blocker });
    scheduler.pause(); scheduler.enqueue({ id: "low", label: "Low", priority: "low", run: () => { order.push("low"); } }); scheduler.enqueue({ id: "high", label: "High", priority: "high", run: () => { order.push("high"); } }); scheduler.resume();
    await flush(); release(); await flush(); expect(order[0]).toBe("high");
  });
  it("cancels queued tasks but does not cancel running work", async () => {
    const scheduler = new AdaptiveWorkloadScheduler(); scheduler.pause(); scheduler.enqueue({ id: "cancel-me", label: "Cancel me", priority: "normal", run: () => {} });
    expect(scheduler.cancel("cancel-me", 123)).toBe(true); expect(scheduler.snapshot().tasks[0].status).toBe("cancelled"); expect(scheduler.cancel("cancel-me")).toBe(false);
  });
  it("records failures without stopping subsequent tasks", async () => {
    const scheduler = new AdaptiveWorkloadScheduler(); scheduler.enqueue({ id: "bad", label: "Bad", priority: "normal", run: () => { throw new Error("expected failure"); } }); scheduler.enqueue({ id: "good", label: "Good", priority: "normal", run: () => {} });
    await flush(); await flush(); const states = scheduler.snapshot().tasks.map(task => task.status); expect(states).toContain("failed"); expect(states).toContain("completed");
  });
  it("validates input and bounds active queue size", () => {
    const scheduler = new AdaptiveWorkloadScheduler(); expect(() => scheduler.enqueue({ id: "bad id", label: "x", priority: "normal", run: () => {} })).toThrow();
    scheduler.pause(); for (let i = 0; i < 100; i++) scheduler.enqueue({ id: "q-" + i, label: "Task", priority: "normal", run: () => {} });
    expect(() => scheduler.enqueue({ id: "overflow", label: "Overflow", priority: "normal", run: () => {} })).toThrow(/full/);
  });
  it("exports an honest session report", () => { const scheduler = new AdaptiveWorkloadScheduler("low-resource"); const report = workloadSchedulerMarkdown(scheduler.snapshot()); expect(report).toContain("Concurrency limit: 1"); expect(report).toContain("does not pause or terminate external processes"); });
});