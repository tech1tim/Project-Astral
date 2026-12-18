export type ReliabilityLevel = "healthy" | "degraded" | "unstable" | "insufficient-data";
export interface ReliabilitySample { status: string; checkedAt: number; elapsedMs: number | null; }
export interface FailureEpisode { startedAt: number; lastObservedAt: number; observations: number; status: "unreachable" | "service-error"; }
export interface ReliabilityWindow { samples: number; successful: number; failed: number; unknown: number; successRatePercent: number | null; averageLatencyMs: number | null; }
export interface NetworkReliabilityReport {
  level: ReliabilityLevel; summary: string; totalSamples: number; successRatePercent: number | null;
  failureEpisodes: FailureEpisode[]; longestFailureEpisode: FailureEpisode | null;
  currentWindow: ReliabilityWindow; previousWindow: ReliabilityWindow; successRateChangePoints: number | null;
  latencyChangePercent: number | null; recommendations: string[]; generatedAt: number;
}
const SUCCESS = new Set(["reachable", "slow"]);
const FAILURE = new Set(["unreachable", "service-error"]);
function validSample(item: ReliabilitySample): boolean {
  return !!item && Number.isFinite(item.checkedAt) && item.checkedAt > 0 &&
    (item.elapsedMs === null || Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0) &&
    (SUCCESS.has(item.status) || FAILURE.has(item.status) || item.status === "unknown");
}
function windowStats(items: ReliabilitySample[]): ReliabilityWindow {
  const successful = items.filter(item => SUCCESS.has(item.status)).length;
  const failed = items.filter(item => FAILURE.has(item.status)).length;
  const unknown = items.length - successful - failed;
  const determinate = successful + failed;
  const latency = items.filter(item => item.elapsedMs !== null && (SUCCESS.has(item.status) || item.status === "service-error")).map(item => item.elapsedMs as number);
  return { samples: items.length, successful, failed, unknown, successRatePercent: determinate ? successful / determinate * 100 : null, averageLatencyMs: latency.length ? latency.reduce((sum, value) => sum + value, 0) / latency.length : null };
}
function round(value: number): number { return Math.round(value * 10) / 10; }
export function analyseNetworkReliability(history: ReliabilitySample[], now = Date.now(), windowMs = 24 * 60 * 60 * 1000): NetworkReliabilityReport {
  const samples = history.filter(validSample).sort((a, b) => a.checkedAt - b.checkedAt);
  const latestAt = samples[samples.length - 1]?.checkedAt ?? now;
  const currentStart = Math.max(0, latestAt - windowMs);
  const previousStart = Math.max(0, currentStart - windowMs);
  const currentItems = samples.filter(item => item.checkedAt >= currentStart && item.checkedAt <= latestAt);
  const previousItems = samples.filter(item => item.checkedAt >= previousStart && item.checkedAt < currentStart);
  const currentWindow = windowStats(currentItems);
  const previousWindow = windowStats(previousItems);
  const total = windowStats(samples);
  const failureEpisodes: FailureEpisode[] = [];
  let active: FailureEpisode | null = null;
  for (const item of samples) {
    if (FAILURE.has(item.status)) {
      if (active && active.status === item.status) { active.lastObservedAt = item.checkedAt; active.observations += 1; }
      else { if (active) failureEpisodes.push(active); active = { startedAt: item.checkedAt, lastObservedAt: item.checkedAt, observations: 1, status: item.status as FailureEpisode["status"] }; }
    } else if (SUCCESS.has(item.status) || item.status === "unknown") {
      if (active) failureEpisodes.push(active);
      active = null;
    }
  }
  if (active) failureEpisodes.push(active);
  const longestFailureEpisode = failureEpisodes.reduce<FailureEpisode | null>((longest, episode) => !longest || episode.observations > longest.observations ? episode : longest, null);
  const successRateChangePoints = currentWindow.successRatePercent !== null && previousWindow.successRatePercent !== null ? round(currentWindow.successRatePercent - previousWindow.successRatePercent) : null;
  const latencyChangePercent = currentWindow.averageLatencyMs !== null && previousWindow.averageLatencyMs !== null && previousWindow.averageLatencyMs > 0 ? round((currentWindow.averageLatencyMs - previousWindow.averageLatencyMs) / previousWindow.averageLatencyMs * 100) : null;
  let level: ReliabilityLevel = "insufficient-data";
  if (total.samples >= 3 && total.successRatePercent !== null) {
    level = total.successRatePercent < 90 || failureEpisodes.some(episode => episode.observations >= 3) ? "unstable" : total.successRatePercent < 98 || failureEpisodes.length > 0 ? "degraded" : "healthy";
  }
  const recommendations: string[] = [];
  if (total.samples < 3) recommendations.push("Collect at least three endpoint checks before interpreting reliability.");
  if (total.unknown > 0) recommendations.push("Investigate inconclusive checks: browser CORS, TLS, DNS or endpoint policy may hide the real outcome.");
  if (failureEpisodes.length > 0) recommendations.push("Review the endpoint service and network path around the recorded failure observations.");
  if (latencyChangePercent !== null && latencyChangePercent >= 25) recommendations.push("Average response time increased by at least 25% versus the previous window; compare server load and network conditions.");
  if (total.successRatePercent !== null && total.successRatePercent >= 98 && failureEpisodes.length === 0) recommendations.push("No confirmed failures appear in the retained sample history; continue observing to build a longer baseline.");
  if (recommendations.length === 0) recommendations.push("Keep monitoring and compare results across equivalent time windows.");
  const summary = level === "healthy" ? "No significant reliability issue detected in the retained samples." : level === "degraded" ? "Some endpoint failures were observed; investigate recurring interruptions." : level === "unstable" ? "The retained history indicates repeated or frequent endpoint failures." : "Not enough conclusive samples to assess reliability.";
  return { level, summary, totalSamples: total.samples, successRatePercent: total.successRatePercent, failureEpisodes, longestFailureEpisode, currentWindow, previousWindow, successRateChangePoints, latencyChangePercent, recommendations, generatedAt: now };
}
export function networkReliabilityReportMarkdown(report: NetworkReliabilityReport): string {
  const percent = (value: number | null) => value === null ? "Unavailable" : round(value).toFixed(1) + "%";
  const latency = (value: number | null) => value === null ? "Unavailable" : Math.round(value) + " ms";
  const episodes = report.failureEpisodes.length ? report.failureEpisodes.map(item => "- " + new Date(item.startedAt).toISOString() + " — " + new Date(item.lastObservedAt).toISOString() + " · " + item.observations + " failed observations (" + item.status + ")").join("\n") : "- No confirmed failure episodes in retained samples.";
  return ["# Network reliability report", "", "Generated: " + new Date(report.generatedAt).toISOString(), "Assessment: " + report.level, report.summary, "", "## Retained history", "- Samples: " + report.totalSamples, "- Success rate: " + percent(report.successRatePercent), "- Failure episodes: " + report.failureEpisodes.length, "", "## Recent 24-hour window", "- Samples: " + report.currentWindow.samples, "- Success rate: " + percent(report.currentWindow.successRatePercent), "- Average latency: " + latency(report.currentWindow.averageLatencyMs), "", "## Previous 24-hour window", "- Samples: " + report.previousWindow.samples, "- Success rate: " + percent(report.previousWindow.successRatePercent), "- Average latency: " + latency(report.previousWindow.averageLatencyMs), "", "## Observed failure episodes", episodes, "", "## Recommendations", ...report.recommendations.map(item => "- " + item), "", "Failure episode times represent observed failed samples, not a measured continuous outage duration. Unknown samples break an episode and are not counted as failures.", ""].join("\n");
}
