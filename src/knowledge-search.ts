import type { KnowledgeDocument } from "./knowledge-store";

export interface KnowledgeSearchOptions { limit?: number; }
interface ParsedQuery { terms: string[]; phrases: string[]; excluded: string[]; tags: string[]; collections: string[]; types: string[]; }
function normalize(value: string): string { return value.normalize("NFKC").toLocaleLowerCase(); }

/** Supports tag:, collection:, type:, quoted phrases and -excluded terms. */
export function parseKnowledgeQuery(query: string): ParsedQuery {
  const parsed: ParsedQuery = { terms: [], phrases: [], excluded: [], tags: [], collections: [], types: [] };
  for (const raw of query.match(/"[^"]+"|\S+/g) ?? []) {
    const token = raw.trim();
    const field = /^(tag|collection|type):(.*)$/i.exec(token);
    if (field) {
      const value = normalize(field[2].replace(/^"|"$/g, "").trim());
      if (!value) continue;
      if (field[1].toLowerCase() === "tag") parsed.tags.push(value);
      else if (field[1].toLowerCase() === "collection") parsed.collections.push(value);
      else parsed.types.push(value.replace(/^\./, ""));
    } else if (token.startsWith("-") && token.length > 1) {
      parsed.excluded.push(normalize(token.slice(1).replace(/^"|"$/g, "")));
    } else if (token.startsWith('"') && token.endsWith('"') && token.length > 1) {
      parsed.phrases.push(normalize(token.slice(1, -1)));
    } else if (token) parsed.terms.push(normalize(token));
  }
  return parsed;
}
function occurrences(text: string, term: string): number {
  let count = 0, offset = 0;
  while (term && (offset = text.indexOf(term, offset)) !== -1) { count += 1; offset += term.length; }
  return count;
}
function scoreDocument(document: KnowledgeDocument, query: ParsedQuery): number | null {
  const title = normalize(document.name), body = normalize(document.textContent);
  const tags = (document.tags ?? []).map(normalize);
  const collection = normalize(document.collection ?? "");
  const extension = normalize(document.extension.replace(/^\./, ""));
  const allText = [title, body, ...tags, collection, extension].join("\n");
  if (!query.tags.every((filter) => tags.some((tag) => tag === filter || tag.includes(filter)))) return null;
  if (!query.collections.every((filter) => collection.includes(filter))) return null;
  if (!query.types.every((filter) => extension === filter)) return null;
  if (query.excluded.some((term) => allText.includes(term))) return null;
  if (query.phrases.some((phrase) => !allText.includes(phrase))) return null;
  if (query.terms.some((term) => !allText.includes(term))) return null;
  let score = 0;
  for (const term of query.terms) {
    score += title === term ? 18 : title.startsWith(term) ? 12 : title.includes(term) ? 9 : 0;
    score += Math.min(occurrences(body, term), 8) * 2;
    score += tags.some((tag) => tag === term) ? 7 : tags.some((tag) => tag.includes(term)) ? 4 : 0;
    if (collection.includes(term)) score += 3;
  }
  for (const phrase of query.phrases) score += (title.includes(phrase) ? 14 : 0) + Math.min(occurrences(body, phrase), 5) * 3;
  score += query.tags.length * 2 + query.collections.length * 2 + query.types.length;
  return score;
}
export function searchKnowledgeDocumentsInMemory(documents: KnowledgeDocument[], query: string, options: KnowledgeSearchOptions = {}): KnowledgeDocument[] {
  const parsed = parseKnowledgeQuery(query.trim());
  const hasFilters = parsed.tags.length + parsed.collections.length + parsed.types.length > 0;
  if (!parsed.terms.length && !parsed.phrases.length && !parsed.excluded.length && !hasFilters)
    return [...documents].sort((a, b) => b.importedAt - a.importedAt).slice(0, options.limit ?? documents.length);
  return documents
    .map((document) => ({ document, score: scoreDocument(document, parsed) }))
    .filter((entry): entry is { document: KnowledgeDocument; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score || b.document.importedAt - a.document.importedAt)
    .slice(0, options.limit === undefined ? 500 : Math.max(0, Math.min(500, Math.floor(options.limit))))
    .map((entry) => entry.document);
}
