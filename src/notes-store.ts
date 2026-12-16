// Markdown note-taking store -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/40

export interface Note {
  id: string;
  title: string;
  bodyMarkdown: string;
  tags: string[];
  folder?: string;
  createdAt: number;
  updatedAt: number;
  backlinks?: string[];      // resolved note IDs
  sourceDocumentId?: string; // link to imported Knowledge document
}

const DATABASE_NAME = "project-astral-notes";
export const DATABASE_VERSION = 1;

// TODO see issue #40 -- implement IndexedDB-backed notes store, [[wiki-link]]
// resolver, KaTeX rendering pipeline, daily-note auto-creation, full-text
// search via the existing Knowledge Engine, and bidirectional links to
// imported Knowledge documents.

export async function listNotes(): Promise<Note[]> {
  // TODO see issue #40
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
