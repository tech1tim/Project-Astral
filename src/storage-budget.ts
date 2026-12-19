import { ACTIVE_ASTRAL_EDITION, ASTRAL_EDITIONS, type AstralEditionId } from "./product-editions";

/** Backwards-compatible aliases now resolve to the Standard edition. */
export const ASTRAL_MAX_DISK_BYTES = ASTRAL_EDITIONS.standard.maxDiskBytes;
export const ASTRAL_RESERVED_DISK_BYTES = ASTRAL_EDITIONS.standard.reservedBytes;
export const ASTRAL_MANAGED_DATA_BUDGET_BYTES = ASTRAL_EDITIONS.standard.managedDataBudgetBytes;
export const ASTRAL_STORAGE_POLICY_VERSION = 2;
export interface StorageUsage { appBytes: number; managedDataBytes: number; availableBytes?: number; }
export function validateStorageUsage(value: unknown): value is StorageUsage {
  if (!value || typeof value !== "object") return false;
  const usage = value as StorageUsage;
  return Number.isSafeInteger(usage.appBytes) && usage.appBytes >= 0 &&
    Number.isSafeInteger(usage.managedDataBytes) && usage.managedDataBytes >= 0 &&
    (usage.availableBytes === undefined || Number.isSafeInteger(usage.availableBytes) && usage.availableBytes >= 0);
}
export function storageBudgetStatus(usage: StorageUsage, edition: AstralEditionId = ACTIVE_ASTRAL_EDITION): { withinBudget: boolean; remainingBytes: number; reason: string } {
  if (!validateStorageUsage(usage)) throw new Error("Storage usage values must be non-negative safe integers.");
  const profile = ASTRAL_EDITIONS[edition];
  const combinedBytes = usage.appBytes + usage.managedDataBytes;
  const remainingBytes = Math.max(0, Math.min(profile.managedDataBudgetBytes - usage.managedDataBytes, profile.maxDiskBytes - combinedBytes));
  const withinBudget = Number.isSafeInteger(combinedBytes) && combinedBytes <= profile.maxDiskBytes &&
    usage.managedDataBytes <= profile.managedDataBudgetBytes &&
    (usage.availableBytes === undefined || usage.availableBytes >= 0);
  return {
    withinBudget,
    remainingBytes,
    reason: withinBudget
      ? `Within the Astral ${profile.name} ${profile.maxDiskGB} GB disk budget.`
      : `Astral ${profile.name} storage budget exceeded. Remove or relocate data before adding more.`
  };
}
export function canAllocateStorage(usage: StorageUsage, additionalBytes: number, edition: AstralEditionId = ACTIVE_ASTRAL_EDITION): boolean {
  if (!validateStorageUsage(usage) || !Number.isSafeInteger(additionalBytes) || additionalBytes < 0) return false;
  const profile = ASTRAL_EDITIONS[edition];
  const combinedBytes = usage.appBytes + usage.managedDataBytes + additionalBytes;
  return Number.isSafeInteger(combinedBytes) && combinedBytes <= profile.maxDiskBytes &&
    usage.managedDataBytes + additionalBytes <= profile.managedDataBudgetBytes &&
    (usage.availableBytes === undefined || additionalBytes <= usage.availableBytes);
}
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown";
  const units = ["B", "KiB", "MiB", "GiB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(index === 0 ? 0 : 2) + " " + units[index];
}
