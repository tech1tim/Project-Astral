// Cross-module Tag Registry -- unified tagging across documents, notes,
// places, calendar events, journal entries. IndexedDB-backed.

export interface TagRef {
  module: string;
  recordId: string;
}

export interface Tag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  refs: TagRef[];
}

const DATABASE_NAME = "project-astral-tags";
const DATABASE_VERSION = 1;
const STORE = "tags";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("name", "name", { unique: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the tags database."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("A tag database request failed."));
  });
}

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `tag-${Date.now()}`;
}

export async function listTags(): Promise<Tag[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readonly");
    const tags = await requestResult(tx.objectStore(STORE).getAll()) as Tag[];
    return tags.sort((a, b) => a.name.localeCompare(b.name));
  } finally { db.close(); }
}

export async function getTag(id: string): Promise<Tag | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readonly");
    return await requestResult(tx.objectStore(STORE).get(id)) as Tag | undefined;
  } finally { db.close(); }
}

export async function createTag(name: string, color?: string): Promise<Tag> {
  const db = await openDatabase();
  const tag: Tag = { id: slugify(name), name: name.trim().slice(0, 60), color, createdAt: Date.now(), refs: [] };
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(tag);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not create the tag."));
    });
    return tag;
  } finally { db.close(); }
}

export async function deleteTag(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete the tag."));
    });
  } finally { db.close(); }
}

export async function linkTag(tagId: string, ref: TagRef): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const tag = await requestResult(store.get(tagId)) as Tag | undefined;
    if (!tag) throw new Error(`Tag ${tagId} not found.`);
    if (!tag.refs.some((r) => r.module === ref.module && r.recordId === ref.recordId)) {
      tag.refs.push(ref);
      store.put(tag);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not link the tag."));
    });
  } finally { db.close(); }
}

export async function unlinkTag(tagId: string, ref: TagRef): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const tag = await requestResult(store.get(tagId)) as Tag | undefined;
    if (!tag) return;
    tag.refs = tag.refs.filter((r) => !(r.module === ref.module && r.recordId === ref.recordId));
    store.put(tag);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not unlink the tag."));
    });
  } finally { db.close(); }
}

export async function findTagsByRef(ref: TagRef): Promise<Tag[]> {
  const all = await listTags();
  return all.filter((t) => t.refs.some((r) => r.module === ref.module && r.recordId === ref.recordId));
}

export async function findRecordsByTag(tagId: string): Promise<TagRef[]> {
  const tag = await getTag(tagId);
  return tag?.refs ?? [];
}
