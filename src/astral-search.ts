// Astral Search -- unified search engine across all Astral modules.
// Aggregates results from Knowledge Engine, Knowledge Graph, saved places,
// tags, and messenger history into a single ranked results list.

import { listKnowledgeDocuments, searchKnowledgeDocuments, type KnowledgeDocument } from "./knowledge-store";
import { searchKnowledgeGraph, type KnowledgeSearchResult } from "./knowledge-graph";
import { getSavedPlaces, type SavedPlace } from "./map-store";
import { listTags, type Tag } from "./tags-registry";
import { listConversations, searchMessages, type Conversation, type StoredMessage } from "./messenger-store";

export type SearchResultKind = "document" | "place" | "tag" | "message";

export interface SearchResult {
  id: string;
  kind: SearchResultKind;
  title: string;
  snippet: string;
  score: number;
  sourceLabel: string;
  activate: () => void;
}

export interface SearchState {
  query: string;
  results: SearchResult[];
  busy: boolean;
  filter: SearchResultKind | "all";
  history: string[];
  suggestions: string[];
  selectedIndex: number;
}

export interface SearchContext {
  app: HTMLDivElement;
  render: () => void;
  openDocument: (id: string) => void;
  openPlace: (id: string) => void;
  openConversation: (conversationId: string) => void;
}

const HISTORY_KEY = "astral-search-history";
const HISTORY_LIMIT = 100;
const RESULT_LIMIT = 30;

export function createSearchState(): SearchState {
  return {
    query: "",
    results: [],
    busy: false,
    filter: "all",
    history: readHistory(),
    suggestions: [],
    selectedIndex: 0,
  };
}

function readHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string").slice(0, HISTORY_LIMIT) : [];
  } catch { return []; }
}

function writeHistory(history: string[]): void {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT))); } catch { /* optional */ }
}

function pushHistory(state: SearchState, query: string): void {
  const trimmed = query.trim();
  if (!trimmed) return;
  state.history = [trimmed, ...state.history.filter((q) => q !== trimmed)].slice(0, HISTORY_LIMIT);
  writeHistory(state.history);
}

function makeSnippet(text: string, query: string, maxLen: number = 160): string {
  if (!text) return "";
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  const idx = lower.indexOf(q);
  if (idx < 0) {
    const trimmed = text.slice(0, maxLen).trim();
    return text.length > maxLen ? trimmed + "\u2026" : trimmed;
  }
  const start = Math.max(0, idx - Math.floor(maxLen / 3));
  const end = Math.min(text.length, start + maxLen);
  const snippet = text.slice(start, end).trim();
  return (start > 0 ? "\u2026" : "") + snippet + (end < text.length ? "\u2026" : "");
}

