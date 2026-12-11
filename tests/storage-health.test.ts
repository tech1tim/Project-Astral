import { describe, expect, it } from "vitest";
import { formatStorageBytes, storageUsagePercent } from "../src/storage-health";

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
