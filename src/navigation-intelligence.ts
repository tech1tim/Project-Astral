export interface NavigationProgress { nearestDistanceMeters:number; alongRouteMeters:number; nearestIndex:number; }
export function distanceMeters(a:readonly [number,number],b:readonly [number,number]):number {
 const rad=(v:number)=>v*Math.PI/180,dLat=rad(b[0]-a[0]),dLon=rad(b[1]-a[1]),lat1=rad(a[0]),lat2=rad(b[0]);
 const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
export function getNavigationProgress(route:readonly (readonly [number,number])[],current:readonly [number,number]):NavigationProgress {
 let nearestDistanceMeters=Infinity,nearestIndex=0,alongRouteMeters=0,cumulative=0;
 for(let i=0;i<route.length;i++){if(i>0)cumulative+=distanceMeters(route[i-1],route[i]);const d=distanceMeters(route[i],current);if(d<nearestDistanceMeters){nearestDistanceMeters=d;nearestIndex=i;alongRouteMeters=cumulative;}}
 return {nearestDistanceMeters,alongRouteMeters,nearestIndex};
}
export interface OffRouteState {consecutiveSamples:number;lastRerouteAt:number;}
export function evaluateOffRoute(distance:number,accuracy:number|null,now:number,state:OffRouteState):{offRoute:boolean;shouldReroute:boolean;state:OffRouteState}{
 const threshold=Math.max(60,Math.min(120,Number.isFinite(accuracy)?(accuracy??0)*1.5:60));
 const consecutiveSamples=distance>threshold?state.consecutiveSamples+1:0;
 const shouldReroute=consecutiveSamples>=2&&now-state.lastRerouteAt>=15000;
 return {offRoute:consecutiveSamples>=2,shouldReroute,state:{consecutiveSamples,lastRerouteAt:shouldReroute?now:state.lastRerouteAt}};
}
export function nextInstructionIndex(distances:readonly number[],progress:number,previousIndex:number,lead=35):number{
 let cumulative=0;for(let i=0;i<distances.length;i++){cumulative+=Math.max(0,distances[i]);if(cumulative>=progress+lead&&i>previousIndex)return i;}return -1;
}
