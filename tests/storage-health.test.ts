import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatStorageBytes,
  normaliseStorageEstimate,
  readStorageHealth,
  requestPersistentStorage,
  storageUsagePercent
} from "../src/storage-health";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubStorage(storage: Partial<StorageManager> | undefined): void {
  vi.stubGlobal("navigator", storage ? { storage } : {});
}

describe("formatStorageBytes", () => {
  it("formats byte, kibibyte and mebibyte values", () => {
    expect(formatStorageBytes(512)).toBe("512 B");
    expect(formatStorageBytes(1024)).toBe("1.0 KB");
    expect(formatStorageBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("handles missing and invalid values safely", () => {
    expect(formatStorageBytes(undefined)).toBe("Unavailable");
    expect(formatStorageBytes(Number.NaN)).toBe("Unavailable");
    expect(formatStorageBytes(-1)).toBe("Unavailable");
  });
});

describe("storageUsagePercent", () => {
  it("calculates a bounded percentage", () => {
    expect(storageUsagePercent(25, 100)).toBe(25);
    expect(storageUsagePercent(150, 100)).toBe(100);
    expect(storageUsagePercent(0, 100)).toBe(0);
  });

  it("returns undefined when a valid quota is unavailable", () => {
    expect(storageUsagePercent(10, undefined)).toBeUndefined();
    expect(storageUsagePercent(10, 0)).toBeUndefined();
    expect(storageUsagePercent(-1, 100)).toBeUndefined();
  });
});

describe("normaliseStorageEstimate", () => {
  it("keeps only finite, non-negative usage and positive quota values", () => {
    expect(normaliseStorageEstimate({ usage: 0, quota: 1024 })).toEqual({ usage: 0, quota: 1024 });
    expect(normaliseStorageEstimate({ usage: -1, quota: 0 })).toEqual({});
    expect(normaliseStorageEstimate({ usage: Number.NaN, quota: Number.POSITIVE_INFINITY })).toEqual({});
  });
});

describe("readStorageHealth", () => {
  it("reports when the Storage API is unavailable", async () => {
    stubStorage(undefined);
    await expect(readStorageHealth()).resolves.toEqual({
      supported: false,
      persistSupported: false
    });
  });

  it("returns a valid snapshot and ignores malformed estimates", async () => {
    stubStorage({
      estimate: vi.fn().mockResolvedValue({ usage: Number.NaN, quota: -10 }),
      persisted: vi.fn().mockResolvedValue(true),
      persist: vi.fn()
    });

    await expect(readStorageHealth()).resolves.toEqual({
      supported: true,
      persistSupported: true,
      persisted: true
    });
  });

  it("keeps the diagnostics view usable when estimate and persisted checks reject", async () => {
    stubStorage({
      estimate: vi.fn().mockRejectedValue(new Error("estimate unavailable")),
      persisted: vi.fn().mockRejectedValue(new Error("permission denied"))
    });

    await expect(readStorageHealth()).resolves.toEqual({
      supported: true,
      persistSupported: false
    });
  });
});

describe("requestPersistentStorage", () => {
  it("reports a browser denial without throwing", async () => {
    stubStorage({
      estimate: vi.fn().mockResolvedValue({ usage: 10, quota: 100 }),
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockResolvedValue(false)
    });

    const health = await requestPersistentStorage();
    expect(health.persisted).toBe(false);
    expect(health.usage).toBe(10);
    expect(health.quota).toBe(100);
  });

  it("falls back to a fresh snapshot when the persistence request rejects", async () => {
    stubStorage({
      estimate: vi.fn().mockResolvedValue({ usage: 20, quota: 200 }),
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockRejectedValue(new Error("request rejected"))
    });

    const health = await requestPersistentStorage();
    expect(health.supported).toBe(true);
    expect(health.usage).toBe(20);
    expect(health.quota).toBe(200);
    expect(health.persisted).toBe(false);
  });
});
