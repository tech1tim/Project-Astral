export interface SystemSnapshot {
  capturedAt: number;
  platform: string;
  logicalProcessors: number | null;
  deviceMemoryGb: number | null;
  jsHeapUsed: number | null;
  jsHeapLimit: number | null;
  storageUsed: number | null;
  storageQuota: number | null;
  storagePersisted: boolean | null;
  online: boolean;
  effectiveConnection: string | null;
  effectiveRttMs?: number | null;
  downlinkMbps?: number | null;
  saveData?: boolean | null;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  secureContext: boolean;
}
export interface ServiceProbe {
  reachable: boolean;
  detail: string;
  elapsedMs: number;
}
interface ExtendedNavigator extends Navigator {
  deviceMemory?: number;
  userAgentData?: { platform?: string };
  connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
  getBattery?: () => Promise<{ level: number; charging: boolean }>;
}
interface ExtendedPerformance extends Performance {
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
}
export async function readSystemSnapshot(): Promise<SystemSnapshot> {
  const nav = navigator as ExtendedNavigator;
  const perf = performance as ExtendedPerformance;
  let storageUsed: number | null = null;
  let storageQuota: number | null = null;
  let storagePersisted: boolean | null = null;
  try {
    const estimate = await navigator.storage?.estimate();
    storageUsed = typeof estimate?.usage === "number" ? estimate.usage : null;
    storageQuota = typeof estimate?.quota === "number" ? estimate.quota : null;
    storagePersisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch { /* Storage estimates are optional browser capabilities. */ }
  let batteryLevel: number | null = null;
  let batteryCharging: boolean | null = null;
  try {
    if (nav.getBattery) {
      const battery = await nav.getBattery();
      batteryLevel = Number.isFinite(battery.level) ? Math.max(0, Math.min(1, battery.level)) : null;
      batteryCharging = battery.charging;
    }
  } catch { /* Battery API may be unavailable or permission-restricted. */ }
  const heap = perf.memory;
  return {
    capturedAt: Date.now(),
    platform: nav.userAgentData?.platform || nav.platform || "Not exposed by browser",
    logicalProcessors: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
    deviceMemoryGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
    jsHeapUsed: heap?.usedJSHeapSize ?? null,
    jsHeapLimit: heap?.jsHeapSizeLimit ?? null,
    storageUsed,
    storageQuota,
    storagePersisted,
    online: navigator.onLine,
    effectiveConnection: nav.connection?.effectiveType ?? null,
    effectiveRttMs: typeof nav.connection?.rtt === "number" && Number.isFinite(nav.connection.rtt) ? nav.connection.rtt : null,
    downlinkMbps: typeof nav.connection?.downlink === "number" && Number.isFinite(nav.connection.downlink) ? nav.connection.downlink : null,
    saveData: typeof nav.connection?.saveData === "boolean" ? nav.connection.saveData : null,
    batteryLevel,
    batteryCharging,
    secureContext: window.isSecureContext
  };
}
export async function probeLocalOllama(baseUrl: string): Promise<ServiceProbe> {
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new Error("Ollama address is not a valid URL."); }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("For privacy, diagnostics only probe an Ollama service on this device.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Ollama address must use HTTP or HTTPS.");
  url.pathname = "/api/tags"; url.search = ""; url.hash = ""; url.username = ""; url.password = "";
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
  const started = performance.now();
  try {
    const response = await fetch(url.toString(), { method: "GET", cache: "no-store", signal: controller.signal });
    const elapsedMs = Math.round(performance.now() - started);
    if (!response.ok) return { reachable: false, detail: `HTTP ${response.status}`, elapsedMs };
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { models?: unknown }).models)) {
      return { reachable: false, detail: "Unexpected Ollama response", elapsedMs };
    }
    return { reachable: true, detail: `Ollama API responded in ${elapsedMs} ms`, elapsedMs };
  } catch (error) {
    const detail = error instanceof Error && error.name === "AbortError"
      ? "Timed out after 4 seconds"
      : "Unavailable or blocked by browser CORS policy";
    return { reachable: false, detail, elapsedMs: Math.round(performance.now() - started) };
  } finally { window.clearTimeout(timeout); }
}
