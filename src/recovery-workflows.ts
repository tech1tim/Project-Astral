import type { IncidentResponsePlan } from "./incident-response-planning";
import type { NetworkEndpoint, NetworkEndpointHistories } from "./network-endpoints";

export type RecoveryTemplateId = "service-unavailable" | "high-latency" | "dependency-failure" | "connectivity" | "general";
export type RecoveryStepStatus = "pending" | "awaiting-approval" | "approved" | "in-progress" | "verified" | "blocked" | "cancelled";
export type RecoveryWorkflowStatus = "open" | "in-progress" | "completed" | "cancelled";
export type DependencyReadiness = "ready" | "failed" | "unknown" | "not-required";
export interface RecoveryWorkflowTemplate { id: RecoveryTemplateId; label: string; description: string; preflight: string; verification: string; }
export interface RecoveryWorkflowStep { id: string; title: string; instructions: string; category: "verify" | "contain" | "recover" | "communicate"; risk: "low" | "medium" | "high"; approvalRequired: boolean; status: RecoveryStepStatus; dependencyReadiness: DependencyReadiness; dependencyEndpointIds: string[]; dependencyNames: string[]; dependencyMessage: string; }
export interface RecoveryWorkflowEvent { at: number; action: string; stepId: string | null; message: string; }
export interface RecoveryWorkflow { id: string; createdAt: number; updatedAt: number; templateId: RecoveryTemplateId; templateLabel: string; sourcePlanId: string; title: string; status: RecoveryWorkflowStatus; steps: RecoveryWorkflowStep[]; events: RecoveryWorkflowEvent[]; }
export const RECOVERY_WORKFLOW_HISTORY_LIMIT = 50;
export const RECOVERY_WORKFLOW_EVENT_LIMIT = 100;
export const RECOVERY_DEPENDENCY_FRESHNESS_MS = 10 * 60 * 1000;
export const RECOVERY_WORKFLOW_TEMPLATES: RecoveryWorkflowTemplate[] = [
 { id:"service-unavailable",label:"Service unavailable",description:"Restore an endpoint that is failing health checks.",preflight:"Confirm the affected endpoint, user impact and current incident owner.",verification:"Repeat endpoint checks and confirm dependent services recover." },
 { id:"high-latency",label:"High latency",description:"Investigate degraded response times without assuming an outage.",preflight:"Compare recent latency with the baseline and verify the measurement path.",verification:"Compare fresh latency samples with the pre-incident baseline." },
 { id:"dependency-failure",label:"Dependency failure",description:"Investigate an upstream service and its downstream impact.",preflight:"Verify upstream/downstream order and confirm the suspected dependency with fresh evidence.",verification:"Check the upstream dependency first, then each affected dependent service." },
 { id:"connectivity",label:"Network connectivity",description:"Review DNS, routing, gateway and provider connectivity.",preflight:"Confirm the test origin, DNS resolution, route and provider status.",verification:"Repeat connectivity checks from the same authorised vantage point." },
 { id:"general",label:"General incident",description:"Use a neutral checklist when the failure type is not established.",preflight:"Confirm scope, owner, evidence and the current incident status.",verification:"Run fresh checks and record any remaining uncertainty." }
];
const TEMPLATE_IDS = new Set<RecoveryTemplateId>(RECOVERY_WORKFLOW_TEMPLATES.map(item=>item.id));
const STEP_STATUSES = new Set<RecoveryStepStatus>(["pending","awaiting-approval","approved","in-progress","verified","blocked","cancelled"]);
const WORKFLOW_STATUSES = new Set<RecoveryWorkflowStatus>(["open","in-progress","completed","cancelled"]);
function safeText(value:unknown,max=1000):value is string{return typeof value==="string"&&value.length<=max;}
function dependencySnapshot(endpointIds:string[],endpoints:NetworkEndpoint[],histories:NetworkEndpointHistories,now:number,explicitIds?:string[]):{readiness:DependencyReadiness;ids:string[];names:string[];message:string}{
 const enabled=new Map(endpoints.filter(item=>item.enabled).map(item=>[item.id,item]));
 const dependencies=[...new Set(explicitIds??endpointIds.flatMap(id=>endpoints.find(item=>item.id===id)?.dependsOn??[]))];
 if(!dependencies.length)return {readiness:"not-required",ids:[],names:[],message:"No configured upstream dependencies."};
 const names:string[]=[];let failed=false;let unknown=false;
 for(const id of dependencies){const endpoint=enabled.get(id);if(!endpoint){unknown=true;names.push(id);continue;}names.push(endpoint.name);
  const history=histories[id]??[];const latest=history[history.length-1];
  if(!latest||!Number.isFinite(latest.checkedAt)||latest.checkedAt>now||now-latest.checkedAt>RECOVERY_DEPENDENCY_FRESHNESS_MS){unknown=true;continue;}
  if(latest.status==="unreachable"||latest.status==="service-error")failed=true;
  else if(latest.status!=="reachable"&&latest.status!=="slow")unknown=true;
 }
 if(failed)return {readiness:"failed",ids:dependencies,names,message:"One or more upstream dependencies have a recent failed check. Do not begin containment or recovery."};
 if(unknown)return {readiness:"unknown",ids:dependencies,names,message:"Upstream dependency status is missing, stale or inconclusive. Run a fresh authorised check before recovery."};
 return {readiness:"ready",ids:dependencies,names,message:"All configured upstream dependencies have recent reachable/slow observations."};
}
function workflowStatus(steps:RecoveryWorkflowStep[]):RecoveryWorkflowStatus{
 if(steps.length&&steps.every(step=>step.status==="verified"))return "completed";
 if(steps.some(step=>step.status==="approved"||step.status==="in-progress"||step.status==="verified"))return "in-progress";
 return "open";
}
function event(workflow:RecoveryWorkflow,action:string,stepId:string|null,message:string,now:number):RecoveryWorkflow{
 return {...workflow,updatedAt:now,events:[...workflow.events,{at:now,action,stepId,message}].slice(-RECOVERY_WORKFLOW_EVENT_LIMIT)};
}
function updateStep(workflows:RecoveryWorkflow[],workflowId:string,stepId:string,mutate:(step:RecoveryWorkflowStep)=>RecoveryWorkflowStep,action:string,message:string,now:number):RecoveryWorkflow[]{
 if(!Number.isFinite(now)||now<0)return workflows;
 return workflows.map(workflow=>{if(workflow.id!==workflowId||workflow.status==="cancelled"||workflow.status==="completed")return workflow;
  let changed=false;const steps=workflow.steps.map(step=>{if(step.id!==stepId)return step;const updated=mutate(step);if(updated!==step)changed=true;return updated;});
  if(!changed)return workflow;
  const next={...workflow,steps,status:workflowStatus(steps)};
  return event(next,action,stepId,message,now);
 });
}
function validStep(value:unknown):value is RecoveryWorkflowStep{
 if(!value||typeof value!=="object")return false;const item=value as Record<string,unknown>;
 return safeText(item.id,140)&&safeText(item.title,180)&&safeText(item.instructions,1200)&&["verify","contain","recover","communicate"].includes(String(item.category))&&["low","medium","high"].includes(String(item.risk))&&typeof item.approvalRequired==="boolean"&&typeof item.status==="string"&&STEP_STATUSES.has(item.status as RecoveryStepStatus)&&["ready","failed","unknown","not-required"].includes(String(item.dependencyReadiness))&&Array.isArray(item.dependencyEndpointIds)&&item.dependencyEndpointIds.length<=8&&item.dependencyEndpointIds.every(id=>safeText(id,40))&&Array.isArray(item.dependencyNames)&&item.dependencyNames.length<=8&&item.dependencyNames.every(name=>safeText(name,180))&&safeText(item.dependencyMessage,300);
}
function validWorkflow(value:unknown):value is RecoveryWorkflow{
 if(!value||typeof value!=="object")return false;const item=value as Record<string,unknown>;
 return safeText(item.id,180)&&typeof item.createdAt==="number"&&Number.isFinite(item.createdAt)&&typeof item.updatedAt==="number"&&Number.isFinite(item.updatedAt)&&typeof item.templateId==="string"&&TEMPLATE_IDS.has(item.templateId as RecoveryTemplateId)&&safeText(item.templateLabel,100)&&safeText(item.sourcePlanId,180)&&safeText(item.title,300)&&typeof item.status==="string"&&WORKFLOW_STATUSES.has(item.status as RecoveryWorkflowStatus)&&Array.isArray(item.steps)&&item.steps.length>0&&item.steps.length<=16&&item.steps.every(validStep)&&Array.isArray(item.events)&&item.events.length<=RECOVERY_WORKFLOW_EVENT_LIMIT&&item.events.every(entry=>!!entry&&typeof entry==="object"&&typeof (entry as RecoveryWorkflowEvent).at==="number"&&Number.isFinite((entry as RecoveryWorkflowEvent).at)&&safeText((entry as RecoveryWorkflowEvent).action,80)&&((entry as RecoveryWorkflowEvent).stepId===null||safeText((entry as RecoveryWorkflowEvent).stepId,140))&&safeText((entry as RecoveryWorkflowEvent).message,300));
}
export function createRecoveryWorkflow(plan:IncidentResponsePlan,templateId:RecoveryTemplateId,endpoints:NetworkEndpoint[],histories:NetworkEndpointHistories,now=Date.now()):RecoveryWorkflow{
 if(!TEMPLATE_IDS.has(templateId))throw new Error("Choose a supported recovery workflow template.");
 if(!Number.isFinite(now)||now<0)throw new Error("Invalid recovery workflow timestamp.");
 const template=RECOVERY_WORKFLOW_TEMPLATES.find(item=>item.id===templateId)!;
 const snapshot=dependencySnapshot(plan.affectedEndpointIds,endpoints,histories,now);
 const steps:RecoveryWorkflowStep[]=plan.steps.slice(0,12).map((step,index)=>{
  const needsDependencyGate=step.category==="contain"||step.category==="recover";
  const readiness=needsDependencyGate?snapshot:{readiness:"not-required" as DependencyReadiness,names:[],message:"This step does not require an upstream dependency gate."};
  const blocked=needsDependencyGate&&(readiness.readiness==="failed"||readiness.readiness==="unknown");
  const status:RecoveryStepStatus=blocked?"blocked":"pending";
  return {id:"recovery-step:"+index+":"+step.id,title:step.title,instructions:index===0?template.preflight+" "+step.instructions:step.category==="verify"&&step.id==="verify-recovery"?template.verification+" "+step.instructions:step.instructions,category:step.category,risk:step.risk,approvalRequired:step.approvalRequired,status,dependencyReadiness:readiness.readiness,dependencyEndpointIds:needsDependencyGate?[...new Set(plan.affectedEndpointIds.flatMap(id=>endpoints.find(endpoint=>endpoint.id===id)?.dependsOn??[]))]:[],dependencyNames:readiness.names,dependencyMessage:readiness.message};
 });
 const workflow:RecoveryWorkflow={id:"recovery:"+now.toString(36)+":"+templateId+":"+plan.id.slice(-32),createdAt:now,updatedAt:now,templateId,templateLabel:template.label,sourcePlanId:plan.id,title:(template.label+": "+plan.headline).slice(0,300),status:"open",steps,events:[]};
 return event(workflow,"created",null,"Workflow created from response plan "+plan.id+". No operational action was executed.",now);
}
export function refreshRecoveryWorkflowDependencies(workflows:RecoveryWorkflow[],workflowId:string,endpoints:NetworkEndpoint[],histories:NetworkEndpointHistories,now=Date.now()):RecoveryWorkflow[]{
 if(!Number.isFinite(now)||now<0)return workflows;
 return workflows.map(workflow=>{if(workflow.id!==workflowId||workflow.status==="cancelled"||workflow.status==="completed")return workflow;let changed=false;
  const steps=workflow.steps.map(step=>{if(step.category!=="contain"&&step.category!=="recover")return step;const snapshot=dependencySnapshot([],endpoints,histories,now,step.dependencyEndpointIds);const readiness=snapshot.readiness;const blocked=readiness==="failed"||readiness==="unknown";const status:RecoveryStepStatus=blocked?"blocked":step.status==="blocked"?"pending":step.status; if(readiness!==step.dependencyReadiness||status!==step.status){changed=true;return {...step,dependencyReadiness:readiness,dependencyEndpointIds:snapshot.ids,dependencyNames:snapshot.names,dependencyMessage:snapshot.message,status};}return step;});
  if(!changed)return workflow;const next={...workflow,steps,status:workflowStatus(steps)};return event(next,"dependency-check",null,"Upstream dependency readiness was refreshed.",now);
 });
}
export function approveRecoveryWorkflowStep(workflows:RecoveryWorkflow[],workflowId:string,stepId:string,now=Date.now()):RecoveryWorkflow[]{
 return updateStep(workflows,workflowId,stepId,step=>{if(!step.approvalRequired||step.status!=="pending"||step.dependencyReadiness==="failed"||step.dependencyReadiness==="unknown")return step;return {...step,status:"approved"};},"approved","Explicit operator approval recorded.",now);
}
export function startRecoveryWorkflowStep(workflows:RecoveryWorkflow[],workflowId:string,stepId:string,now=Date.now()):RecoveryWorkflow[]{
 if(!Number.isFinite(now)||now<0)return workflows;
 return workflows.map(workflow=>{if(workflow.id!==workflowId||workflow.status==="cancelled"||workflow.status==="completed")return workflow;const index=workflow.steps.findIndex(step=>step.id===stepId);if(index<0)return workflow;const step=workflow.steps[index];if((step.status!=="pending"&&step.status!=="approved")||workflow.steps.slice(0,index).some(previous=>previous.status!=="verified"&&previous.status!=="cancelled"))return workflow;if((step.category==="contain"||step.category==="recover")&&(step.dependencyReadiness==="failed"||step.dependencyReadiness==="unknown"))return workflow;if(step.approvalRequired&&step.status!=="approved")return workflow;const steps=workflow.steps.map((item,i)=>i===index?{...item,status:"in-progress" as RecoveryStepStatus}:item);const next={...workflow,steps,status:workflowStatus(steps)};return event(next,"started",stepId,"Operator marked this step in progress; Astral did not execute it.",now);});
}
export function verifyRecoveryWorkflowStep(workflows:RecoveryWorkflow[],workflowId:string,stepId:string,now=Date.now()):RecoveryWorkflow[]{
 return updateStep(workflows,workflowId,stepId,step=>step.status==="in-progress"?{...step,status:"verified"}:step,"verified","Operator recorded a verification result; Astral did not perform the check.",now);
}
export function cancelRecoveryWorkflow(workflows:RecoveryWorkflow[],workflowId:string,now=Date.now()):RecoveryWorkflow[]{
 if(!Number.isFinite(now)||now<0)return workflows;
 return workflows.map(workflow=>{if(workflow.id!==workflowId||workflow.status==="completed"||workflow.status==="cancelled")return workflow;const steps=workflow.steps.map(step=>step.status==="verified"?step:{...step,status:"cancelled" as RecoveryStepStatus});const next={...workflow,steps,status:"cancelled" as RecoveryWorkflowStatus};return event(next,"cancelled",null,"Workflow cancelled by operator. No further steps can be started.",now);});
}
export function readRecoveryWorkflows(raw:string|null|undefined):RecoveryWorkflow[]{if(!raw)return [];try{const value:unknown=JSON.parse(raw);if(!Array.isArray(value))return [];return value.filter(validWorkflow).slice(-RECOVERY_WORKFLOW_HISTORY_LIMIT);}catch{return [];}}
export function recoveryWorkflowsJson(workflows:RecoveryWorkflow[]):string{return JSON.stringify(workflows.filter(validWorkflow).slice(-RECOVERY_WORKFLOW_HISTORY_LIMIT));}
export function appendRecoveryWorkflows(existing:RecoveryWorkflow[],incoming:RecoveryWorkflow[]):RecoveryWorkflow[]{const result=readRecoveryWorkflows(recoveryWorkflowsJson(existing));const ids=new Set(result.map(item=>item.id));for(const workflow of incoming)if(validWorkflow(workflow)&&!ids.has(workflow.id)){result.push(workflow);ids.add(workflow.id);}return result.slice(-RECOVERY_WORKFLOW_HISTORY_LIMIT);}
export function recoveryWorkflowsMarkdown(workflows:RecoveryWorkflow[],generatedAt=Date.now()):string{
 const body=workflows.slice().reverse().map(workflow=>["## "+workflow.title,"- Status: "+workflow.status,"- Template: "+workflow.templateLabel,"- Source response plan: "+workflow.sourcePlanId,"- Created: "+new Date(workflow.createdAt).toISOString(),"",...workflow.steps.map((step,index)=>(index+1)+". ["+step.status.toUpperCase()+"] "+step.title+" — "+step.instructions+" (risk: "+step.risk+"; approval required: "+step.approvalRequired+"; dependencies: "+step.dependencyReadiness+")"),"","### Operator action log",...workflow.events.map(entry=>"- "+new Date(entry.at).toISOString()+" · "+entry.action+" · "+entry.message),""]).join("\n");
 return "# Project Astral — Recovery Workflow Export\n\nGenerated: "+new Date(generatedAt).toISOString()+"\n\n"+body+"\n> Safety: this is an operator checklist and audit record only. Astral does not execute commands, restart services, change configuration or verify external actions. Dependency readiness is based only on the latest retained local endpoint observations and can become stale.\n";
}
