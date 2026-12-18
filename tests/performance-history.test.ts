import { describe, expect, it } from "vitest";
import { appendPerformanceSample, normaliseMonitorSamplingInterval, PERFORMANCE_HISTORY_LIMIT, performanceHistoryCsv, readPerformanceHistory, sparklinePoints } from "../src/performance-history";

const sample = (timestamp: number, cpuPercent = 20) => ({ timestamp, cpuPercent, memoryUsedBytes: 50, memoryTotalBytes: 100, swapUsedBytes: 10, swapTotalBytes: 20, processCount: 5 });

describe("performance history", () => {
  it("validates persisted samples and ignores malformed entries", () => {
    const storage = { getItem: () => JSON.stringify([sample(2), { ...sample(1), cpuPercent: 120 }, null, sample(1)]) };
    expect(readPerformanceHistory(storage).map(item => item.timestamp)).toEqual([1, 2]);
  });

  it("returns an empty history when storage is malformed or unavailable", () => {
    expect(readPerformanceHistory({ getItem: () => "{" })).toEqual([]);
    expect(readPerformanceHistory({ getItem: () => null })).toEqual([]);
  });

  it("appends, replaces duplicate timestamps and retains only the newest samples", () => {
    let history = [sample(1)];
    history = appendPerformanceSample(history, sample(1, 30));
    expect(history).toHaveLength(1);
    expect(history[0].cpuPercent).toBe(30);
    for (let index = 2; index <= PERFORMANCE_HISTORY_LIMIT + 5; index++) history = appendPerformanceSample(history, sample(index));
    expect(history).toHaveLength(PERFORMANCE_HISTORY_LIMIT);
    expect(history[0].timestamp).toBe(6);
  });

  it("does not append invalid samples", () => {
    expect(appendPerformanceSample([sample(1)], { ...sample(2), processCount: 1.5 })).toEqual([sample(1)]);
  });

  it("exports valid CSV with a header", () => {
    expect(performanceHistoryCsv([sample(0)])).toContain("timestamp,cpu_percent,memory_used_bytes");
    expect(performanceHistoryCsv([sample(0)])).toContain("1970-01-01T00:00:00.000Z,20,50,100,10,20,5");
  });

  it("creates bounded sparkline coordinates and handles empty data", () => {
    expect(sparklinePoints([])).toBe("");
    expect(sparklinePoints([10, 20, 30]).split(" ")).toHaveLength(3);
    expect(sparklinePoints([5])).toBe("160.0,60.0");
  });
});

describe("monitor sampling interval", () => {
  it("allows only the supported 10, 30 and 60 second intervals", () => {
    expect(normaliseMonitorSamplingInterval("30")).toBe(30);
    expect(normaliseMonitorSamplingInterval(60)).toBe(60);
    expect(normaliseMonitorSamplingInterval("5")).toBe(10);
    expect(normaliseMonitorSamplingInterval("invalid")).toBe(10);
  });
});
