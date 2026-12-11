export interface MapPackage {
  id: string;
  name: string;
  size: number;
  importedAt: number;
  blob: Blob;
  metadata: Record<string, string>;
}
export interface SavedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  note: string;
  createdAt: number;
}
const DB_NAME = "project-astral-maps";
const DB_VERSION = 1;
function openMapDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("packages")) db.createObjectStore("packages", { keyPath: "id" });
      if (!db.objectStoreNames.contains("places")) db.createObjectStore("places", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local maps database."));
    request.onblocked = () => reject(new Error("Close other Astral tabs before updating map storage."));
  });
}
async function storeRequest<T>(store: string, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openMapDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = action(transaction.objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Local map storage request failed."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local map storage transaction aborted."));
    });
  } finally { db.close(); }
}
export async function saveMapPackage(item: MapPackage): Promise<void> {
  await storeRequest("packages", "readwrite", (store) => store.put(item));
}
export async function getMapPackages(): Promise<MapPackage[]> {
  return await storeRequest("packages", "readonly", (store) => store.getAll()) as MapPackage[];
}
export async function getMapPackage(id: string): Promise<MapPackage | undefined> {
  return await storeRequest("packages", "readonly", (store) => store.get(id)) as MapPackage | undefined;
}
export async function deleteMapPackage(id: string): Promise<void> {
  await storeRequest("packages", "readwrite", (store) => store.delete(id));
}
export async function savePlace(place: SavedPlace): Promise<void> {
  await storeRequest("places", "readwrite", (store) => store.put(place));
}
export async function getSavedPlaces(): Promise<SavedPlace[]> {
  return await storeRequest("places", "readonly", (store) => store.getAll()) as SavedPlace[];
}
export async function deleteSavedPlace(id: string): Promise<void> {
  await storeRequest("places", "readwrite", (store) => store.delete(id));
}
