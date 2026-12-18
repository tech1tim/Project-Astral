import { describe, expect, it } from "vitest";
import { analyzeRegression, assessRegressionRisk, compareTestOutcomes, selectImpactedTests } from "../src/regression-testing";
import { analyzeSourceGraph, type SnapshotChange } from "../src/code-intelligence";
import type { ImportedTest, TestAnalysis } from "../src/test-analysis";
const makeReport = (tests: ImportedTest[]): TestAnalysis => ({
  runs: [], tests, flaky: [], recurringFailures: [], logErrors: [],
  summary: { runs: 1, total: tests.length, passed: tests.filter(test => test.status === "passed").length, failed: tests.filter(test => test.status === "failed").length, skipped: tests.filter(test => test.status === "skipped").length, flaky: 0 }
});
const before = makeReport([
  { name: "core › works", suite: "core", status: "passed", source: "before.xml" },
  { name: "core › broken", suite: "core", status: "failed", message: "old", source: "before.xml" },
  { name: "core › legacy", suite: "core", status: "passed", source: "before.xml" }
]);
const after = makeReport([
  { name: "core › works", suite: "core", status: "failed", message: "new", source: "after.xml" },
  { name: "core › broken", suite: "core", status: "passed", source: "after.xml" }
]);
describe("automated regression analysis", () => {
  it("selects tests that import changed modules and filename matches", () => {
    const files = [{ path: "src/core.ts", content: "export const run = 1;" }, { path: "tests/core.test.ts", content: 'import "../src/core";' }, { path: "tests/other.test.ts", content: "export {};" }];
    const graph = analyzeSourceGraph(files);
    const changes: SnapshotChange[] = [{ path: "src/core.ts", kind: "modified", changedLines: 1 }];
    expect(selectImpactedTests(changes, graph, files).map(item => item.path)).toEqual(["tests/core.test.ts"]);
  });
  it("classifies new failures, recovered tests and removed tests", () => {
    const result = compareTestOutcomes(before, after);
    expect(result.newFailures).toEqual(["core › works"]);
    expect(result.recovered).toEqual(["core › broken"]);
    expect(result.removed).toEqual(["core › legacy"]);
  });
  it("raises risk when imported test results show a new failure", () => {
    const result = compareTestOutcomes(before, after);
    const risk = assessRegressionRisk([{ path: "src/core.ts", kind: "modified", changedLines: 2 }], [], result);
    expect(risk.level).toBe("high");
    expect(risk.reasons.join(" ")).toContain("newly failing");
  });
  it("produces a report and keeps missing baseline results explicit", () => {
    const files = [{ path: "src/core.ts", content: "export {};" }];
    const graph = analyzeSourceGraph(files);
    const report = analyzeRegression([{ path: "src/core.ts", kind: "modified", changedLines: 1 }], graph, files);
    expect(report.risk.reasons.join(" ")).toContain("unverified");
    expect(report.risk.level).toBe("medium");
  });
});