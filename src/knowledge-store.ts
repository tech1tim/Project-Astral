export interface KnowledgeDocument {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  size: number;
  importedAt: number;
  textContent: string;
  blob: Blob;
  progress?: number;
  bookmarks?: number[];
  notes?: string[];
  tags?: string[];
  collection?: string;
}

const DATABASE_NAME = "project-astral-knowledge";
const DATABASE_VERSION = 1;
const DOCUMENT_STORE = "documents";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("This browser does not support local IndexedDB storage."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DOCUMENT_STORE)) {
        const store = database.createObjectStore(DOCUMENT_STORE, { keyPath: "id" });
        store.createIndex("importedAt", "importedAt");
        store.createIndex("name", "name");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local knowledge database."));
    request.onblocked = () => reject(new Error("The knowledge database is blocked by another open Astral tab. Close other tabs and try again."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("A local database request failed."));
  });
}

export async function saveKnowledgeDocument(document: KnowledgeDocument): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(DOCUMENT_STORE, "readwrite");
    transaction.objectStore(DOCUMENT_STORE).put(document);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the document."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Saving the document was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function listKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(DOCUMENT_STORE, "readonly");
    const documents = await requestResult(transaction.objectStore(DOCUMENT_STORE).getAll()) as KnowledgeDocument[];
    return documents.sort((a, b) => b.importedAt - a.importedAt);
  } finally {
    database.close();
  }
}

export async function getKnowledgeDocument(id: string): Promise<KnowledgeDocument | undefined> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(DOCUMENT_STORE, "readonly");
    return await requestResult(transaction.objectStore(DOCUMENT_STORE).get(id)) as KnowledgeDocument | undefined;
  } finally {
    database.close();
  }
}

export async function deleteKnowledgeDocument(id: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(DOCUMENT_STORE, "readwrite");
    transaction.objectStore(DOCUMENT_STORE).delete(id);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the document."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Deleting the document was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function searchKnowledgeDocuments(query: string): Promise<KnowledgeDocument[]> {
  const normalized = query.trim().toLocaleLowerCase();
  const documents = await listKnowledgeDocuments();
  if (!normalized) return documents;
  const terms = normalized.split(/\s+/).filter(Boolean);
  return documents.filter((document) => {
    const haystack = [document.name, document.textContent, document.collection ?? "", ...(document.tags ?? [])].join("\n").toLocaleLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export async function getKnowledgeStorageEstimate(): Promise<{ usage?: number; quota?: number }> {
  if (!navigator.storage?.estimate) return {};
  const estimate = await navigator.storage.estimate();
  return { usage: estimate.usage, quota: estimate.quota };
}
