export type AdvancedTaskType = "system-diagnostics" | "export-report";
export type WorkflowEdgeRule = "always" | "on-success" | "on-failure" | "if-true" | "if-false";
export type WorkflowNodeStatus = "pending" | "completed" | "failed" | "skipped";
export interface AdvancedWorkflowNode { id: string; name: string; taskType: AdvancedTaskType; repeat?: number; }
export interface AdvancedWorkflowEdge { from: string; to: string; rule: WorkflowEdgeRule; }
export interface AdvancedWorkflowGraph { version: 1; id: string; name: string; nodes: AdvancedWorkflowNode[]; edges: AdvancedWorkflowEdge[]; }
export interface AdvancedWorkflowContext { variables: Record<string, unknown>; outputs: Record<string, unknown>; }
export interface AdvancedWorkflowCheckpoint { version: 1; graphId: string; graphFingerprint: string; variables: Record<string, unknown>; statuses: Record<string, WorkflowNodeStatus>; outputs: Record<string, unknown>; errors: Record<string, string>; completedOrder: string[]; }
export interface AdvancedWorkflowSnapshot { status: "completed" | "failed" | "paused"; checkpoint: AdvancedWorkflowCheckpoint; executed: string[]; skipped: string[]; errors: Record<string, string>; }
export type WorkflowDebugEventType = "node-start" | "node-complete" | "node-failed" | "node-skipped" | "breakpoint" | "run-paused" | "run-complete";
export interface WorkflowDebugEvent { id: string; runId: string; type: WorkflowDebugEventType; nodeId?: string; timestamp: number; input?: Record<string, unknown>; output?: unknown; error?: string; }
export type WorkflowDebugEventHandler = (event: WorkflowDebugEvent) => void;
export interface AdvancedWorkflowStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export type AdvancedTaskHandler = (context: AdvancedWorkflowContext, node: AdvancedWorkflowNode) => Promise<unknown> | unknown;
export const ADVANCED_WORKFLOW_CHECKPOINT_KEY = "astral-advanced-workflow-checkpoint-v1";
const taskTypes: AdvancedTaskType[] = ["system-diagnostics", "export-report"];
const edgeRules: WorkflowEdgeRule[] = ["always", "on-success", "on-failure", "if-true", "if-false"];
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function safeJson(value: unknown, limit = 16_000): unknown {
  const encoded = JSON.stringify(value === undefined ? null : value);
  if (encoded === undefined || encoded.length > limit) throw new Error("Workflow data must be JSON-compatible and within the size limit.");
  return JSON.parse(encoded) as unknown;
}
function validNode(value: unknown): value is AdvancedWorkflowNode {
  if (!plain(value)) return false;
  const n = value as unknown as AdvancedWorkflowNode;
  return typeof n.id === "string" && idPattern.test(n.id) && typeof n.name === "string" && !!n.name.trim() && n.name.length <= 120 && taskTypes.includes(n.taskType) && (n.repeat === undefined || Number.isInteger(n.repeat) && n.repeat >= 1 && n.repeat <= 10);
}
function fingerprint(graph: AdvancedWorkflowGraph): string {
  const canonical = JSON.stringify({ id: graph.id, name: graph.name, nodes: [...graph.nodes].sort((a,b)=>a.id.localeCompare(b.id)), edges: [...graph.edges].sort((a,b)=>(a.from+a.to+a.rule).localeCompare(b.from+b.to+b.rule)) });
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) hash = Math.imul(hash ^ canonical.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export function validateAdvancedWorkflow(value: unknown): { valid: boolean; errors: string[]; layers: string[][] } {
  const errors: string[] = [];
  if (!plain(value)) return { valid: false, errors: ["Workflow must be an object."], layers: [] };
  const g = value as unknown as AdvancedWorkflowGraph;
  if (g.version !== 1 || typeof g.id !== "string" || !idPattern.test(g.id) || typeof g.name !== "string" || !g.name.trim() || g.name.length > 100) errors.push("Workflow metadata is invalid.");
  if (!Array.isArray(g.nodes) || g.nodes.length < 1 || g.nodes.length > 30 || !g.nodes.every(validNode)) errors.push("Workflow must contain 1–30 valid built-in nodes.");
  if (!Array.isArray(g.edges) || g.edges.length > 90 || !g.edges.every(e => plain(e) && typeof e.from === "string" && typeof e.to === "string" && e.from !== e.to && edgeRules.includes(e.rule))) errors.push("Workflow connections are invalid.");
  if (errors.length) return { valid: false, errors, layers: [] };
  const ids = new Set(g.nodes.map(n=>n.id));
  if (ids.size !== g.nodes.length) errors.push("Node identifiers must be unique.");
  if (g.edges.some(e=>!ids.has(e.from)||!ids.has(e.to))) errors.push("An edge references a missing node.");
  if (new Set(g.edges.map(e=>e.from+"|"+e.to)).size !== g.edges.length) errors.push("Duplicate connections are not allowed.");
  const incoming = new Map<string, number>(); const outgoing = new Map<string, number>();
  for (const edge of g.edges) { incoming.set(edge.to,(incoming.get(edge.to)??0)+1); outgoing.set(edge.from,(outgoing.get(edge.from)??0)+1); }
  if ([...incoming.values()].some(n=>n>10) || [...outgoing.values()].some(n=>n>10)) errors.push("A node may have at most 10 incoming and 10 outgoing connections.");
  const remaining = new Set(g.nodes.map(n=>n.id)); const layers: string[][] = [];
  while (remaining.size) {
    const layer = [...remaining].filter(id=>g.edges.filter(e=>e.to===id).every(e=>!remaining.has(e.from)));
    if (!layer.length) { errors.push("Workflow contains a cycle."); break; }
    layers.push(layer); layer.forEach(id=>remaining.delete(id));
  }
  const roots = g.nodes.filter(n=>!incoming.has(n.id));
  if (roots.length !== 1) errors.push("Workflow must have exactly one starting node.");
  if (errors.length) return { valid: false, errors, layers: [] };
  return { valid: true, errors: [], layers };
}
function validCheckpoint(value: unknown, graph: AdvancedWorkflowGraph): value is AdvancedWorkflowCheckpoint {
  if (!plain(value) || value.version !== 1 || value.graphId !== graph.id || value.graphFingerprint !== fingerprint(graph) || !plain(value.statuses) || !plain(value.variables) || !plain(value.outputs) || !plain(value.errors) || !Array.isArray(value.completedOrder)) return false;
  const ids = new Set(graph.nodes.map(n=>n.id));
  const statuses = value.statuses as Record<string, unknown>;
  const outputs = value.outputs as Record<string, unknown>;
  const errors = value.errors as Record<string, unknown>;
  return Object.keys(statuses).every(id=>ids.has(id) && ["pending","completed","failed","skipped"].includes(String(statuses[id]))) &&
    Object.keys(outputs).every(id=>ids.has(id)) && Object.keys(errors).every(id=>ids.has(id) && typeof errors[id]==="string") &&
    value.completedOrder.every(id=>typeof id==="string" && ids.has(id));
}
export class AdvancedWorkflowEngine {
  constructor(private readonly handlers: Record<AdvancedTaskType, AdvancedTaskHandler>, private readonly storage: AdvancedWorkflowStorage | null = null) {}
  createCheckpoint(graph: AdvancedWorkflowGraph, variables: Record<string, unknown> = {}): AdvancedWorkflowCheckpoint {
    const validation = validateAdvancedWorkflow(graph); if (!validation.valid) throw new Error(validation.errors.join(" "));
    return { version: 1, graphId: graph.id, graphFingerprint: fingerprint(graph), variables: safeJson(variables,16_000) as Record<string,unknown>, statuses: Object.fromEntries(graph.nodes.map(n=>[n.id,"pending"])), outputs: {}, errors: {}, completedOrder: [] };
  }
  readCheckpoint(graph: AdvancedWorkflowGraph): AdvancedWorkflowCheckpoint | null {
    try { const raw=this.storage?.getItem(ADVANCED_WORKFLOW_CHECKPOINT_KEY); if (!raw || raw.length>64_000) return null; const parsed: unknown=JSON.parse(raw); return validCheckpoint(parsed,graph) ? parsed : null; } catch { return null; }
  }
  async run(graph: AdvancedWorkflowGraph, options: { checkpoint?: AdvancedWorkflowCheckpoint; maxNodes?: number; variables?: Record<string, unknown>; breakpoints?: string[]; skipBreakpointOnce?: string; onEvent?: WorkflowDebugEventHandler; runId?: string } = {}): Promise<AdvancedWorkflowSnapshot> {
    const validation=validateAdvancedWorkflow(graph); if (!validation.valid) throw new Error(validation.errors.join(" "));
    const initialVariables=safeJson(options.variables ?? {},16_000) as Record<string,unknown>;
    const checkpoint=options.checkpoint ? safeJson(options.checkpoint,64_000) as AdvancedWorkflowCheckpoint : this.readCheckpoint(graph) ?? this.createCheckpoint(graph,initialVariables);
    if (!validCheckpoint(checkpoint,graph)) throw new Error("Checkpoint does not match this workflow.");
    if (options.variables) checkpoint.variables=initialVariables;
    const variables=checkpoint.variables;
    const executed: string[]=[]; const skipped: string[]=[]; let remainingBudget=options.maxNodes ?? Number.POSITIVE_INFINITY;
    const runId=options.runId ?? "run-"+Date.now().toString(36); let eventSequence=0;
    const emit=(event: Omit<WorkflowDebugEvent,"id"|"runId"|"timestamp">):void=>{try{options.onEvent?.({...event,id:runId+"-"+(++eventSequence),runId,timestamp:Date.now()});}catch{/* Debug observers must not interrupt workflow execution. */}};
    if (!(remainingBudget===Number.POSITIVE_INFINITY || Number.isInteger(remainingBudget)&&remainingBudget>=1&&remainingBudget<=30)) throw new Error("maxNodes must be between 1 and 30.");
    const byId=new Map(graph.nodes.map(n=>[n.id,n]));
    for (const layer of validation.layers) {
      const pending=layer.filter(id=>checkpoint.statuses[id]==="pending");
      const ready=pending.filter(id=>graph.edges.filter(e=>e.to===id).every(e=>checkpoint.statuses[e.from] && checkpoint.statuses[e.from]!=="pending"));
      const active=ready.filter(id=>{
        const edges=graph.edges.filter(e=>e.to===id);
        if (!edges.length) return true;
        return edges.some(edge=>{
          const status=checkpoint.statuses[edge.from]; const output=checkpoint.outputs[edge.from];
          if (edge.rule==="always") return status==="completed"||status==="failed";
          if (edge.rule==="on-success") return status==="completed";
          if (edge.rule==="on-failure") return status==="failed";
          const truth=typeof output==="boolean" ? output : !!(plain(output)&&output.success===true);
          return edge.rule==="if-true" ? status==="completed"&&truth : status==="completed"&&!truth;
        });
      });
      for (const id of ready.filter(id=>!active.includes(id))) { checkpoint.statuses[id]="skipped"; skipped.push(id); emit({type:"node-skipped",nodeId:id}); }
      const breakpoint=active.find(id=>(options.breakpoints??[]).includes(id)&&id!==options.skipBreakpointOnce);
      if(breakpoint){emit({type:"breakpoint",nodeId:breakpoint});emit({type:"run-paused",nodeId:breakpoint});this.persist(checkpoint);return {status:"paused",checkpoint,executed,skipped,errors:{...checkpoint.errors}};}
      let cursor=0;
      while(cursor<active.length && remainingBudget>0) {
        const batch=active.slice(cursor,cursor+Math.min(3,remainingBudget));
        const results=await Promise.all(batch.map(async id=>{
          const node=byId.get(id)!; const repeat=node.repeat??1;
          emit({type:"node-start",nodeId:id,input:{variables:{...variables},outputs:{...checkpoint.outputs}}});
          try {
            let result: unknown;
            for (let iteration=0;iteration<repeat;iteration++) result=await this.handlers[node.taskType]({variables,outputs:{...checkpoint.outputs}},node);
            return {id,status:"completed" as const,output:safeJson(result)};
          } catch(error) { return {id,status:"failed" as const,error:(error instanceof Error?error.message:"Workflow task failed.").slice(0,240)}; }
        }));
        for (const result of results) {
          checkpoint.statuses[result.id]=result.status; checkpoint.completedOrder.push(result.id);
          if (result.status==="completed") { checkpoint.outputs[result.id]=result.output; executed.push(result.id); emit({type:"node-complete",nodeId:result.id,output:result.output}); }
          else { checkpoint.errors[result.id]=result.error; emit({type:"node-failed",nodeId:result.id,error:result.error}); }
        }
        cursor+=batch.length; remainingBudget-=batch.length; this.persist(checkpoint);
        if (remainingBudget===0 && cursor<active.length) return {status:"paused",checkpoint,executed,skipped,errors:{...checkpoint.errors}};
      }
    }
    const failed=Object.values(checkpoint.statuses).some(s=>s==="failed");
    const unresolved=Object.values(checkpoint.statuses).some(s=>s==="pending");
    const status=unresolved?"paused":failed?"failed":"completed";
    emit({type:"run-complete"});
    this.persist(checkpoint);
    return {status,checkpoint,executed,skipped,errors:{...checkpoint.errors}};
  }
  clearCheckpoint(): void { try { this.storage?.setItem(ADVANCED_WORKFLOW_CHECKPOINT_KEY,""); } catch { /* storage is optional */ } }
  private persist(checkpoint: AdvancedWorkflowCheckpoint): void { try { const raw=JSON.stringify(checkpoint); if(raw.length<=64_000)this.storage?.setItem(ADVANCED_WORKFLOW_CHECKPOINT_KEY,raw); } catch { /* persistence failure does not stop an in-memory run */ } }
}
export function advancedWorkflowMarkdown(snapshot: AdvancedWorkflowSnapshot): string {
  const rows=[...snapshot.executed.map(id=>"- [COMPLETED] "+id),...snapshot.skipped.map(id=>"- [SKIPPED] "+id),...Object.entries(snapshot.errors).map(([id,error])=>"- [FAILED] "+id+" — "+error)];
  return ["# Project Astral Advanced Workflow","", "Status: "+snapshot.status,"Completed: "+snapshot.executed.length,"Skipped: "+snapshot.skipped.length,"","## Steps",...(rows.length?rows:["- No steps processed."]),"","Execution uses registered built-in handlers only. Checkpoints contain JSON data and workflow identifiers, never executable callbacks.",""].join("\n");
}
