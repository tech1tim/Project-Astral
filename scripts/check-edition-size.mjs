import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EDITION_STORAGE_CEILINGS = Object.freeze({ lite: 5_000_000_000, standard: 15_000_000_000, full: 30_000_000_000 });
export const EDITION_RESERVED_BYTES = Object.freeze({ lite: 500_000_000, standard: 1_000_000_000, full: 2_000_000_000 });
export const EDITION_LIMITS = Object.freeze({ lite: 4_500_000_000, standard: 14_000_000_000, full: 28_000_000_000 });

export async function measureDirectory(root, { extensions = null, excludeDirectories = [] } = {}) {
  const absoluteRoot = path.resolve(root);
  const rootStat = await stat(absoluteRoot);
  if (!rootStat.isDirectory()) throw new Error(`Size audit path is not a directory: ${absoluteRoot}`);
  const allowedExtensions = extensions
    ? new Set(extensions.map(extension => extension.startsWith(".") ? extension.toLowerCase() : `.${extension.toLowerCase()}`))
    : null;
  const excludedDirectories = new Set(excludeDirectories.map(directory => directory.toLowerCase()));
  let bytes = 0;
  let fileCount = 0;
  const files = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!excludedDirectories.has(entry.name.toLowerCase())) await walk(fullPath);
      }
      else if (entry.isFile()) {
        if (allowedExtensions && !allowedExtensions.has(path.extname(entry.name).toLowerCase())) continue;
        const info = await stat(fullPath);
        bytes += info.size;
        fileCount += 1;
        files.push({ path: path.relative(absoluteRoot, fullPath), bytes: info.size });
      }
    }
  }
  await walk(absoluteRoot);
  if (fileCount === 0) {
    const suffix = allowedExtensions ? ` matching extensions: ${[...allowedExtensions].join(", ")}` : "";
    throw new Error(`No regular files found under size audit path: ${absoluteRoot}${suffix}`);
  }
  files.sort((a, b) => b.bytes - a.bytes);
  return { root: absoluteRoot, bytes, fileCount, files };
}

export function checkEditionBudget(edition, measuredBytes) {
  if (!Object.hasOwn(EDITION_LIMITS, edition)) throw new Error(`Unknown edition: ${edition}`);
  if (!Number.isSafeInteger(measuredBytes) || measuredBytes < 0) throw new Error("Measured size must be a non-negative safe integer.");
  const limitBytes = EDITION_LIMITS[edition];
  return { edition, measuredBytes, limitBytes, storageCeilingBytes: EDITION_STORAGE_CEILINGS[edition], reservedBytes: EDITION_RESERVED_BYTES[edition], withinBudget: measuredBytes <= limitBytes, remainingBytes: Math.max(0, limitBytes - measuredBytes) };
}

export function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const separator = argument.indexOf("=");
    const key = separator === -1 ? argument : argument.slice(0, separator);
    const inlineValue = separator === -1 ? null : argument.slice(separator + 1);
    if (key === "--edition" || key === "--path" || key === "--extensions" || key === "--exclude-directories") {
      const value = inlineValue ?? args[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
      if (key === "--extensions") {
        options.extensions = value.split(",").map(extension => extension.trim()).filter(Boolean);
        if (options.extensions.length === 0) throw new Error("--extensions must contain at least one file extension.");
      } else if (key === "--exclude-directories") {
        options.excludeDirectories = value.split(",").map(directory => directory.trim()).filter(Boolean);
        if (options.excludeDirectories.length === 0) throw new Error("--exclude-directories must contain at least one directory name.");
      } else options[key.slice(2)] = value;
      if (inlineValue === null) index += 1;
    } else throw new Error(`Unknown argument: ${argument}`);
  }
  if (!options.edition || !options.path) throw new Error("Usage: node scripts/check-edition-size.mjs --edition lite|standard|full --path <directory> [--extensions .deb,.AppImage]");
  return options;
}

export async function runSizeAudit(args = process.argv.slice(2)) {
  const options = parseArgs(args);
  const measured = await measureDirectory(options.path, { extensions: options.extensions, excludeDirectories: options.excludeDirectories });
  const result = checkEditionBudget(options.edition, measured.bytes);
  const gb = value => (value / 1_000_000_000).toFixed(3) + " GB";
  console.log(`Edition: ${result.edition}\nPath: ${measured.root}\nFiles: ${measured.fileCount}${options.extensions ? `\nIncluded extensions: ${options.extensions.join(", ")}` : ""}${options.excludeDirectories ? `\nExcluded directories: ${options.excludeDirectories.join(", ")}` : ""}\nMeasured artifact footprint: ${gb(result.measuredBytes)}\nStorage ceiling: ${gb(result.storageCeilingBytes)}\nReserved space: ${gb(result.reservedBytes)}\nManaged data budget: ${gb(result.limitBytes)}\nRemaining managed budget: ${gb(result.remainingBytes)}`);
  for (const file of measured.files.slice(0, 5)) console.log(`Largest: ${file.path} — ${gb(file.bytes)}`);
  if (!result.withinBudget) throw new Error(`${result.edition} artifact exceeds its ${gb(result.limitBytes)} budget.`);
  return { ...result, fileCount: measured.fileCount };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSizeAudit().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
}
