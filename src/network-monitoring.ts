export type NetworkMonitorIntervalSeconds = 10 | 30 | 60;
export const NETWORK_MONITOR_INTERVALS: readonly NetworkMonitorIntervalSeconds[] = [10, 30, 60];
export function normaliseNetworkMonitorInterval(value: unknown): NetworkMonitorIntervalSeconds {
  const parsed = typeof value === "number" ? value : Number(value);
  return NETWORK_MONITOR_INTERVALS.includes(parsed as NetworkMonitorIntervalSeconds) ? parsed as NetworkMonitorIntervalSeconds : 30;
}
export interface NetworkAnalyticsSample { status: string; elapsedMs: number | null; checkedAt: number; }
export interface NetworkAnalyticsSummary {
  samples: number; successful: number; failed: number; unknown: number; successRatePercent: number | null;
  averageLatencyMs: number | null; medianLatencyMs: number | null; p95LatencyMs: number | null; jitterMs: number | null;
  consecutiveFailures: number; latestLatencyMs: number | null;
}
function percentile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}
export function summarizeNetworkHistory(history: NetworkAnalyticsSample[]): NetworkAnalyticsSummary {
  const samples = history.filter(item => item && Number.isFinite(item.checkedAt) && item.checkedAt > 0);
  const successful = samples.filter(item => item.status === "reachable" || item.status === "slow").length;
  const failed = samples.filter(item => item.status === "service-error" || item.status === "unreachable").length;
  const unknown = samples.filter(item => item.status === "unknown" || !["reachable", "slow", "service-error", "unreachable"].includes(item.status)).length;
  const determinate = successful + failed;
  const latencies = samples.filter(item => item.elapsedMs !== null && Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0 && item.status !== "unknown").map(item => item.elapsedMs as number);
  const sorted = [...latencies].sort((a, b) => a - b);
  const averageLatencyMs = latencies.length ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length : null;
  const medianLatencyMs = percentile(sorted, 0.5);
  const p95LatencyMs = percentile(sorted, 0.95);
  const jitterMs = latencies.length > 1 ? latencies.slice(1).reduce((sum, value, index) => sum + Math.abs(value - latencies[index]), 0) / (latencies.length - 1) : null;
  let consecutiveFailures = 0;
  for (let index = samples.length - 1; index >= 0; index -= 1) {
    const status = samples[index].status;
    if (status === "unknown") continue;
    if (status === "service-error" || status === "unreachable") consecutiveFailures += 1;
    else break;
  }
  const latest = samples[samples.length - 1];
  return { samples: samples.length, successful, failed, unknown, successRatePercent: determinate ? successful / determinate * 100 : null, averageLatencyMs, medianLatencyMs, p95LatencyMs, jitterMs, consecutiveFailures, latestLatencyMs: latest?.elapsedMs ?? null };
}
export function networkLatencySparklinePoints(values: Array<number | null>, width = 320, height = 64): string {
  const valid = values.map((value, index) => ({ value, index })).filter((item): item is { value: number; index: number } => item.value !== null && Number.isFinite(item.value) && item.value >= 0);
  if (valid.length < 2) return "";
  const min = Math.min(...valid.map(item => item.value));
  const max = Math.max(...valid.map(item => item.value));
  const range = max - min || 1;
  return valid.map(item => {
    const x = item.index / Math.max(1, values.length - 1) * width;
    const y = height - 4 - (item.value - min) / range * (height - 8);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
}