export async function executeSearch(state: SearchState, ctx: SearchContext): Promise<void> {
  const query = state.query.trim();
  if (!query) {
    state.results = [];
    state.suggestions = [];
    ctx.render();
    return;
  }
  pushHistory(state, query);
  state.busy = true;
  state.selectedIndex = 0;
  ctx.render();
  try {
    const results: SearchResult[] = [];
    let docs: KnowledgeDocument[] = [];
    try { docs = await searchKnowledgeDocuments(query); } catch { /* store may not be ready */ }
    for (const doc of docs.slice(0, 15)) {
      results.push({
        id: `doc:${doc.id}`,
        kind: "document",
        title: doc.name,
        snippet: makeSnippet(doc.textContent, query),
        score: 1.0,
        sourceLabel: `${doc.extension.toUpperCase()} \u00b7 Knowledge`,
        activate: () => ctx.openDocument(doc.id),
      });
    }
    let graphResults: KnowledgeSearchResult[] = [];
    try {
      const allDocs = await listKnowledgeDocuments();
      graphResults = searchKnowledgeGraph(allDocs, query, 10);
    } catch { /* graph may not be ready */ }
    for (const gr of graphResults) {
      if (results.some((r) => r.id === `doc:${gr.document.id}`)) continue;
      results.push({
        id: `graph:${gr.document.id}`,
        kind: "document",
        title: gr.document.name,
        snippet: gr.excerpt || makeSnippet(gr.document.textContent, query),
        score: gr.score,
        sourceLabel: `${gr.document.extension.toUpperCase()} \u00b7 Graph (${gr.matchedTerms.length} terms)`,
        activate: () => ctx.openDocument(gr.document.id),
      });
    }
    let places: SavedPlace[] = [];
    try { places = await getSavedPlaces(); } catch { /* map store may not be ready */ }
    const placeMatches = places.filter((p) => {
      const hay = `${p.name} ${p.note ?? ""}`.toLowerCase();
      return query.toLowerCase().split(/\s+/).some((term) => hay.includes(term));
    });
    for (const place of placeMatches.slice(0, 5)) {
      results.push({
        id: `place:${place.id}`,
        kind: "place",
        title: place.name,
        snippet: `${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}${place.note ? " \u00b7 " + place.note : ""}`,
        score: 0.7,
        sourceLabel: "Saved Place \u00b7 Maps",
        activate: () => ctx.openPlace(place.id),
      });
    }
    let tags: Tag[] = [];
    try { tags = await listTags(); } catch { /* tags may not be ready */ }
    const tagMatches = tags.filter((t) => t.name.toLowerCase().includes(query.toLowerCase()));
    for (const tag of tagMatches.slice(0, 5)) {
      results.push({
        id: `tag:${tag.id}`,
        kind: "tag",
        title: `#${tag.name}`,
        snippet: `${tag.refs.length} record(s) tagged`,
        score: 0.5,
        sourceLabel: "Tag",
        activate: () => { /* could navigate to a tag view */ },
      });
    }
    let conversations: Conversation[] = [];
    try { conversations = await listConversations(); } catch { /* messenger may not be ready */ }
    for (const conv of conversations) {
      let messages: StoredMessage[] = [];
      try { messages = await searchMessages(conv.id, query); } catch { /* skip */ }
      for (const msg of messages.slice(0, 3)) {
        results.push({
          id: `msg:${conv.id}:${msg.id}`,
          kind: "message",
          title: conv.displayName,
          snippet: makeSnippet(msg.text, query),
          score: 0.4,
          sourceLabel: `Message \u00b7 ${msg.direction === "outgoing" ? "You" : conv.displayName}`,
          activate: () => ctx.openConversation(conv.id),
        });
      }
    }
    const seen = new Set<string>();
    state.results = results
      .sort((a, b) => b.score - a.score)
      .filter((r) => { if (seen.has(r.id)) return false; seen.add(r.id); return true; })
      .slice(0, RESULT_LIMIT);
    state.suggestions = state.results.length ? [] : generateSuggestions(query, state.history);
  } finally {
    state.busy = false;
    ctx.render();
  }
}

function generateSuggestions(query: string, history: string[]): string[] {
  const q = query.toLowerCase();
  const histMatches = history.filter((h) => h.toLowerCase().includes(q) && h.toLowerCase() !== q).slice(0, 3);
  if (query.length > 2) histMatches.push(query.slice(0, -1));
  return histMatches.slice(0, 5);
}

export function getFilteredResults(state: SearchState): SearchResult[] {
  if (state.filter === "all") return state.results;
  return state.results.filter((r) => r.kind === state.filter);
}

export function moveSelection(state: SearchState, delta: number, ctx: SearchContext): void {
  const filtered = getFilteredResults(state);
  if (!filtered.length) return;
  const n = filtered.length;
  state.selectedIndex = (state.selectedIndex + delta + n) % n;
  ctx.render();
}

export function activateSelected(state: SearchState, _ctx: SearchContext): void {
  const filtered = getFilteredResults(state);
  const result = filtered[state.selectedIndex];
  if (result) result.activate();
}
