import {describe,it,expect} from "vitest";
import {buildTripReportHtml} from "../src/trip-report";
import type {TripRecord} from "../src/map-store";
const sample:TripRecord={id:"t1",name:"<img src=x onerror=alert(1)>",startedAt:1000,endedAt:2000,points:[{latitude:25,longitude:55,timestamp:1000,accuracy:5,speed:1},{latitude:25.001,longitude:55.001,timestamp:2000,accuracy:6,speed:2}],distanceMeters:150,durationSeconds:60,movingSeconds:55,averageSpeedKmh:9,maxSpeedKmh:12,activityType:"Walking"};
describe("trip report HTML",()=>{
 it("escapes untrusted trip names and creates printable report",()=>{const html=buildTripReportHtml(sample);expect(html).toContain("&lt;img");expect(html).not.toContain("<img src=x");expect(html).toContain("window.print()");expect(html).toContain("Track sample");});
 it("handles missing elevation and includes GPS point samples",()=>{const html=buildTripReportHtml(sample);expect(html).toContain("Unavailable");expect(html).toContain("25.000000");expect(html).toContain("Save as PDF");});
});
