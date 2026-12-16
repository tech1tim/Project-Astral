// Offline RSS / Atom feed aggregator -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/51

export interface Feed {
  id: string;
  url: string;
  title: string;
  folder?: string;
  refreshIntervalMinutes: number;
  lastFetchedAt?: number;
  createdAt: number;
}

export interface Article {
  id: string;
  feedId: string;
  guid: string;
  title: string;
  url: string;
  author?: string;
  publishedAt: number;
  fetchedAt: number;
  contentHtml: string;    // Readability-extracted
  read: boolean;
  savedToLibrary: boolean;  // promoted to Knowledge Engine
}

const DATABASE_NAME = "project-astral-rss";
export const DATABASE_VERSION = 1;

// TODO see issue #51 -- implement OPML import/export, per-feed refresh,
// Mozilla Readability extraction, full-HTML preservation with cached
// images, mark-as-read sync, folders / categories, "catch up" mode,
// optional Ollama summarization, paste-URL auto-discovery, and
// Performance Engine integration (no auto-refresh on Power Saver / Low
// Resource).

export async function listFeeds(): Promise<Feed[]> {
  // TODO see issue #51
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
