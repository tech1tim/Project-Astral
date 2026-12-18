export type SourceFileInput = { path: string; content: string };
export type SourceEdge = { from: string; to: string; specifier: string };
export type SourceGraph = { files: string[]; edges: SourceEdge[]; unresolved: Array<{ file: string; specifier: string }>; cycles: string[][]; notes: string[] };
export type SnapshotChange = { path: string; kind: "added" | "removed" | "modified"; changedLines: number };
export type RegressionCandidate = { path: string; score: number; reasons: string[] };
const extensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"];
function cleanPath(path: string): string { const parts: string[] = []; for (const part of path.replace(/\\/g, "/").split("/")) { if (!part || part === ".") continue; if (part === "..") parts.pop(); else parts.push(part); } return parts.join("/"); }
function resolveRelative(from: string, specifier: string, known: Set<string>): string | null {
  const base = cleanPath(from).split("/").slice(0, -1).join("/");
  const joined = cleanPath((base ? base + "/" : "") + specifier);
  const candidates = [joined, ...extensions.map((ext) => joined.endsWith(ext) ? "" : joined + ext).filter(Boolean), ...extensions.map((ext) => joined.replace(/\/$/, "") + "/index" + ext)];
  return candidates.find((candidate) => known.has(candidate)) ?? null;
}
export function analyzeSourceGraph(input: SourceFileInput[]): SourceGraph {
  const files = input.filter((file) => file.path && !file.path.startsWith("/") && !file.path.split(/[\\/]/).includes("..")).map((file) => ({ path: cleanPath(file.path), content: file.content }));
  const known = new Set(files.map((file) => file.path));
  const edges: SourceEdge[] = []; const unresolved: Array<{ file: string; specifier: string }> = [];
  const importPattern = /(?:\bimport\s+(?:[^;]*?\s+from\s*)?|\bexport\s+[^;]*?\s+from\s*|\bimport\s*\(|\brequire\s*\()\s*["\']([^"\']+)["\']/g;
  for (const file of files) {
    const seen = new Set<string>(); let match: RegExpExecArray | null;
    while ((match = importPattern.exec(file.content))) {
      const specifier = match[1] ?? ""; if (!specifier.startsWith(".") || seen.has(specifier)) continue; seen.add(specifier);
      const target = resolveRelative(file.path, specifier, known);
      if (target) edges.push({ from: file.path, to: target, specifier }); else unresolved.push({ file: file.path, specifier });
    }
  }
  const adjacency = new Map<string, string[]>(); for (const path of known) adjacency.set(path, []); for (const edge of edges) adjacency.get(edge.from)?.push(edge.to);
  const cycles: string[][] = []; const visited = new Set<string>(); const active: string[] = []; const activeSet = new Set<string>(); const cycleKeys = new Set<string>();
  const visit = (path: string): void => { if (activeSet.has(path)) { const cycle = active.slice(active.indexOf(path)).concat(path); const key = [...cycle.slice(0, -1)].sort().join("|"); if (!cycleKeys.has(key)) { cycleKeys.add(key); cycles.push(cycle); } return; } if (visited.has(path)) return; visited.add(path); active.push(path); activeSet.add(path); for (const next of adjacency.get(path) ?? []) visit(next); active.pop(); activeSet.delete(path); };
  for (const path of known) visit(path);
  return { files: [...known].sort(), edges, unresolved, cycles, notes: ["Only supplied files are analyzed; omitted files can make imports appear unresolved.", "Import extraction is regex-based and may miss aliases, path mappings, generated modules, and complex syntax.", "Cycles and dependency links are review signals, not proof of a defect."] };
}
export function findImpactedFiles(graph: SourceGraph, changedPath: string): string[] {
  const target = cleanPath(changedPath); if (!graph.files.includes(target)) return [];
  const reverse = new Map<string, string[]>(); for (const edge of graph.edges) { const list = reverse.get(edge.to) ?? []; list.push(edge.from); reverse.set(edge.to, list); }
  const found = new Set<string>(); const queue = [target];
  while (queue.length) { const current = queue.shift() as string; for (const parent of reverse.get(current) ?? []) if (!found.has(parent) && parent !== target) { found.add(parent); queue.push(parent); } }
  return [...found].sort();
}
function countChangedLines(before: string, after: string): number { const a = before.split(/\r?\n/); const b = after.split(/\r?\n/); let prefix = 0; while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++; let suffix = 0; while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++; return (a.length - prefix - suffix) + (b.length - prefix - suffix); }
export function compareSourceSnapshots(before: SourceFileInput[], after: SourceFileInput[]): SnapshotChange[] {
  const oldFiles = new Map(before.map((file) => [cleanPath(file.path), file.content])); const newFiles = new Map(after.map((file) => [cleanPath(file.path), file.content])); const changes: SnapshotChange[] = [];
  for (const [path, content] of oldFiles) { if (!newFiles.has(path)) changes.push({ path, kind: "removed", changedLines: content.split(/\r?\n/).length }); else if (newFiles.get(path) !== content) changes.push({ path, kind: "modified", changedLines: countChangedLines(content, newFiles.get(path) ?? "") }); }
  for (const [path, content] of newFiles) if (!oldFiles.has(path)) changes.push({ path, kind: "added", changedLines: content.split(/\r?\n/).length });
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}
export function rankRegressionCandidates(changes: SnapshotChange[], log: string): RegressionCandidate[] {
  const normalizedLog = log.toLowerCase().replace(/\\/g, "/");
  return changes.map((change) => { const reasons: string[] = []; const path = change.path.toLowerCase(); const basename = path.split("/").pop() ?? path; let score = 0;
    if (normalizedLog.includes(path)) { score += 5; reasons.push("Full file path appears in the diagnostic log."); }
    else if (basename.length > 2 && normalizedLog.includes(basename)) { score += 3; reasons.push("File name appears in the diagnostic log."); }
    if (change.kind === "modified") { score += 1; reasons.push("File content changed between snapshots."); }
    if (change.kind === "added" || change.kind === "removed") { score += 1; reasons.push("File was added or removed between snapshots."); }
    return { path: change.path, score, reasons };
  }).sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
}
export function codeIntelligenceMarkdown(graph: SourceGraph, changes: SnapshotChange[], candidates: RegressionCandidate[]): string {
  return ["# Code Intelligence Report", "", "## Source graph", "- Files analyzed: " + graph.files.length, "- Relative imports resolved: " + graph.edges.length, "- Unresolved relative imports: " + graph.unresolved.length, "- Dependency cycles: " + graph.cycles.length, "", "## Snapshot changes", ...(changes.length ? changes.map((item) => "- " + item.kind + ": " + item.path + " (" + item.changedLines + " changed line(s))") : ["- No differences found."]), "", "## Regression candidates", ...(candidates.length ? candidates.map((item) => "- " + item.path + " (heuristic score " + item.score + "): " + (item.reasons.join(" ") || "No direct diagnostic match.")) : ["- No changed files to rank."]), "", "## Limitations", ...graph.notes, "- Candidate ranking is correlation only; it cannot establish that a changed file caused a regression."].join("\n");
}