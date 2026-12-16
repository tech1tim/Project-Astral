// Offline media library store -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/42

export interface MediaItem {
  id: string;
  name: string;
  kind: "audio" | "video" | "podcast";
  mimeType: string;
  size: number;
  blob: Blob;
  durationSec?: number;
  artist?: string;
  album?: string;
  playlistIds: string[];
  playbackPositionSec: number;
  importedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  itemIds: string[];
  createdAt: number;
}

const DATABASE_NAME = "project-astral-media";
export const DATABASE_VERSION = 1;

// TODO see issue #42 -- implement IndexedDB-backed media + playlists stores,
// HTML5 audio/video player with background playback (Tauri), subtitle
// loading, sleep timer, podcast RSS subscription, and Data Vault integration.

export async function listMediaItems(): Promise<MediaItem[]> {
  // TODO see issue #42
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
