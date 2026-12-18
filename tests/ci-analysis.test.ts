import { describe, expect, it } from "vitest";
import { analyzeCiLog, findCiRegressionRunIds, ciAnalysisMarkdown } from "../src/ci-analysis";
describe("CI failure intelligence", () => {
  it("classifies and groups common workflow log errors", () => {
    const result = analyzeCiLog("Starting build\nerror TS2322: Type string is not assignable\nerror TS2322: Type string is not assignable\nnpm ERR! ERESOLVE unable to resolve dependency tree");
    expect(result.findings.some((item) => item.category === "TypeScript" && item.count === 2)).toBe(true);
    expect(result.findings.some((item) => item.category === "Dependencies")).toBe(true);
    expect(result.summary).toContain("distinct error signature");
    expect(ciAnalysisMarkdown(result)).toContain("Pattern-based log analysis");
  });
  it("detects success-to-failure regressions within the same workflow and branch", () => {
    const base = { workflow_id: 7, head_branch: "main", status: "completed" };
    const runs = [
      { ...base, id: 1, conclusion: "success", created_at: "2026-12-01T10:00:00Z" },
      { ...base, id: 2, conclusion: "failure", created_at: "2026-12-02T10:00:00Z" },
      { ...base, id: 3, conclusion: "failure", created_at: "2026-12-03T10:00:00Z" },
      { ...base, id: 4, conclusion: "success", created_at: "2026-12-04T10:00:00Z" },
      { ...base, id: 5, conclusion: "failure", created_at: "2026-12-05T10:00:00Z" },
      { ...base, id: 6, head_branch: "feature", conclusion: "failure", created_at: "2026-12-06T10:00:00Z" },
    ];
    expect(findCiRegressionRunIds(runs)).toEqual([2, 5]);
  });
  it("does not treat pending or cancelled runs as regressions", () => {
    const runs = [
      { id: 1, workflow_id: 1, head_branch: "main", status: "completed", conclusion: "success", created_at: "2026-12-01T00:00:00Z" },
      { id: 2, workflow_id: 1, head_branch: "main", status: "in_progress", conclusion: null, created_at: "2026-12-02T00:00:00Z" },
      { id: 3, workflow_id: 1, head_branch: "main", status: "completed", conclusion: "cancelled", created_at: "2026-12-03T00:00:00Z" },
    ];
    expect(findCiRegressionRunIds(runs)).toEqual([]);
  });
});