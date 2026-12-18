import { describe, expect, it } from "vitest";
import { analyseRootCauses, rootCauseAnalysisMarkdown } from "../src/root-cause-analysis";
import type { NetworkEndpoint, NetworkEndpointHistories } from "../src/network-endpoints";
import type { NetworkProbeHistoryEntry } from "../src/network-diagnostics";
import type { NetworkIncident } from "../src/network-incidents";
const upstream:NetworkEndpoint={id:"db",name:"Database",url:"https://db.example/health",enabled:true,dependsOn:[]};
const api:NetworkEndpoint={id:"api",name:"API",url:"https://api.example/health",enabled:true,dependsOn:["db"]};
const web:NetworkEndpoint={id:"web",name:"Web",url:"https://web.example/health",enabled:true,dependsOn:["api"]};
const sample=(url:string,checkedAt:number,status:"reachable"|"unreachable"|"service-error"|"unknown"="unreachable"):NetworkProbeHistoryEntry=>({url,checkedAt,status,httpStatus:status==="reachable"?200:null,elapsedMs:status==="unknown"?null:120});
const active:NetworkIncident={id:"inc1",endpointId:"api",endpointName:"API",kind:"availability",severity:"warning",status:"active",openedAt:3000,updatedAt:3000,resolvedAt:null,occurrences:2,message:"API failure"};
describe("automated root cause analysis",()=>{
 it("identifies a failed upstream dependency preceding dependent failures",()=>{const histories:NetworkEndpointHistories={db:[sample(upstream.url,1000)],api:[sample(api.url,2000)],web:[sample(web.url,3000)]};const report=analyseRootCauses([upstream,api,web],histories,[],5000);expect(report.findings[0].suspectedCauseEndpointId).toBe("db");expect(report.findings[0].evidence.some(item=>item.kind==="dependency-sequence")).toBe(true);});
 it("does not claim a root cause from temporal correlation alone",()=>{const other:NetworkEndpoint={id:"other",name:"Other",url:"https://other.example/health",enabled:true,dependsOn:[]};const report=analyseRootCauses([upstream,other],{db:[sample(upstream.url,1000)],other:[sample(other.url,2000)]},[],5000);expect(report.findings[0].suspectedCauseEndpointId).toBeNull();expect(report.findings[0].confidence).toBe("low");});
 it("marks isolated failures as unconfirmed causes",()=>{const report=analyseRootCauses([upstream],{db:[sample(upstream.url,1000)]},[],5000);expect(report.findings[0].evidence[0].kind).toBe("isolated-failure");expect(report.findings[0].suspectedCauseEndpointId).toBeNull();});
 it("includes active incident evidence and recommendations",()=>{const report=analyseRootCauses([upstream,api],{db:[sample(upstream.url,1000)],api:[sample(api.url,2000)]},[active],5000);expect(report.findings[0].activeIncidentCount).toBe(1);expect(report.findings[0].recommendations.length).toBeGreaterThan(1);});
 it("excludes unknown and out-of-window observations",()=>{const report=analyseRootCauses([upstream],{db:[sample(upstream.url,1000,"unknown"),sample(upstream.url,1000-10*86_400_000,"unreachable")]},[],5000);expect(report.findings).toHaveLength(0);});
 it("exports evidence and limitations in Markdown",()=>{const report=analyseRootCauses([upstream],{db:[sample(upstream.url,1000)]},[],5000);const markdown=rootCauseAnalysisMarkdown(report);expect(markdown).toContain("Temporal correlation is not proof of causation");expect(markdown).toContain("isolated");});
});
