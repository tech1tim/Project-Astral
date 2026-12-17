import { pathLengthMeters } from "./map-tools";
import type { TrackPoint, TripRecord } from "./map-store";
export const ACTIVITY_TYPES = ["Walking","Cycling","Driving","Hiking"] as const;
export type ActivityType = typeof ACTIVITY_TYPES[number];
export interface TripAnalytics { elevationGainMeters:number|null; elevationLossMeters:number|null; stops:{start:number;end:number;durationSeconds:number;latitude:number;longitude:number}[]; }
export function analyseTrip(points:TrackPoint[]):TripAnalytics {
 const ordered=[...points].sort((a,b)=>a.timestamp-b.timestamp);
 const elevations=ordered.map(p=>p.elevationMeters).filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 let gain=0,loss=0;for(let i=1;i<ordered.length;i++){const a=ordered[i-1].elevationMeters,b=ordered[i].elevationMeters;if(typeof a==="number"&&typeof b==="number"&&Number.isFinite(a)&&Number.isFinite(b)){const delta=b-a;if(delta>1)gain+=delta;else if(delta< -1)loss-=delta;}}
 const stops:{start:number;end:number;durationSeconds:number;latitude:number;longitude:number}[]=[];
 let start=-1,last=-1,lat=0,lon=0;
 for(let i=0;i<ordered.length;i++){const p=ordered[i];const isStopped=p.speed!==null&&Number.isFinite(p.speed)&&p.speed<=0.8;
  if(isStopped){if(start<0){start=p.timestamp;lat=p.latitude;lon=p.longitude;}last=p.timestamp;}
  else if(start>=0){if(last-start>=120000)stops.push({start,end:last,durationSeconds:(last-start)/1000,latitude:lat,longitude:lon});start=-1;}
 }
 if(start>=0&&last-start>=120000)stops.push({start,end:last,durationSeconds:(last-start)/1000,latitude:lat,longitude:lon});
 return {elevationGainMeters:elevations.length>=2?gain:null,elevationLossMeters:elevations.length>=2?loss:null,stops};
}
export function tripToCsv(trip:TripRecord):string {
 const quote=(v:string|number|null)=>'"'+String(v).replace(/"/g,'""')+'"';
 const header=["trip_name","timestamp","latitude","longitude","elevation_m","accuracy_m","speed_mps"];
 const rows=trip.points.slice().sort((a,b)=>a.timestamp-b.timestamp).map(p=>[trip.name,new Date(p.timestamp).toISOString(),p.latitude,p.longitude,p.elevationMeters??"",p.accuracy??"",p.speed??""].map(quote).join(","));
 return [header.map(quote).join(","),...rows].join("\n");
}
export function tripToJson(trip:TripRecord):string{return JSON.stringify(trip,null,2);}
export function parseGpxTrip(content:string,id:string,activityType:ActivityType):TripRecord {
 if(content.length>25*1024*1024)throw new Error("GPX files larger than 25 MB are not supported.");
 if(!content.trim())throw new Error("The GPX file is empty.");
 const doc=new DOMParser().parseFromString(content,"application/xml");
 if(doc.querySelector("parsererror")||doc.documentElement.localName.toLowerCase()!=="gpx")throw new Error("This is not a valid GPX file.");
 const elements=doc.getElementsByTagNameNS("*","trkpt");
 if(elements.length>250000)throw new Error("This GPX contains more than 250,000 track points. Split it into smaller trips to import safely.");
 const points:TrackPoint[]=[];
 for(let index=0;index<elements.length;index++){const el=elements[index];
  const latAttribute=el.getAttribute("lat"),lonAttribute=el.getAttribute("lon");if(latAttribute===null||lonAttribute===null)throw new Error("GPX track point is missing coordinates.");const latitude=Number(latAttribute),longitude=Number(lonAttribute);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error("GPX contains invalid coordinates.");
  const time=el.getElementsByTagNameNS("*","time")[0]?.textContent??"";
  const timestamp=Date.parse(time);if(!Number.isFinite(timestamp))throw new Error("Every imported track point must contain a valid timestamp.");
  const elevationText=el.getElementsByTagNameNS("*","ele")[0]?.textContent??"";
  const elevationMeters=elevationText.trim()?Number(elevationText):undefined;
  if(elevationMeters!==undefined&&!Number.isFinite(elevationMeters))throw new Error("GPX contains an invalid elevation value.");
  const previous=points[points.length-1];if(previous&&previous.latitude===latitude&&previous.longitude===longitude&&previous.timestamp===timestamp)continue;
  points.push({latitude,longitude,timestamp,accuracy:null,speed:null,...(elevationMeters===undefined?{}:{elevationMeters})});
 }
 if(points.length<2)throw new Error("GPX must contain at least two timestamped track points.");
 points.sort((a,b)=>a.timestamp-b.timestamp);
 for(let i=1;i<points.length;i++){const seconds=(points[i].timestamp-points[i-1].timestamp)/1000;if(seconds>0)points[i].speed=pathLengthMeters([[points[i-1].longitude,points[i-1].latitude],[points[i].longitude,points[i].latitude]])/seconds;}
 const name=doc.getElementsByTagNameNS("*","name")[0]?.textContent?.trim()||"Imported GPX trip";
 const distanceMeters=pathLengthMeters(points.map(p=>[p.longitude,p.latitude] as [number,number]));
 const durationSeconds=Math.max(0,(points[points.length-1].timestamp-points[0].timestamp)/1000);
 const movingSeconds=points.slice(1).reduce((sum,p,i)=>sum+((p.speed??0)>=0.8?(p.timestamp-points[i].timestamp)/1000:0),0);
 const speeds=points.map(p=>p.speed).filter((v):v is number=>v!==null&&Number.isFinite(v));
 return {id,name,startedAt:points[0].timestamp,endedAt:points[points.length-1].timestamp,points,distanceMeters,durationSeconds,movingSeconds,averageSpeedKmh:durationSeconds?distanceMeters/durationSeconds*3.6:0,maxSpeedKmh:speeds.length?Math.max(...speeds)*3.6:0,activityType};
}
