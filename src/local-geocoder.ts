export type GeoPlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  category: string;
  details: string;
};

const DB_NAME = "project-astral-geocoder";
const DB_VERSION = 1;
const STORE_NAME = "places";
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MAX_RECORDS = 100_000;
let databasePromise: Promise<IDBDatabase> | null = null;
let placeCache: GeoPlace[] | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this environment."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local gazetteer database."));
    request.onblocked = () => reject(new Error("The local gazetteer database is blocked by another open tab. Close other Astral tabs and retry."));
  });
  return databasePromise;
}

function textValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  return "";
}

function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}

function makePlace(nameValue: unknown, latitudeValue: unknown, longitudeValue: unknown, categoryValue: unknown, detailsValue: unknown, idValue?: unknown): GeoPlace | null {
  const name = textValue(nameValue);
  const latitudeText = textValue(latitudeValue);
  const longitudeText = textValue(longitudeValue);
  if (!name || !latitudeText || !longitudeText) return null;
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  const id = textValue(idValue) || `${name.toLocaleLowerCase()}:${latitude.toFixed(5)}:${longitude.toFixed(5)}`;
  return {
    id: id.slice(0, 200),
    name: name.slice(0, 180),
    latitude,
    longitude,
    category: textValue(categoryValue).slice(0, 80),
    details: textValue(detailsValue).slice(0, 500)
  };
}

function parseGeoJson(value: unknown): GeoPlace[] {
  const root = value as { type?: unknown; features?: unknown };
  const features = root?.type === "FeatureCollection" && Array.isArray(root.features)
    ? root.features
    : root?.type === "Feature" ? [root] : Array.isArray(value) ? value : [];
  const output: GeoPlace[] = [];
  for (const raw of features) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const properties = item.properties && typeof item.properties === "object"
      ? item.properties as Record<string, unknown>
      : item;
    const geometry = item.geometry && typeof item.geometry === "object"
      ? item.geometry as Record<string, unknown>
      : null;
    const coordinates = geometry?.type === "Point" && Array.isArray(geometry.coordinates)
      ? geometry.coordinates
      : null;
    const latitude = coordinates ? coordinates[1] : properties.latitude ?? properties.lat;
    const longitude = coordinates ? coordinates[0] : properties.longitude ?? properties.lon ?? properties.lng;
    const name = properties.name ?? properties["name:en"] ?? properties.display_name ?? properties.title;
    const category = properties.category ?? properties.amenity ?? properties.place ?? properties.type;
    const details = properties.address ?? properties.description ?? properties.city ?? properties.country ?? "";
    const place = makePlace(name, latitude, longitude, category, details, properties.id ?? item.id);
    if (place) output.push(place);
    if (output.length >= MAX_RECORDS) break;
  }
  return output;
}

function parseCsv(content: string): GeoPlace[] {
  const rows: string[][] = [];
  const input = content.replace(/^\uFEFF/, "");
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length)) rows.push(row);
      row = [];
      field = "";
      if (rows.length > MAX_RECORDS + 1) break;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
  row.push(field.trim());
  if (row.some((cell) => cell.length) && rows.length <= MAX_RECORDS + 1) rows.push(row);
  if (rows.length < 2) throw new Error("The CSV file must contain a header row and at least one data row.");

  const headers = rows[0].map((header) => header.toLocaleLowerCase().replace(/[\s-]+/g, "_"));
  const find = (...names: string[]) => headers.findIndex((header) => names.includes(header));
  const nameIndex = find("name", "display_name", "title", "label");
  const latIndex = find("latitude", "lat");
  const lonIndex = find("longitude", "lon", "lng", "long");
  const categoryIndex = find("category", "type", "amenity", "place");
  const detailsIndex = find("details", "description", "address", "city");
  const idIndex = find("id", "osm_id", "identifier");
  if (nameIndex < 0 || latIndex < 0 || lonIndex < 0) {
    throw new Error("CSV needs name, latitude and longitude columns (lat/lon are also accepted).");
  }

  const output: GeoPlace[] = [];
  for (const cells of rows.slice(1, MAX_RECORDS + 1)) {
    const place = makePlace(
      cells[nameIndex],
      cells[latIndex],
      cells[lonIndex],
      categoryIndex < 0 ? "" : cells[categoryIndex],
      detailsIndex < 0 ? "" : cells[detailsIndex],
      idIndex < 0 ? undefined : cells[idIndex]
    );
    if (place) output.push(place);
  }
  return output;
}

