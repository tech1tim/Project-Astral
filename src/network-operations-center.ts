import type { NetworkTrafficIntelligence } from "./network-traffic-intelligence";
import type { NetworkIncident } from "./network-incidents";

export interface NetworkOperationsSummary {
  generatedAt: number;
  monitoredServices: number;
  healthyServices: number;
  slowServices: number;
  failedServices: number;
  unknownServices: number;
  healthPercent: number | null;
  activeIncidents: number;
  criticalIncidents: number;
  warningIncidents: number;
  recoveredLast24Hours: number;
  correlatedFailureClusters: number;
  overallStatus: "healthy" | "degraded" | "critical" | "unknown" | "empty";
}

export function buildNetworkOperationsSummary(traffic: NetworkTrafficIntelligence, incidents: NetworkIncident[], now = Date.now()): NetworkOperationsSummary {
  const rows = traffic.endpointInsights;
  const healthyServices = rows.filter(item => item.status === "reachable").length;
  const slowServices = rows.filter(item => item.status === "slow").length;
  const failedServices = rows.filter(item => item.status === "unreachable" || item.status === "service-error").length;
  const unknownServices = rows.filter(item => item.status === "unknown").length;
  const known = rows.length - unknownServices;
  const healthPercent = known ? Math.round(((healthyServices + slowServices * 0.7) / known) * 100) : null;
  const active = incidents.filter(item => item.status === "active");
  const criticalIncidents = active.filter(item => item.severity === "critical").length;
  const warningIncidents = active.filter(item => item.severity === "warning").length;
  const recoveredLast24Hours = incidents.filter(item => item.status === "resolved" && item.resolvedAt !== null && item.resolvedAt >= now - 86_400_000 && item.resolvedAt <= now).length;
  const overallStatus = !rows.length ? "empty" : criticalIncidents || failedServices >= Math.max(1, Math.ceil(rows.length / 2)) ? "critical" : failedServices || warningIncidents || slowServices ? "degraded" : known === 0 ? "unknown" : "healthy";
  return { generatedAt: now, monitoredServices: rows.length, healthyServices, slowServices, failedServices, unknownServices, healthPercent, activeIncidents: active.length, criticalIncidents, warningIncidents, recoveredLast24Hours, correlatedFailureClusters: traffic.correlatedIncidents.length, overallStatus };
}

export function networkOperationsSummaryMarkdown(summary: NetworkOperationsSummary): string {
  return [
    "# Network Operations Center report",
    "",
    "Generated: " + new Date(summary.generatedAt).toISOString(),
    "",
    "## Service health",
    "- Overall status: " + summary.overallStatus.toUpperCase(),
    "- Health score: " + (summary.healthPercent === null ? "unknown" : summary.healthPercent + "%"),
    "- Monitored services: " + summary.monitoredServices,
    "- Healthy / slow / failed / unknown: " + [summary.healthyServices, summary.slowServices, summary.failedServices, summary.unknownServices].join(" / "),
    "",
    "## Incidents",
    "- Active: " + summary.activeIncidents,
    "- Critical: " + summary.criticalIncidents,
    "- Warning: " + summary.warningIncidents,
    "- Recovered in last 24 hours: " + summary.recoveredLast24Hours,
    "- Potential correlated failure clusters: " + summary.correlatedFailureClusters,
    "",
    "The health score is a simple operational indicator, not an SLA or uptime guarantee. Unknown checks are excluded from its denominator; slow services receive a partial score. Correlated failures do not prove common root cause.",
    ""
  ].join("\n");
}