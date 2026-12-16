// Offline image gallery with EXIF + OCR -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/46

export interface ImageRecord {
  id: string;
  name: string;
  blob: Blob;
  width: number;
  height: number;
  takenAt?: number;        // EXIF date
  gpsLat?: number;
  gpsLon?: number;
  ocrText?: string;        // extracted via tesseract.js
  ocrLanguage: string;
  albumIds: string[];
  importedAt: number;
}

export interface Album {
  id: string;
  name: string;
  smart?: boolean;        // smart-album rule
  rule?: string;
  createdAt: number;
}

const DATABASE_NAME = "project-astral-gallery";
export const DATABASE_VERSION = 1;

// TODO see issue #46 -- implement IndexedDB-backed images + albums stores,
// EXIF parsing, GPS pin cross-link into Maps module, tesseract.js OCR with
// downloadable language packs, batch OCR queue, and feeding extracted text
// into the Knowledge Graph as searchable content.

export async function listImages(): Promise<ImageRecord[]> {
  // TODO see issue #46
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
