// Voice transcription store -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/41

export interface Transcription {
  id: string;
  audioName: string;
  audioBlob: Blob;
  language: string;        // detected or fixed
  model: "tiny" | "base" | "small" | "medium";
  segments: Array<{ startMs: number; endMs: number; text: string }>;
  createdAt: number;
  linkedDocumentId?: string;  // Knowledge Engine link
}

const DATABASE_NAME = "project-astral-transcription";
export const DATABASE_VERSION = 1;

// TODO see issue #41 -- implement Whisper.cpp Tauri sidecar, microphone
// recorder, audio file ingestion, IndexedDB-backed transcripts, and
// automatic promotion of transcripts into the Knowledge Engine as
// searchable documents.

export async function listTranscriptions(): Promise<Transcription[]> {
  // TODO see issue #41
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
