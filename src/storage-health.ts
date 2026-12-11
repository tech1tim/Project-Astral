export interface StorageHealth {
  supported: boolean;
  usage?: number;
  quota?: number;
  persisted?: boolean;
  persistSupported: boolean;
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
    health.usage = estimateResult.value.usage;
    health.quota = estimateResult.value.quota;
  }
  if (persistedResult.status === "fulfilled" && typeof persistedResult.value === "boolean") {
    health.persisted = persistedResult.value;
  }
  return health;
}

export async function requestPersistentStorage(): Promise<StorageHealth> {
  const storage = getStorageManager();
  if (!storage || typeof storage.persist !== "function") return readStorageHealth();
  const granted = await storage.persist();
  const health = await readStorageHealth();
  return { ...health, persisted: granted };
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
