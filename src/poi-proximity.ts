export interface ProximityPlace {id:string;name:string;latitude:number;longitude:number;}
export interface ProximityMatch extends ProximityPlace {distanceMeters:number;}
const EARTH_RADIUS_METERS=6371008.8;
export function findNearbyPlaces(latitude:number,longitude:number,places:readonly ProximityPlace[],radiusMeters=200):ProximityMatch[]{
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||!Number.isFinite(radiusMeters)||radiusMeters<1||radiusMeters>5000)return [];
 const rad=Math.PI/180,lat1=latitude*rad;
 return places.flatMap(place=>{if(!Number.isFinite(place.latitude)||!Number.isFinite(place.longitude)||Math.abs(place.latitude)>90||Math.abs(place.longitude)>180)return [];const lat2=place.latitude*rad,dLat=(place.latitude-latitude)*rad,dLon=(place.longitude-longitude)*rad,a=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2,distance=2*EARTH_RADIUS_METERS*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));return distance<=radiusMeters?[{...place,distanceMeters:distance}]:[];}).sort((a,b)=>a.distanceMeters-b.distanceMeters);
}