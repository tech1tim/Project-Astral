import type { SourceFileInput, SourceGraph, SnapshotChange } from "./code-intelligence";
import { findImpactedFiles } from "./code-intelligence";
import type { TestAnalysis, ImportedTest } from "./test-analysis";

export type ImpactedTest = { path: string; reasons: string[]; confidence: "high" | "medium" | "low" };
export type TestOutcomeChange = { name: string; before: ImportedTest["status"] | "missing"; after: ImportedTest["status"] | "missing"; kind: "new-failure" | "recovered" | "persistent-failure" | "removed" | "new-test" | "changed" | "unchanged" };
export type TestComparison = { changes: TestOutcomeChange[]; newFailures: string[]; recovered: string[]; persistentFailures: string[]; removed: string[]; newTests: string[] };
export type RegressionRisk = { score: number; level: "high" | "medium" | "low"; reasons: string[] };
export type RegressionReport = { impactedTests: ImpactedTest[]; comparison: TestComparison; risk: RegressionRisk };
const testFilePattern = /(^|\/)(__tests__|tests?)(\/|$)|\.(test|spec)\.[cm]?[jt]sx?$/i;
function normalize(path: string): string { return path.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+/g, "/"); }
function testNameForPath(path: string): string { return path.split("/").pop()?.replace(/\.(test|spec)\.[^.]+$/i, "") ?? path; }
export function selectImpactedTests(changes: SnapshotChange[], graph: SourceGraph, files: SourceFileInput[]): ImpactedTest[] {
  const testFiles = files.map(file => normalize(file.path)).filter(path => testFilePattern.test(path));
  const byPath = new Map<string, { reasons: Set<string>; confidence: ImpactedTest["confidence"] }>();
  const add = (path: string, reason: string, confidence: ImpactedTest["confidence"]) => { const item = byPath.get(path) ?? { reasons: new Set<string>(), confidence }; item.reasons.add(reason); if (confidence === "high" || (confidence === "medium" && item.confidence === "low")) item.confidence = confidence; byPath.set(path, item); };
  for (const change of changes) {
    const target = normalize(change.path);
    const dependents = new Set(findImpactedFiles(graph, target));
    for (const testPath of testFiles) {
      if (dependents.has(testPath)) add(testPath, "Imports the changed module directly or through a dependency chain.", "high");
      const sourceName = testNameForPath(target).toLowerCase();
      const testName = testNameForPath(testPath).toLowerCase();
      if (sourceName.length >= 3 && (testName === sourceName || testName.startsWith(sourceName + ".") || testName.startsWith(sourceName + "-"))) add(testPath, "Test filename matches the changed module name.", "medium");
      if (change.kind === "removed" && testPath === target) add(testPath, "The changed file is itself a test file and was removed.", "high");
    }
  }
  return [...byPath.entries()].map(([path, value]) => ({ path, reasons: [...value.reasons], confidence: value.confidence })).sort((a, b) => a.path.localeCompare(b.path));
}
function groupedOutcomes(report: TestAnalysis): Map<string, ImportedTest["status"]> {
  const grouped = new Map<string, ImportedTest["status"][]>();
  for (const test of report.tests) { const list = grouped.get(test.name) ?? []; list.push(test.status); grouped.set(test.name, list); }
  const rank: Record<ImportedTest["status"], number> = { failed: 4, unknown: 3, passed: 2, skipped: 1 };
  return new Map([...grouped.entries()].map(([name, statuses]) => [name, statuses.sort((a, b) => rank[b] - rank[a])[0]]));
}
export function compareTestOutcomes(before: TestAnalysis, after: TestAnalysis): TestComparison {
  const oldMap = groupedOutcomes(before), newMap = groupedOutcomes(after);
  const names = [...new Set([...oldMap.keys(), ...newMap.keys()])].sort();
  const changes: TestOutcomeChange[] = names.map(name => {
    const oldStatus = oldMap.get(name) ?? "missing", newStatus = newMap.get(name) ?? "missing";
    let kind: TestOutcomeChange["kind"] = "unchanged";
    if (oldStatus !== "failed" && newStatus === "failed") kind = "new-failure";
    else if (oldStatus === "failed" && newStatus === "passed") kind = "recovered";
    else if (oldStatus === "failed" && newStatus === "failed") kind = "persistent-failure";
    else if (newStatus === "missing") kind = "removed";
    else if (oldStatus === "missing") kind = "new-test";
    else if (oldStatus !== newStatus) kind = "changed";
    return { name, before: oldStatus, after: newStatus, kind };
  });
  return { changes, newFailures: changes.filter(x => x.kind === "new-failure").map(x => x.name), recovered: changes.filter(x => x.kind === "recovered").map(x => x.name), persistentFailures: changes.filter(x => x.kind === "persistent-failure").map(x => x.name), removed: changes.filter(x => x.kind === "removed").map(x => x.name), newTests: changes.filter(x => x.kind === "new-test").map(x => x.name) };
}
export function assessRegressionRisk(changes: SnapshotChange[], impactedTests: ImpactedTest[], comparison?: TestComparison): RegressionRisk {
  let score = Math.min(25, changes.length * 2); const reasons: string[] = [];
  if (changes.length) reasons.push(changes.length + " source file(s) changed.");
  if (impactedTests.length) { score += Math.min(20, impactedTests.length * 3); reasons.push(impactedTests.length + " likely impacted test file(s) identified."); }
  if (comparison?.newFailures.length) { score += 55; reasons.push(comparison.newFailures.length + " newly failing test(s) detected in imported reports."); }
  if (comparison?.persistentFailures.length) { score += 15; reasons.push(comparison.persistentFailures.length + " persistent failing test(s) remain."); }
  if (changes.some(change => change.kind === "removed")) { score += 10; reasons.push("One or more files were removed."); }
  if (changes.length && !impactedTests.length) { score += 10; reasons.push("No related test files were identified; coverage may be incomplete."); }
  if (!comparison) reasons.push("No before/after test reports were supplied; regression outcomes are unverified.");
  score = Math.min(100, score);
  return { score, level: score >= 60 ? "high" : score >= 25 ? "medium" : "low", reasons: reasons.length ? reasons : ["No source changes were supplied."] };
}
export function analyzeRegression(changes: SnapshotChange[], graph: SourceGraph, files: SourceFileInput[], before?: TestAnalysis, after?: TestAnalysis): RegressionReport {
  const impactedTests = selectImpactedTests(changes, graph, files);
  const comparison = before && after ? compareTestOutcomes(before, after) : { changes: [], newFailures: [], recovered: [], persistentFailures: [], removed: [], newTests: [] };
  return { impactedTests, comparison, risk: assessRegressionRisk(changes, impactedTests, before && after ? comparison : undefined) };
}
export function regressionReportMarkdown(report: RegressionReport): string {
  const lines = ["# Automated Regression Testing Report", "", "## Risk assessment", "- Risk: " + report.risk.level.toUpperCase() + " (" + report.risk.score + "/100)", ...report.risk.reasons.map(reason => "- " + reason), "", "## Impacted test files", ...(report.impactedTests.length ? report.impactedTests.map(item => "- " + item.path + " [" + item.confidence + "]: " + item.reasons.join(" ")) : ["- No likely test files identified."]), "", "## Test outcome comparison", "- New failures: " + report.comparison.newFailures.length, "- Recovered: " + report.comparison.recovered.length, "- Persistent failures: " + report.comparison.persistentFailures.length, "- Removed tests: " + report.comparison.removed.length, "- New tests: " + report.comparison.newTests.length, ...report.comparison.changes.filter(item => item.kind !== "unchanged").map(item => "- " + item.kind + ": " + item.name + " (" + item.before + " → " + item.after + ")"), "", "## Limitations", "- Test selection uses relative imports and filename conventions; dynamic imports, aliases, generated tests and framework-specific mappings may be missed.", "- Reports are imported from user-selected files. Astral does not execute tests, invoke the TypeScript compiler, or block commits.", "- Risk is a transparent heuristic, not a probability or proof that a change caused a failure."];
  return lines.join("\n");
}