// DevDocs-style offline developer docs -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/50

export interface DocSet {
  id: string;              // e.g. "python", "rust"
  name: string;
  version: string;
  installed: boolean;
  sizeBytes: number;
  installedAt?: number;
}

export interface DocEntry {
  id: string;
  docSetId: string;
  path: string;            // e.g. "python/stdlib/json"
  title: string;
  bodyHtml: string;
  indexedText: string;     // for full-text search
}

const DATABASE_NAME = "project-astral-cheatsheets";
export const DATABASE_VERSION = 1;

// TODO see issue #50 -- implement downloader for DevDocs offline data
// (MIT-licensed), per-docset opt-in, integrated search via existing
// Knowledge Engine, code blocks with copy button + syntax highlighting,
// tabbed browsing, and Performance Engine integration (skip on Low
// Resource profile).

export async function listDocSets(): Promise<DocSet[]> {
  // TODO see issue #50
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
