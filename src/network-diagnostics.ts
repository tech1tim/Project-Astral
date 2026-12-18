export type NetworkProbeStatus = "reachable" | "slow" | "service-error" | "unreachable" | "unknown";
export interface NetworkProbeResult { url: string; status: NetworkProbeStatus; httpStatus: number | null; elapsedMs: number | null; detail: string; checkedAt: number; }
export interface NetworkProbeHistoryEntry { url: string; status: NetworkProbeStatus; httpStatus: number | null; elapsedMs: number | null; checkedAt: number; }
export const NETWORK_HISTORY_LIMIT = 60;
export function normaliseNetworkEndpoint(value: string): string {
  const input = value.trim();
  if (!input || input.length > 2048) throw new Error("Enter a network endpoint between 1 and 2048 characters.");
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Enter a complete URL, including https:// or http://."); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only HTTP and HTTPS endpoints can be checked.");
  if (url.username || url.password) throw new Error("Remove embedded credentials from the endpoint URL.");
  url.hash = "";
  return url.toString();
}
export function classifyNetworkProbe(elapsedMs: number | null, httpStatus: number | null, timedOut = false): NetworkProbeStatus {
  if (timedOut) return "unreachable";
  if (elapsedMs === null || !Number.isFinite(elapsedMs) || elapsedMs < 0 || httpStatus === null) return "unknown";
  if (httpStatus >= 200 && httpStatus < 500) return elapsedMs >= 1000 ? "slow" : "reachable";
  if (httpStatus >= 500) return "service-error";
  return "unknown";
}
export async function probeNetworkEndpoint(value: string, timeoutMs = 5000): Promise<NetworkProbeResult> {
  const url = normaliseNetworkEndpoint(value);
  const started = performance.now();
  const controller = new AbortController();
  let timedOut = false;
  const timeout = globalThis.setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1000, Math.min(15000, timeoutMs)));
  try {
    const response = await fetch(url, { method: "HEAD", mode: "cors", credentials: "omit", cache: "no-store", redirect: "manual", signal: controller.signal });
    const elapsedMs = Math.max(0, Math.round(performance.now() - started));
    if (response.type === "opaqueredirect" || response.status === 0) return { url, status: "unknown", httpStatus: null, elapsedMs, detail: "Redirect or response details are hidden by browser security policy.", checkedAt: Date.now() };
    const status = classifyNetworkProbe(elapsedMs, response.status);
    return { url, status, httpStatus: response.status, elapsedMs, detail: "HTTP " + response.status + " · " + elapsedMs + " ms" + (new URL(url).protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname) ? " · unencrypted HTTP" : ""), checkedAt: Date.now() };
  } catch (error) {
    const elapsedMs = Math.max(0, Math.round(performance.now() - started));
    const timeoutReached = timedOut || error instanceof Error && error.name === "AbortError";
    return { url, status: timeoutReached ? "unreachable" : "unknown", httpStatus: null, elapsedMs, detail: timeoutReached ? "Request timed out." : "Request blocked or unavailable (often due to CORS, TLS, DNS or connectivity).", checkedAt: Date.now() };
  } finally { globalThis.clearTimeout(timeout); }
}
export function appendNetworkProbeHistory(history: NetworkProbeHistoryEntry[], result: NetworkProbeResult): NetworkProbeHistoryEntry[] {
  const safeHistory = history.filter(item => item && typeof item.url === "string" && ["reachable", "slow", "service-error", "unreachable", "unknown"].includes(item.status) && Number.isFinite(item.checkedAt) && item.checkedAt > 0 && item.checkedAt <= 8640000000000000 && (item.elapsedMs === null || Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0) && (item.httpStatus === null || Number.isInteger(item.httpStatus) && item.httpStatus >= 0 && item.httpStatus <= 599)).slice(-NETWORK_HISTORY_LIMIT);
  const entry: NetworkProbeHistoryEntry = { url: result.url.slice(0, 2048), status: result.status, httpStatus: result.httpStatus, elapsedMs: result.elapsedMs, checkedAt: result.checkedAt };
  return [...safeHistory, entry].slice(-NETWORK_HISTORY_LIMIT);
}
export function readNetworkProbeHistory(raw: string | null | undefined): NetworkProbeHistoryEntry[] {
  if (!raw) return [];
  try { const value: unknown = JSON.parse(raw); if (!Array.isArray(value)) return []; return value.filter((item): item is NetworkProbeHistoryEntry => !!item && typeof item === "object" && typeof item.url === "string" && ["reachable", "slow", "service-error", "unreachable", "unknown"].includes(String((item as NetworkProbeHistoryEntry).status)) && Number.isFinite((item as NetworkProbeHistoryEntry).checkedAt) && (item as NetworkProbeHistoryEntry).checkedAt > 0 && (item as NetworkProbeHistoryEntry).checkedAt <= 8640000000000000 && ((item as NetworkProbeHistoryEntry).elapsedMs === null || typeof (item as NetworkProbeHistoryEntry).elapsedMs === "number" && Number.isFinite((item as NetworkProbeHistoryEntry).elapsedMs) && (item as NetworkProbeHistoryEntry).elapsedMs >= 0) && ((item as NetworkProbeHistoryEntry).httpStatus === null || Number.isInteger((item as NetworkProbeHistoryEntry).httpStatus) && (item as NetworkProbeHistoryEntry).httpStatus! >= 0 && (item as NetworkProbeHistoryEntry).httpStatus! <= 599)).slice(-NETWORK_HISTORY_LIMIT); } catch { return []; }
}
function csv(value: string): string { return '"' + value.replace(/"/g, '""') + '"'; }
export function networkProbeHistoryCsv(history: NetworkProbeHistoryEntry[]): string {
  return ["checked_at,url,status,http_status,elapsed_ms", ...history.map(item => [new Date(item.checkedAt).toISOString(), csv(item.url), item.status, item.httpStatus === null ? "" : String(item.httpStatus), item.elapsedMs === null ? "" : String(item.elapsedMs)].join(","))].join("\n") + "\n";
}