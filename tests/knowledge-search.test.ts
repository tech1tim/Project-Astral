import { describe, expect, it } from "vitest";
import { parseKnowledgeQuery, searchKnowledgeDocumentsInMemory } from "../src/knowledge-search";
import type { KnowledgeDocument } from "../src/knowledge-store";
function doc(id: string, name: string, textContent: string, options: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return { id, name, textContent, extension: options.extension ?? "txt", mimeType: "text/plain", size: textContent.length,
    importedAt: options.importedAt ?? 1, blob: new Blob([textContent]), tags: options.tags ?? [], collection: options.collection, notes: [] };
}
describe("advanced knowledge search", () => {
  const docs = [
    doc("a", "Quantum physics handbook", "Quantum theory and particle physics.", { tags: ["science", "research"], collection: "Reference", extension: "pdf", importedAt: 1 }),
    doc("b", "Physics notes", "Classical mechanics and motion.", { tags: ["science"], collection: "Study", extension: "md", importedAt: 3 }),
    doc("c", "Garden journal", "Tomatoes need regular watering.", { tags: ["personal"], collection: "Journal", importedAt: 2 })
  ];
  it("ranks title matches above weaker body matches", () => expect(searchKnowledgeDocumentsInMemory(docs, "physics").map(x => x.id)).toEqual(["a", "b"]));
  it("filters by tag, collection and type", () => {
    expect(searchKnowledgeDocumentsInMemory(docs, "tag:science").map(x => x.id)).toEqual(["a", "b"]);
    expect(searchKnowledgeDocumentsInMemory(docs, "collection:reference type:pdf").map(x => x.id)).toEqual(["a"]);
  });
  it("supports exact phrases and excluded terms", () => {
    expect(searchKnowledgeDocumentsInMemory(docs, '"quantum theory"').map(x => x.id)).toEqual(["a"]);
    expect(searchKnowledgeDocumentsInMemory(docs, "physics -quantum").map(x => x.id)).toEqual(["b"]);
  });
  it("supports Unicode and case-insensitive matching", () => {
    const ru = doc("ru", "Космос", "Исследование далёких галактик");
    expect(searchKnowledgeDocumentsInMemory([ru], "ГАЛАКТИК").map(x => x.id)).toEqual(["ru"]);
  });
  it("orders empty results by newest and respects result limits", () => {
    expect(searchKnowledgeDocumentsInMemory(docs, "").map(x => x.id)).toEqual(["b", "c", "a"]);
    expect(searchKnowledgeDocumentsInMemory(docs, "science", { limit: 1 })).toHaveLength(1);
    expect(searchKnowledgeDocumentsInMemory(docs, "science", { limit: 0 })).toHaveLength(0);
  });
  it("parses supported query operators", () => expect(parseKnowledgeQuery('tag:science "quantum theory" -draft type:pdf')).toMatchObject({
    tags: ["science"], phrases: ["quantum theory"], excluded: ["draft"], types: ["pdf"]
  }));
});
