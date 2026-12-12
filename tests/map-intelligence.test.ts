import {describe,it,expect} from "vitest";
import {buildTripHeatmap,distanceBetweenCoordinates,findNearbyPOIs,parsePOIDataset} from "../src/map-intelligence";
describe("offline map intelligence",()=>{
 it("imports validated GeoJSON point features",()=>{const pois=parsePOIDataset(JSON.stringify({type:"FeatureCollection",features:[{type:"Feature",geometry:{type:"Point",coordinates:[55.27,25.2]},properties:{name:"Museum",category:"Culture"}}]}),"geojson");expect(pois[0].name).toBe("Museum");expect(pois[0].latitude).toBe(25.2);});
 it("parses quoted CSV and searches within a radius",()=>{const pois=parsePOIDataset('name,latitude,longitude,category\n"Old, Town",25.2,55.27,Historic',"csv");expect(pois[0].name).toBe("Old, Town");expect(findNearbyPOIs(pois,{latitude:25.2,longitude:55.27},500,"historic")).toHaveLength(1);});
 it("rejects invalid coordinates",()=>{expect(()=>parsePOIDataset("name,lat,lon\nBad,95,0","csv")).toThrow();});
 it("calculates distance and groups repeated GPS points into heat cells",()=>{expect(distanceBetweenCoordinates({latitude:0,longitude:0},{latitude:0,longitude:1})).toBeGreaterThan(111000);const heat=buildTripHeatmap([{latitude:25,longitude:55},{latitude:25,longitude:55},{latitude:25.001,longitude:55}]);expect(heat.length).toBeGreaterThan(0);expect(Math.max(...heat.map(p=>p.intensity))).toBe(1);});
});
