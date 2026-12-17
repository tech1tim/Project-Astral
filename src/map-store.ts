export interface MapPackage {
  id: string;
  name: string;
  size: number;
  importedAt: number;
  blob: Blob;
  metadata: Record<string, string>;
}
export interface StoredMapOverlay { id: string; name: string; format: "GPX" | "KML"; content: string; importedAt: number; visible: boolean; featureCount: number; }
export interface SavedRoute { id: string; name: string; coordinates: [number, number][]; createdAt: number; source: "manual" | "osrm"; distanceMeters?: number; durationSeconds?: number; }
export interface TrackPoint { longitude: number; latitude: number; timestamp: number; accuracy: number | null; speed: number | null; elevationMeters?: number; }
export interface TripRecord { id: string; name: string; startedAt: number; endedAt: number; points: TrackPoint[]; distanceMeters: number; durationSeconds: number; movingSeconds: number; averageSpeedKmh: number; maxSpeedKmh: number; activityType?: "Walking" | "Cycling" | "Driving" | "Hiking"; }
export interface SavedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  note: string;
  createdAt: number;
}
const DB_NAME = "project-astral-maps";
const DB_VERSION = 5;
function openMapDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("packages")) db.createObjectStore("packages", { keyPath: "id" });
      if (!db.objectStoreNames.contains("places")) db.createObjectStore("places", { keyPath: "id" });
      if (!db.objectStoreNames.contains("overlays")) db.createObjectStore("overlays", { keyPath: "id" });
      if (!db.objectStoreNames.contains("routes")) db.createObjectStore("routes", { keyPath: "id" });
      if (!db.objectStoreNames.contains("trips")) db.createObjectStore("trips", { keyPath: "id" });
      if (!db.objectStoreNames.contains("pois")) db.createObjectStore("pois", { keyPath: "id" });
      if (!db.objectStoreNames.contains("geofences")) db.createObjectStore("geofences", { keyPath: "id" });
      if (!db.objectStoreNames.contains("safetyAlerts")) db.createObjectStore("safetyAlerts", { keyPath: "id" });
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

export async function saveMapOverlay(item: StoredMapOverlay): Promise<void> { await storeRequest("overlays", "readwrite", (store) => store.put(item)); }
export async function getMapOverlays(): Promise<StoredMapOverlay[]> { return await storeRequest("overlays", "readonly", (store) => store.getAll()) as StoredMapOverlay[]; }
export async function deleteMapOverlay(id: string): Promise<void> { await storeRequest("overlays", "readwrite", (store) => store.delete(id)); }
export async function updateMapOverlayVisibility(id: string, visible: boolean): Promise<void> { const item = await storeRequest("overlays", "readonly", (store) => store.get(id)) as StoredMapOverlay | undefined; if (item) await saveMapOverlay({ ...item, visible }); }
export async function saveRoute(route: SavedRoute): Promise<void> { await storeRequest("routes", "readwrite", (store) => store.put(route)); }
export async function getSavedRoutes(): Promise<SavedRoute[]> { return await storeRequest("routes", "readonly", (store) => store.getAll()) as SavedRoute[]; }
export async function deleteSavedRoute(id: string): Promise<void> { await storeRequest("routes", "readwrite", (store) => store.delete(id)); }

export async function saveTrip(trip: TripRecord): Promise<void> { await storeRequest("trips", "readwrite", (store) => store.put(trip)); }
export async function getSavedTrips(): Promise<TripRecord[]> { return await storeRequest("trips", "readonly", (store) => store.getAll()) as TripRecord[]; }
export async function deleteSavedTrip(id: string): Promise<void> { await storeRequest("trips", "readwrite", (store) => store.delete(id)); }

export interface OfflinePOI { id:string; name:string; category:string; latitude:number; longitude:number; description:string; source:string; importedAt:number; icon?:string; color?:string; folder?:string; }
export async function saveOfflinePOIs(items:OfflinePOI[]):Promise<void>{const db=await openMapDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction("pois","readwrite"),store=tx.objectStore("pois");for(const item of items)store.put(item);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error??new Error("Could not save offline places."));tx.onabort=()=>reject(tx.error??new Error("Offline places import was aborted."));});}finally{db.close();}}
export async function getOfflinePOIs():Promise<OfflinePOI[]>{return await storeRequest("pois","readonly",store=>store.getAll()) as OfflinePOI[];}
export async function deleteOfflinePOI(id:string):Promise<void>{await storeRequest("pois","readwrite",store=>store.delete(id));}
export async function clearOfflinePOIs():Promise<void>{await storeRequest("pois","readwrite",store=>store.clear());}

export interface StoredGeofence {id:string;name:string;latitude:number;longitude:number;radiusMeters:number;enabled:boolean;lastState:"inside"|"outside"|null;createdAt:number;}
export interface SafetyAlert {id:string;type:"geofence_enter"|"geofence_exit"|"gps_weak"|"gps_lost"|"gps_jump";title:string;message:string;timestamp:number;geofenceId?:string;read:boolean;}
export async function saveGeofence(item:StoredGeofence):Promise<void>{await storeRequest("geofences","readwrite",store=>store.put(item));}
export async function getGeofences():Promise<StoredGeofence[]>{return await storeRequest("geofences","readonly",store=>store.getAll()) as StoredGeofence[];}
export async function deleteGeofence(id:string):Promise<void>{await storeRequest("geofences","readwrite",store=>store.delete(id));}
export async function saveSafetyAlert(item:SafetyAlert):Promise<void>{await storeRequest("safetyAlerts","readwrite",store=>store.put(item));}
export async function getSafetyAlerts():Promise<SafetyAlert[]>{return await storeRequest("safetyAlerts","readonly",store=>store.getAll()) as SafetyAlert[];}
export async function markSafetyAlertRead(id:string):Promise<void>{const item=await storeRequest("safetyAlerts","readonly",store=>store.get(id)) as SafetyAlert|undefined;if(item)await saveSafetyAlert({...item,read:true});}
export async function clearSafetyAlerts():Promise<void>{await storeRequest("safetyAlerts","readwrite",store=>store.clear());}
