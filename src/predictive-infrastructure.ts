import type { NetworkEndpoint, NetworkEndpointHistories } from "./network-endpoints";
import type { NetworkIncident } from "./network-incidents";
import type { NetworkProbeHistoryEntry, NetworkProbeStatus } from "./network-diagnostics";

export type InfrastructureRiskLevel = "low" | "moderate" | "high" | "critical" | "insufficient-data";
export interface PredictiveEndpointRisk { endpointId: string; endpointName: string; level: InfrastructureRiskLevel; score: number | null; confidence: "low" | "medium" | "high"; sampleCount: number; failureRatePercent: number | null; latencyChangePercent: number | null; recurringIncidentCount: number; latestStatus: NetworkProbeStatus | "unknown"; drivers: string[]; recommendations: string[]; }
export interface PredictiveInfrastructureReport { generatedAt: number; windowDays: number; endpoints: PredictiveEndpointRisk[]; overallLevel: InfrastructureRiskLevel; averageRiskScore: number | null; highRiskCount: number; recurringIncidentCount: number; }
const FAILED = new Set<NetworkProbeStatus>(["unreachable", "service-error"]);
const SUCCESS = new Set<NetworkProbeStatus>(["reachable", "slow"]);
const DAY = 86_400_000;
function median(values: number[]): number | null { if (!values.length) return null; const sorted = values.slice().sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; }
function levelFor(score: number): InfrastructureRiskLevel { return score >= 75 ? "critical" : score >= 55 ? "high" : score >= 30 ? "moderate" : "low"; }
function validHistory(items: NetworkProbeHistoryEntry[], now: number, windowStart: number): NetworkProbeHistoryEntry[] { return items.filter(item => item && Number.isFinite(item.checkedAt) && item.checkedAt > 0 && item.checkedAt <= now && item.checkedAt >= windowStart && ["reachable", "slow", "service-error", "unreachable", "unknown"].includes(item.status)).sort((a, b) => a.checkedAt - b.checkedAt); }
export function analysePredictiveInfrastructure(endpoints: NetworkEndpoint[], histories: NetworkEndpointHistories, incidents: NetworkIncident[], now = Date.now(), windowDays = 30): PredictiveInfrastructureReport {
  const safeDays = Number.isFinite(windowDays) ? Math.max(1, Math.min(90, Math.floor(windowDays))) : 30;
  const start = now - safeDays * DAY;
  const enabled = endpoints.filter(endpoint => endpoint.enabled);
  const results = enabled.map(endpoint => {
    const history = validHistory(histories[endpoint.id] ?? [], now, start).slice(-60);
    const definitive = history.filter(item => item.status !== "unknown");
    const successful = history.filter(item => SUCCESS.has(item.status) && item.elapsedMs !== null && Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0);
    const failed = definitive.filter(item => FAILED.has(item.status));
    const failureRatePercent = definitive.length ? Math.round(failed.length / definitive.length * 1000) / 10 : null;
    const split = Math.floor(successful.length / 2);
    const earlierLatency = median(successful.slice(0, split).map(item => item.elapsedMs as number));
    const laterLatency = median(successful.slice(split).map(item => item.elapsedMs as number));
    const latencyChangePercent = earlierLatency !== null && laterLatency !== null && earlierLatency > 0 ? Math.round((laterLatency - earlierLatency) / earlierLatency * 100) : null;
    const endpointIncidents = incidents.filter(item => item.endpointId === endpoint.id && item.openedAt >= start && item.openedAt <= now);
    const recurringIncidentCount = endpointIncidents.reduce((total, item) => total + Math.max(0, item.occurrences - 1), 0) + Math.max(0, endpointIncidents.length - 1);
    const latestStatus = history[history.length - 1]?.status ?? "unknown";
    const enoughData = definitive.length >= 6 && successful.length >= 3;
    const drivers: string[] = [];
    const recommendations: string[] = [];
    let score = 0;
    if (failureRatePercent !== null) { const points = Math.round(Math.min(40, failureRatePercent * 0.4)); score += points; if (failureRatePercent > 0) { drivers.push("Confirmed failure rate is " + failureRatePercent + "% in the retained window."); recommendations.push("Review recent failed checks, service logs and upstream dependencies."); } }
    if (latencyChangePercent !== null && latencyChangePercent > 0) { const points = Math.round(Math.min(30, latencyChangePercent * 0.3)); score += points; if (latencyChangePercent >= 20) { drivers.push("Median successful-response latency increased " + latencyChangePercent + "% between the earlier and later samples."); recommendations.push("Compare application, database and upstream response times before capacity changes."); } }
    if (recurringIncidentCount > 0) { const points = Math.min(20, recurringIncidentCount * 5); score += points; drivers.push(recurringIncidentCount + " repeated incident occurrence(s) were recorded in the analysis window."); recommendations.push("Investigate recurring incident windows and check whether alerts share a dependency."); }
    if (latestStatus === "unreachable" || latestStatus === "service-error") { score += 10; drivers.push("The latest retained endpoint check is " + latestStatus + "."); recommendations.push("Run a fresh manual check and verify service health at the endpoint owner."); }
    else if (latestStatus === "slow") { score += 5; drivers.push("The latest retained endpoint check is classified as slow."); recommendations.push("Compare the latest response time with the service baseline."); }
    score = Math.max(0, Math.min(100, score));
    if (!drivers.length) drivers.push("No elevated risk signal was found in the retained observations.");
    if (!recommendations.length) recommendations.push("Continue observing the endpoint and retain enough samples to establish a useful baseline.");
    const confidence = definitive.length >= 20 && successful.length >= 10 ? "high" : definitive.length >= 10 && successful.length >= 5 ? "medium" : "low";
    return { endpointId: endpoint.id, endpointName: endpoint.name, level: enoughData ? levelFor(score) : "insufficient-data", score: enoughData ? score : null, confidence, sampleCount: definitive.length, failureRatePercent, latencyChangePercent, recurringIncidentCount, latestStatus, drivers, recommendations } satisfies PredictiveEndpointRisk;
  });
  const scored = results.filter(item => item.score !== null);
  const averageRiskScore = scored.length ? Math.round(scored.reduce((sum, item) => sum + (item.score ?? 0), 0) / scored.length) : null;
  const highRiskCount = results.filter(item => item.level === "high" || item.level === "critical").length;
  const recurringIncidentCount = results.reduce((sum, item) => sum + item.recurringIncidentCount, 0);
  const overallLevel: InfrastructureRiskLevel = !results.length ? "insufficient-data" : !scored.length ? "insufficient-data" : highRiskCount > 0 ? (results.some(item => item.level === "critical") ? "critical" : "high") : levelFor(averageRiskScore ?? 0);
  return { generatedAt: now, windowDays: safeDays, endpoints: results, overallLevel, averageRiskScore, highRiskCount, recurringIncidentCount };
}
export function predictiveInfrastructureMarkdown(report: PredictiveInfrastructureReport): string {
  const rows = report.endpoints.map(item => "- " + item.endpointName + " (" + item.endpointId + "): " + item.level + "; score " + (item.score === null ? "unavailable" : item.score + "/100") + "; confidence " + item.confidence + "; samples " + item.sampleCount + "; failures " + (item.failureRatePercent === null ? "unknown" : item.failureRatePercent + "%") + "; latency trend " + (item.latencyChangePercent === null ? "unknown" : item.latencyChangePercent + "%") + "; repeated incidents " + item.recurringIncidentCount + "\n  Drivers: " + item.drivers.join(" ") + "\n  Actions: " + item.recommendations.join(" ")).join("\n") || "- No enabled endpoints configured.";
  return ["# Predictive infrastructure intelligence", "", "Generated: " + new Date(report.generatedAt).toISOString(), "Analysis window: " + report.windowDays + " days", "", "## Summary", "- Overall advisory level: " + report.overallLevel, "- Average scored risk: " + (report.averageRiskScore === null ? "insufficient data" : report.averageRiskScore + "/100"), "- High/critical endpoints: " + report.highRiskCount, "- Repeated incident occurrences: " + report.recurringIncidentCount, "", "## Endpoint assessments", rows, "", "Risk scores are transparent heuristics over retained observations, not machine-learning forecasts or guarantees. Sparse samples are marked insufficient; unknown checks are excluded from failure-rate calculations. Recommendations do not modify services or network settings.", ""].join("\n");
}
