import type { AdvancedWorkflowCheckpoint, AdvancedWorkflowGraph, AdvancedWorkflowSnapshot, WorkflowDebugEvent } from "./advanced-workflow-engine";

export const WORKFLOW_DEBUG_HISTORY_KEY = "astral-workflow-debug-history-v1";
export const WORKFLOW_DEBUG_MAX_RUNS = 50;
export const WORKFLOW_DEBUG_MAX_BYTES = 256_000;
export interface WorkflowDebugRun { id: string; graphId: string; graphFingerprint: string; graphName: string; startedAt: number; finishedAt: number; status: AdvancedWorkflowSnapshot["status"]; events: WorkflowDebugEvent[]; checkpoint: AdvancedWorkflowCheckpoint; }
export interface WorkflowRunComparison { leftRunId: string; rightRunId: string; sameGraph: boolean; statusChanged: boolean; changedNodes: string[]; }
export function readWorkflowDebugHistory(storage: Pick<Storage,"getItem">): WorkflowDebugRun[] {
  try { const raw=storage.getItem(WORKFLOW_DEBUG_HISTORY_KEY); if(!raw||raw.length>WORKFLOW_DEBUG_MAX_BYTES)return []; const value:unknown=JSON.parse(raw); if(!Array.isArray(value))return []; return value.filter((x):x is WorkflowDebugRun=>!!x&&typeof x==="object"&&typeof x.id==="string"&&typeof x.graphId==="string"&&typeof x.graphFingerprint==="string"&&typeof x.graphName==="string"&&typeof x.startedAt==="number"&&typeof x.finishedAt==="number"&&Array.isArray(x.events)&&x.events.length<=500&&!!x.checkpoint&&typeof x.checkpoint==="object").slice(-WORKFLOW_DEBUG_MAX_RUNS); } catch { return []; }
}
export function appendWorkflowDebugRun(storage: Pick<Storage,"getItem"|"setItem">, run: WorkflowDebugRun): WorkflowDebugRun[] {
  const history=readWorkflowDebugHistory(storage).filter(item=>item.id!==run.id); history.push(run); let bounded=history.slice(-WORKFLOW_DEBUG_MAX_RUNS);
  while(bounded.length&&JSON.stringify(bounded).length>WORKFLOW_DEBUG_MAX_BYTES)bounded=bounded.slice(1);
  try { storage.setItem(WORKFLOW_DEBUG_HISTORY_KEY,JSON.stringify(bounded)); } catch { /* History is optional; a quota error must not affect execution. */ } return bounded;
}
export function moveDebugCursor(events: WorkflowDebugEvent[], cursor: number, delta: -1|1): number { if(!events.length)return -1; return Math.max(0,Math.min(events.length-1,(Number.isInteger(cursor)?cursor:0)+delta)); }
export function compareWorkflowRuns(left: WorkflowDebugRun, right: WorkflowDebugRun): WorkflowRunComparison {
  const ids=new Set([...Object.keys(left.checkpoint.statuses),...Object.keys(right.checkpoint.statuses)]);
  const changedNodes=[...ids].filter(id=>left.checkpoint.statuses[id]!==right.checkpoint.statuses[id]||JSON.stringify(left.checkpoint.outputs[id])!==JSON.stringify(right.checkpoint.outputs[id])||left.checkpoint.errors[id]!==right.checkpoint.errors[id]).sort();
  return {leftRunId:left.id,rightRunId:right.id,sameGraph:left.graphFingerprint===right.graphFingerprint,statusChanged:left.status!==right.status,changedNodes};
}
export function restartWorkflowFromNode(graph: AdvancedWorkflowGraph, checkpoint: AdvancedWorkflowCheckpoint, nodeId: string): AdvancedWorkflowCheckpoint {
  if(!graph.nodes.some(node=>node.id===nodeId)||checkpoint.graphId!==graph.id)throw new Error("Selected node does not belong to this workflow checkpoint.");
  const descendants=new Set<string>([nodeId]); let changed=true; while(changed){changed=false; for(const edge of graph.edges)if(descendants.has(edge.from)&&!descendants.has(edge.to)){descendants.add(edge.to);changed=true;}}
  const next=JSON.parse(JSON.stringify(checkpoint)) as AdvancedWorkflowCheckpoint;
  for(const id of descendants){next.statuses[id]="pending";delete next.outputs[id];delete next.errors[id];}
  next.completedOrder=next.completedOrder.filter(id=>!descendants.has(id)); return next;
}
export function workflowDebugLogMarkdown(run: WorkflowDebugRun): string {
  const rows=run.events.map(event=>"- "+new Date(event.timestamp).toISOString()+" **"+event.type+"**"+(event.nodeId?" — "+event.nodeId:"")+(event.error?" — "+event.error:"")+(event.output===undefined?"":"\n  Output: `"+JSON.stringify(event.output).slice(0,1000)+"`"));
  return ["# Workflow execution log","", "Workflow: "+run.graphName,"Run: "+run.id,"Status: "+run.status,"Started: "+new Date(run.startedAt).toISOString(),"Finished: "+new Date(run.finishedAt).toISOString(),"","## Events",...(rows.length?rows:["- No debug events recorded."]),"","Back navigation inspects recorded events only; it does not reverse side effects. Rerunning from a node can repeat that node and its descendants.",""].join("\n");
}
export function createWorkflowDebugRun(input: {id:string;graph:AdvancedWorkflowGraph;startedAt:number;finishedAt:number;snapshot:AdvancedWorkflowSnapshot;events:WorkflowDebugEvent[]}): WorkflowDebugRun {
  return {id:input.id,graphId:input.graph.id,graphFingerprint:input.snapshot.checkpoint.graphFingerprint,graphName:input.graph.name,startedAt:input.startedAt,finishedAt:input.finishedAt,status:input.snapshot.status,events:input.events.slice(-500),checkpoint:JSON.parse(JSON.stringify(input.snapshot.checkpoint)) as AdvancedWorkflowCheckpoint};
}
