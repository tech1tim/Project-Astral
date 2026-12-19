/** Central disk/storage policy. Astral-managed persistent data must stay within this budget. */
export const ASTRAL_MAX_DISK_BYTES = 25 * 1024 * 1024 * 1024;
export const ASTRAL_RESERVED_DISK_BYTES = 2 * 1024 * 1024 * 1024;
export const ASTRAL_MANAGED_DATA_BUDGET_BYTES = ASTRAL_MAX_DISK_BYTES - ASTRAL_RESERVED_DISK_BYTES;
export const ASTRAL_STORAGE_POLICY_VERSION = 1;
export interface StorageUsage { appBytes: number; managedDataBytes: number; availableBytes?: number; }
export function validateStorageUsage(value: unknown): value is StorageUsage {
 if (!value || typeof value !== "object") return false; const usage=value as StorageUsage;
 return Number.isSafeInteger(usage.appBytes) && usage.appBytes >= 0 && Number.isSafeInteger(usage.managedDataBytes) && usage.managedDataBytes >= 0 && (usage.availableBytes === undefined || Number.isSafeInteger(usage.availableBytes) && usage.availableBytes >= 0);
}
export function storageBudgetStatus(usage: StorageUsage): { withinBudget: boolean; remainingBytes: number; reason: string } {
 if (!validateStorageUsage(usage)) throw new Error("Storage usage values must be non-negative safe integers.");
 const remainingBytes=Math.max(0,ASTRAL_MANAGED_DATA_BUDGET_BYTES-usage.managedDataBytes);
 const withinBudget=usage.appBytes<=ASTRAL_MAX_DISK_BYTES && usage.managedDataBytes<=ASTRAL_MANAGED_DATA_BUDGET_BYTES && (usage.availableBytes===undefined || usage.availableBytes>=0);
 return {withinBudget,remainingBytes,reason:withinBudget?"Within the 25 GiB Project Astral disk budget.":"Storage budget exceeded. Remove or relocate data before adding more."};
}
export function canAllocateStorage(usage: StorageUsage, additionalBytes: number): boolean {
 if (!validateStorageUsage(usage) || !Number.isSafeInteger(additionalBytes) || additionalBytes < 0) return false;
 return usage.appBytes + additionalBytes <= ASTRAL_MAX_DISK_BYTES && usage.managedDataBytes + additionalBytes <= ASTRAL_MANAGED_DATA_BUDGET_BYTES && (usage.availableBytes === undefined || additionalBytes <= usage.availableBytes);
}
export function formatStorageBytes(bytes: number): string {
 if (!Number.isFinite(bytes) || bytes < 0) return "Unknown";
 const units=["B","KiB","MiB","GiB"]; let value=bytes; let index=0; while(value>=1024&&index<units.length-1){value/=1024;index++;} return value.toFixed(index===0?0:2)+" "+units[index];
}
