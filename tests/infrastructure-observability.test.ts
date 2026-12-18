import { describe, expect, it } from "vitest";
import { buildInfrastructureObservability, infrastructureObservabilityMarkdown } from "../src/infrastructure-observability";
import type { NetworkEndpoint, NetworkEndpointHistories } from "../src/network-endpoints";
import type { NetworkIncident } from "../src/network-incidents";
import type { NetworkProbeHistoryEntry } from "../src/network-diagnostics";
const endpoints:NetworkEndpoint[]=[{id:"api",name:"API",url:"https://api.example/health",enabled:true,dependsOn:[]},{id:"web",name:"Web",url:"https://web.example/health",enabled:true,dependsOn:["api"]},{id:"off",name:"Disabled",url:"https://off.example/health",enabled:false,dependsOn:[]}];
const sample=(checkedAt:number,status:NetworkProbeHistoryEntry["status"],elapsedMs:number|null):NetworkProbeHistoryEntry=>({url:"https://api.example/health",checkedAt,status,elapsedMs,httpStatus:status==="reachable"?200:null});
const histories:NetworkEndpointHistories={api:Array.from({length:10},(_,i)=>sample(1000+i*1000,i>=8?"unreachable":"reachable",i>=8?null:100+i*5)),web:[sample(2000,"reachable",80),sample(3000,"slow",1600)]};
const incident:NetworkIncident={id:"i1",endpointId:"api",endpointName:"API",kind:"availability",severity:"warning",status:"resolved",openedAt:5000,updatedAt:8000,resolvedAt:8000,occurrences:2,message:"Recovered"};
describe("infrastructure observability",()=>{
 it("builds topology from enabled endpoints and configured dependencies",()=>{const r=buildInfrastructureObservability(endpoints,histories,[],12000);expect(r.topology.nodes).toHaveLength(2);expect(r.topology.edges).toEqual([{from:"api",to:"web"}]);});
 it("flags sustained recent failures and creates availability days",()=>{const r=buildInfrastructureObservability(endpoints,histories,[],12000);expect(r.baselines.find(x=>x.endpointId==="api")?.anomaly).toBe("availability-drop");expect(r.availability.length).toBeGreaterThan(0);});
 it("creates a chronological incident and probe timeline",()=>{const r=buildInfrastructureObservability(endpoints,histories,[incident],12000);expect(r.timeline[0].type).toBe("probe-failed");expect(r.timeline.some(x=>x.type==="incident-resolved")).toBe(true);});
 it("keeps unknown outcomes out of availability denominator and handles sparse data",()=>{const r=buildInfrastructureObservability([endpoints[0]],{api:[sample(10000,"unknown",null)]},[],12000);expect(r.availability[0].availabilityPercent).toBeNull();expect(r.baselines[0].anomaly).toBe("insufficient-data");});
 it("exports interpretation limits",()=>{const r=buildInfrastructureObservability(endpoints,histories,[incident],12000);const md=infrastructureObservabilityMarkdown(r);expect(md).toContain("Seven-day observed availability");expect(md).toContain("not an SLA");});
});