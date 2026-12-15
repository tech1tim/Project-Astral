// Offline translation cache + language-pack metadata.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/38

export interface TranslatePackMetadata {
  id: string;            // e.g. "en-es"
  sourceLang: string;    // ISO 639-1, e.g. "en"
  targetLang: string;    // ISO 639-1, e.g. "es"
  name: string;          // human-readable, e.g. "English -> Spanish"
  sizeBytes: number;
  installedAt: number;
  modelKind: "bergamot-wasm" | "ollama-fallback";
}

export interface CachedTranslation {
  id: string;            // `${sourceLang}:${targetLang}:${sha256(text)}`
  sourceLang: string;
  targetLang: string;
  sourceSha256: string;
  sourceText: string;
  targetText: string;
  engine: "cache" | "bergamot-wasm" | "ollama";
  createdAt: number;
}

const DATABASE_NAME = "project-astral-translate";
const DATABASE_VERSION = 1;
const PACK_STORE = "packs";
const CACHE_STORE = "cache";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("This browser does not support local IndexedDB storage."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PACK_STORE)) {
        database.createObjectStore(PACK_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(CACHE_STORE)) {
        const cache = database.createObjectStore(CACHE_STORE, { keyPath: "id" });
        cache.createIndex("pair", ["sourceLang", "targetLang"]);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local translation database."));
    request.onblocked = () => reject(new Error("The translation database is blocked by another open Astral tab."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("A local database request failed."));
  });
}

export async function listTranslatePacks(): Promise<TranslatePackMetadata[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(PACK_STORE, "readonly");
    const packs = await requestResult(transaction.objectStore(PACK_STORE).getAll()) as TranslatePackMetadata[];
    return packs.sort((a, b) => a.id.localeCompare(b.id));
  } finally {
    database.close();
  }
}

export async function saveTranslatePack(pack: TranslatePackMetadata): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(PACK_STORE, "readwrite");
    transaction.objectStore(PACK_STORE).put(pack);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the language pack metadata."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Saving was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function deleteTranslatePack(id: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(PACK_STORE, "readwrite");
    transaction.objectStore(PACK_STORE).delete(id);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the language pack."));
    });
  } finally {
    database.close();
  }
}

async function sha256Hex(text: string): Promise<string> {
  if (!crypto.subtle) throw new Error("SHA-256 hashing requires a secure browser context.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cacheId(sourceLang: string, targetLang: string, sourceSha: string): string {
  return `${sourceLang}:${targetLang}:${sourceSha}`;
}

export async function getCachedTranslation(sourceLang: string, targetLang: string, sourceText: string): Promise<CachedTranslation | undefined> {
  const sha = await sha256Hex(sourceText);
  const id = cacheId(sourceLang, targetLang, sha);
  const database = await openDatabase();
  try {
    const transaction = database.transaction(CACHE_STORE, "readonly");
    return await requestResult(transaction.objectStore(CACHE_STORE).get(id)) as CachedTranslation | undefined;
  } finally {
    database.close();
  }
}

export async function setCachedTranslation(entry: Omit<CachedTranslation, "id" | "createdAt" | "sourceSha256">): Promise<CachedTranslation> {
  const sourceSha256 = await sha256Hex(entry.sourceText);
  const record: CachedTranslation = {
    ...entry,
    id: cacheId(entry.sourceLang, entry.targetLang, sourceSha256),
    sourceSha256,
    createdAt: Date.now(),
  };
  const database = await openDatabase();
  try {
    const transaction = database.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).put(record);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not cache translation."));
    });
  } finally {
    database.close();
  }
  return record;
}

export async function clearTranslationCache(): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).clear();
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear the cache."));
    });
  } finally {
    database.close();
  }
}

export async function getTranslationStorageEstimate(): Promise<{ usage?: number; quota?: number }> {
  if (!navigator.storage?.estimate) return {};
  const estimate = await navigator.storage.estimate();
  return { usage: estimate.usage, quota: estimate.quota };
}
