import {describe,it,expect} from "vitest";
import {distanceMeters,evaluateOffRoute,getNavigationProgress,nextInstructionIndex} from "../src/navigation-intelligence";
describe("navigation intelligence",()=>{
 it("tracks nearest route point and cumulative distance",()=>{const p=getNavigationProgress([[0,0],[0,0.001],[0,0.002]],[0,0.0011]);expect(p.nearestIndex).toBe(1);expect(p.alongRouteMeters).toBeGreaterThan(100);expect(p.nearestDistanceMeters).toBeLessThan(20);});
 it("requires consecutive off-route fixes before rerouting",()=>{let r=evaluateOffRoute(100,5,20000,{consecutiveSamples:0,lastRerouteAt:0});expect(r.shouldReroute).toBe(false);r=evaluateOffRoute(100,5,21000,r.state);expect(r.shouldReroute).toBe(true);});
 it("enforces reroute cooldown and resets when back on route",()=>{let r=evaluateOffRoute(100,5,20000,{consecutiveSamples:1,lastRerouteAt:0});expect(r.shouldReroute).toBe(true);r=evaluateOffRoute(100,5,22000,r.state);expect(r.shouldReroute).toBe(false);expect(evaluateOffRoute(20,5,23000,r.state).state.consecutiveSamples).toBe(0);});
 it("selects next unannounced instruction",()=>{expect(nextInstructionIndex([0,100,200],50,-1)).toBe(1);expect(nextInstructionIndex([0,100,200],50,1)).toBe(2);});
 it("calculates geographic distance",()=>expect(distanceMeters([0,0],[0,1])).toBeGreaterThan(111000));
});
