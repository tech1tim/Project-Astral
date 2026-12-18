export interface PerformanceSample {
  timestamp: number;
  cpuPercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  swapUsedBytes: number;
  swapTotalBytes: number;
  processCount: number;
}

export const PERFORMANCE_HISTORY_LIMIT = 120;
export const PERFORMANCE_HISTORY_KEY = "astral-performance-history-v1";

function finiteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function normalisePerformanceSample(value: unknown): PerformanceSample | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PerformanceSample>;
  if (!finiteNonNegative(item.timestamp) || !Number.isSafeInteger(item.timestamp) || item.timestamp > 8640000000000000 || !finiteNonNegative(item.cpuPercent) ||
      !finiteNonNegative(item.memoryUsedBytes) || !finiteNonNegative(item.memoryTotalBytes) ||
      !finiteNonNegative(item.swapUsedBytes) || !finiteNonNegative(item.swapTotalBytes) ||
      !finiteNonNegative(item.processCount)) return null;
  if (item.cpuPercent > 100 || !Number.isSafeInteger(item.processCount)) return null;
  return {
    timestamp: item.timestamp, cpuPercent: item.cpuPercent,
    memoryUsedBytes: item.memoryUsedBytes, memoryTotalBytes: item.memoryTotalBytes,
    swapUsedBytes: item.swapUsedBytes, swapTotalBytes: item.swapTotalBytes,
    processCount: item.processCount
  };
}

export function readPerformanceHistory(storage?: Pick<Storage, "getItem">): PerformanceSample[] {
  try {
    const target = storage ?? globalThis.localStorage;
    const raw = target?.getItem(PERFORMANCE_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalisePerformanceSample).filter((item): item is PerformanceSample => item !== null)
      .sort((a, b) => a.timestamp - b.timestamp).slice(-PERFORMANCE_HISTORY_LIMIT);
  } catch { return []; }
}

export function appendPerformanceSample(history: PerformanceSample[], value: unknown): PerformanceSample[] {
  const sample = normalisePerformanceSample(value);
  if (!sample) return history.slice(-PERFORMANCE_HISTORY_LIMIT);
  const next = history.filter(item => item.timestamp !== sample.timestamp);
  next.push(sample);
  next.sort((a, b) => a.timestamp - b.timestamp);
  return next.slice(-PERFORMANCE_HISTORY_LIMIT);
}

export function performanceHistoryCsv(history: PerformanceSample[]): string {
  const rows = ["timestamp,cpu_percent,memory_used_bytes,memory_total_bytes,swap_used_bytes,swap_total_bytes,process_count"];
  for (const item of history) {
    const sample = normalisePerformanceSample(item);
    if (!sample) continue;
    rows.push([new Date(sample.timestamp).toISOString(), sample.cpuPercent, sample.memoryUsedBytes,
      sample.memoryTotalBytes, sample.swapUsedBytes, sample.swapTotalBytes, sample.processCount].join(","));
  }
  return rows.join("\n") + "\n";
}

export function sparklinePoints(values: number[], width = 320, height = 64, padding = 4): string {
  const valid = values.filter(Number.isFinite);
  if (!valid.length || width <= padding * 2 || height <= padding * 2) return "";
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const span = max - min || 1;
  return valid.map((value, index) => {
    const x = padding + (valid.length === 1 ? (width - padding * 2) / 2 : index * (width - padding * 2) / (valid.length - 1));
    const y = height - padding - ((value - min) / span) * (height - padding * 2);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
}

export type MonitorSamplingIntervalSeconds = 10 | 30 | 60;

export function normaliseMonitorSamplingInterval(value: unknown): MonitorSamplingIntervalSeconds {
  return value === 30 || value === "30" ? 30 : value === 60 || value === "60" ? 60 : 10;
}
