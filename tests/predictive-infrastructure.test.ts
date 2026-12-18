import { describe, expect, it } from "vitest";
import { analysePredictiveInfrastructure, predictiveInfrastructureMarkdown } from "../src/predictive-infrastructure";
import type { NetworkEndpoint, NetworkEndpointHistories } from "../src/network-endpoints";
import type { NetworkIncident } from "../src/network-incidents";
import type { NetworkProbeHistoryEntry } from "../src/network-diagnostics";
const endpoint: NetworkEndpoint = { id: "api", name: "API", url: "https://api.example/health", enabled: true, dependsOn: [] };
const sample = (checkedAt: number, status: NetworkProbeHistoryEntry["status"], elapsedMs: number | null): NetworkProbeHistoryEntry => ({ url: endpoint.url, checkedAt, status, elapsedMs, httpStatus: status === "reachable" ? 200 : null });
const healthy: NetworkEndpointHistories = { api: Array.from({ length: 12 }, (_, index) => sample(1_000 + index * 60_000, "reachable", 100 + index)) };
const incident: NetworkIncident = { id: "i1", endpointId: "api", endpointName: "API", kind: "availability", severity: "warning", status: "resolved", openedAt: 2_000_000, updatedAt: 2_100_000, resolvedAt: 2_100_000, occurrences: 4, message: "Repeated outage" };
describe("predictive infrastructure intelligence", () => {
  it("marks sparse observations as insufficient instead of inventing a score", () => { const report = analysePredictiveInfrastructure([endpoint], { api: [sample(1000, "reachable", 100)] }, [], 2000); expect(report.endpoints[0].level).toBe("insufficient-data"); expect(report.endpoints[0].score).toBeNull(); });
  it("keeps a stable healthy service at low advisory risk with adequate samples", () => { const report = analysePredictiveInfrastructure([endpoint], healthy, [], 1_000_000); expect(report.endpoints[0].level).toBe("low"); expect(report.endpoints[0].score).toBe(0); expect(report.endpoints[0].confidence).toBe("medium"); });
  it("detects a rising latency trend", () => { const history = Array.from({ length: 12 }, (_, index) => sample(1_000 + index * 60_000, "reachable", index < 6 ? 100 : 300)); const report = analysePredictiveInfrastructure([endpoint], { api: history }, [], 1_000_000); expect(report.endpoints[0].latencyChangePercent).toBe(200); expect(report.endpoints[0].drivers.some(driver => driver.includes("increased 200%"))).toBe(true); });
  it("scores repeated failures and recurring incident occurrences", () => { const history = Array.from({ length: 10 }, (_, index) => sample(1_000 + index * 60_000, index >= 7 ? "unreachable" : "reachable", index >= 7 ? null : 100)); const report = analysePredictiveInfrastructure([endpoint], { api: history }, [incident], 1_000_000); expect(report.endpoints[0].failureRatePercent).toBe(40); expect(report.endpoints[0].recurringIncidentCount).toBe(3); expect(report.endpoints[0].score).toBeGreaterThan(30); });
  it("exports the advisory and data-quality caveats", () => { const report = analysePredictiveInfrastructure([endpoint], healthy, [], 1_000_000); const markdown = predictiveInfrastructureMarkdown(report); expect(markdown).toContain("not machine-learning forecasts"); expect(markdown).toContain("Endpoint assessments"); });
});
