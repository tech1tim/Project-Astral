export type RepairHint = { category: string; severity: "high" | "medium"; pattern: RegExp; advice: string; matches: number };
const rules: Array<{ category: string; severity: "high" | "medium"; pattern: RegExp; advice: string }> = [
  { category: "TypeScript type mismatch", severity: "high", pattern: /TS2322|not assignable to type/i, advice: "Inspect the reported assignment and declared types. Prefer correcting the source type or validating/narrowing the value; avoid casting to any just to silence the compiler." },
  { category: "Missing property or export", severity: "high", pattern: /TS2339|TS2305|has no exported member|property .* does not exist/i, advice: "Check the import path, exported symbol, and the actual interface/type definition. Update the consumer or export deliberately; do not add an unverified placeholder." },
  { category: "Missing module or dependency", severity: "high", pattern: /TS2307|Cannot find module|Could not resolve|ERR_MODULE_NOT_FOUND/i, advice: "Verify the package name, dependency declaration, lockfile, and import path. Reinstall only after confirming the dependency is intended." },
  { category: "Unused declaration", severity: "medium", pattern: /TS6133|is declared but its value is never read|is defined but never used/i, advice: "Confirm whether the declaration is obsolete or should be used. Remove it only when it has no side effects or required API role; underscore-prefixing locals may not satisfy noUnusedLocals." },
  { category: "Test regression", severity: "high", pattern: /AssertionError|\bFAIL(?:ED)?\b|Test Files?\s+\d+ failed|Tests?\s+\d+ failed/i, advice: "Read the first failing assertion and stack trace, reproduce the focused test, then compare the expected behavior with the changed implementation. Do not weaken assertions merely to get a green build." },
  { category: "Rust compiler failure", severity: "high", pattern: /error\[E\d+\]|borrow checker|cannot borrow .* as/i, advice: "Use the Rust error code and compiler span to inspect ownership, borrowing, or trait bounds. Prefer a narrow ownership/lifetime correction over cloning or unsafe code by default." },
  { category: "Dependency conflict", severity: "medium", pattern: /ERESOLVE|unable to resolve dependency tree|lockfile.*out of date/i, advice: "Check the conflicting package ranges and supported runtime versions. Update the smallest compatible dependency set and regenerate the lockfile; avoid --force or --legacy-peer-deps as a default fix." },
  { category: "Build configuration", severity: "medium", pattern: /vite.*error|build failed|tauri build|failed to bundle/i, advice: "Inspect the first build error and relevant Vite/Tauri configuration. Confirm the failing target and reproduce the same build command before editing configuration." },
];
export function suggestRepairActions(log: string): RepairHint[] {
  return rules.map((rule) => ({ ...rule, matches: log.split(/\r?\n/).filter((line) => rule.pattern.test(line)).length })).filter((hint) => hint.matches > 0).sort((a, b) => (a.severity === b.severity ? b.matches - a.matches : a.severity === "high" ? -1 : 1));
}
export function previewExactReplacement(source: string, search: string, replacement: string): { ok: boolean; content: string; occurrences: number; preview: string } {
  if (!search) return { ok: false, content: source, occurrences: 0, preview: "Enter exact text to find." };
  let occurrences = 0; let index = source.indexOf(search);
  while (index !== -1) { occurrences++; index = source.indexOf(search, index + search.length); }
  if (occurrences !== 1) return { ok: false, content: source, occurrences, preview: occurrences === 0 ? "The exact text was not found; file remains unchanged." : "The exact text occurs " + occurrences + " times. Narrow the selection to exactly one occurrence." };
  const content = source.replace(search, () => replacement);
  const line = source.slice(0, source.indexOf(search)).split(/\r?\n/).length;
  const before = source.split(/\r?\n/).slice(Math.max(0, line - 3), line + 2).join("\n");
  const after = content.split(/\r?\n/).slice(Math.max(0, line - 3), line + 2 + replacement.split(/\r?\n/).length).join("\n");
  return { ok: content !== source, content, occurrences, preview: "--- before (line " + line + ") ---\n" + before + "\n+++ after +++\n" + after };
}
export function isSafeRepairPath(path: string): boolean { return !!path && !path.startsWith("/") && !path.includes("\\") && !path.split("/").some((part) => !part || part === "." || part === ".." || part === ".git") && !/^[A-Za-z]:/.test(path); }