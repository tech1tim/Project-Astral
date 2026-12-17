export const MAP_SETTINGS_KEYS = [
 "astral-layer-overlays","astral-layer-pois","astral-layer-geofences","astral-layer-heatmap","astral-layer-route",
 "astral-reduced-map-updates","astral-voice-guidance-v1","astral-routing-url","astral-active-route-v1"
] as const;
export type MapSettings = Record<string,string>;
export function createMapSettingsBackup(entries:readonly (readonly [string,string|null])[]):MapSettings{
 const allowed=new Set<string>(MAP_SETTINGS_KEYS),result:MapSettings={};
 for(const [key,value] of entries){if(!allowed.has(key)||value===null)continue;if(value.length>100000)throw new Error("A map setting is too large to export.");result[key]=value;}
 return result;
}
export function parseMapSettingsBackup(input:string):MapSettings{
 if(input.length>256*1024)throw new Error("Settings file is larger than 256 KB.");
 let parsed:unknown;try{parsed=JSON.parse(input);}catch{throw new Error("Settings file is not valid JSON.");}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Settings backup must be a JSON object.");
 const backup=parsed as {version?:unknown;settings?:unknown};if(backup.version!==1||!backup.settings||typeof backup.settings!=="object"||Array.isArray(backup.settings))throw new Error("Unsupported or invalid map settings backup.");
 const allowed=new Set<string>(MAP_SETTINGS_KEYS),result:MapSettings={};
 for(const [key,value] of Object.entries(backup.settings as Record<string,unknown>)){if(!allowed.has(key))continue;if(typeof value!=="string"||value.length>100000)throw new Error("Invalid value for setting: "+key);result[key]=value;}
 return result;
}
