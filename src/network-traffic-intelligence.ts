import { analyseNetworkReliability } from "./network-reliability";
import { summarizeNetworkHistory } from "./network-monitoring";
import type { NetworkEndpoint, NetworkEndpointHistories } from "./network-endpoints";

export interface NetworkEndpointInsight { endpointId: string; name: string; status: string; latestLatencyMs: number | null; successRatePercent: number | null; p95LatencyMs: number | null; reliability: string; dependsOn: string[]; impactedServices: string[]; }
export interface CorrelatedNetworkIncident { observedStartAt: number; lastObservedAt: number; endpointIds: string[]; failedObservations: number; statuses: string[]; }
export interface NetworkTrafficIntelligence { generatedAt: number; endpointInsights: NetworkEndpointInsight[]; correlatedIncidents: CorrelatedNetworkIncident[]; checkedEndpoints: number; failedEndpoints: number; unknownEndpoints: number; slowEndpoints: number; }
const FAILURES = new Set(["unreachable", "service-error"]);
export function analyseNetworkTraffic(endpoints: NetworkEndpoint[], histories: NetworkEndpointHistories, now = Date.now(), correlationWindowMs = 120_000): NetworkTrafficIntelligence {
  const enabled = endpoints.filter(endpoint => endpoint.enabled);
  const endpointIds = new Set(endpoints.map(endpoint => endpoint.id));
  const downstream = new Map<string, Set<string>>();
  for (const endpoint of endpoints) for (const dependency of endpoint.dependsOn ?? []) if (endpointIds.has(dependency) && dependency !== endpoint.id) {
    const impacted = downstream.get(dependency) ?? new Set<string>(); impacted.add(endpoint.id); downstream.set(dependency, impacted);
  }
  const impactedBy = (id: string): string[] => {
    const found = new Set<string>(); const pending = [...(downstream.get(id) ?? [])];
    while (pending.length) { const next = pending.pop() as string; if (found.has(next)) continue; found.add(next); for (const child of downstream.get(next) ?? []) pending.push(child); }
    return [...found];
  };
  const endpointInsights = enabled.map(endpoint => {
    const history = histories[endpoint.id] ?? []; const stats = summarizeNetworkHistory(history);
    const reliability = analyseNetworkReliability(history, now);
    const latest = history[history.length - 1];
    return { endpointId: endpoint.id, name: endpoint.name, status: latest?.status ?? "unknown", latestLatencyMs: latest?.elapsedMs ?? null, successRatePercent: stats.successRatePercent, p95LatencyMs: stats.p95LatencyMs, reliability: reliability.level, dependsOn: (endpoint.dependsOn ?? []).filter(id => endpointIds.has(id)), impactedServices: impactedBy(endpoint.id).filter(id => enabled.some(item => item.id === id)) };
  });
  const events = enabled.flatMap(endpoint => (histories[endpoint.id] ?? []).filter(item => FAILURES.has(item.status)).map(item => ({ endpointId: endpoint.id, checkedAt: item.checkedAt, status: item.status }))).sort((a, b) => a.checkedAt - b.checkedAt);
  const clusters: Array<typeof events> = []; let current: typeof events = [];
  for (const event of events) { if (current.length && event.checkedAt - current[current.length - 1].checkedAt > correlationWindowMs) { clusters.push(current); current = []; } current.push(event); }
  if (current.length) clusters.push(current);
  const correlatedIncidents = clusters.filter(cluster => new Set(cluster.map(item => item.endpointId)).size >= 2).map(cluster => ({ observedStartAt: cluster[0].checkedAt, lastObservedAt: cluster[cluster.length - 1].checkedAt, endpointIds: [...new Set(cluster.map(item => item.endpointId))], failedObservations: cluster.length, statuses: [...new Set(cluster.map(item => item.status))] }));
  return { generatedAt: now, endpointInsights, correlatedIncidents, checkedEndpoints: endpointInsights.filter(item => item.status !== "unknown").length, failedEndpoints: endpointInsights.filter(item => FAILURES.has(item.status)).length, unknownEndpoints: endpointInsights.filter(item => item.status === "unknown").length, slowEndpoints: endpointInsights.filter(item => item.status === "slow").length };
}
export function networkTrafficReportMarkdown(report: NetworkTrafficIntelligence): string {
  const rows = report.endpointInsights.map(item => "- " + item.name + " (" + item.endpointId + "): " + item.status + "; latency " + (item.latestLatencyMs === null ? "unknown" : item.latestLatencyMs + " ms") + "; success " + (item.successRatePercent === null ? "unknown" : item.successRatePercent.toFixed(1) + "%") + "; depends on " + (item.dependsOn.length ? item.dependsOn.join(", ") : "none") + "; downstream " + (item.impactedServices.length ? item.impactedServices.join(", ") : "none")).join("\n") || "- No enabled endpoints."; 
  const incidents = report.correlatedIncidents.map(item => "- " + new Date(item.observedStartAt).toISOString() + " to " + new Date(item.lastObservedAt).toISOString() + ": " + item.endpointIds.join(", ") + " (" + item.failedObservations + " failed observations)").join("\n") || "- No correlated failure clusters in retained observations."; 
  return ["# Network traffic intelligence", "", "Generated: " + new Date(report.generatedAt).toISOString(), "", "## Fleet summary", "- Checked endpoints: " + report.checkedEndpoints, "- Failed endpoints: " + report.failedEndpoints, "- Unknown endpoints: " + report.unknownEndpoints, "- Slow endpoints: " + report.slowEndpoints, "", "## Endpoint dependencies and latency", rows, "", "## Potential correlated incidents", incidents, "", "Correlated observations indicate temporal coincidence only; they do not prove a shared root cause or continuous outage. Dependency relationships are manually configured by the user. Unknown checks are not counted as confirmed failures.", ""].join("\n");
}
