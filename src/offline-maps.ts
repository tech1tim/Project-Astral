import L from "leaflet";
import initSqlJs, { type Database } from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import "leaflet/dist/leaflet.css";
import type { MapPackage } from "./map-store";

export interface OfflineMapHandle {
  map: L.Map;
  setPackage(item: MapPackage | null): Promise<void>;
  destroy(): void;
}
export type RouteProfile = "driving" | "cycling" | "walking";
export interface RouteStep { instruction: string; distance: number; duration: number; name: string; }
export interface RouteResult {
  distance: number;
  duration: number;
  coordinates: L.LatLngExpression[];
  steps: RouteStep[];
}
let sqlPromise: ReturnType<typeof initSqlJs> | null = null;
function loadSql(): ReturnType<typeof initSqlJs> {
  if (!sqlPromise) sqlPromise = initSqlJs({ locateFile: () => sqlWasmUrl });
  return sqlPromise;
}
function readMetadata(db: Database): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const statement = db.prepare("SELECT name, value FROM metadata");
    while (statement.step()) {
      const row = statement.getAsObject() as { name: string; value: string };
      result[String(row.name)] = String(row.value);
    }
    statement.free();
  } catch { /* Metadata is optional in some MBTiles exports. */ }
  return result;
}
export interface MapCoverage { west:number;south:number;east:number;north:number; }
export async function inspectMbtiles(file: File): Promise<{ metadata: Record<string, string>; format: string; tileCount: number; minZoom:number; maxZoom:number; bounds:MapCoverage|null }> {
  if (!file.name.toLowerCase().endsWith(".mbtiles")) throw new Error("Choose an .mbtiles file.");
  if (file.size > 512 * 1024 * 1024) throw new Error("MBTiles packages larger than 512 MB are not supported by this browser importer.");
  const SQL = await loadSql();
  const db = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    const metadata = readMetadata(db);
    const format = (metadata.format || "png").toLowerCase();
    if (!["png", "jpg", "jpeg", "webp"].includes(format)) {
      throw new Error(`This package uses "${format}" tiles. Astral currently supports raster PNG, JPG and WebP MBTiles; vector PBF/PMTiles need a vector style renderer.`);
    }
    const integrity=db.exec("PRAGMA quick_check");if(integrity[0]?.values?.[0]?.[0]!=="ok")throw new Error("MBTiles SQLite integrity check failed; the database may be damaged.");
    const result = db.exec("SELECT COUNT(*) AS count, MIN(zoom_level) AS minZoom, MAX(zoom_level) AS maxZoom FROM tiles");
    const row=result[0]?.values[0];if(!row||!Number(row[0]))throw new Error("This MBTiles file contains no raster tiles in a standard tiles table.");
    const tileCount=Number(row[0]),minZoom=Number(row[1]),maxZoom=Number(row[2]);
    if(!Number.isSafeInteger(tileCount)||tileCount<1||!Number.isInteger(minZoom)||!Number.isInteger(maxZoom)||minZoom<0||maxZoom>30||minZoom>maxZoom)throw new Error("MBTiles tile coverage metadata is invalid.");
    let bounds:MapCoverage|null=null;const values=metadata.bounds?.split(",").map(Number);
    if(values?.length===4&&values.every(Number.isFinite)&&values[0]>=-180&&values[2]<=180&&values[1]>=-90&&values[3]<=90&&values[0]<values[2]&&values[1]<values[3])bounds={west:values[0],south:values[1],east:values[2],north:values[3]};
    const samples=db.exec("SELECT tile_data FROM tiles ORDER BY zoom_level, tile_column, tile_row LIMIT 32");for(const sample of samples[0]?.values??[]){const tile=sample[0];if(!(tile instanceof Uint8Array)||tile.length<8)throw new Error("MBTiles contains an empty or invalid tile payload.");const signature=Array.from(tile.slice(0,8));const validPng=signature.join(",")==="137,80,78,71,13,10,26,10",validJpeg=signature[0]===255&&signature[1]===216&&signature[2]===255,validWebp=signature.slice(0,4).join(",")==="82,73,70,70"&&String.fromCharCode(...tile.slice(8,12))==="WEBP";if(format==="png"&&!validPng||["jpg","jpeg"].includes(format)&&!validJpeg||format==="webp"&&!validWebp)throw new Error("MBTiles tile payload does not match its declared "+format+" format.");}
    return {metadata,format,tileCount,minZoom,maxZoom,bounds};
  } finally { db.close(); }
}
function makeMbtilesLayer(db: Database, format: string): L.GridLayer {
  const mime = format === "jpg" || format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
  const layer = L.GridLayer.extend({
    options: { tileSize: 256, maxZoom: 22, minZoom: 0, keepBuffer: 2 },
    createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
      const canvas = document.createElement("canvas");
      const size = this.getTileSize();
      canvas.width = size.x; canvas.height = size.y;
      const context = canvas.getContext("2d");
      if (!context) { done(new Error("Canvas rendering is unavailable."), canvas); return canvas; }
      try {
        const statement = db.prepare("SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?");
        statement.bind([coords.z, coords.x, Math.pow(2, coords.z) - 1 - coords.y]);
        let bytes: Uint8Array | null = null;
        if (statement.step()) {
          const row = statement.getAsObject() as { tile_data?: Uint8Array };
          if (row.tile_data) bytes = new Uint8Array(row.tile_data);
        }
        statement.free();
        if (!bytes) { done(undefined, canvas); return canvas; }
        const tileBuffer = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(tileBuffer).set(bytes);
        const blob = new Blob([tileBuffer], { type: mime });
        void createImageBitmap(blob).then((bitmap) => {
          context.drawImage(bitmap, 0, 0, size.x, size.y);
          bitmap.close();
          done(undefined, canvas);
        }).catch((error: unknown) => done(error instanceof Error ? error : new Error("Could not decode map tile."), canvas));
      } catch (error) { done(error instanceof Error ? error : new Error("Could not read MBTiles tile."), canvas); }
      return canvas;
    }
  });
  return new layer();
}
export async function createOfflineMap(container: HTMLElement, initialCenter: [number, number] = [25.2048, 55.2708]): Promise<OfflineMapHandle> {
  const map = L.map(container, { center: initialCenter, zoom: 11, zoomControl: true, preferCanvas: true });
  const onlineLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  });
  onlineLayer.addTo(map);
  let activeDb: Database | null = null;
  let offlineLayer: L.GridLayer | null = null;
  return {
    map,
    async setPackage(item) {
      if (offlineLayer) map.removeLayer(offlineLayer);
      if (activeDb) activeDb.close();
      offlineLayer = null; activeDb = null;
      if (!item) { onlineLayer.addTo(map); return; }
      const SQL = await loadSql();
      const db = new SQL.Database(new Uint8Array(await item.blob.arrayBuffer()));
      const metadata = readMetadata(db);
      const format = (metadata.format || "png").toLowerCase();
      if (!["png", "jpg", "jpeg", "webp"].includes(format)) { db.close(); throw new Error("Selected MBTiles package is not a supported raster format."); }
      activeDb = db;
      offlineLayer = makeMbtilesLayer(db, format);
      onlineLayer.remove();
      offlineLayer.addTo(map);
      const bounds = metadata.bounds?.split(",").map(Number);
      if (bounds?.length === 4 && bounds.every(Number.isFinite)) {
        map.fitBounds([[bounds[1], bounds[0]], [bounds[3], bounds[2]]]);
      } else if (metadata.center) {
        const center = metadata.center.split(",").map(Number);
        if (center.length >= 2 && center.every(Number.isFinite)) map.setView([center[1], center[0]], Number(center[2]) || 11);
      }
    },
    destroy() { map.remove(); if (activeDb) activeDb.close(); }
  };
}
export function validateLocalService(value: string): string {
  const url = new URL(value.trim());
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("For privacy, offline routing connects only to a service on this device.");
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Use a local HTTP or HTTPS address.");
  url.username = ""; url.password = ""; url.hash = "";
  return url.toString().replace(/\/$/, "");
}
export type RoutePreference = "fastest" | "shortest" | "balanced";
export async function requestLocalMultiStopRoutes(baseUrl:string,coordinates:[number,number][],profile:RouteProfile="driving",preference:RoutePreference="fastest"):Promise<RouteResult[]>{
 if(coordinates.length<2||coordinates.length>10)throw new Error("A route needs 2 to 10 valid points, including start, stops and destination.");
 for(const [latitude,longitude] of coordinates)if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error("A route point contains invalid latitude or longitude.");
 const base=validateLocalService(baseUrl),coordinatePath=coordinates.map(([latitude,longitude])=>longitude+","+latitude).join(";");
 const url=base+"/route/v1/"+profile+"/"+coordinatePath+"?alternatives="+(coordinates.length===2?"true":"false")+"&overview=full&geometries=geojson&steps=true";
 let response:Response;try{response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store"});}catch{throw new Error("Cannot reach the local routing engine. Start a local OSRM-compatible server with offline road data and the selected profile.");}
 if(!response.ok)throw new Error("Local routing service returned HTTP "+response.status+".");
 const data=await response.json() as {code?:string;message?:string;routes?:Array<{distance:number;duration:number;geometry:{coordinates:[number,number][]};legs?:Array<{steps?:Array<{distance:number;duration:number;name?:string;maneuver?:{type?:string;modifier?:string}}>}>}>};
 if(data.code!=="Ok"||!data.routes?.length)throw new Error(data.message||"No "+profile+" route was found. Check that your local routing engine supports all selected waypoints.");
 const parsed=data.routes.map(route=>{const steps=(route.legs||[]).flatMap(leg=>leg.steps||[]).map(step=>{const type=(step.maneuver?.type||"continue").replace(/_/g," "),modifier=step.maneuver?.modifier?" "+step.maneuver.modifier.replace(/_/g," "):"",name=step.name?.trim();return {instruction:(type==="turn"?"Turn":type.charAt(0).toUpperCase()+type.slice(1))+modifier+(name?" onto "+name:""),distance:step.distance,duration:step.duration,name:name||""};});return {distance:route.distance,duration:route.duration,coordinates:route.geometry.coordinates.map(([longitude,latitude])=>[latitude,longitude] as [number,number]),steps};});
 const score=(route:RouteResult)=>preference==="shortest"?route.distance:preference==="balanced"?route.distance*0.5+route.duration*12:route.duration;return parsed.sort((a,b)=>score(a)-score(b));
}
export async function requestLocalRoutes(baseUrl:string,start:[number,number],end:[number,number],profile:RouteProfile="driving",preference:RoutePreference="fastest"):Promise<RouteResult[]>{
 const base=validateLocalService(baseUrl),url=base+"/route/v1/"+profile+"/"+start[1]+","+start[0]+";"+end[1]+","+end[0]+"?alternatives=true&overview=full&geometries=geojson&steps=true";
 let response:Response;try{response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store"});}catch{throw new Error("Cannot reach the local routing engine. Start a local OSRM-compatible server with offline road data and the selected profile.");}
 if(!response.ok)throw new Error("Local routing service returned HTTP "+response.status+".");
 const data=await response.json() as {code?:string;message?:string;routes?:Array<{distance:number;duration:number;geometry:{coordinates:[number,number][]};legs?:Array<{steps?:Array<{distance:number;duration:number;name?:string;maneuver?:{type?:string;modifier?:string}}>}>}>};
 if(data.code!=="Ok"||!data.routes?.length)throw new Error(data.message||"No "+profile+" route was found. Check that your local routing engine has this profile enabled.");
 const parsed=data.routes.map(route=>{const steps=(route.legs||[]).flatMap(leg=>leg.steps||[]).map(step=>{const type=(step.maneuver?.type||"continue").replace(/_/g," "),modifier=step.maneuver?.modifier?" "+step.maneuver.modifier.replace(/_/g," "):"",name=step.name?.trim();return {instruction:(type==="turn"?"Turn":type.charAt(0).toUpperCase()+type.slice(1))+modifier+(name?" onto "+name:""),distance:step.distance,duration:step.duration,name:name||""};});return {distance:route.distance,duration:route.duration,coordinates:route.geometry.coordinates.map(([longitude,latitude])=>[latitude,longitude] as [number,number]),steps};});
 const score=(route:RouteResult)=>preference==="shortest"?route.distance:preference==="balanced"?route.distance*0.5+route.duration*12:route.duration;return parsed.sort((a,b)=>score(a)-score(b));
}
export async function requestLocalRoute(baseUrl:string,start:[number,number],end:[number,number],profile:RouteProfile="driving"):Promise<RouteResult>{return (await requestLocalRoutes(baseUrl,start,end,profile,"fastest"))[0];}
