import { describe, expect, it } from "vitest";
import { buildNetworkOperationsSummary, networkOperationsSummaryMarkdown } from "../src/network-operations-center";
import type { NetworkTrafficIntelligence } from "../src/network-traffic-intelligence";
import type { NetworkIncident } from "../src/network-incidents";

const traffic: NetworkTrafficIntelligence = { generatedAt: 1000, endpointInsights: [
  { endpointId: "a", name: "API", status: "reachable", latestLatencyMs: 80, successRatePercent: 100, p95LatencyMs: 100, reliability: "healthy", dependsOn: [], impactedServices: [] },
  { endpointId: "b", name: "Web", status: "slow", latestLatencyMs: 1700, successRatePercent: 80, p95LatencyMs: 1800, reliability: "degraded", dependsOn: ["a"], impactedServices: [] },
  { endpointId: "c", name: "DB", status: "unreachable", latestLatencyMs: null, successRatePercent: 60, p95LatencyMs: 500, reliability: "unstable", dependsOn: [], impactedServices: ["a"] },
  { endpointId: "d", name: "Unknown", status: "unknown", latestLatencyMs: null, successRatePercent: null, p95LatencyMs: null, reliability: "insufficient-data", dependsOn: [], impactedServices: [] }
], correlatedIncidents: [{ observedStartAt: 100, lastObservedAt: 200, endpointIds: ["a", "c"], failedObservations: 2, statuses: ["unreachable"] }], checkedEndpoints: 3, failedEndpoints: 1, unknownEndpoints: 1, slowEndpoints: 1 };
const incident = (severity: NetworkIncident["severity"], status: NetworkIncident["status"], resolvedAt: number | null = null): NetworkIncident => ({ id: severity + status, endpointId: "c", endpointName: "DB", kind: "availability", severity, status, openedAt: 100, updatedAt: 200, resolvedAt, occurrences: 2, message: "test" });

describe("network operations center", () => {
  it("summarises service states and active incidents without counting unknown checks as healthy", () => {
    const result = buildNetworkOperationsSummary(traffic, [incident("critical", "active"), incident("warning", "active")], 1000);
    expect(result.monitoredServices).toBe(4);
    expect(result.healthPercent).toBe(57);
    expect(result.failedServices).toBe(1);
    expect(result.unknownServices).toBe(1);
    expect(result.activeIncidents).toBe(2);
    expect(result.overallStatus).toBe("critical");
  });
  it("counts only recoveries in the trailing 24-hour window", () => {
    const result = buildNetworkOperationsSummary(traffic, [incident("info", "resolved", 900), incident("info", "resolved", -90_000_000)], 1000);
    expect(result.recoveredLast24Hours).toBe(1);
  });
  it("handles empty and inconclusive fleets", () => {
    const empty = buildNetworkOperationsSummary({ ...traffic, endpointInsights: [], correlatedIncidents: [] }, [], 1000);
    expect(empty.overallStatus).toBe("empty");
    expect(empty.healthPercent).toBeNull();
    const unknown = buildNetworkOperationsSummary({ ...traffic, endpointInsights: [traffic.endpointInsights[3]], correlatedIncidents: [] }, [], 1000);
    expect(unknown.overallStatus).toBe("unknown");
    expect(unknown.healthPercent).toBeNull();
  });
  it("exports a report with interpretation limits", () => {
    const report = networkOperationsSummaryMarkdown(buildNetworkOperationsSummary(traffic, [], 1000));
    expect(report).toContain("# Network Operations Center report");
    expect(report).toContain("not an SLA");
  });
});