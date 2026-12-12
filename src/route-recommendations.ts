import type { TripRecord } from "./map-store";
export interface RouteOrigin {latitude:number;longitude:number;}
export interface RouteRecommendation {trip:TripRecord;startDistanceMeters:number;score:number;}
const EARTH_RADIUS=6371008.8;
export function geographicDistance(a:RouteOrigin,b:RouteOrigin):number{const rad=Math.PI/180,dLat=(b.latitude-a.latitude)*rad,dLon=(b.longitude-a.longitude)*rad,lat1=a.latitude*rad,lat2=b.latitude*rad;const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;return EARTH_RADIUS*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
export function recommendRoutes(trips:TripRecord[],origin:RouteOrigin,activityType?:TripRecord["activityType"],limit=3):RouteRecommendation[]{
 if(!Number.isFinite(origin.latitude)||Math.abs(origin.latitude)>90||!Number.isFinite(origin.longitude)||Math.abs(origin.longitude)>180)throw new Error("Current map position is invalid.");
 const safeLimit=Math.max(1,Math.min(10,Math.floor(limit)||3));
 return trips.filter(t=>t.points.length>=2&&Number.isFinite(t.points[0].latitude)&&Number.isFinite(t.points[0].longitude)&&Number.isFinite(t.points[t.points.length-1].latitude)&&Number.isFinite(t.points[t.points.length-1].longitude))
 .map(trip=>{const ordered=[...trip.points].sort((a,b)=>a.timestamp-b.timestamp),start=ordered[0],distance=geographicDistance(origin,{latitude:start.latitude,longitude:start.longitude});const mismatch=activityType&&trip.activityType&&trip.activityType!==activityType?5000:0;return {trip,startDistanceMeters:distance,score:distance+mismatch};})
 .sort((a,b)=>a.score-b.score||b.trip.startedAt-a.trip.startedAt).slice(0,safeLimit);
}
