import {describe,it,expect} from "vitest";
import {geographicDistance,recommendRoutes} from "../src/route-recommendations";
import type {TripRecord} from "../src/map-store";
const trip=(id:string,lat:number,activityType:TripRecord["activityType"]="Walking",startedAt=1000):TripRecord=>({id,name:id,startedAt,endedAt:2000,points:[{latitude:lat,longitude:0,timestamp:1000,accuracy:5,speed:1},{latitude:lat+.001,longitude:0,timestamp:2000,accuracy:5,speed:1}],distanceMeters:120,durationSeconds:1000,movingSeconds:900,averageSpeedKmh:4,maxSpeedKmh:6,activityType});
describe("route recommendations",()=>{
 it("calculates geographic distances in metres",()=>expect(geographicDistance({latitude:0,longitude:0},{latitude:0,longitude:1})).toBeGreaterThan(111000));
 it("ranks previously recorded routes by nearby starting point",()=>{const result=recommendRoutes([trip("far",1),trip("near",.01),trip("mid",.2)],{latitude:0,longitude:0});expect(result.map(x=>x.trip.id)).toEqual(["near","mid","far"]);});
 it("prefers matching activity when origins are similarly close",()=>{const result=recommendRoutes([trip("walk",0,"Walking"),trip("cycle",.01,"Cycling")],{latitude:0,longitude:0},"Cycling");expect(result[0].trip.id).toBe("cycle");});
 it("ignores tracks without two valid points and limits results",()=>{const invalid={...trip("invalid",0),points:[]};expect(recommendRoutes([invalid,trip("a",0),trip("b",.1),trip("c",.2)],{latitude:0,longitude:0},undefined,2)).toHaveLength(2);});
 it("rejects invalid origin coordinates",()=>expect(()=>recommendRoutes([],{latitude:91,longitude:0})).toThrow());
});
