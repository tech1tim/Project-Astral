import { describe, expect, it } from "vitest";
import { appendIncidentResponsePlans, createIncidentResponsePlans, incidentResponsePlansJson, incidentResponsePlansMarkdown, readIncidentResponsePlans, updateIncidentResponseStep } from "../src/incident-response-planning";
import type { RootCauseAnalysisReport } from "../src/root-cause-analysis";
import type { NetworkEndpoint } from "../src/network-endpoints";
import type { NetworkIncident } from "../src/network-incidents";
const endpoint:NetworkEndpoint={id:"db",name:"Database",url:"https://db.example/health",enabled:true,dependsOn:[]};
const report:RootCauseAnalysisReport={generatedAt:1000,windowDays:7,analysedEndpoints:1,failedEndpoints:1,correlatedGroups:0,highConfidenceFindings:0,summary:"An isolated failure.",findings:[{id:"finding-1",startedAt:900,lastObservedAt:950,affectedEndpointIds:["db"],affectedEndpointNames:["Database"],suspectedCauseEndpointId:null,suspectedCauseEndpointName:null,confidence:"low",score:15,evidence:[],activeIncidentCount:0,explanation:"Database failed; cause unknown.",recommendations:["Inspect logs."]}]};
const incident:NetworkIncident={id:"i1",endpointId:"db",endpointName:"Database",kind:"availability",severity:"critical",status:"active",openedAt:900,updatedAt:950,resolvedAt:null,occurrences:2,message:"Database down"};
describe("incident response planning",()=>{
 it("creates a prioritised plan with ordered manual steps",()=>{const plans=createIncidentResponsePlans(report,[incident],[endpoint],2000);expect(plans).toHaveLength(1);expect(plans[0].priority).toBe("P1");expect(plans[0].steps[0].id).toBe("confirm-impact");expect(plans[0].steps.some(step=>step.risk==="high"&&step.approvalRequired)).toBe(true);});
 it("does not create plans for disabled or unrelated endpoints",()=>{expect(createIncidentResponsePlans(report,[],[{...endpoint,enabled:false}],2000)).toHaveLength(0);});
 it("updates step progress and derives plan status",()=>{const plan=createIncidentResponsePlans(report,[],[endpoint],2000)[0];const next=updateIncidentResponseStep([plan],plan.id,plan.steps[0].id,"in-progress",3000)[0];expect(next.status).toBe("in-progress");expect(next.steps[0].status).toBe("in-progress");});
 it("marks a plan completed only when every step is completed or skipped",()=>{let plan=createIncidentResponsePlans(report,[],[endpoint],2000)[0];for(const step of plan.steps)plan=updateIncidentResponseStep([plan],plan.id,step.id,"completed",3000)[0];expect(plan.status).toBe("completed");});
 it("retains bounded, deduplicated history and rejects malformed storage",()=>{const plans=createIncidentResponsePlans(report,[],[endpoint],2000);expect(appendIncidentResponsePlans(plans,plans)).toHaveLength(1);expect(readIncidentResponsePlans(incidentResponsePlansJson(plans))).toHaveLength(1);expect(readIncidentResponsePlans("{broken")).toEqual([]);});
 it("exports the required approval and non-execution warnings",()=>{const plans=createIncidentResponsePlans(report,[],[endpoint],2000);const text=incidentResponsePlansMarkdown(plans,3000);expect(text).toContain("explicit approval required");expect(text).toContain("does not execute commands");});
});
