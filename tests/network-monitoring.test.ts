import { describe, expect, it } from "vitest";
import { NETWORK_MONITOR_INTERVALS, networkLatencySparklinePoints, normaliseNetworkMonitorInterval, summarizeNetworkHistory } from "../src/network-monitoring";
describe("network monitoring analytics", () => {
  it("normalises the supported opt-in intervals", () => {
    expect(NETWORK_MONITOR_INTERVALS).toEqual([10, 30, 60]);
    expect(normaliseNetworkMonitorInterval("10")).toBe(10);
    expect(normaliseNetworkMonitorInterval(60)).toBe(60);
    expect(normaliseNetworkMonitorInterval("15")).toBe(30);
  });
  it("summarises successful, failed and inconclusive samples separately", () => {
    const summary = summarizeNetworkHistory([
      { status: "reachable", elapsedMs: 100, checkedAt: 1 },
      { status: "slow", elapsedMs: 300, checkedAt: 2 },
      { status: "unreachable", elapsedMs: 5000, checkedAt: 3 },
      { status: "unknown", elapsedMs: null, checkedAt: 4 },
    ]);
    expect(summary.samples).toBe(4);
    expect(summary.successful).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.unknown).toBe(1);
    expect(summary.successRatePercent).toBeCloseTo(200 / 3);
    expect(summary.averageLatencyMs).toBeCloseTo(1800);
    expect(summary.medianLatencyMs).toBe(300);
    expect(summary.p95LatencyMs).toBe(5000);
  });
  it("calculates jitter and consecutive definitive failures without treating unknown as offline", () => {
    const summary = summarizeNetworkHistory([
      { status: "reachable", elapsedMs: 100, checkedAt: 1 },
      { status: "unreachable", elapsedMs: 5000, checkedAt: 2 },
      { status: "unknown", elapsedMs: null, checkedAt: 3 },
      { status: "service-error", elapsedMs: 800, checkedAt: 4 },
      { status: "unreachable", elapsedMs: 6000, checkedAt: 5 },
    ]);
    expect(summary.jitterMs).toBeCloseTo((4900 + 4200 + 5200) / 3);
    expect(summary.consecutiveFailures).toBe(2);
  });
  it("returns null metrics for empty history and creates a sparkline only with two valid values", () => {
    const summary = summarizeNetworkHistory([]);
    expect(summary.successRatePercent).toBeNull();
    expect(summary.averageLatencyMs).toBeNull();
    expect(networkLatencySparklinePoints([120])).toBe("");
    expect(networkLatencySparklinePoints([120, null, 240])).toContain(" ");
  });
});
