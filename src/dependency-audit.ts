export type DependencyRecord = { name: string; requested: string; resolved?: string; source: "npm" | "cargo"; direct: boolean; license?: string };
export type DependencyAudit = { records: DependencyRecord[]; duplicateNames: string[]; outdatedCandidates: DependencyRecord[]; unknownLicenses: DependencyRecord[]; notes: string[] };
function clean(value: unknown): string { return typeof value === "string" ? value.trim() : ""; }
function parseTomlBlocks(text: string, section: string): Array<Record<string, string>> {
  const lines = text.split(/\r?\n/); const blocks: Array<Record<string, string>> = []; let active = false; let current: Record<string, string> | null = null;
  for (const line of lines) { const header = line.match(/^\s*\[\[?([^\]]+)\]\]?\s*$/); if (header) { if (current) blocks.push(current); active = header[1].trim() === section; current = active ? {} : null; continue; }
    if (!active || !current) continue; const pair = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|\{.*?version\s*=\s*"([^"]+)".*?\})/); if (pair) current[pair[1]] = pair[2] || pair[3] || "";
  } if (current) blocks.push(current); return blocks;
}
export function analyseDependencyFiles(files: Array<{ name: string; text: string }>): DependencyAudit {
  const records: DependencyRecord[] = []; const notes: string[] = []; let packageJson: Record<string, unknown> | null = null; let packageLock: Record<string, unknown> | null = null;
  for (const file of files) {
    if (file.name === "package.json") { try { packageJson = JSON.parse(file.text) as Record<string, unknown>; } catch { notes.push("package.json could not be parsed as JSON."); } }
    else if (file.name === "package-lock.json") { try { packageLock = JSON.parse(file.text) as Record<string, unknown>; } catch { notes.push("package-lock.json could not be parsed as JSON."); } }
    else if (file.name === "Cargo.toml") {
      for (const section of ["dependencies", "dev-dependencies", "build-dependencies"]) { const sectionText = file.text.match(new RegExp("\\[" + section.replace("-", "\\-") + "\\]([\\s\\S]*?)(?=\\n\\[|$)")); if (!sectionText) continue;
        for (const line of sectionText[1].split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)"[^}]*\})/); if (m) records.push({ name: m[1], requested: m[2] || m[3], source: "cargo", direct: true }); }
      }
    } else if (file.name === "Cargo.lock") {
      for (const block of parseTomlBlocks(file.text, "package")) if (block.name && block.version) records.push({ name: block.name, requested: "*", resolved: block.version, source: "cargo", direct: false });
    }
  }
  if (packageJson) {
    for (const group of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) { const values = packageJson[group]; if (!values || typeof values !== "object") continue; for (const [name, version] of Object.entries(values as Record<string, unknown>)) records.push({ name, requested: clean(version) || "unknown", source: "npm", direct: true }); }
  }
  if (packageLock) {
    const declaredNpm = new Set<string>();
    if (packageJson) for (const group of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) { const values = packageJson[group]; if (values && typeof values === "object") for (const name of Object.keys(values as Record<string, unknown>)) declaredNpm.add(name); }
    const packages = packageLock.packages; if (packages && typeof packages === "object") { for (const [path, value] of Object.entries(packages as Record<string, unknown>)) { if (!path || !value || typeof value !== "object") continue; const item = value as Record<string, unknown>; const name = clean(item.name) || path.split("node_modules/").pop() || ""; if (name) records.push({ name, requested: "*", resolved: clean(item.version), source: "npm", direct: declaredNpm.has(name) }); } }
    else notes.push("Legacy npm lockfile: transitive package inventory is not fully supported; use lockfileVersion 2 or 3.");
  }
  const merged: DependencyRecord[] = []; for (const item of records) { const existingIndex = item.resolved ? merged.findIndex((candidate) => candidate.source === item.source && candidate.name === item.name && !candidate.resolved) : -1; if (existingIndex >= 0) { const previous = merged[existingIndex]; merged[existingIndex] = { ...previous, resolved: item.resolved, direct: previous.direct || item.direct, license: item.license || previous.license }; continue; } const same = merged.find((candidate) => candidate.source === item.source && candidate.name === item.name && candidate.resolved === item.resolved && candidate.requested === item.requested); if (!same) merged.push(item); }
  const result = merged; const counts = new Map<string, number>(); for (const item of result) counts.set(item.source + ":" + item.name, (counts.get(item.source + ":" + item.name) || 0) + 1);
  const duplicateNames = [...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name.replace(/^(npm|cargo):/, ""));
  const outdatedCandidates = result.filter((item) => item.direct && item.resolved && /^\d/.test(item.resolved) && /^[~^]?\d/.test(item.requested) && item.requested.replace(/^[~^]/, "").split(".")[0] !== item.resolved.split(".")[0]);
  const unknownLicenses = result.filter((item) => !item.license);
  if (!packageJson && !files.some((f) => f.name === "Cargo.toml")) notes.push("Upload package.json or Cargo.toml to inspect declared direct dependencies.");
  if (!packageLock && !files.some((f) => f.name === "Cargo.lock")) notes.push("Upload package-lock.json or Cargo.lock for resolved versions and transitive dependency inventory.");
  notes.push("Unused-dependency detection requires a complete source tree and is not inferred from manifests alone.");
  notes.push("Lockfiles do not reliably include license metadata; unknown licenses must be verified from upstream package metadata.");
  return { records: result, duplicateNames, outdatedCandidates, unknownLicenses, notes };
}
export function dependencyAuditMarkdown(audit: DependencyAudit): string {
  const rows = audit.records.map((item) => "| " + item.source + " | " + item.name + " | " + item.requested + " | " + (item.resolved || "not locked") + " | " + (item.license || "Unknown") + " |");
  return ["# Dependency audit", "", "Generated locally by Project Astral. This is a manifest/lockfile inventory, not a vulnerability scan.", "", "## Summary", "- Packages: " + audit.records.length, "- Duplicate name/version entries: " + audit.duplicateNames.length, "- Potential major-version mismatch candidates: " + audit.outdatedCandidates.length, "- Unknown license metadata: " + audit.unknownLicenses.length, "", "## Inventory", "| Ecosystem | Package | Requested | Resolved | License |", "|---|---|---|---|---|", ...rows, "", "## Findings", ...audit.notes.map((note) => "- " + note), "", "## Duplicate names", ...(audit.duplicateNames.length ? audit.duplicateNames.map((name) => "- " + name) : ["- None detected"]), "", "## Potential major-version mismatches", ...(audit.outdatedCandidates.length ? audit.outdatedCandidates.map((item) => "- " + item.name + ": requested " + item.requested + ", lockfile " + item.resolved) : ["- None detected by the basic heuristic"])].join("\n");
}