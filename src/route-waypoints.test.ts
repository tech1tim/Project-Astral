import { describe, expect, it } from "vitest";
import { parseRouteWaypoints } from "./route-waypoints";
describe("parseRouteWaypoints",()=>{
 it("parses comma-separated latitude and longitude pairs",()=>expect(parseRouteWaypoints("25.2,55.27\n25.1,55.3")).toEqual([[25.2,55.27],[25.1,55.3]]));
 it("accepts semicolon and whitespace separators",()=>expect(parseRouteWaypoints("25.2;55.27\n25.1 55.3")).toEqual([[25.2,55.27],[25.1,55.3]]));
 it("ignores blank lines",()=>expect(parseRouteWaypoints("\n25.2,55.27\n\n")).toEqual([[25.2,55.27]]));
 it("rejects malformed and out-of-range coordinates",()=>{expect(()=>parseRouteWaypoints("25.2")).toThrow(/line 1/);expect(()=>parseRouteWaypoints("91,55")).toThrow(/line 1/);expect(()=>parseRouteWaypoints("25,181")).toThrow(/line 1/);});
 it("enforces the eight-stop limit",()=>expect(()=>parseRouteWaypoints(Array(9).fill("25,55").join("\n"))).toThrow(/no more than 8/));
 it("rejects an invalid configured limit",()=>expect(()=>parseRouteWaypoints("",9)).toThrow(/between 0 and 8/));
});
