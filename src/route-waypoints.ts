export type RouteWaypoint = [latitude:number,longitude:number];
export function parseRouteWaypoints(value:string,maxStops=8):RouteWaypoint[]{
 if(!Number.isInteger(maxStops)||maxStops<0||maxStops>8)throw new Error("The waypoint limit must be between 0 and 8.");
 const lines=value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 if(lines.length>maxStops)throw new Error("Add no more than "+maxStops+" intermediate stops.");
 return lines.map((line,index)=>{const pair=line.split(/[;,\s]+/).filter(Boolean).map(Number);if(pair.length!==2||!pair.every(Number.isFinite)||Math.abs(pair[0])>90||Math.abs(pair[1])>180)throw new Error("Invalid intermediate stop on line "+(index+1)+". Use latitude,longitude.");return [pair[0],pair[1]];});
}
