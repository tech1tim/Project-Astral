import type { NetworkEndpoint } from "./network-endpoints";
import type { NetworkIncident } from "./network-incidents";
import type { RootCauseAnalysisReport, RootCauseFinding, RootCauseConfidence } from "./root-cause-analysis";
export type ResponsePlanPriority = "P1" | "P2" | "P3";
export type ResponsePlanStatus = "open" | "in-progress" | "completed";
export type ResponseStepStatus = "pending" | "in-progress" | "completed" | "skipped";
export type ResponseActionRisk = "low" | "medium" | "high";
export interface IncidentResponseStep { id: string; title: string; instructions: string; category: "verify" | "contain" | "recover" | "communicate"; risk: ResponseActionRisk; approvalRequired: boolean; status: ResponseStepStatus; }
export interface IncidentResponsePlan { id: string; createdAt: number; updatedAt: number; priority: ResponsePlanPriority; status: ResponsePlanStatus; headline: string; suspectedCause: string | null; confidence: RootCauseConfidence; affectedEndpointIds: string[]; affectedEndpointNames: string[]; sourceFindingId: string; rationale: string; steps: IncidentResponseStep[]; }
export const RESPONSE_PLAN_HISTORY_LIMIT = 50;
const STEP_STATUSES = new Set<ResponseStepStatus>(["pending","in-progress","completed","skipped"]);
const PRIORITIES = new Set<ResponsePlanPriority>(["P1","P2","P3"]);
function safeText(value: unknown, max = 500): value is string { return typeof value === "string" && value.length <= max; }
function planStatus(steps: IncidentResponseStep[]): ResponsePlanStatus { if (steps.every(step=>step.status==="completed"||step.status==="skipped")) return "completed"; if (steps.some(step=>step.status==="in-progress"||step.status==="completed")) return "in-progress"; return "open"; }
function buildSteps(finding: RootCauseFinding): IncidentResponseStep[] {
 const steps: IncidentResponseStep[] = [];
 const add=(id:string,title:string,instructions:string,category:IncidentResponseStep["category"],risk:ResponseActionRisk="low",approvalRequired=false)=>steps.push({id,title,instructions,category,risk,approvalRequired,status:"pending"});
 if(finding.suspectedCauseEndpointName) add("verify-upstream","Verify suspected upstream component","Check "+finding.suspectedCauseEndpointName+" health, recent logs and deployment/change history around "+new Date(finding.startedAt).toISOString()+". Confirm with a fresh authorised health check before treating it as the cause.","verify");
 add("confirm-impact","Confirm service impact","Run fresh manual checks for the affected endpoints and compare user-visible symptoms. Record which services remain unavailable and whether the failure is ongoing.","verify");
 add("inspect-dependencies","Inspect dependency and network path","Review configured dependencies, DNS resolution, gateway/routing changes and relevant provider status. Validate the dependency graph; simultaneous failures alone do not prove a shared cause.","verify");
 add("preserve-evidence","Preserve diagnostic evidence","Export the RCA and incident reports, capture relevant application logs and note timestamps. Avoid sharing credentials, tokens or personal data.","communicate");
 if(finding.affectedEndpointIds.length>1) add("coordinate-owners","Coordinate affected service owners","Notify the owners of affected services with the confirmed impact, timestamps and current confidence. Assign one incident lead and keep updates factual.","communicate");
 add("review-containment","Review reversible containment options","Ask the service owner to assess documented, reversible mitigations. Check blast radius, dependencies, backups and rollback criteria before any operational change.","contain","medium",true);
 add("approve-recovery","Approve and perform recovery","Only an authorised operator should execute the approved recovery runbook. Require peer/owner approval for production changes, validate the expected result and keep a rollback path.","recover","high",true);
 add("verify-recovery","Verify recovery and close incident","Run fresh checks, confirm dependent services recover, monitor for recurrence and update the incident record with the outcome and follow-up work.","verify");
 return steps;
}
export function createIncidentResponsePlans(report: RootCauseAnalysisReport, incidents: NetworkIncident[], endpoints: NetworkEndpoint[], now = Date.now()): IncidentResponsePlan[] {
 if(!Number.isFinite(now)||now<0) throw new Error("Invalid response plan timestamp.");
 const enabledIds=new Set(endpoints.filter(item=>item.enabled).map(item=>item.id));
 return report.findings.filter(finding=>finding.affectedEndpointIds.some(id=>enabledIds.has(id))).slice(0,20).map((finding,index): IncidentResponsePlan => {
  const relevant=incidents.filter(item=>item.status==="active"&&finding.affectedEndpointIds.includes(item.endpointId));
  const critical=relevant.some(item=>item.severity==="critical");
  const priority:ResponsePlanPriority=critical?"P1":finding.affectedEndpointIds.length>1||finding.confidence==="high"?"P2":"P3";
  const cause=finding.suspectedCauseEndpointName;
  return {id:"response:"+now.toString(36)+":"+index+":"+finding.id.slice(-32),createdAt:now,updatedAt:now,priority,status:"open",headline:(cause?"Investigate "+cause+" and dependent services":"Investigate "+finding.affectedEndpointNames.join(", ")) ,suspectedCause:cause,confidence:finding.confidence,affectedEndpointIds:finding.affectedEndpointIds.filter(id=>enabledIds.has(id)),affectedEndpointNames:finding.affectedEndpointNames,sourceFindingId:finding.id,rationale:finding.explanation+" "+relevant.length+" active incident(s) are linked to this finding.",steps:buildSteps(finding)};
 });
}
export function updateIncidentResponseStep(plans: IncidentResponsePlan[], planId: string, stepId: string, status: ResponseStepStatus, now = Date.now()): IncidentResponsePlan[] {
 if(!STEP_STATUSES.has(status)||!Number.isFinite(now)||now<0) return plans;
 return plans.map(plan=>{if(plan.id!==planId)return plan;const steps=plan.steps.map(step=>step.id===stepId?{...step,status}:step);return {...plan,steps,status:planStatus(steps),updatedAt:now};});
}
function validStep(value: unknown): value is IncidentResponseStep { if(!value||typeof value!=="object")return false;const item=value as Record<string,unknown>;return safeText(item.id,120)&&safeText(item.title,180)&&safeText(item.instructions,1000)&&["verify","contain","recover","communicate"].includes(String(item.category))&&["low","medium","high"].includes(String(item.risk))&&typeof item.approvalRequired==="boolean"&&typeof item.status==="string"&&STEP_STATUSES.has(item.status as ResponseStepStatus); }
function validPlan(value: unknown): value is IncidentResponsePlan { if(!value||typeof value!=="object")return false;const item=value as Record<string,unknown>;return safeText(item.id,180)&&typeof item.createdAt==="number"&&Number.isFinite(item.createdAt)&&typeof item.updatedAt==="number"&&Number.isFinite(item.updatedAt)&&typeof item.priority==="string"&&PRIORITIES.has(item.priority as ResponsePlanPriority)&&typeof item.status==="string"&&["open","in-progress","completed"].includes(item.status)&&safeText(item.headline,300)&&(item.suspectedCause===null||safeText(item.suspectedCause,180))&&["low","medium","high"].includes(String(item.confidence))&&Array.isArray(item.affectedEndpointIds)&&item.affectedEndpointIds.length<=8&&item.affectedEndpointIds.every(x=>safeText(x,40))&&Array.isArray(item.affectedEndpointNames)&&item.affectedEndpointNames.length<=8&&item.affectedEndpointNames.every(x=>safeText(x,180))&&safeText(item.sourceFindingId,180)&&safeText(item.rationale,1000)&&Array.isArray(item.steps)&&item.steps.length<=12&&item.steps.every(validStep); }
export function readIncidentResponsePlans(raw: string | null | undefined): IncidentResponsePlan[] { if(!raw)return [];try{const value:unknown=JSON.parse(raw);if(!Array.isArray(value))return [];return value.filter(validPlan).slice(-RESPONSE_PLAN_HISTORY_LIMIT);}catch{return [];} }
export function incidentResponsePlansJson(plans: IncidentResponsePlan[]): string { return JSON.stringify(plans.filter(validPlan).slice(-RESPONSE_PLAN_HISTORY_LIMIT)); }
export function appendIncidentResponsePlans(existing: IncidentResponsePlan[], incoming: IncidentResponsePlan[]): IncidentResponsePlan[] { const result=[...readIncidentResponsePlans(incidentResponsePlansJson(existing))];const ids=new Set(result.map(item=>item.id));for(const plan of incoming)if(validPlan(plan)&&!ids.has(plan.id)){result.push(plan);ids.add(plan.id);}return result.slice(-RESPONSE_PLAN_HISTORY_LIMIT); }
export function incidentResponsePlansMarkdown(plans: IncidentResponsePlan[], generatedAt=Date.now()): string {
 const body=plans.slice().reverse().map(plan=>["## ["+plan.priority+"] "+plan.headline,"- Status: "+plan.status,"- Created: "+new Date(plan.createdAt).toISOString(),"- Confidence: "+plan.confidence,"- Suspected cause: "+(plan.suspectedCause??"Not established"),"- Affected: "+plan.affectedEndpointNames.join(", "),"- Assessment: "+plan.rationale,"","### Response steps",...plan.steps.map((step,index)=>(index+1)+". ["+step.status.toUpperCase()+"] "+step.title+" ("+step.risk+" risk"+(step.approvalRequired?"; explicit approval required":"")+") — "+step.instructions)].join("\n")).join("\n\n")||"No response plans have been generated.";
 return ["# Incident response plans","", "Generated: "+new Date(generatedAt).toISOString(),"",body,"","## Operational safety","This is a human-reviewed plan, not an automated runbook. The app does not execute commands, modify services, change network configuration or perform recovery. High-risk actions require explicit approval by an authorised operator and should follow the organisation runbook and rollback process.",""].join("\n");
}
