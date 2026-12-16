// Storage Quota Guard -- enforces a 15 GB cap on cloned repos.
// The browser typically allows up to ~20 GB for IndexedDB on desktop;
// we cap at 15 GB to leave headroom for the app's own data (documents,
// maps, messages, etc.) and to avoid hitting the browser's eviction
// threshold.

const MAX_STORAGE_BYTES = 15 * 1024 * 1024 * 1024; // 15 GB
const WARN_THRESHOLD = 0.85; // warn at 85% (12.75 GB)

export interface StorageEstimate {
  usage: number;
  quota: number;
  usedByRepos: number;
  remaining: number;
  percent: number;
  warning: boolean;
  exceeded: boolean;
}

export async function getStorageEstimate(repoStorageBytes: number): Promise<StorageEstimate> {
  let usage = 0;
  let quota = 0;
  try {
    const estimate = await navigator.storage.estimate();
    usage = estimate.usage ?? 0;
    quota = estimate.quota ?? 0;
  } catch { /* Storage API may be unavailable */ }

  const remaining = MAX_STORAGE_BYTES - repoStorageBytes;
  const percent = MAX_STORAGE_BYTES > 0 ? (repoStorageBytes / MAX_STORAGE_BYTES) * 100 : 0;
  return {
    usage,
    quota,
    usedByRepos: repoStorageBytes,
    remaining: Math.max(0, remaining),
    percent: Math.min(100, percent),
    warning: percent >= WARN_THRESHOLD * 100,
    exceeded: repoStorageBytes >= MAX_STORAGE_BYTES,
  };
}

export const STORAGE_CAP_BYTES = MAX_STORAGE_BYTES;
export const STORAGE_CAP_GB = 15;

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

export function canClone(repoStorageBytes: number, estSizeBytes: number): { ok: boolean; reason?: string } {
  const total = repoStorageBytes + estSizeBytes;
  if (total >= MAX_STORAGE_BYTES) {
    return {
      ok: false,
      reason: `Cloning this repo would use ${formatBytes(total)} of storage, exceeding the ${STORAGE_CAP_GB} GB cap. Free up space by deleting unused repos.`,
    };
  }
  return { ok: true };
}
