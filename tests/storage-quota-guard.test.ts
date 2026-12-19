import { describe, expect, it } from "vitest";
import { ASTRAL_EDITIONS } from "../src/product-editions";
import { canClone, getStorageEstimate, storageCapForEdition, STORAGE_CAP_BYTES, STORAGE_CAP_GB } from "../src/storage-quota-guard";

describe("edition-aware repository storage quota", () => {
  it("uses each edition's managed-data allowance, not its total disk ceiling", () => {
    expect(storageCapForEdition("lite")).toBe(4_500_000_000);
    expect(storageCapForEdition("standard")).toBe(14_000_000_000);
    expect(storageCapForEdition("full")).toBe(28_000_000_000);
    for (const edition of Object.values(ASTRAL_EDITIONS)) {
      expect(storageCapForEdition(edition.id)).toBe(edition.managedDataBudgetBytes);
    }
  });

  it("keeps the backwards-compatible constants aligned with the active Standard edition", () => {
    expect(STORAGE_CAP_BYTES).toBe(14_000_000_000);
    expect(STORAGE_CAP_GB).toBe(14);
  });

  it("allows a clone that exactly fills the managed-data allowance", () => {
    expect(canClone(4_000_000_000, 500_000_000, "lite")).toEqual({ ok: true });
    expect(canClone(13_000_000_000, 1_000_000_000, "standard")).toEqual({ ok: true });
    expect(canClone(27_000_000_000, 1_000_000_000, "full")).toEqual({ ok: true });
  });

  it("rejects a clone that exceeds the selected edition by one byte", () => {
    const result = canClone(4_500_000_000, 1, "lite");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("Astral Lite");
  });

  it("rejects negative, fractional and unsafe storage estimates", () => {
    expect(canClone(-1, 0, "lite").ok).toBe(false);
    expect(canClone(0, 1.5, "lite").ok).toBe(false);
    expect(canClone(Number.MAX_SAFE_INTEGER, 1, "full").ok).toBe(false);
  });

  it("reports remaining capacity and treats the exact limit as within budget", async () => {
    const atLimit = await getStorageEstimate(4_500_000_000, "lite");
    expect(atLimit.remaining).toBe(0);
    expect(atLimit.percent).toBe(100);
    expect(atLimit.exceeded).toBe(false);

    const overLimit = await getStorageEstimate(4_500_000_001, "lite");
    expect(overLimit.exceeded).toBe(true);
    expect(overLimit.percent).toBe(100);
  });
});
