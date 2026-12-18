import { describe, expect, it } from "vitest";
import { analyseNetworkTraffic, networkTrafficReportMarkdown } from "../src/network-traffic-intelligence";
import { createNetworkEndpoint, setNetworkEndpointDependencies, type NetworkEndpointHistories } from "../src/network-endpoints";

describe("network traffic intelligence", () => {
  const api = createNetworkEndpoint("API", "https://api.example.com/health", "api");
  const auth = createNetworkEndpoint("Auth", "https://auth.example.com/health", "auth");
  const web = createNetworkEndpoint("Web", "https://web.example.com/health", "web");
  const endpoints = setNetworkEndpointDependencies(setNetworkEndpointDependencies([api, auth, web], "auth", ["api"]), "web", ["auth"]);
  it("tracks dependency chains and downstream impact", () => {
    const report = analyseNetworkTraffic(endpoints, {}, 10000);
    expect(report.endpointInsights.find(item => item.endpointId === "api")?.impactedServices.sort()).toEqual(["auth", "web"]);
    expect(report.endpointInsights.find(item => item.endpointId === "web")?.dependsOn).toEqual(["auth"]);
  });
  it("detects temporally correlated failures across distinct endpoints", () => {
    const histories: NetworkEndpointHistories = {
      api: [{ url: api.url, status: "unreachable", httpStatus: null, elapsedMs: 5000, checkedAt: 1000 }],
      auth: [{ url: auth.url, status: "service-error", httpStatus: 503, elapsedMs: 1200, checkedAt: 1100 }],
      web: [{ url: web.url, status: "unknown", httpStatus: null, elapsedMs: null, checkedAt: 1150 }]
    };
    const report = analyseNetworkTraffic(endpoints, histories, 2000, 500);
    expect(report.correlatedIncidents).toHaveLength(1);
    expect(report.correlatedIncidents[0].endpointIds.sort()).toEqual(["api", "auth"]);
    expect(report.failedEndpoints).toBe(2);
    expect(report.unknownEndpoints).toBe(1);
  });
  it("does not call isolated failures a correlated incident", () => {
    const report = analyseNetworkTraffic(endpoints, { api: [{ url: api.url, status: "unreachable", httpStatus: null, elapsedMs: 50, checkedAt: 1000 }] }, 2000, 500);
    expect(report.correlatedIncidents).toHaveLength(0);
  });
  it("ranks latency and exports a caveated Markdown report", () => {
    const report = analyseNetworkTraffic(endpoints, { api: [{ url: api.url, status: "reachable", httpStatus: 200, elapsedMs: 250, checkedAt: 1000 }] }, 2000);
    expect(report.endpointInsights.find(item => item.endpointId === "api")?.latestLatencyMs).toBe(250);
    expect(networkTrafficReportMarkdown(report)).toContain("do not prove a shared root cause");
  });
});
