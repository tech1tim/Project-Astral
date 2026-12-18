import type { NetworkEndpoint, NetworkEndpointHistories } from "./network-endpoints";
import type { NetworkIncident } from "./network-incidents";
import type { NetworkProbeHistoryEntry, NetworkProbeStatus } from "./network-diagnostics";
export type RootCauseConfidence = "low" | "medium" | "high";
export type RootCauseEvidenceKind = "dependency-sequence" | "temporal-correlation" | "isolated-failure";
export interface RootCauseEvidence { kind: RootCauseEvidenceKind; endpointId: string; endpointName: string; relatedEndpointId: string | null; relatedEndpointName: string | null; at: number; summary: string; }
export interface RootCauseFinding { id: string; startedAt: number; lastObservedAt: number; affectedEndpointIds: string[]; affectedEndpointNames: string[]; suspectedCauseEndpointId: string | null; suspectedCauseEndpointName: string | null; confidence: RootCauseConfidence; score: number; evidence: RootCauseEvidence[]; activeIncidentCount: number; explanation: string; recommendations: string[]; }
export interface RootCauseAnalysisReport { generatedAt: number; windowDays: number; findings: RootCauseFinding[]; analysedEndpoints: number; failedEndpoints: number; correlatedGroups: number; highConfidenceFindings: number; summary: string; }
interface FailureObservation { endpointId: string; endpointName: string; checkedAt: number; status: "unreachable" | "service-error"; }
const FAILED = new Set<NetworkProbeStatus>(["unreachable", "service-error"]);
const DAY = 86_400_000;
function validHistory(items: NetworkProbeHistoryEntry[], start: number, now: number): NetworkProbeHistoryEntry[] { return items.filter(item => item && Number.isFinite(item.checkedAt) && item.checkedAt >= start && item.checkedAt <= now && FAILED.has(item.status)).sort((a,b)=>a.checkedAt-b.checkedAt); }
function confidenceFor(score: number, evidenceCount: number): RootCauseConfidence { return score >= 75 && evidenceCount >= 3 ? "high" : score >= 40 && evidenceCount >= 2 ? "medium" : "low"; }
export function analyseRootCauses(endpoints: NetworkEndpoint[], histories: NetworkEndpointHistories, incidents: NetworkIncident[], now = Date.now(), windowDays = 7, correlationWindowMs = 120_000): RootCauseAnalysisReport {
 const days = Number.isFinite(windowDays) ? Math.max(1,Math.min(30,Math.floor(windowDays))) : 7;
 const window = Number.isFinite(correlationWindowMs) ? Math.max(10_000,Math.min(600_000,Math.floor(correlationWindowMs))) : 120_000;
 const start = now - days * DAY;
 const enabled = endpoints.filter(item=>item.enabled);
 const byId = new Map(enabled.map(item=>[item.id,item]));
 const events: FailureObservation[] = enabled.flatMap(endpoint=>validHistory(histories[endpoint.id]??[],start,now).map(item=>({endpointId:endpoint.id,endpointName:endpoint.name,checkedAt:item.checkedAt,status:item.status as FailureObservation["status"]}))).sort((a,b)=>a.checkedAt-b.checkedAt);
 const clusters: FailureObservation[][]=[]; let cluster: FailureObservation[]=[];
 for(const event of events){if(cluster.length&&event.checkedAt-cluster[cluster.length-1].checkedAt>window){clusters.push(cluster);cluster=[];}cluster.push(event);} if(cluster.length)clusters.push(cluster);
 const findings: RootCauseFinding[]=[];
 for(const group of clusters){
  const affected=[...new Set(group.map(item=>item.endpointId))];
  const evidence:RootCauseEvidence[]=[];
  const candidates=new Map<string,{support:number;proximity:number;downstream:Set<string>;events:number}>();
  for(const downstreamId of affected){const downstream=byId.get(downstreamId);if(!downstream)continue;const downstreamEvents=group.filter(item=>item.endpointId===downstreamId);
   for(const dependencyId of downstream.dependsOn??[]){const dependency=byId.get(dependencyId);if(!dependency)continue;
    const upstreamEvents=group.filter(item=>item.endpointId===dependencyId);
    for(const failure of downstreamEvents){const preceding=upstreamEvents.filter(item=>item.checkedAt<=failure.checkedAt&&failure.checkedAt-item.checkedAt<=window);if(!preceding.length)continue;
     const nearest=preceding[preceding.length-1];const gap=failure.checkedAt-nearest.checkedAt;const item=candidates.get(dependencyId)??{support:0,proximity:0,downstream:new Set<string>(),events:0};item.support+=1;item.proximity+=Math.max(0,1-gap/window);item.downstream.add(downstreamId);item.events+=preceding.length;candidates.set(dependencyId,item);
     evidence.push({kind:"dependency-sequence",endpointId:dependencyId,endpointName:dependency.name,relatedEndpointId:downstreamId,relatedEndpointName:downstream.name,at:nearest.checkedAt,summary:dependency.name+" failed "+Math.round(gap/1000)+"s before dependent service "+downstream.name+"."});
    }
   }
  }
  const sorted=[...candidates.entries()].sort((a,b)=>(b[1].support*25+b[1].downstream.size*15+b[1].proximity*10)-(a[1].support*25+a[1].downstream.size*15+a[1].proximity*10));
  const best=sorted[0];
  const ids=affected;
  const correlated=ids.length>=2;
  if(correlated&&!evidence.length){for(const id of ids){const endpoint=byId.get(id);if(endpoint)evidence.push({kind:"temporal-correlation",endpointId:id,endpointName:endpoint.name,relatedEndpointId:null,relatedEndpointName:null,at:group.find(item=>item.endpointId===id)?.checkedAt??group[0].checkedAt,summary:endpoint.name+" failed within the same observation window as other services; no configured dependency sequence confirms direction."});}}
  if(!correlated&&!evidence.length){const endpoint=byId.get(ids[0]);if(endpoint)evidence.push({kind:"isolated-failure",endpointId:ids[0],endpointName:endpoint.name,relatedEndpointId:null,relatedEndpointName:null,at:group[0].checkedAt,summary:"Only "+endpoint.name+" has a confirmed failure in this event group."});}
  const score=best?Math.min(95,Math.round(35+best[1].support*15+best[1].downstream.size*15+best[1].proximity*5)):correlated?35:15;
  const causeId=best?.[0]??null;const cause=causeId?byId.get(causeId)??null:null;
  const confidence=confidenceFor(score,best?.[1].support??0);
  const activeIncidentCount=incidents.filter(item=>item.status==="active"&&ids.includes(item.endpointId)&&item.openedAt>=start&&item.openedAt<=now).length;
  const recommendations:string[]=[];
  if(cause)recommendations.push("Check "+cause.name+" first: its failures preceded failures in configured dependent services.");
  if(correlated&&!cause)recommendations.push("Compare shared network paths, DNS, gateways and deployment times; temporal correlation alone does not identify a common cause.");
  if(!correlated)recommendations.push("Inspect "+(byId.get(ids[0])?.name??"the affected service")+" logs and its direct dependencies around the recorded check times.");
  if(activeIncidentCount)recommendations.push("Review "+activeIncidentCount+" active incident record(s) for the affected services.");
  recommendations.push("Run fresh manual checks for the affected endpoints and verify the suspected dependency before making changes.");
  const names=ids.map(id=>byId.get(id)?.name??id);
  const explanation=cause?"Configured dependency order and timestamps place "+cause.name+" upstream of one or more affected services; this is a candidate cause, not proof.":correlated?"Multiple services failed in a nearby time window, but retained observations do not establish which service failed first in a configured dependency chain.":"The retained observations show an isolated endpoint failure and no corroborating upstream failure."; 
  findings.push({id:"rca:"+group[0].checkedAt.toString(36)+":"+ids.join("-"),startedAt:group[0].checkedAt,lastObservedAt:group[group.length-1].checkedAt,affectedEndpointIds:ids,affectedEndpointNames:names,suspectedCauseEndpointId:causeId,suspectedCauseEndpointName:cause?.name??null,confidence,score,evidence,activeIncidentCount,explanation,recommendations});
 }
 findings.sort((a,b)=>b.score-a.score||b.lastObservedAt-a.lastObservedAt);
 const failedEndpoints=new Set(events.map(item=>item.endpointId)).size;
 const correlatedGroups=findings.filter(item=>item.affectedEndpointIds.length>=2).length;
 const highConfidenceFindings=findings.filter(item=>item.confidence==="high").length;
 const summary=!events.length?"No confirmed failures were retained in the selected analysis window.":findings.some(item=>item.suspectedCauseEndpointId)?"Potential upstream causes were found from configured dependencies and observed event order.":correlatedGroups?"Related failures were observed, but no directional root cause could be established.":"Only isolated endpoint failures were found; evidence is insufficient to attribute a shared cause.";
 return {generatedAt:now,windowDays:days,findings:findings.slice(0,50),analysedEndpoints:enabled.length,failedEndpoints,correlatedGroups,highConfidenceFindings,summary};
}
export function rootCauseAnalysisMarkdown(report:RootCauseAnalysisReport):string{
 const findings=report.findings.map(item=>["## "+new Date(item.startedAt).toISOString()+" · "+item.confidence.toUpperCase()+" ("+item.score+"/100)","- Affected: "+item.affectedEndpointNames.join(", "),"- Suspected upstream component: "+(item.suspectedCauseEndpointName??"Not established"),"- Active incidents: "+item.activeIncidentCount,"- Assessment: "+item.explanation,"","Evidence:",...item.evidence.map(ev=>"- "+ev.summary),"","Recommended checks:",...item.recommendations.map(rec=>"- "+rec)].join("\n")).join("\n\n")||"No confirmed failure groups in the selected window.";
 return ["# Automated root cause analysis","", "Generated: "+new Date(report.generatedAt).toISOString(),"Analysis window: "+report.windowDays+" days","", "## Summary","- "+report.summary,"- Enabled endpoints analysed: "+report.analysedEndpoints,"- Endpoints with confirmed failures: "+report.failedEndpoints,"- Correlated groups: "+report.correlatedGroups,"- High-confidence findings: "+report.highConfidenceFindings,"", "## Findings",findings,"","This report ranks candidate explanations from local HTTP check timestamps, configured dependency links and incident records. Temporal correlation is not proof of causation. Missing checks, CORS restrictions, sparse history and incorrect dependency configuration can affect results. Verify the evidence before changing services.",""].join("\n");
}
