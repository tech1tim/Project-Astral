import { describe, expect, it } from "vitest";
import { addNetworkEndpoint, createNetworkEndpoint, networkFleetStatus, networkEndpointHistoriesJson, readNetworkEndpointHistories, readNetworkEndpoints, removeNetworkEndpoint, setNetworkEndpointDependencies, setNetworkEndpointEnabled } from "../src/network-endpoints";

describe("multi-endpoint registry", () => {
  const first = createNetworkEndpoint("API", "https://api.example.com/health", "api");
  const second = createNetworkEndpoint("Web", "https://web.example.com/health", "web");
  it("validates and normalises endpoint URLs and labels", () => {
    expect(first.url).toBe("https://api.example.com/health");
    expect(() => createNetworkEndpoint(" ", "https://example.com", "bad")).toThrow();
    expect(() => createNetworkEndpoint("API", "file:///etc/passwd", "bad")).toThrow();
    expect(() => createNetworkEndpoint("API", "https://user:pass@example.com", "bad")).toThrow();
  });
  it("adds unique endpoints and enforces the eight-endpoint limit", () => {
    expect(addNetworkEndpoint([first], second)).toHaveLength(2);
    expect(() => addNetworkEndpoint([first], first)).toThrow(/already saved/);
    const many = Array.from({ length: 8 }, (_, index) => createNetworkEndpoint("Endpoint " + index, "https://host" + index + ".example.com", "host" + index));
    expect(() => addNetworkEndpoint(many, createNetworkEndpoint("Extra", "https://extra.example.com", "extra"))).toThrow(/eight/);
  });
  it("removes and disables endpoints without mutating input", () => {
    const items = [first, second];
    expect(removeNetworkEndpoint(items, "api")).toEqual([second]);
    expect(setNetworkEndpointEnabled(items, "api", false)[0].enabled).toBe(false);
    expect(items[0].enabled).toBe(true);
  });
  it("ignores malformed and duplicate saved entries", () => {
    const raw = JSON.stringify([first, { ...second, url: "javascript:alert(1)" }, first, { id: "third", name: "Third", url: "https://third.example.com", enabled: false }]);
    expect(readNetworkEndpoints(raw)).toEqual([first, { id: "third", name: "Third", url: "https://third.example.com/", enabled: false, dependsOn: [] }]);
    expect(readNetworkEndpoints("{broken")).toEqual([]);
  });
  it("validates dependency graphs and rejects cycles", () => {
    const items = [first, second];
    const linked = setNetworkEndpointDependencies(items, "web", ["api"]);
    expect(linked.find(item => item.id === "web")?.dependsOn).toEqual(["api"]);
    expect(() => setNetworkEndpointDependencies(linked, "api", ["web"])).toThrow(/cycle/);
    expect(setNetworkEndpointDependencies(items, "api", ["api", "missing"])[0].dependsOn).toEqual([]);
  });
  it("keeps history isolated by endpoint and discards unknown IDs", () => {
    const history = { api: [{ url: first.url, status: "reachable", httpStatus: 200, elapsedMs: 12, checkedAt: 1000 }], orphan: [{ url: second.url, status: "reachable", httpStatus: 200, elapsedMs: 10, checkedAt: 1000 }] };
    const parsed = readNetworkEndpointHistories(JSON.stringify(history), [first]);
    expect(parsed.api).toHaveLength(1);
    expect(parsed.orphan).toBeUndefined();
    expect(JSON.parse(networkEndpointHistoriesJson(parsed)).api).toHaveLength(1);
  });
  it("summarises fleet state without treating unknown as a failure", () => {
    expect(networkFleetStatus([first, second], { api: [{ url: first.url, status: "reachable", httpStatus: 200, elapsedMs: 10, checkedAt: 1 }] })).toBe("unknown");
    expect(networkFleetStatus([first, second], { api: [{ url: first.url, status: "reachable", httpStatus: 200, elapsedMs: 10, checkedAt: 1 }], web: [{ url: second.url, status: "unreachable", httpStatus: null, elapsedMs: 100, checkedAt: 2 }] })).toBe("attention");
    expect(networkFleetStatus([first], { api: [{ url: first.url, status: "slow", httpStatus: 200, elapsedMs: 1200, checkedAt: 1 }] })).toBe("healthy");
    expect(networkFleetStatus([], {})).toBe("empty");
  });
});
