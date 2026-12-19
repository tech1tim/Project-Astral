import { ACTIVE_ASTRAL_EDITION, ASTRAL_EDITIONS, type AstralEditionId } from "./product-editions";

// Repository clones and optional downloads consume the managed-data allowance;
// the reserved portion of each edition is kept for the installed application.
const GB = 1_000_000_000;
export function storageCapForEdition(edition: AstralEditionId = ACTIVE_ASTRAL_EDITION): number {
  return ASTRAL_EDITIONS[edition].managedDataBudgetBytes;
}
const MAX_STORAGE_BYTES = storageCapForEdition();
const WARN_THRESHOLD = 0.85;

export interface StorageEstimate {
  usage: number;
  quota: number;
  usedByRepos: number;
  remaining: number;
  percent: number;
  warning: boolean;
  exceeded: boolean;
}

export async function getStorageEstimate(repoStorageBytes: number, edition: AstralEditionId = ACTIVE_ASTRAL_EDITION): Promise<StorageEstimate> {
  let usage = 0;
  let quota = 0;
  try {
    const estimate = await navigator.storage.estimate();
    usage = estimate.usage ?? 0;
    quota = estimate.quota ?? 0;
  } catch { /* Storage API may be unavailable */ }

  const maxStorageBytes = storageCapForEdition(edition);
  const remaining = maxStorageBytes - repoStorageBytes;
  const percent = maxStorageBytes > 0 ? (repoStorageBytes / maxStorageBytes) * 100 : 0;
  return {
    usage,
    quota,
    usedByRepos: repoStorageBytes,
    remaining: Math.max(0, remaining),
    percent: Math.min(100, percent),
    warning: percent >= WARN_THRESHOLD * 100,
    exceeded: repoStorageBytes > maxStorageBytes,
  };
}

// Backwards-compatible exports now reflect the active edition's managed-data budget.
export const STORAGE_CAP_BYTES = MAX_STORAGE_BYTES;
export const STORAGE_CAP_GB = MAX_STORAGE_BYTES / GB;

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

export function canClone(repoStorageBytes: number, estSizeBytes: number, edition: AstralEditionId = ACTIVE_ASTRAL_EDITION): { ok: boolean; reason?: string } {
  if (!Number.isSafeInteger(repoStorageBytes) || repoStorageBytes < 0 || !Number.isSafeInteger(estSizeBytes) || estSizeBytes < 0) {
    return { ok: false, reason: "Storage sizes must be non-negative safe integers." };
  }
  const maxStorageBytes = storageCapForEdition(edition);
  const total = repoStorageBytes + estSizeBytes;
  if (!Number.isSafeInteger(total) || total > maxStorageBytes) {
    const capGB = maxStorageBytes / GB;
    return {
      ok: false,
      reason: `Cloning this repo would use ${formatBytes(total)} of storage, exceeding the Astral ${ASTRAL_EDITIONS[edition].name} managed-data allowance of ${capGB} GB. Free up space by deleting unused repos or optional downloads.`,
    };
  }
  return { ok: true };
}
