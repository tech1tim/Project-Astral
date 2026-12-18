export type CiLogFinding = { category: string; severity: "high" | "medium"; signature: string; line: number; excerpt: string; count: number };
export type CiRunRecord = { id: number; workflow_id: number; head_branch: string; status: string; conclusion: string | null; created_at: string };
export type CiLogAnalysis = { findings: CiLogFinding[]; linesScanned: number; errorLines: number; summary: string };
const patterns: Array<{ category: string; severity: "high" | "medium"; test: RegExp }> = [
  { category: "TypeScript", severity: "high", test: /\bTS\d{3,5}\b|error TS\d+|tsc --noEmit|TypeScript compilation/i },
  { category: "Tests", severity: "high", test: /\bFAIL(?:ED)?\b|AssertionError|Test Files?\s+\d+ failed|Tests?\s+\d+ failed|expect\(/i },
  { category: "Rust", severity: "high", test: /error\[E\d+\]|\bcargo (?:check|build|test)\b|\nrustc:|panicked at/i },
  { category: "Dependencies", severity: "medium", test: /npm ERR!|ERESOLVE|unable to resolve dependency|lockfile|npm audit|package .* not found/i },
  { category: "Build", severity: "high", test: /build failed|failed to build|vite.*error|tauri build|Could not resolve/i },
  { category: "Network", severity: "medium", test: /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|network error|fetch failed/i },
  { category: "Permissions", severity: "high", test: /EACCES|permission denied|\bHTTP 401\b|\bHTTP 403\b|unauthorized/i },
  { category: "General errors", severity: "medium", test: /\b(?:error|fatal):|\bfailed\b|\bfailure\b/i },
];
function normalizeSignature(value: string): string { return value.toLowerCase().replace(/https?:\/\/\S+/g, "<url>").replace(/[a-f0-9]{7,40}/g, "<sha>").replace(/\b\d+\b/g, "<n>").replace(/\s+/g, " ").trim().slice(0, 180); }
export function analyzeCiLog(text: string): CiLogAnalysis {
  const lines = text.split(/\r?\n/); const grouped = new Map<string, CiLogFinding>(); let errorLines = 0;
  lines.forEach((raw, index) => { const line = raw.trim(); if (!line) return; const matched = patterns.find((pattern) => pattern.test.test(line)); if (!matched) return; errorLines++; const signature = normalizeSignature(line); const key = matched.category + ":" + signature; const current = grouped.get(key); if (current) current.count++; else grouped.set(key, { category: matched.category, severity: matched.severity, signature, line: index + 1, excerpt: line.slice(0, 260), count: 1 }); });
  const findings = [...grouped.values()].sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === "high" ? -1 : 1)).slice(0, 12);
  return { findings, linesScanned: lines.length, errorLines, summary: findings.length ? "Found " + findings.length + " distinct error signature(s) across " + errorLines + " matching log line(s)." : "No recognized error signatures found. Review the full log for context." };
}
export function findCiRegressionRunIds(runs: CiRunRecord[]): number[] {
  const groups = new Map<string, CiRunRecord[]>();
  for (const run of runs) { const key = run.workflow_id + ":" + run.head_branch; const group = groups.get(key) ?? []; group.push(run); groups.set(key, group); }
  const regressions: number[] = [];
  for (const group of groups.values()) { const sorted = [...group].filter((run) => run.status === "completed" && (run.conclusion === "success" || run.conclusion === "failure")).sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()); for (let i = 1; i < sorted.length; i++) if (sorted[i].conclusion === "failure" && sorted[i - 1].conclusion === "success") regressions.push(sorted[i].id); }
  return regressions;
}
export function ciAnalysisMarkdown(analysis: CiLogAnalysis): string { return ["# CI Failure Analysis", "", analysis.summary, "", "- Lines scanned: " + analysis.linesScanned, "- Matching error lines: " + analysis.errorLines, "", "## Findings", ...(analysis.findings.length ? analysis.findings.map((item) => "- [" + item.severity.toUpperCase() + "] " + item.category + " (line " + item.line + ", " + item.count + " occurrence(s)): " + item.excerpt) : ["- No recognized errors."]), "", "## Limitations", "- Pattern-based log analysis; it does not identify root cause with certainty.", "- Only the loaded job log is analyzed; preceding/following jobs may contain relevant context."].join("\n"); }