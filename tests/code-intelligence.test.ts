import { describe, expect, it } from "vitest";
import { analyzeSourceGraph, codeIntelligenceMarkdown, compareSourceSnapshots, findImpactedFiles, rankRegressionCandidates } from "../src/code-intelligence";
describe("source code intelligence", () => {
  it("resolves relative imports and finds reverse dependency impact", () => {
    const graph = analyzeSourceGraph([{ path: "src/main.ts", content: 'import { run } from "./features/run";' }, { path: "src/features/run.ts", content: 'import "./shared";' }, { path: "src/features/shared.ts", content: "export const ready = true;" }]);
    expect(graph.edges).toHaveLength(2);
    expect(findImpactedFiles(graph, "src/features/shared.ts")).toEqual(["src/features/run.ts", "src/main.ts"]);
  });
  it("reports unresolved relative imports and dependency cycles", () => {
    const graph = analyzeSourceGraph([{ path: "a.ts", content: 'import "./missing"; import "./b";' }, { path: "b.ts", content: 'import "./a";' }]);
    expect(graph.unresolved).toEqual([{ file: "a.ts", specifier: "./missing" }]);
    expect(graph.cycles).toHaveLength(1);
  });
  it("compares file snapshots and counts changed lines", () => {
    const changes = compareSourceSnapshots([{ path: "same.ts", content: "one\ntwo" }, { path: "gone.ts", content: "old" }], [{ path: "same.ts", content: "one\nchanged" }, { path: "new.ts", content: "added" }]);
    expect(changes).toEqual([{ path: "gone.ts", kind: "removed", changedLines: 1 }, { path: "new.ts", kind: "added", changedLines: 1 }, { path: "same.ts", kind: "modified", changedLines: 2 }]);
  });
  it("ranks diagnostic path matches above unrelated changes", () => {
    const changes = [{ path: "src/ui.ts", kind: "modified" as const, changedLines: 3 }, { path: "src/core.ts", kind: "modified" as const, changedLines: 5 }];
    const ranked = rankRegressionCandidates(changes, "TypeError at src/core.ts:42");
    expect(ranked[0].path).toBe("src/core.ts");
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });
  it("exports an honest report with limitations", () => {
    const graph = analyzeSourceGraph([{ path: "index.ts", content: "export {};" }]);
    const report = codeIntelligenceMarkdown(graph, [], []);
    expect(report).toContain("correlation only");
    expect(report).toContain("Limitations");
  });
});