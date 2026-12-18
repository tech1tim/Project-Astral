import { normaliseNetworkEndpoint, readNetworkProbeHistory, type NetworkProbeHistoryEntry } from "./network-diagnostics";

export const NETWORK_ENDPOINT_LIMIT = 8;
export interface NetworkEndpoint { id: string; name: string; url: string; enabled: boolean; }
export type NetworkEndpointHistories = Record<string, NetworkProbeHistoryEntry[]>;
function safeId(value: unknown): value is string { return typeof value === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(value); }
export function createNetworkEndpoint(name: string, url: string, id: string): NetworkEndpoint {
  const label = name.trim();
  if (!label || label.length > 60) throw new Error("Endpoint name must contain 1–60 characters.");
  if (!safeId(id)) throw new Error("Invalid endpoint identifier.");
  return { id, name: label, url: normaliseNetworkEndpoint(url), enabled: true };
}
export function addNetworkEndpoint(items: NetworkEndpoint[], endpoint: NetworkEndpoint): NetworkEndpoint[] {
  if (items.length >= NETWORK_ENDPOINT_LIMIT) throw new Error("You can save up to eight endpoints.");
  if (items.some(item => item.id === endpoint.id || item.url.toLowerCase() === endpoint.url.toLowerCase())) throw new Error("This endpoint is already saved.");
  return [...items, endpoint];
}
export function removeNetworkEndpoint(items: NetworkEndpoint[], id: string): NetworkEndpoint[] { return items.filter(item => item.id !== id); }
export function setNetworkEndpointEnabled(items: NetworkEndpoint[], id: string, enabled: boolean): NetworkEndpoint[] { return items.map(item => item.id === id ? { ...item, enabled } : item); }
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
        if (!result.some(existing => existing.id === endpoint.id || existing.url.toLowerCase() === endpoint.url.toLowerCase())) result.push({ ...endpoint, enabled: row.enabled });
      } catch { /* Ignore malformed saved entries. */ }
      if (result.length >= NETWORK_ENDPOINT_LIMIT) break;
    }
    return result;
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
  const statuses = enabled.map(item => { const history = histories[item.id] ?? []; return history[history.length - 1]?.status ?? "unknown"; });
  if (statuses.some(status => status === "unreachable" || status === "service-error")) return "attention";
  if (statuses.every(status => status === "reachable" || status === "slow")) return "healthy";
  return "unknown";
}
export function networkEndpointHistoriesJson(histories: NetworkEndpointHistories): string {
  const safe: NetworkEndpointHistories = {};
  for (const [id, entries] of Object.entries(histories)) if (safeId(id) && Array.isArray(entries)) safe[id] = entries.slice(-60);
  return JSON.stringify(safe);
}
export function networkEndpointsJson(endpoints: NetworkEndpoint[]): string { return JSON.stringify(readNetworkEndpoints(JSON.stringify(endpoints))); }
