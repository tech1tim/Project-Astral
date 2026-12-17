import {describe,it,expect} from "vitest";
import {estimateArrival,findPOIsAlongRoute} from "../src/route-planning";
describe("route planning helpers",()=>{const route:[[number,number],[number,number]]=[[25,55],[25,55.01]];
it("finds local places in route order",()=>{const found=findPOIsAlongRoute(route,[{name:"Far",latitude:25.02,longitude:55.005},{name:"Cafe",category:"Food",latitude:25.0002,longitude:55.002},{name:"Shop",latitude:25.0001,longitude:55.008}],100);expect(found.map(x=>x.name)).toEqual(["Cafe","Shop"]);expect(found[0].distanceFromRouteMeters).toBeLessThan(100);});
it("ignores routes with fewer than two points",()=>expect(findPOIsAlongRoute([[25,55]],[{name:"X",latitude:25,longitude:55}])).toEqual([]));
it("rejects invalid corridor widths",()=>expect(findPOIsAlongRoute(route,[{name:"X",latitude:25,longitude:55}],0)).toEqual([]));
it("estimates arrival time",()=>expect(estimateArrival(3600,0)?.getTime()).toBe(3600000));
it("rejects invalid duration",()=>expect(estimateArrival(-1)).toBeNull());});
