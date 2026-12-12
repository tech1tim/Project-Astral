import {describe,it,expect} from "vitest";
import {classifyGpsAccuracy,detectGpsJump,evaluateGeofence,haversineDistance,validateGeofence,type GeofenceDefinition,type GeoFix} from "../src/geofencing";
const zone:GeofenceDefinition={id:"home",name:"Home",latitude:25,longitude:55,radiusMeters:100,enabled:true,lastState:"outside",createdAt:1};
const fix=(latitude:number,longitude:number,accuracy=5,timestamp=1000):GeoFix=>({latitude,longitude,accuracy,timestamp});
describe("geofencing and GPS safety",()=>{
 it("measures geographic distance",()=>expect(haversineDistance({latitude:0,longitude:0},{latitude:0,longitude:1})).toBeGreaterThan(111000));
 it("detects enter and exit with hysteresis",()=>{const entered=evaluateGeofence(zone,fix(25,55));expect(entered.transition).toBe("enter");const inside={...zone,lastState:"inside" as const};expect(evaluateGeofence(inside,fix(25,55.0005)).transition).toBeNull();expect(evaluateGeofence(inside,fix(25,55.002)).transition).toBe("exit");});
 it("ignores weak GPS fixes and disabled zones",()=>{expect(evaluateGeofence(zone,fix(25,55,150)).ignoredReason).toBe("poor_accuracy");expect(evaluateGeofence({...zone,enabled:false},fix(25,55)).transition).toBeNull();});
 it("validates radius and coordinates",()=>{expect(()=>validateGeofence({...zone,radiusMeters:5})).toThrow();expect(()=>validateGeofence({...zone,latitude:95})).toThrow();});
 it("classifies accuracy and filters impossible jumps",()=>{expect(classifyGpsAccuracy(8)).toBe("good");expect(classifyGpsAccuracy(35)).toBe("fair");expect(classifyGpsAccuracy(80)).toBe("poor");expect(classifyGpsAccuracy(150)).toBe("unusable");expect(detectGpsJump(fix(25,55,5,1000),fix(26,56,5,2000))).toBe(true);expect(detectGpsJump(fix(25,55,5,1000),fix(25,55.00001,5,2000))).toBe(false);});
});
