import { describe, expect, it } from "vitest";
import { analyseNetworkReliability, networkReliabilityReportMarkdown } from "../src/network-reliability";
const hour = 60 * 60 * 1000;
describe("network reliability intelligence", () => {
  it("classifies a healthy baseline and produces a useful recommendation", () => {
    const report = analyseNetworkReliability([
      { status: "reachable", elapsedMs: 100, checkedAt: 1 },
      { status: "reachable", elapsedMs: 110, checkedAt: 2 },
      { status: "slow", elapsedMs: 1200, checkedAt: 3 },
    ], 3);
    expect(report.level).toBe("healthy");
    expect(report.successRatePercent).toBe(100);
    expect(report.failureEpisodes).toHaveLength(0);
  });
  it("groups confirmed consecutive failures and treats unknown samples as episode boundaries", () => {
    const report = analyseNetworkReliability([
      { status: "unreachable", elapsedMs: 5000, checkedAt: 1 },
      { status: "unreachable", elapsedMs: 5000, checkedAt: 2 },
      { status: "unknown", elapsedMs: null, checkedAt: 3 },
      { status: "service-error", elapsedMs: 800, checkedAt: 4 },
      { status: "service-error", elapsedMs: 900, checkedAt: 5 },
      { status: "service-error", elapsedMs: 950, checkedAt: 6 },
    ], 6);
    expect(report.failureEpisodes).toHaveLength(2);
    expect(report.failureEpisodes[0].observations).toBe(2);
    expect(report.longestFailureEpisode?.observations).toBe(3);
    expect(report.level).toBe("unstable");
  });
  it("compares recent and previous windows without inventing values for empty periods", () => {
    const now = 48 * hour;
    const report = analyseNetworkReliability([
      { status: "reachable", elapsedMs: 100, checkedAt: now - 40 * hour },
      { status: "reachable", elapsedMs: 100, checkedAt: now - 39 * hour },
      { status: "unreachable", elapsedMs: 5000, checkedAt: now - hour },
      { status: "reachable", elapsedMs: 500, checkedAt: now },
    ], now);
    expect(report.currentWindow.samples).toBe(2);
    expect(report.previousWindow.samples).toBe(2);
    expect(report.successRateChangePoints).toBe(-50);
    expect(report.latencyChangePercent).toBe(400);
  });
  it("keeps insufficient data and unknown-only results distinct from outages", () => {
    const report = analyseNetworkReliability([{ status: "unknown", elapsedMs: null, checkedAt: 100 }], 100);
    expect(report.level).toBe("insufficient-data");
    expect(report.successRatePercent).toBeNull();
    expect(report.failureEpisodes).toHaveLength(0);
  });
  it("exports a markdown report with a clear outage-duration caveat", () => {
    const report = analyseNetworkReliability([{ status: "unreachable", elapsedMs: 5000, checkedAt: 100 }], 100);
    const markdown = networkReliabilityReportMarkdown(report);
    expect(markdown).toContain("# Network reliability report");
    expect(markdown).toContain("not a measured continuous outage duration");
  });
});
