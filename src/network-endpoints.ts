import { normaliseNetworkEndpoint, readNetworkProbeHistory, type NetworkProbeHistoryEntry } from "./network-diagnostics";

export const NETWORK_ENDPOINT_LIMIT = 8;
export interface NetworkEndpoint { id: string; name: string; url: string; enabled: boolean; dependsOn: string[]; }
export type NetworkEndpointHistories = Record<string, NetworkProbeHistoryEntry[]>;
function safeId(value: unknown): value is string { return typeof value === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(value); }
export function createNetworkEndpoint(name: string, url: string, id: string): NetworkEndpoint {
  const label = name.trim();
  if (!label || label.length > 60) throw new Error("Endpoint name must contain 1–60 characters.");
  if (!safeId(id)) throw new Error("Invalid endpoint identifier.");
  return { id, name: label, url: normaliseNetworkEndpoint(url), enabled: true, dependsOn: [] };
}
export function addNetworkEndpoint(items: NetworkEndpoint[], endpoint: NetworkEndpoint): NetworkEndpoint[] {
  if (items.length >= NETWORK_ENDPOINT_LIMIT) throw new Error("You can save up to eight endpoints.");
  if (items.some(item => item.id === endpoint.id || item.url.toLowerCase() === endpoint.url.toLowerCase())) throw new Error("This endpoint is already saved.");
  return [...items, endpoint];
}
export function removeNetworkEndpoint(items: NetworkEndpoint[], id: string): NetworkEndpoint[] { return items.filter(item => item.id !== id); }
export function setNetworkEndpointEnabled(items: NetworkEndpoint[], id: string, enabled: boolean): NetworkEndpoint[] { return items.map(item => item.id === id ? { ...item, enabled } : item); }
export function setNetworkEndpointDependencies(items: NetworkEndpoint[], id: string, dependencies: string[]): NetworkEndpoint[] {
  const endpoint = items.find(item => item.id === id);
  if (!endpoint) throw new Error("Endpoint not found.");
  const allowed = new Set(items.map(item => item.id));
  const next = [...new Set(dependencies)].filter(dependency => dependency !== id && allowed.has(dependency));
  const graph = new Map(items.map(item => [item.id, item.id === id ? next : (item.dependsOn ?? []).filter(value => allowed.has(value) && value !== item.id)]));
  const visiting = new Set<string>(); const visited = new Set<string>();
  const visit = (node: string): void => {
    if (visiting.has(node)) throw new Error("Dependency cycle detected. Choose a one-way dependency chain.");
    if (visited.has(node)) return;
    visiting.add(node); for (const dependency of graph.get(node) ?? []) visit(dependency);
    visiting.delete(node); visited.add(node);
  };
  for (const item of items) visit(item.id);
  return items.map(item => item.id === id ? { ...item, dependsOn: next } : { ...item, dependsOn: (item.dependsOn ?? []).filter(value => allowed.has(value) && value !== item.id) });
}
export function readNetworkEndpoints(raw: string | null | undefined): NetworkEndpoint[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const result: NetworkEndpoint[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || !safeId(row.id) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 60 || typeof row.url !== "string" || typeof row.enabled !== "boolean") continue;
      try {
        const endpoint = createNetworkEndpoint(row.name, row.url, row.id);
        if (!result.some(existing => existing.id === endpoint.id || existing.url.toLowerCase() === endpoint.url.toLowerCase())) result.push({ ...endpoint, enabled: row.enabled, dependsOn: Array.isArray(row.dependsOn) ? row.dependsOn.filter((value): value is string => typeof value === "string" && safeId(value)) : [] });
      } catch { /* Ignore malformed saved entries. */ }
      if (result.length >= NETWORK_ENDPOINT_LIMIT) break;
    }
    return result.map(endpoint => ({ ...endpoint, dependsOn: [...new Set(endpoint.dependsOn)].filter(id => id !== endpoint.id && result.some(candidate => candidate.id === id)) }));
  } catch { return []; }
}
export function readNetworkEndpointHistories(raw: string | null | undefined, endpoints: NetworkEndpoint[]): NetworkEndpointHistories {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const source = value as Record<string, unknown>;
    return Object.fromEntries(endpoints.map(endpoint => [endpoint.id, readNetworkProbeHistory(JSON.stringify(source[endpoint.id] ?? []))]));
  } catch { return {}; }
}
export function networkFleetStatus(endpoints: NetworkEndpoint[], histories: NetworkEndpointHistories): "empty" | "healthy" | "attention" | "unknown" {
  const enabled = endpoints.filter(item => item.enabled);
  if (!enabled.length) return "empty";
  const hasFailure = enabled.some(item => {
    const history = histories[item.id] ?? [];
    const latestStatus = history[history.length - 1]?.status ?? "unknown";
    return latestStatus === "unreachable" || latestStatus === "service-error";
  });
  if (hasFailure) return "attention";
  const allHealthy = enabled.every(item => {
    const history = histories[item.id] ?? [];
    const latestStatus = history[history.length - 1]?.status ?? "unknown";
    return latestStatus === "reachable" || latestStatus === "slow";
  });
  return allHealthy ? "healthy" : "unknown";
}
export function networkEndpointHistoriesJson(histories: NetworkEndpointHistories): string {
  const safe: NetworkEndpointHistories = {};
  for (const [id, entries] of Object.entries(histories)) if (safeId(id) && Array.isArray(entries)) safe[id] = entries.slice(-60);
  return JSON.stringify(safe);
}
export function networkEndpointsJson(endpoints: NetworkEndpoint[]): string { return JSON.stringify(readNetworkEndpoints(JSON.stringify(endpoints))); }
