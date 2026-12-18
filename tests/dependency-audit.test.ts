import { describe, expect, it } from "vitest";
import { analyseDependencyFiles, dependencyAuditMarkdown } from "../src/dependency-audit";

describe("dependency audit", () => {
  it("joins npm manifest declarations with lockfile versions", () => {
    const result = analyseDependencyFiles([
      { name: "package.json", text: JSON.stringify({ dependencies: { alpha: "^1.2.0" }, devDependencies: { beta: "~2.0.0" } }) },
      { name: "package-lock.json", text: JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "fixture" }, "node_modules/alpha": { version: "2.0.0" }, "node_modules/beta": { version: "2.1.0" }, "node_modules/transitive": { version: "4.0.0" } } }) }
    ]);
    expect(result.records.some((item) => item.name === "alpha" && item.resolved === "2.0.0")).toBe(true);
    expect(result.records.some((item) => item.name === "transitive" && !item.direct)).toBe(true);
    expect(result.outdatedCandidates.some((item) => item.name === "alpha")).toBe(true);
    expect(result.unknownLicenses.length).toBeGreaterThan(0);
  });
  it("reads common Cargo dependency declarations and lockfile entries", () => {
    const result = analyseDependencyFiles([
      { name: "Cargo.toml", text: "[dependencies]\nserde = { version = \"1\", features = [\"derive\"] }\nsysinfo = \"0.33\"\n\n[dev-dependencies]\nmock = \"0.1\"" },
      { name: "Cargo.lock", text: "[[package]]\nname = \"serde\"\nversion = \"2.0.0\"\n\n[[package]]\nname = \"sysinfo\"\nversion = \"0.33.0\"" }
    ]);
    expect(result.records.some((item) => item.name === "serde" && item.source === "cargo")).toBe(true);
    expect(result.records.some((item) => item.name === "sysinfo" && item.resolved === "0.33.0")).toBe(true);
  });
  it("exports a Markdown report with explicit limitations", () => {
    const audit = analyseDependencyFiles([{ name: "package.json", text: JSON.stringify({ dependencies: { alpha: "^1.0.0" } }) }]);
    const report = dependencyAuditMarkdown(audit);
    expect(report).toContain("# Dependency audit");
    expect(report).toContain("Unknown");
    expect(report).toContain("Unused-dependency detection");
  });
});