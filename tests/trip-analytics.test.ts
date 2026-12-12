import { describe, expect, it } from "vitest";
import { analyseTrip, tripToCsv, tripToJson } from "../src/trip-analytics";
import type { TrackPoint, TripRecord } from "../src/map-store";
const points:TrackPoint[]=[
 {longitude:0,latitude:0,timestamp:0,accuracy:5,speed:0.2,elevationMeters:100},
 {longitude:0,latitude:0,timestamp:130000,accuracy:5,speed:0.1,elevationMeters:112},
 {longitude:0.001,latitude:0,timestamp:190000,accuracy:5,speed:2,elevationMeters:108}
];
const trip:TripRecord={id:"t1",name:"Test, trip",startedAt:0,endedAt:190000,points,distanceMeters:111, durationSeconds:190,movingSeconds:60,averageSpeedKmh:2.1,maxSpeedKmh:7.2,activityType:"Hiking"};
describe("trip analytics",()=>{
 it("calculates elevation gain/loss and detects stops lasting at least two minutes",()=>{const result=analyseTrip(points);expect(result.elevationGainMeters).toBe(12);expect(result.elevationLossMeters).toBe(4);expect(result.stops).toHaveLength(1);expect(result.stops[0].durationSeconds).toBe(130);});
 it("reports elevation as unavailable when GPX has no elevation samples",()=>{expect(analyseTrip(points.map(({elevationMeters,...p})=>p)).elevationGainMeters).toBeNull();});
 it("exports escaped CSV fields and JSON activity metadata",()=>{expect(tripToCsv(trip)).toContain('"Test, trip"');expect(tripToJson(trip)).toContain('"activityType": "Hiking"');});
});
