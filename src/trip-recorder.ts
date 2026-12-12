import { pathLengthMeters } from "./map-tools";
import type { TrackPoint, TripRecord } from "./map-store";
export interface TripStatistics { distanceMeters:number; durationSeconds:number; movingSeconds:number; averageSpeedKmh:number; maxSpeedKmh:number; }
export function calculateTripStatistics(points:TrackPoint[]):TripStatistics {
 if(points.length<2)return {distanceMeters:0,durationSeconds:0,movingSeconds:0,averageSpeedKmh:0,maxSpeedKmh:0};
 const ordered=[...points].sort((a,b)=>a.timestamp-b.timestamp);
 const distanceMeters=pathLengthMeters(ordered.map(p=>[p.longitude,p.latitude] as [number,number]));
 const durationSeconds=Math.max(0,(ordered[ordered.length-1].timestamp-ordered[0].timestamp)/1000);
 let movingSeconds=0;
 for(let i=1;i<ordered.length;i++){const a=ordered[i-1],b=ordered[i],seconds=Math.max(0,(b.timestamp-a.timestamp)/1000);const speed=b.speed??(seconds>0?pathLengthMeters([[a.longitude,a.latitude],[b.longitude,b.latitude]])/seconds:0);if(speed>=0.8)movingSeconds+=seconds;}
 const measured=ordered.map(p=>p.speed).filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>=0);
 return {distanceMeters,durationSeconds,movingSeconds,averageSpeedKmh:durationSeconds>0?distanceMeters/durationSeconds*3.6:0,maxSpeedKmh:measured.length?Math.max(...measured)*3.6:0};
}
export function createTripRecord(id:string,name:string,startedAt:number,points:TrackPoint[]):TripRecord {
 if(points.length<2)throw new Error("Record at least two GPS points before saving a trip.");
 const sorted=[...points].sort((a,b)=>a.timestamp-b.timestamp);
 return {id,name,startedAt,endedAt:Math.max(startedAt,...sorted.map(p=>p.timestamp)),points:sorted,...calculateTripStatistics(sorted)};
}
function escapeXml(v:string):string{return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");}
export function tripToGpx(trip:TripRecord):string {
 const points=[...trip.points].sort((a,b)=>a.timestamp-b.timestamp).map(p=>'<trkpt lat="'+p.latitude.toFixed(7)+'" lon="'+p.longitude.toFixed(7)+'">'+(typeof p.elevationMeters==="number"?"<ele>"+p.elevationMeters.toFixed(2)+"</ele>":"")+'<time>'+new Date(p.timestamp).toISOString()+'</time></trkpt>').join("");
 return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Project Astral" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+escapeXml(trip.name)+'</name><trkseg>'+points+'</trkseg></trk></gpx>';
}
