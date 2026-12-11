import type { KnowledgeDocument } from "./knowledge-store";

interface StoredVector {
  id: string;
  documentId: string;
  documentName: string;
  model: string;
  vector: number[];
  indexedAt: number;
}

const DATABASE_NAME = "project-astral-vectors";
const DATABASE_VERSION = 1;
const STORE_NAME = "embeddings";
const MAX_INPUT_CHARACTERS = 12_000;

function localOllamaUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); }
  catch { throw new Error("Enter a valid local Ollama URL."); }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new Error("For privacy, vector indexing only connects to Ollama on this device.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Ollama URL must use HTTP or HTTPS.");
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function openVectorDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("model", "model");
        store.createIndex("documentId", "documentId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local vector database."));
    request.onblocked = () => reject(new Error("The vector database is blocked by another Astral tab."));
  });
}

async function requestEmbeddings(baseUrl: string, model: string, input: string[]): Promise<number[][]> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      cache: "no-store",
      body: JSON.stringify({ model, input, truncate: true })
    });
  } catch {
    throw new Error("Could not reach local Ollama embeddings API. Check Ollama is running and CORS permits this app.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Ollama embeddings failed (HTTP ${response.status}). ${detail.slice(0, 240)}`);
  }
  const payload = await response.json() as { embeddings?: unknown };
  if (!Array.isArray(payload.embeddings) || payload.embeddings.length !== input.length) {
    throw new Error("Ollama returned an unexpected embeddings response. Use a model compatible with POST /api/embed.");
  }
  const vectors = payload.embeddings.map((vector) => Array.isArray(vector) ? vector.map(Number) : []);
  const dimension = vectors[0]?.length ?? 0;
  if (!dimension || vectors.some((vector) => vector.length !== dimension || vector.some((value) => !Number.isFinite(value)))) {
    throw new Error("Ollama returned invalid or inconsistent vector dimensions.");
  }
  return vectors;
}

function documentInput(document: KnowledgeDocument): string {
  return [
    `Title: ${document.name}`,
    document.collection ? `Collection: ${document.collection}` : "",
    document.tags?.length ? `Tags: ${document.tags.join(", ")}` : "",
    document.notes?.length ? `Notes: ${document.notes.join(" ")}` : "",
    document.textContent.slice(0, MAX_INPUT_CHARACTERS)
  ].filter(Boolean).join("\n").slice(0, MAX_INPUT_CHARACTERS + 1_000);
}

export async function buildLocalVectorIndex(
  documents: KnowledgeDocument[],
  baseUrl: string,
  model: string,
  onProgress?: (completed: number, total: number) => void
): Promise<number> {
  if (!documents.length) throw new Error("Import documents before building a semantic index.");
  if (!model.trim()) throw new Error("Enter an installed Ollama embedding model, for example nomic-embed-text.");
  const base = localOllamaUrl(baseUrl);
  const db = await openVectorDatabase();
  try {
    const stagingModel = `${model}::staging`;
    const prepare = db.transaction(STORE_NAME, "readwrite");
    const prepareStore = prepare.objectStore(STORE_NAME);
    const previous = await new Promise<StoredVector[]>((resolve, reject) => {
      const request = prepareStore.getAll();
      request.onsuccess = () => resolve(request.result as StoredVector[]);
      request.onerror = () => reject(request.error ?? new Error("Could not inspect the existing vector index."));
    });
    for (const record of previous) if (record.model === stagingModel) prepareStore.delete(record.id);
    await new Promise<void>((resolve, reject) => {
      prepare.oncomplete = () => resolve();
      prepare.onerror = () => reject(prepare.error ?? new Error("Could not prepare the semantic index."));
      prepare.onabort = () => reject(prepare.error ?? new Error("Preparing the semantic index was cancelled."));
    });

    const batchSize = 8;
    let completed = 0;
    for (let offset = 0; offset < documents.length; offset += batchSize) {
      const batch = documents.slice(offset, offset + batchSize);
      const vectors = await requestEmbeddings(base, model, batch.map(documentInput));
      const write = db.transaction(STORE_NAME, "readwrite");
      const target = write.objectStore(STORE_NAME);
      batch.forEach((document, index) => {
        target.put({
          id: `${stagingModel}::${document.id}`,
          documentId: document.id,
          documentName: document.name,
          model: stagingModel,
          vector: vectors[index],
          indexedAt: Date.now()
        } satisfies StoredVector);
      });
      await new Promise<void>((resolve, reject) => {
        write.oncomplete = () => resolve();
        write.onerror = () => reject(write.error ?? new Error("Could not save semantic vectors."));
        write.onabort = () => reject(write.error ?? new Error("Saving semantic vectors was cancelled."));
      });
      completed += batch.length;
      onProgress?.(completed, documents.length);
    }

    const commit = db.transaction(STORE_NAME, "readwrite");
    const commitStore = commit.objectStore(STORE_NAME);
    const staged = await new Promise<StoredVector[]>((resolve, reject) => {
      const request = commitStore.getAll();
      request.onsuccess = () => resolve(request.result as StoredVector[]);
      request.onerror = () => reject(request.error ?? new Error("Could not finalize semantic vectors."));
    });
    for (const record of staged) if (record.model === model) commitStore.delete(record.id);
    for (const record of staged) {
      if (record.model === stagingModel) {
        commitStore.put({ ...record, id: `${model}::${record.documentId}`, model });
        commitStore.delete(record.id);
      }
    }
    await new Promise<void>((resolve, reject) => {
      commit.oncomplete = () => resolve();
      commit.onerror = () => reject(commit.error ?? new Error("Could not commit the semantic index."));
      commit.onabort = () => reject(commit.error ?? new Error("Committing the semantic index was cancelled."));
    });
    return completed;
  } finally {
    db.close();
  }
}

function cosineSimilarity(left: number[], right: number[]): number {
  if (!left.length || left.length !== right.length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }
  return leftNorm && rightNorm ? dot / Math.sqrt(leftNorm * rightNorm) : 0;
}

export async function searchLocalVectors(
  query: string,
  baseUrl: string,
  model: string,
  limit = 12
): Promise<Array<{ documentId: string; score: number }>> {
  if (!query.trim()) return [];
  if (!model.trim()) throw new Error("Choose an embedding model first.");
  const base = localOllamaUrl(baseUrl);
  const [queryVector] = await requestEmbeddings(base, model, [query.trim().slice(0, 2_000)]);
  const db = await openVectorDatabase();
  try {
    const records = await new Promise<StoredVector[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).index("model").getAll(model);
      request.onsuccess = () => resolve(request.result as StoredVector[]);
      request.onerror = () => reject(request.error ?? new Error("Could not search local vectors."));
    });
    return records.map((record) => ({ documentId: record.documentId, score: cosineSimilarity(queryVector, record.vector) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, Math.min(50, limit)));
  } finally {
    db.close();
  }
}

export async function getLocalVectorCount(model: string): Promise<number> {
  if (!model.trim()) return 0;
  const db = await openVectorDatabase();
  try {
    return await new Promise<number>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).index("model").count(model);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Could not count local vectors."));
    });
  } finally {
    db.close();
  }
}
