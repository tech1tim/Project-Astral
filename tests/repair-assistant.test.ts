import { describe, expect, it } from "vitest";
import { isSafeRepairPath, previewExactReplacement, suggestRepairActions } from "../src/repair-assistant";
describe("assisted code repair", () => {
  it("suggests focused guidance for common compiler and test failures", () => {
    const hints = suggestRepairActions("src/app.ts: error TS2322: Type string is not assignable\nAssertionError: expected true to be false");
    expect(hints.map((hint) => hint.category)).toContain("TypeScript type mismatch");
    expect(hints.map((hint) => hint.category)).toContain("Test regression");
    expect(hints.every((hint) => hint.matches > 0)).toBe(true);
  });
  it("creates a preview only for one exact match", () => {
    const preview = previewExactReplacement("const count = 1;\n", "const count = 1;", "const count = 2;");
    expect(preview.ok).toBe(true);
    expect(preview.content).toBe("const count = 2;\n");
    expect(preview.preview).toContain("before");
    expect(previewExactReplacement("const x = 1;", "const x = 1;", "    expect(preview.preview).toContain("before"); literal").content).toBe("    expect(preview.preview).toContain("before"); literal");
  });
  it("rejects missing or ambiguous replacements without modifying content", () => {
    expect(previewExactReplacement("a\na", "b", "c").ok).toBe(false);
    expect(previewExactReplacement("a\na", "a", "b").occurrences).toBe(2);
    expect(previewExactReplacement("a", "b", "c").content).toBe("a");
  });
  it("rejects unsafe repository paths", () => {
    expect(isSafeRepairPath("src/file.ts")).toBe(true);
    expect(isSafeRepairPath("../secrets")).toBe(false);
    expect(isSafeRepairPath(".git/config")).toBe(false);
    expect(isSafeRepairPath("/etc/passwd")).toBe(false);
  });
});