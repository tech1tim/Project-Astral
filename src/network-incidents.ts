export type IncidentSeverity = "info" | "warning" | "critical";
export type IncidentStatus = "active" | "resolved";
export type IncidentKind = "availability" | "latency";
export interface NetworkIncident { id: string; endpointId: string; endpointName: string; kind: IncidentKind; severity: IncidentSeverity; status: IncidentStatus; openedAt: number; updatedAt: number; resolvedAt: number | null; occurrences: number; message: string; }
export interface NetworkIncidentSettings { consecutiveFailures: number; latencyThresholdMs: number; }
export interface NetworkIncidentEvaluation { incidents: NetworkIncident[]; opened: NetworkIncident[]; escalated: NetworkIncident[]; recovered: NetworkIncident[]; }
export const DEFAULT_NETWORK_INCIDENT_SETTINGS: NetworkIncidentSettings = { consecutiveFailures: 2, latencyThresholdMs: 1500 };
export const NETWORK_INCIDENT_HISTORY_LIMIT = 200;
export function normaliseNetworkIncidentSettings(value: unknown): NetworkIncidentSettings {
  const row = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const failures = Number(row.consecutiveFailures); const latency = Number(row.latencyThresholdMs);
  return { consecutiveFailures: Number.isInteger(failures) && failures >= 1 && failures <= 5 ? failures : DEFAULT_NETWORK_INCIDENT_SETTINGS.consecutiveFailures, latencyThresholdMs: Number.isInteger(latency) && latency >= 100 && latency <= 30000 ? latency : DEFAULT_NETWORK_INCIDENT_SETTINGS.latencyThresholdMs };
}
function isIncident(value: unknown): value is NetworkIncident {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && item.id.length <= 120 && typeof item.endpointId === "string" && typeof item.endpointName === "string" && (item.kind === "availability" || item.kind === "latency") && (item.severity === "info" || item.severity === "warning" || item.severity === "critical") && (item.status === "active" || item.status === "resolved") && typeof item.openedAt === "number" && Number.isFinite(item.openedAt) && typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) && (item.resolvedAt === null || typeof item.resolvedAt === "number" && Number.isFinite(item.resolvedAt)) && typeof item.occurrences === "number" && Number.isInteger(item.occurrences) && item.occurrences >= 1 && typeof item.message === "string";
}
export function readNetworkIncidents(raw: string | null | undefined): NetworkIncident[] {
  if (!raw) return [];
  try { const value: unknown = JSON.parse(raw); return Array.isArray(value) ? value.filter(isIncident).slice(-NETWORK_INCIDENT_HISTORY_LIMIT) : []; } catch { return []; }
}
export function networkIncidentsJson(incidents: NetworkIncident[]): string { return JSON.stringify(incidents.filter(isIncident).slice(-NETWORK_INCIDENT_HISTORY_LIMIT)); }
export function evaluateNetworkIncidents(existing: NetworkIncident[], endpoints: Array<{ id: string; name: string; enabled: boolean }>, histories: Record<string, Array<{ status: string; elapsedMs: number | null; checkedAt: number }>>, rawSettings: NetworkIncidentSettings | unknown = DEFAULT_NETWORK_INCIDENT_SETTINGS, now = Date.now(), endpointIds?: string[]): NetworkIncidentEvaluation {
  const settings = normaliseNetworkIncidentSettings(rawSettings);
  let incidents = existing.filter(isIncident).slice(-NETWORK_INCIDENT_HISTORY_LIMIT);
  const opened: NetworkIncident[] = []; const escalated: NetworkIncident[] = []; const recovered: NetworkIncident[] = [];
  for (const endpoint of endpoints.filter(item => item.enabled && (!endpointIds || endpointIds.includes(item.id)))) {
    const history = histories[endpoint.id] ?? []; const latest = history[history.length - 1];
    if (!latest || latest.status === "unknown") continue;
    const failures = ["unreachable", "service-error"];
    let consecutiveFailures = 0;
    for (let index = history.length - 1; index >= 0; index -= 1) { if (failures.includes(history[index].status)) consecutiveFailures += 1; else break; }
    const availabilityActive = consecutiveFailures >= settings.consecutiveFailures;
    const latencyActive = (latest.status === "reachable" || latest.status === "slow") && latest.elapsedMs !== null && Number.isFinite(latest.elapsedMs) && latest.elapsedMs >= settings.latencyThresholdMs;
    const candidates: Array<{ kind: IncidentKind; severity: IncidentSeverity; message: string }> = [];
    if (availabilityActive) candidates.push({ kind: "availability", severity: latest.status === "service-error" || consecutiveFailures >= 3 ? "critical" : "warning", message: endpoint.name + " has " + consecutiveFailures + " consecutive failed checks (" + latest.status + ")." });
    if (latencyActive) candidates.push({ kind: "latency", severity: latest.elapsedMs !== null && latest.elapsedMs >= settings.latencyThresholdMs * 2 ? "critical" : "warning", message: endpoint.name + " response time is " + latest.elapsedMs + " ms (threshold " + settings.latencyThresholdMs + " ms)." });
    for (const candidate of candidates) {
      const index = incidents.findIndex(item => item.endpointId === endpoint.id && item.kind === candidate.kind && item.status === "active");
      if (index < 0) {
        const incident: NetworkIncident = { id: endpoint.id + ":" + candidate.kind + ":" + now.toString(36), endpointId: endpoint.id, endpointName: endpoint.name, kind: candidate.kind, severity: candidate.severity, status: "active", openedAt: now, updatedAt: now, resolvedAt: null, occurrences: 1, message: candidate.message };
        incidents.push(incident); opened.push(incident);
      } else {
        const previous = incidents[index]; const rank = { info: 0, warning: 1, critical: 2 };
        const next: NetworkIncident = { ...previous, endpointName: endpoint.name, severity: rank[candidate.severity] > rank[previous.severity] ? candidate.severity : previous.severity, updatedAt: now, occurrences: previous.occurrences + 1, message: candidate.message };
        incidents[index] = next;
        if (next.severity !== previous.severity) escalated.push(next);
      }
    }
    const shouldResolve = (incident: NetworkIncident): boolean => incident.endpointId === endpoint.id && incident.status === "active" && (incident.kind === "availability" ? latest.status === "reachable" || latest.status === "slow" : (latest.status === "reachable" || latest.status === "slow") && latest.elapsedMs !== null && latest.elapsedMs < settings.latencyThresholdMs);
    incidents = incidents.map(incident => { if (!shouldResolve(incident)) return incident; const resolved = { ...incident, severity: "info" as const, status: "resolved" as const, updatedAt: now, resolvedAt: now, message: incident.endpointName + (incident.kind === "availability" ? " is responding again." : " latency is back below the configured threshold.") }; recovered.push(resolved); return resolved; });
  }
  return { incidents: incidents.slice(-NETWORK_INCIDENT_HISTORY_LIMIT), opened, escalated, recovered };
}
export function networkIncidentsMarkdown(incidents: NetworkIncident[], generatedAt = Date.now()): string {
  const rows = incidents.slice().reverse().map(item => "- [" + item.severity.toUpperCase() + "] " + item.status.toUpperCase() + " · " + item.endpointName + " · " + item.kind + " · opened " + new Date(item.openedAt).toISOString() + (item.resolvedAt === null ? "" : " · recovered " + new Date(item.resolvedAt).toISOString()) + " · " + item.message).join("\n") || "- No incidents recorded.";
  return ["# Network incident report", "", "Generated: " + new Date(generatedAt).toISOString(), "", "## Active incidents", "- " + incidents.filter(item => item.status === "active").length, "", "## Incident history", rows, "", "Unknown observations neither open nor resolve incidents. Alerts are based on configured thresholds and retained endpoint checks; they are advisory and do not perform remediation.", ""].join("\n");
}
