export interface StorageHealth {
  supported: boolean;
  usage?: number;
  quota?: number;
  persisted?: boolean;
  persistSupported: boolean;
}

export interface StorageEstimateInput {
  usage?: number;
  quota?: number;
}

export function normaliseStorageEstimate(estimate: StorageEstimateInput): StorageEstimateInput {
  const result: StorageEstimateInput = {};
  if (typeof estimate.usage === "number" && Number.isFinite(estimate.usage) && estimate.usage >= 0) {
    result.usage = estimate.usage;
  }
  if (typeof estimate.quota === "number" && Number.isFinite(estimate.quota) && estimate.quota > 0) {
    result.quota = estimate.quota;
  }
  return result;
}

function getStorageManager(): StorageManager | undefined {
  if (typeof navigator === "undefined") return undefined;
  return navigator.storage;
}

export async function readStorageHealth(): Promise<StorageHealth> {
  const storage = getStorageManager();
  if (!storage) return { supported: false, persistSupported: false };

  const health: StorageHealth = {
    supported: true,
    persistSupported: typeof storage.persist === "function"
  };

  const [estimateResult, persistedResult] = await Promise.allSettled([
    storage.estimate(),
    typeof storage.persisted === "function" ? storage.persisted() : Promise.resolve(undefined)
  ]);

  if (estimateResult.status === "fulfilled") {
    Object.assign(health, normaliseStorageEstimate(estimateResult.value));
  }
  if (persistedResult.status === "fulfilled" && typeof persistedResult.value === "boolean") {
    health.persisted = persistedResult.value;
  }
  return health;
}

export async function requestPersistentStorage(): Promise<StorageHealth> {
  const storage = getStorageManager();
  if (!storage || typeof storage.persist !== "function") return readStorageHealth();

  try {
    const granted = await storage.persist();
    const health = await readStorageHealth();
    return { ...health, persisted: granted };
  } catch {
    // Browser policy, permissions or an unavailable storage backend may reject the request.
    // Preserve the diagnostic snapshot instead of failing the Settings view.
    return readStorageHealth();
  }
}

export function formatStorageBytes(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return "Unavailable";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = value / 1024;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  return `${amount.toFixed(amount >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function storageUsagePercent(usage: number | undefined, quota: number | undefined): number | undefined {
  if (usage === undefined || quota === undefined || !Number.isFinite(usage) || !Number.isFinite(quota) || quota <= 0 || usage < 0) return undefined;
  return Math.min(100, Math.max(0, Math.round((usage / quota) * 100)));
}
