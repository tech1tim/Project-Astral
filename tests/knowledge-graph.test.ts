import { describe, expect, it } from "vitest";
import { buildKnowledgeGraph, searchKnowledgeGraph } from "../src/knowledge-graph";
import type { KnowledgeDocument } from "../src/knowledge-store";

function document(
  id: string,
  name: string,
  textContent: string,
  options: Partial<Pick<KnowledgeDocument, "tags" | "collection" | "notes" | "importedAt">> = {}
): KnowledgeDocument {
  return {
    id,
    name,
    extension: "txt",
    mimeType: "text/plain",
    size: textContent.length,
    importedAt: options.importedAt ?? 1,
    textContent,
    blob: new Blob([textContent], { type: "text/plain" }),
    tags: options.tags ?? [],
    collection: options.collection,
    notes: options.notes ?? []
  };
}

describe("searchKnowledgeGraph", () => {
  const docs = [
    document("1", "Quantum physics notes", "Quantum theory describes particles and energy.", { tags: ["science"], importedAt: 2 }),
    document("2", "Garden journal", "Tomatoes need sunlight and regular watering.", { tags: ["gardening"], importedAt: 3 }),
    document("3", "Physics references", "A reference about classical mechanics.", { notes: ["quantum reading list"] })
  ];

  it("returns no results for an empty or stop-word-only query", () => {
    expect(searchKnowledgeGraph(docs, "")).toEqual([]);
    expect(searchKnowledgeGraph(docs, "the and for")).toEqual([]);
  });

  it("ranks a matching title above a weaker body or metadata match", () => {
    const results = searchKnowledgeGraph(docs, "quantum physics");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].document.id).toBe("1");
    expect(results[0].matchedTerms).toEqual(expect.arrayContaining(["quantum", "physics"]));
  });

  it("searches metadata as well as document text", () => {
    const results = searchKnowledgeGraph(docs, "reading list");
    expect(results.some((result) => result.document.id === "3")).toBe(true);
  });

  it("supports Cyrillic text", () => {
    const russian = document("ru", "Заметки о космосе", "Исследование далёких галактик и звёзд.");
    const results = searchKnowledgeGraph([russian], "галактик");
    expect(results[0]?.document.id).toBe("ru");
  });

  it("returns useful excerpts and respects a bounded result limit", () => {
    const results = searchKnowledgeGraph(docs, "physics", 1);
    expect(results).toHaveLength(1);
    expect(results[0].excerpt.length).toBeGreaterThan(0);
    expect(searchKnowledgeGraph(docs, "physics", 1000).length).toBeLessThanOrEqual(50);
  });

  it("returns an empty list when no document matches", () => {
    expect(searchKnowledgeGraph(docs, "volcanology")).toEqual([]);
  });
});

describe("buildKnowledgeGraph", () => {
  it("links documents that share normalized tags and collections", () => {
    const docs = [
      document("a", "Astronomy guide", "stars stars galaxies", { tags: ["Space"], collection: "Research" }),
      document("b", "Space notes", "planets planets orbits", { tags: ["space"], collection: "Research" }),
      document("c", "Cooking notes", "bread bread flour", { tags: ["Kitchen"] })
    ];
    const graph = buildKnowledgeGraph(docs);
    expect(graph.documentCount).toBe(3);
    expect(graph.nodes.some((node) => node.id === "topic:space")).toBe(true);
    expect(graph.nodes.some((node) => node.id === "topic:research")).toBe(true);
    expect(graph.edges.filter((edge) => edge.target === "topic:space")).toHaveLength(2);
  });

  it("handles empty input and clamps the selected document count", () => {
    expect(buildKnowledgeGraph([])).toMatchObject({ nodes: [], edges: [], topicCount: 0, documentCount: 0 });
    const docs = Array.from({ length: 105 }, (_, index) => document(String(index), `Document ${index}`, "plain text"));
    expect(buildKnowledgeGraph(docs, 0).documentCount).toBe(1);
    expect(buildKnowledgeGraph(docs, 1000).documentCount).toBe(100);
  });

  it("does not create topic nodes for one-document topics", () => {
    const graph = buildKnowledgeGraph([document("solo", "Solo", "single occurrence", { tags: ["unique"] })]);
    expect(graph.topicCount).toBe(0);
    expect(graph.edges).toHaveLength(0);
  });
});
