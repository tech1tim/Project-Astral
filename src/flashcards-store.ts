// Spaced repetition / flashcards store -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/39

export interface Flashcard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  intervalDays: number;  // SM-2 scheduling state
  easeFactor: number;
  dueAt: number;
  reps: number;
  lapses: number;
  createdAt: number;
  updatedAt: number;
  sourceDocumentId?: string;  // link back into Knowledge Engine
}

export interface Deck {
  id: string;
  name: string;
  createdAt: number;
}

const DATABASE_NAME = "project-astral-flashcards";
export const DATABASE_VERSION = 1;

// TODO see issue #39 -- implement IndexedDB-backed decks + cards stores,
// SM-2 scheduling, daily review queue, and document-to-cloze generation
// hooking into the existing Knowledge Engine.

export async function listDecks(): Promise<Deck[]> {
  // TODO see issue #39
  return [];
}

export async function listDueCards(_deckId?: string): Promise<Flashcard[]> {
  // TODO see issue #39
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
