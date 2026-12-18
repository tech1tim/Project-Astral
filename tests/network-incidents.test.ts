import { describe, expect, it } from "vitest";
import { DEFAULT_NETWORK_INCIDENT_SETTINGS, evaluateNetworkIncidents, networkIncidentsJson, networkIncidentsMarkdown, normaliseNetworkIncidentSettings, readNetworkIncidents } from "../src/network-incidents";

describe("network incident management", () => {
  const endpoint = { id: "api", name: "API", enabled: true };
  it("normalises alert thresholds and safely reads history", () => {
    expect(normaliseNetworkIncidentSettings({ consecutiveFailures: 99, latencyThresholdMs: 10 })).toEqual(DEFAULT_NETWORK_INCIDENT_SETTINGS);
    expect(readNetworkIncidents("{bad")).toEqual([]);
  });
  it("opens a warning after the configured consecutive failure count", () => {
    const history = { api: [{ status: "unreachable", elapsedMs: 20, checkedAt: 1 }, { status: "unreachable", elapsedMs: 20, checkedAt: 2 }] };
    const result = evaluateNetworkIncidents([], [endpoint], history, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    expect(result.opened).toHaveLength(1); expect(result.opened[0].severity).toBe("warning"); expect(result.incidents[0].status).toBe("active");
  });
  it("deduplicates active alerts and escalates repeated failures", () => {
    const first = evaluateNetworkIncidents([], [endpoint], { api: [{ status: "unreachable", elapsedMs: 10, checkedAt: 1 }, { status: "unreachable", elapsedMs: 10, checkedAt: 2 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    const next = evaluateNetworkIncidents(first.incidents, [endpoint], { api: [{ status: "unreachable", elapsedMs: 10, checkedAt: 1 }, { status: "unreachable", elapsedMs: 10, checkedAt: 2 }, { status: "unreachable", elapsedMs: 10, checkedAt: 3 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 20);
    expect(next.opened).toHaveLength(0); expect(next.escalated).toHaveLength(1); expect(next.incidents).toHaveLength(1); expect(next.incidents[0].severity).toBe("critical");
  });
  it("does not create incidents from unknown checks and resolves on recovery", () => {
    const unknown = evaluateNetworkIncidents([], [endpoint], { api: [{ status: "unknown", elapsedMs: null, checkedAt: 1 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    expect(unknown.incidents).toHaveLength(0);
    const active = evaluateNetworkIncidents([], [endpoint], { api: [{ status: "unreachable", elapsedMs: 10, checkedAt: 1 }, { status: "unreachable", elapsedMs: 10, checkedAt: 2 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    const recovered = evaluateNetworkIncidents(active.incidents, [endpoint], { api: [{ status: "unreachable", elapsedMs: 10, checkedAt: 1 }, { status: "unreachable", elapsedMs: 10, checkedAt: 2 }, { status: "reachable", elapsedMs: 30, checkedAt: 3 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 20);
    expect(recovered.recovered).toHaveLength(1); expect(recovered.incidents[0].resolvedAt).toBe(20); expect(recovered.incidents[0].severity).toBe("info");
  });
  it("opens and resolves latency alerts only at configured thresholds", () => {
    const slow = evaluateNetworkIncidents([], [endpoint], { api: [{ status: "slow", elapsedMs: 1800, checkedAt: 1 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    expect(slow.opened[0].kind).toBe("latency");
    const recovered = evaluateNetworkIncidents(slow.incidents, [endpoint], { api: [{ status: "slow", elapsedMs: 1800, checkedAt: 1 }, { status: "reachable", elapsedMs: 200, checkedAt: 2 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 20);
    expect(recovered.recovered).toHaveLength(1);
  });
  it("exports a local report and round-trips validated incidents", () => {
    const active = evaluateNetworkIncidents([], [endpoint], { api: [{ status: "unreachable", elapsedMs: 10, checkedAt: 1 }, { status: "unreachable", elapsedMs: 10, checkedAt: 2 }] }, DEFAULT_NETWORK_INCIDENT_SETTINGS, 10);
    expect(readNetworkIncidents(networkIncidentsJson(active.incidents))).toEqual(active.incidents);
    expect(networkIncidentsMarkdown(active.incidents, 100)).toContain("Unknown observations neither open nor resolve incidents.");
  });
});
