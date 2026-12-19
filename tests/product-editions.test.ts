import { describe, expect, it } from "vitest";
import { ACTIVE_ASTRAL_EDITION, ASTRAL_EDITIONS, getAstralEdition } from "../src/product-editions";

describe("Project Astral product editions", () => {
  it("exposes exactly Lite, Standard and Full with their requested ceilings", () => {
    expect(Object.keys(ASTRAL_EDITIONS)).toEqual(["lite", "standard", "full"]);
    expect(ASTRAL_EDITIONS.lite.maxDiskGiB).toBe(5);
    expect(ASTRAL_EDITIONS.standard.maxDiskGiB).toBe(15);
    expect(ASTRAL_EDITIONS.full.maxDiskGiB).toBe(30);
  });

  it("keeps headroom inside each edition ceiling", () => {
    for (const edition of Object.values(ASTRAL_EDITIONS)) {
      expect(edition.reservedBytes).toBeGreaterThan(0);
      expect(edition.managedDataBudgetBytes + edition.reservedBytes).toBe(edition.maxDiskBytes);
      expect(edition.managedDataBudgetBytes).toBeLessThan(edition.maxDiskBytes);
    }
  });

  it("defaults safely to Standard and returns stable edition profiles", () => {
    expect(ACTIVE_ASTRAL_EDITION).toBe("standard");
    expect(getAstralEdition().id).toBe("standard");
    expect(getAstralEdition("lite")).toBe(ASTRAL_EDITIONS.lite);
  });
});
