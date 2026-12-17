import {describe,it,expect} from "vitest";
import {findNearbyPlaces} from "../src/poi-proximity";
describe("POI proximity alerts",()=>{const places=[{id:"near",name:"Nearby Cafe",latitude:25.0005,longitude:55},{id:"far",name:"Far Shop",latitude:25.02,longitude:55},{id:"bad",name:"Invalid",latitude:120,longitude:55}];
it("returns nearby valid places nearest first",()=>expect(findNearbyPlaces(25,55,places,200).map(p=>p.id)).toEqual(["near"]));
it("rejects invalid GPS coordinates",()=>expect(findNearbyPlaces(100,55,places)).toEqual([]));
it("rejects invalid radii",()=>expect(findNearbyPlaces(25,55,places,0)).toEqual([]));
it("supports empty local datasets",()=>expect(findNearbyPlaces(25,55,[])).toEqual([]));});