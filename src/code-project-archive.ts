// Astral Code project archive import/export.
// ZIP processing stays local; no archive contents are uploaded.

import JSZip from "jszip";
import { detectLanguage, validatePath, type WorkspaceFile } from "./code-workspace";

export interface ImportedProjectFile {
  path: string;
  content: string;
  language: string;
}

export interface ProjectArchiveReadResult {
  files: ImportedProjectFile[];
  skipped: number;
}

const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 500;

function safeArchivePath(rawPath: string): string | null {
  const path = rawPath.replace(/^\.\//, "");
  if (!path || path.startsWith("/") || path.includes("\0")) return null;
  const check = validatePath(path);
  return check.ok ? path : null;
}

export async function readProjectArchive(file: File): Promise<ProjectArchiveReadResult> {
  if (file.size > MAX_ARCHIVE_BYTES) throw new Error("ZIP archive exceeds the 50 MB import limit.");
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(file, { checkCRC32: false, createFolders: false }); }
  catch { throw new Error("The ZIP archive is invalid or damaged."); }

  const files: ImportedProjectFile[] = [];
  let skipped = 0;
  let totalBytes = 0;
  const seen = new Set<string>();
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_FILES) throw new Error(`The archive contains more than ${MAX_FILES} files.`);

  for (const entry of entries) {
    const path = safeArchivePath(entry.name);
    if (!path || path.split("/").includes(".git")) { skipped++; continue; }
    if (seen.has(path)) throw new Error(`The archive contains a duplicate path: ${path}`);
    seen.add(path);
    const zipEntry = entry as unknown as { _data?: { uncompressedSize?: number } | null };
    const uncompressedSize = zipEntry._data?.uncompressedSize;
    if (typeof uncompressedSize === "number") {
      if (uncompressedSize > MAX_FILE_BYTES) throw new Error(`File exceeds the 10 MB limit: ${path}`);
      totalBytes += uncompressedSize;
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) throw new Error("Expanded project exceeds the 50 MB total import limit.");
    }
    try {
      const bytes = await entry.async("uint8array");
      if (bytes.byteLength > MAX_FILE_BYTES) throw new Error(`File exceeds the 10 MB limit: ${path}`);
      totalBytes += typeof uncompressedSize === "number" ? 0 : bytes.byteLength;
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) throw new Error("Expanded project exceeds the 50 MB total import limit.");
      const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      files.push({ path, content, language: detectLanguage(path) });
    } catch (error) {
      if (error instanceof Error && /limit/.test(error.message)) throw error;
      skipped++;
    }
  }
  return { files, skipped };
}

export async function exportProjectArchive(files: WorkspaceFile[]): Promise<Blob> {
  if (!files.length) throw new Error("There are no files to export.");
  if (files.length > MAX_FILES) throw new Error(`A project may contain at most ${MAX_FILES} files.`);
  const zip = new JSZip();
  let totalBytes = 0;
  const seen = new Set<string>();
  for (const file of files) {
    const check = validatePath(file.path);
    if (!check.ok) throw new Error(`Cannot export unsafe path: ${file.path}`);
    if (seen.has(file.path)) throw new Error(`Duplicate workspace path: ${file.path}`);
    seen.add(file.path);
    const bytes = new TextEncoder().encode(file.content);
    if (bytes.byteLength > MAX_FILE_BYTES) throw new Error(`File exceeds the 10 MB export limit: ${file.path}`);
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) throw new Error("Project exceeds the 50 MB export limit.");
    zip.file(file.path, file.content, { createFolders: true });
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