export async function importGeoDataset(file: File): Promise<number> {
  if (file.size > MAX_FILE_SIZE) throw new Error("Gazetteer files are limited to 50 MB.");
  const extension = file.name.toLocaleLowerCase().split(".").pop();
  if (extension !== "csv" && extension !== "json" && extension !== "geojson") {
    throw new Error("Choose a CSV, JSON or GeoJSON file.");
  }

  const content = await file.text();
  let places: GeoPlace[];
  if (extension === "csv") {
    places = parseCsv(content);
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error("The JSON/GeoJSON file is not valid JSON.");
    }
    places = parseGeoJson(parsed);
  }

  if (!places.length) throw new Error("No valid named point records were found. GeoJSON must contain Point features, or use CSV name/latitude/longitude columns.");
  if (places.length > MAX_RECORDS) throw new Error(`A gazetteer may contain at most ${MAX_RECORDS.toLocaleString()} records.`);

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    store.clear();
    for (const place of places) store.put(place);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the gazetteer locally."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Gazetteer import was cancelled."));
  });
  placeCache = places;
  return places.length;
}

/**
 * Ensure the in-memory gazetteer cache is populated from IndexedDB, then
 * return the cached places. Subsequent calls return the cache without I/O.
 *
 * Exposed (enhancement #11) so sibling modules such as the reverse geocoder
 * can reuse the cache without duplicating the loader.
 */
export async function loadPlaces(): Promise<GeoPlace[]> {
  if (placeCache) return placeCache;
  const db = await openDatabase();
  placeCache = await new Promise<GeoPlace[]>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as GeoPlace[]);
    request.onerror = () => reject(request.error ?? new Error("Could not read the local gazetteer."));
  });
  return placeCache;
}

/**
 * Synchronous accessor for the in-memory gazetteer cache. Returns an empty
 * array if the cache has not been populated yet. Call {@link loadPlaces}
 * first to ensure the cache is populated, or call any of the async search
 * functions (which populate the cache as a side effect).
 *
 * Exposed (enhancement #11) for reverse-geocoder lookups during live GPS,
 * where the cache is expected to already be warm.
 */
export function getCachedPlaces(): readonly GeoPlace[] {
  return placeCache ?? [];
}

export async function getGeoPlaceCount(): Promise<number> {
  return (await loadPlaces()).length;
}

export async function searchLocalPlaces(query: string, limit = 20): Promise<GeoPlace[]> {
  const normalizedQuery = normalizeSearchText(query);
  const terms = normalizedQuery.split(/[^\p{L}\p{N}]+/u).filter((term) => term.length > 1);
  if (!terms.length) return [];

  const places = await loadPlaces();
  return places.map((place) => {
    const name = normalizeSearchText(place.name);
    const category = normalizeSearchText(place.category);
    const details = normalizeSearchText(place.details);
    let score = 0;

    for (const term of terms) {
      if (name === term) score += 24;
      else if (name.startsWith(term)) score += 12;
      else if (name.includes(term)) score += 8;
      else if (category.includes(term)) score += 4;
      else if (details.includes(term)) score += 3;
      else return { place, score: 0 };
    }

    if (name === normalizedQuery) score += 30;
    else if (name.startsWith(normalizedQuery)) score += 12;
    return { place, score };
  }).filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name))
    .slice(0, Math.max(1, Math.min(limit, 50)))
    .map((item) => item.place);
}
