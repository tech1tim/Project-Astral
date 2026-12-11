import type { KnowledgeDocument } from "./knowledge-store";

export interface KnowledgeSearchResult {
  document: KnowledgeDocument;
  score: number;
  matchedTerms: string[];
  excerpt: string;
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  kind: "document" | "topic";
  documentId?: string;
  weight: number;
}

export interface KnowledgeGraphEdge {
  source: string;
  target: string;
  label: string;
  weight: number;
}

export interface KnowledgeGraph {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  topicCount: number;
  documentCount: number;
}

const STOP_WORDS = new Set([
  "the","and","for","with","that","this","from","into","your","you","are","was","were","has","have","had","not","but","can","will","would","could","should","about","after","before","between","their","there","they","them","then","than","when","where","what","which","who","why","how","its","our","out","all","any","each","more","most","some","such","also","only","very","use","using","used","one","two","new","per","via","как","что","это","для","или","при","над","под","без","его","её","они","она","оно","быть","был","была","были","есть","все","всё","так","если","чтобы","можно","этот","эта","эти","того","тоже","уже","про","при"
]);

function tokenize(value: string): string[] {
  return value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .match(/[\p{L}\p{N}]{2,}/gu)?.filter((token) => !STOP_WORDS.has(token)) ?? [];
}

function termFrequency(tokens: string[]): Map<string, number> {
  const frequencies = new Map<string, number>();
  for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  return frequencies;
}

function excerptFor(document: KnowledgeDocument, terms: string[]): string {
  const source = document.textContent.replace(/\s+/g, " ").trim();
  if (!source) return "No extractable text is available for this file.";
  const lower = source.toLocaleLowerCase();
  let first = -1;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index >= 0 && (first < 0 || index < first)) first = index;
  }
  if (first < 0) return source.slice(0, 240) + (source.length > 240 ? "…" : "");
  const start = Math.max(0, first - 90);
  const end = Math.min(source.length, first + 230);
  return (start ? "…" : "") + source.slice(start, end) + (end < source.length ? "…" : "");
}

/** Local TF-IDF cosine retrieval. This is lexical relevance ranking, not an embedding model. */
export function searchKnowledgeGraph(
  documents: KnowledgeDocument[],
  query: string,
  limit = 12
): KnowledgeSearchResult[] {
  const queryTokens = tokenize(query);
  if (!queryTokens.length || !documents.length) return [];

  const queryCounts = termFrequency(queryTokens);
  const corpus = documents.map((document) => {
    const titleTokens = tokenize(document.name);
    const metadataTokens = tokenize([document.collection ?? "", ...(document.tags ?? []), ...(document.notes ?? [])].join(" "));
    const bodyTokens = tokenize(document.textContent.slice(0, 1_500_000));
    return { document, titleTokens, metadataTokens, bodyTokens, allTokens: [...titleTokens, ...metadataTokens, ...bodyTokens] };
  });
  const documentFrequency = new Map<string, number>();
  for (const item of corpus) {
    for (const term of new Set(item.allTokens)) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }
  const totalDocuments = corpus.length;
  const queryWeights = new Map<string, number>();
  for (const [term, count] of queryCounts) {
    const idf = Math.log(1 + (totalDocuments - (documentFrequency.get(term) ?? 0) + 0.5) / ((documentFrequency.get(term) ?? 0) + 0.5));
    queryWeights.set(term, (1 + Math.log(count)) * idf);
  }
  const queryNorm = Math.sqrt([...queryWeights.values()].reduce((sum, weight) => sum + weight * weight, 0)) || 1;

  return corpus.map((item) => {
    const frequencies = termFrequency(item.allTokens);
    const titleSet = new Set(item.titleTokens);
    const metadataSet = new Set(item.metadataTokens);
    const weights = new Map<string, number>();
    for (const term of queryWeights.keys()) {
      const frequency = frequencies.get(term) ?? 0;
      if (!frequency) continue;
      const idf = Math.log(1 + (totalDocuments - (documentFrequency.get(term) ?? 0) + 0.5) / ((documentFrequency.get(term) ?? 0) + 0.5));
      const tf = (frequency * 2.2) / (frequency + 1.2 * (0.25 + 0.75 * item.allTokens.length / 1200));
      weights.set(term, tf * idf);
    }
    const dot = [...queryWeights].reduce((sum, [term, weight]) => sum + weight * (weights.get(term) ?? 0), 0);
    const norm = Math.sqrt([...weights.values()].reduce((sum, weight) => sum + weight * weight, 0)) || 1;
    const matchedTerms = [...queryWeights.keys()].filter((term) => frequencies.has(term));
    const phrase = query.toLocaleLowerCase().trim();
    const title = item.document.name.toLocaleLowerCase();
    const phraseBoost = phrase.length > 2 && title.includes(phrase) ? 1.5 : 0;
    const titleBoost = matchedTerms.reduce((sum, term) => sum + (titleSet.has(term) ? 0.35 : 0), 0);
    const metadataBoost = matchedTerms.reduce((sum, term) => sum + (metadataSet.has(term) ? 0.15 : 0), 0);
    const score = dot / (queryNorm * norm) + phraseBoost + titleBoost + metadataBoost;
    return { document: item.document, score, matchedTerms, excerpt: excerptFor(item.document, matchedTerms) };
  }).filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || b.document.importedAt - a.document.importedAt)
    .slice(0, Math.max(1, Math.min(50, limit)));
}

/** Builds a compact, explainable graph from shared tags, collections and repeated local terms. */
export function buildKnowledgeGraph(documents: KnowledgeDocument[], maxDocuments = 60): KnowledgeGraph {
  const selected = documents.slice(0, Math.max(1, Math.min(100, maxDocuments)));
  const nodes: KnowledgeGraphNode[] = selected.map((document) => ({
    id: `doc:${document.id}`,
    label: document.name,
    kind: "document",
    documentId: document.id,
    weight: Math.max(1, Math.min(10, Math.round(Math.log10(document.textContent.length + 10) * 2)))
  }));
  const edges: KnowledgeGraphEdge[] = [];
  const topicDocuments = new Map<string, Set<string>>();
  const addTopic = (topic: string, documentId: string) => {
    const normalized = topic.trim().toLocaleLowerCase();
    if (normalized.length < 2 || normalized.length > 48) return;
    if (!topicDocuments.has(normalized)) topicDocuments.set(normalized, new Set());
    topicDocuments.get(normalized)!.add(documentId);
  };

  for (const document of selected) {
    for (const tag of document.tags ?? []) addTopic(tag, document.id);
    if (document.collection) addTopic(document.collection, document.id);
    const frequencies = termFrequency(tokenize(document.name + " " + document.textContent.slice(0, 120_000)));
    const keywords = [...frequencies].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6);
    for (const [keyword] of keywords) addTopic(keyword, document.id);
  }

  const topicEntries = [...topicDocuments.entries()]
    .filter(([, linked]) => linked.size >= 2)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 24);

  for (const [topic, linked] of topicEntries) {
    const topicId = `topic:${topic}`;
    nodes.push({ id: topicId, label: topic, kind: "topic", weight: linked.size });
    for (const documentId of linked) {
      edges.push({ source: `doc:${documentId}`, target: topicId, label: "shares topic", weight: 1 });
    }
  }

  return { nodes, edges, topicCount: topicEntries.length, documentCount: selected.length };
}
