export interface GpsFilterState { latitude:number; longitude:number; timestamp:number; }
export interface GpsFilterResult { fix:{latitude:number;longitude:number;accuracy:number|null;timestamp:number;speed:number|null}; state:GpsFilterState; }
const EARTH=6371000;
function distance(a:readonly [number,number],b:readonly [number,number]):number{const r=Math.PI/180,lat1=a[0]*r,lat2=b[0]*r,dlat=(b[0]-a[0])*r,dlon=(b[1]-a[1])*r,h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;return EARTH*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
export function smoothGpsFix(input:{latitude:number;longitude:number;accuracy:number|null;timestamp:number;speed?:number|null},previous:GpsFilterState|null):GpsFilterResult|null{
 const {latitude,longitude,accuracy,timestamp,speed}=input;
 if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||!Number.isFinite(timestamp))return null;
 if(accuracy===null||!Number.isFinite(accuracy)||accuracy>100)return null;
 if(previous){const elapsed=(timestamp-previous.timestamp)/1000;if(elapsed<=0)return null;const moved=distance([previous.latitude,previous.longitude],[latitude,longitude]);const allowed=Math.max(accuracy*2,Math.max(0,speed??0)*elapsed*2+accuracy);if(moved>Math.max(allowed,elapsed*80))return null;}
 const weight=previous?Math.max(.15,Math.min(.8,30/(30+accuracy))):1;
 const next=previous?{latitude:previous.latitude+(latitude-previous.latitude)*weight,longitude:previous.longitude+(longitude-previous.longitude)*weight}:{latitude,longitude};
 return {fix:{...next,accuracy,timestamp,speed:speed!==undefined&&Number.isFinite(speed)?speed:null},state:{...next,timestamp}};
}
