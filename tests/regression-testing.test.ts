import { describe, expect, it } from "vitest";
import { analyzeRegression, assessRegressionRisk, compareTestOutcomes, selectImpactedTests } from "../src/regression-testing";
import { analyzeSourceGraph, type SnapshotChange } from "../src/code-intelligence";
import { analyzeTestReports } from "../src/test-analysis";
const before = analyzeTestReports([{ name: "before.xml", text: '<testsuite name="suite"><testcase classname="core" name="works"/><testcase classname="core" name="broken"><failure message="old">old</failure></testcase></testsuite>' }]);
const after = analyzeTestReports([{ name: "after.xml", text: '<testsuite name="suite"><testcase classname="core" name="works"><failure message="new">new</failure></testcase><testcase classname="core" name="broken"/></testsuite>' }]);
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