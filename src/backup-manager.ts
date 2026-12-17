import JSZip from "jszip";

const MAGIC = new TextEncoder().encode("ASTRALVAULT1\n");
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 310_000;
const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024 * 1024;
const DATABASES = [
  { name: "project-astral-knowledge", version: 1, stores: ["documents"], blobField: "blob" },
  { name: "project-astral-maps", version: 5, stores: ["packages", "places", "overlays", "routes", "trips", "pois", "geofences", "safetyAlerts"], blobField: "blob" },
  { name: "project-astral-geocoder", version: 1, stores: ["places"] },
  { name: "project-astral-vectors", version: 1, stores: ["embeddings"] }
] as const;
const PREFERENCE_KEYS = [
  "astral-theme", "astral-kiwix-url", "astral-local-ai-history",
  "astral-embedding-model", "astral-routing-url", "astral-ollama-url",
  "astral-layer-overlays", "astral-layer-pois", "astral-layer-geofences", "astral-layer-heatmap", "astral-layer-route",
  "astral-reduced-map-updates", "astral-voice-guidance-v1", "astral-active-route-v1",
  "astral-ollama-model"
] as const;

type JsonRecord = Record<string, unknown>;
interface BackupManifest {
  format: "project-astral-vault";
  version: 1;
  createdAt: string;
  appVersion: string;
  databases: Record<string, Record<string, Array<JsonRecord>>>;
  blobs: string[];
  preferences: Record<string, string>;
}
export interface BackupSummary {
  createdAt: string;
  documents: number;
  mapPackages: number;
  savedPlaces: number;
  mapOverlays: number;
  savedRoutes: number;
  recordedTrips: number;
  offlinePOIs: number;
  geofences: number;
  safetyAlerts: number;
  gazetteerPlaces: number;
  vectors: number;
  preferences: number;
}
export interface BackupProgress {
  stage: string;
  completed: number;
  total: number;
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}
async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: toArrayBuffer(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}
function openDatabase(name: string, version: number, stores: readonly string[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const storeName of stores) {
        const objectStore = db.objectStoreNames.contains(storeName) ? request.transaction!.objectStore(storeName) : db.createObjectStore(storeName, { keyPath: "id" });
        if (name === "project-astral-knowledge" && storeName === "documents") {
          if (!objectStore.indexNames.contains("importedAt")) objectStore.createIndex("importedAt", "importedAt");
          if (!objectStore.indexNames.contains("name")) objectStore.createIndex("name", "name");
        }
        if (name === "project-astral-vectors" && storeName === "embeddings") {
          if (!objectStore.indexNames.contains("model")) objectStore.createIndex("model", "model");
          if (!objectStore.indexNames.contains("documentId")) objectStore.createIndex("documentId", "documentId");
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(`Could not open ${name}.`));
    request.onblocked = () => reject(new Error(`Close other Astral tabs before accessing ${name}.`));
  });
}
async function readStore(db: IDBDatabase, storeName: string): Promise<JsonRecord[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result as JsonRecord[]);
    request.onerror = () => reject(request.error ?? new Error(`Could not read ${storeName}.`));
  });
}
async function writeStore(db: IDBDatabase, storeName: string, records: JsonRecord[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    store.clear();
    for (const record of records) store.put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error(`Could not restore ${storeName}.`));
    transaction.onabort = () => reject(transaction.error ?? new Error(`Restore of ${storeName} was cancelled.`));
  });
}
function validatePassword(password: string): void {
  if (password.length < 12) throw new Error("Use a backup password with at least 12 characters.");
}
function count(manifest: BackupManifest, database: string, store: string): number {
  return manifest.databases[database]?.[store]?.length ?? 0;
}
function summarize(manifest: BackupManifest): BackupSummary {
  return {
    createdAt: manifest.createdAt,
    documents: count(manifest, "project-astral-knowledge", "documents"),
    mapPackages: count(manifest, "project-astral-maps", "packages"),
    savedPlaces: count(manifest, "project-astral-maps", "places"),
    mapOverlays: count(manifest, "project-astral-maps", "overlays"),
    savedRoutes: count(manifest, "project-astral-maps", "routes"),
    recordedTrips: count(manifest, "project-astral-maps", "trips"),
    offlinePOIs: count(manifest, "project-astral-maps", "pois"),
    geofences: count(manifest, "project-astral-maps", "geofences"),
    safetyAlerts: count(manifest, "project-astral-maps", "safetyAlerts"),
    gazetteerPlaces: count(manifest, "project-astral-geocoder", "places"),
    vectors: count(manifest, "project-astral-vectors", "embeddings"),
    preferences: Object.keys(manifest.preferences ?? {}).length
  };
}
async function makeManifest(onProgress?: (progress: BackupProgress) => void): Promise<{ manifest: BackupManifest; zip: JSZip }> {
  const zip = new JSZip();
  const manifest: BackupManifest = {
    format: "project-astral-vault", version: 1, createdAt: new Date().toISOString(),
    appVersion: "0.6.0", databases: {}, blobs: [], preferences: {}
  };
  let total = 0;
  for (const definition of DATABASES) {
    const db = await openDatabase(definition.name, definition.version, definition.stores);
    try {
      manifest.databases[definition.name] = {};
      for (const storeName of definition.stores) {
        const records = await readStore(db, storeName);
        total += records.length;
        const safeRecords: JsonRecord[] = [];
        for (const record of records) {
          const copy: JsonRecord = { ...record };
          if ("blob" in copy && copy.blob instanceof Blob) {
            const path = `blobs/${encodeURIComponent(definition.name)}/${encodeURIComponent(storeName)}/${encodeURIComponent(String(record.id))}.bin`;
            zip.file(path, copy.blob);
            copy.blobPath = path;
            delete copy.blob;
            manifest.blobs.push(path);
          }
          safeRecords.push(copy);
        }
        manifest.databases[definition.name][storeName] = safeRecords;
      }
    } finally { db.close(); }
  }
  let completed = 0;
  for (const definition of DATABASES) {
    for (const storeName of definition.stores) {
      completed += manifest.databases[definition.name][storeName].length;
      onProgress?.({ stage: "Collecting local records", completed, total });
    }
  }
  for (const key of PREFERENCE_KEYS) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) manifest.preferences[key] = value;
    } catch { /* Local preferences are optional. */ }
  }
  zip.file("manifest.json", JSON.stringify(manifest));
  return { manifest, zip };
}
export async function createEncryptedBackup(
  password: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<{ blob: Blob; summary: BackupSummary }> {
  validatePassword(password);
  if (!crypto?.subtle) throw new Error("Secure Web Crypto is unavailable. Open Astral in a secure browser context or desktop app.");
  const { manifest, zip } = await makeManifest(onProgress);
  const plain = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  if (plain.byteLength > MAX_ARCHIVE_BYTES) throw new Error("Backup is larger than the supported 2 GB limit.");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveKey(password, salt);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, key, toArrayBuffer(plain)));
  const output = concat(MAGIC, salt, iv, encrypted);
  return { blob: new Blob([toArrayBuffer(output)], { type: "application/vnd.project-astral.vault" }), summary: summarize(manifest) };
}
async function decryptBackup(file: File, password: string): Promise<{ manifest: BackupManifest; zip: JSZip }> {
  validatePassword(password);
  if (file.size > MAX_ARCHIVE_BYTES) throw new Error("Backup exceeds the supported 2 GB limit.");
  if (!crypto?.subtle) throw new Error("Secure Web Crypto is unavailable in this environment.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const headerLength = MAGIC.length + SALT_LENGTH + IV_LENGTH;
  if (bytes.length <= headerLength + 16 || !MAGIC.every((value, index) => bytes[index] === value)) {
    throw new Error("This is not a valid Project Astral encrypted backup.");
  }
  const salt = bytes.slice(MAGIC.length, MAGIC.length + SALT_LENGTH);
  const iv = bytes.slice(MAGIC.length + SALT_LENGTH, headerLength);
  const encrypted = bytes.slice(headerLength);
  let plain: ArrayBuffer;
  try {
    const key = await deriveKey(password, salt);
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, key, toArrayBuffer(encrypted));
  } catch {
    throw new Error("Could not decrypt this backup. Check the password or file integrity.");
  }
  const zip = await JSZip.loadAsync(plain, { checkCRC32: true });
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) throw new Error("Backup manifest is missing.");
  let manifest: BackupManifest;
  try { manifest = JSON.parse(await manifestFile.async("string")) as BackupManifest; }
  catch { throw new Error("Backup manifest is damaged or invalid."); }
  if (manifest.format !== "project-astral-vault" || manifest.version !== 1 || !manifest.databases || !manifest.preferences) {
    throw new Error("Unsupported or invalid Project Astral backup format.");
  }
  if (!Array.isArray(manifest.blobs) || manifest.blobs.some(path => typeof path !== "string" || !path.startsWith("blobs/") || path.includes("..") || path.startsWith("/")) || new Set(manifest.blobs).size !== manifest.blobs.length) throw new Error("Backup blob index is invalid.");
  const referencedBlobs = new Set<string>();
  for (const definition of DATABASES) {
    const stores = manifest.databases[definition.name];
    if (!stores) continue;
    for (const storeName of definition.stores) {
      const records = stores[storeName];
      if (records !== undefined && !Array.isArray(records)) throw new Error(`Invalid records in ${storeName}.`);
      for (const record of records ?? []) {
        if (!record || typeof record !== "object" || typeof record.id !== "string") throw new Error(`Invalid record in ${storeName}.`);
        if (typeof record.blobPath === "string") { if (!manifest.blobs.includes(record.blobPath) || !zip.file(record.blobPath)) throw new Error(`A required file is missing or unindexed in ${storeName}.`); referencedBlobs.add(record.blobPath); }
      }
    }
  }
  if (referencedBlobs.size !== manifest.blobs.length) throw new Error("Backup contains unreferenced or missing blob entries.");
  // Read every payload before restore begins; JSZip CRC validation and decompression failures are caught here.
  for (const path of referencedBlobs) { const entry = zip.file(path); if (!entry) throw new Error(`Missing backup payload: ${path}`); try { await entry.async("uint8array"); } catch { throw new Error(`Backup payload is damaged: ${path}`); } }
  return { manifest, zip };
}
export async function inspectEncryptedBackup(file: File, password: string): Promise<BackupSummary> {
  const { manifest } = await decryptBackup(file, password);
  return summarize(manifest);
}
export async function restoreEncryptedBackup(
  file: File,
  password: string,
  onProgress?: (progress: BackupProgress) => void
): Promise<BackupSummary> {
  const { manifest, zip } = await decryptBackup(file, password);
  const jobs = DATABASES.flatMap((definition) => definition.stores.map((storeName) => ({
    definition, storeName, records: manifest.databases[definition.name]?.[storeName] ?? []
  })));
  const total = jobs.reduce((sum, job) => sum + job.records.length, 0);
  let completed = 0;
  for (const job of jobs) {
    const db = await openDatabase(job.definition.name, job.definition.version, job.definition.stores);
    let records: JsonRecord[] = [];
    try {
      for (const item of job.records) {
        const record: JsonRecord = { ...item };
        if (typeof record.blobPath === "string") {
          const entry = zip.file(record.blobPath);
          if (!entry) throw new Error(`Missing backup payload: ${record.blobPath}`);
          const bytes = await entry.async("uint8array");
          record.blob = new Blob([toArrayBuffer(bytes)], { type: typeof record.mimeType === "string" ? record.mimeType : "application/octet-stream" });
          delete record.blobPath;
        }
        records.push(record);
      }
      await writeStore(db, job.storeName, records);
    } finally { db.close(); }
    completed += records.length;
    onProgress?.({ stage: `Restoring ${job.storeName}`, completed, total });
  }
  for (const [key, value] of Object.entries(manifest.preferences)) {
    if ((PREFERENCE_KEYS as readonly string[]).includes(key) && typeof value === "string") {
      try { localStorage.setItem(key, value); } catch { /* Preference restore is best effort. */ }
    }
  }
  return summarize(manifest);
}
