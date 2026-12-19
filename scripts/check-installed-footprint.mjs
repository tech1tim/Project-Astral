import { lstat, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EDITION_STORAGE_LIMITS = Object.freeze({ lite: 5_000_000_000, standard: 15_000_000_000, full: 30_000_000_000 });
export const EDITION_RESERVED_BYTES = Object.freeze({ lite: 500_000_000, standard: 1_000_000_000, full: 2_000_000_000 });
export const EDITION_MANAGED_DATA_BUDGETS = Object.freeze({ lite: 4_500_000_000, standard: 14_000_000_000, full: 28_000_000_000 });

export function evaluateFootprint(edition, applicationBytes, userDataBytes) {
  const storageCeilingBytes = EDITION_STORAGE_LIMITS[edition];
  const reservedBytes = EDITION_RESERVED_BYTES[edition];
  const limitBytes = EDITION_MANAGED_DATA_BUDGETS[edition];
  if (!storageCeilingBytes || !limitBytes) throw new Error(`Unknown edition: ${edition}`);
  for (const [label, value] of [["application", applicationBytes], ["user data", userDataBytes]]) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} size must be a non-negative safe integer.`);
  }
  const totalBytes = applicationBytes + userDataBytes;
  if (!Number.isSafeInteger(totalBytes)) throw new Error("Combined installed footprint exceeds JavaScript's safe integer range.");
  return { totalBytes, limitBytes, storageCeilingBytes, reservedBytes, remainingBytes: Math.max(0, limitBytes - totalBytes), withinBudget: totalBytes <= limitBytes };
}
const overlaps = (a, b) => { const r = path.relative(a, b); return r === "" || (!r.startsWith("..") && !path.isAbsolute(r)); };

export async function measureTree(root) {
  const absoluteRoot = await realpath(path.resolve(root));
  if (!(await stat(absoluteRoot)).isDirectory()) throw new Error(`Footprint path is not a directory: ${absoluteRoot}`);
  let bytes = 0, fileCount = 0;
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() || entry.isSymbolicLink()) {
        // Count the link itself rather than following it: symlinks are installed
        // filesystem entries, and following them could double-count targets or
        // include files outside the audited application/data directory.
        const size = (await (entry.isSymbolicLink() ? lstat(full) : stat(full))).size;
        if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(bytes + size)) throw new Error("Installed footprint exceeds JavaScript's safe integer range.");
        bytes += size; fileCount += 1;
      }
    }
  }
  await walk(absoluteRoot);
  return { path: absoluteRoot, bytes, fileCount };
}

export async function auditInstalledFootprint(edition, appPath, dataPath) {
  const limitBytes = EDITION_STORAGE_LIMITS[edition];
  if (!limitBytes) throw new Error(`Unknown edition: ${edition}`);
  if (!appPath || !dataPath) throw new Error("Both --app-path and --data-path are required.");
  const appRoot = await realpath(path.resolve(appPath)), dataRoot = await realpath(path.resolve(dataPath));
  if (overlaps(appRoot, dataRoot) || overlaps(dataRoot, appRoot)) throw new Error("Application and user-data paths must be separate, non-overlapping directories.");
  const [application, userData] = await Promise.all([measureTree(appRoot), measureTree(dataRoot)]);
  return { edition, application, userData, ...evaluateFootprint(edition, application.bytes, userData.bytes) };
}

export function parseFootprintArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    const [key, ...rest] = args[i].split("="), inline = rest.length ? rest.join("=") : null;
    if (!["--edition", "--app-path", "--data-path"].includes(key)) throw new Error(`Unknown argument: ${args[i]}`);
    const value = inline ?? args[i + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
    options[key.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    if (inline === null) i += 1;
  }
  if (!options.edition || !options.appPath || !options.dataPath) throw new Error("Usage: node scripts/check-installed-footprint.mjs --edition lite|standard|full --app-path <directory> --data-path <directory>");
  return options;
}

export async function runInstalledFootprintAudit(args = process.argv.slice(2)) {
  const o = parseFootprintArgs(args), r = await auditInstalledFootprint(o.edition, o.appPath, o.dataPath);
  const gb = n => (n / 1_000_000_000).toFixed(3) + " GB";
  console.log([`Edition: ${r.edition}`, `Application: ${gb(r.application.bytes)} (${r.application.fileCount} files)`, `User data: ${gb(r.userData.bytes)} (${r.userData.fileCount} files)`, `Combined installed footprint: ${gb(r.totalBytes)}`, `Storage ceiling: ${gb(r.storageCeilingBytes)}`, `Reserved space: ${gb(r.reservedBytes)}`, `Managed data budget: ${gb(r.limitBytes)}`, `Remaining managed budget: ${gb(r.remainingBytes)}`].join("\n"));
  if (!r.withinBudget) throw new Error(`${r.edition} installed application and user data exceed the managed budget of ${gb(r.limitBytes)}.`);
  return r;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runInstalledFootprintAudit().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
