import { validateAdvancedWorkflow, type AdvancedWorkflowGraph } from "./advanced-workflow-engine";

export const WORKFLOW_TEMPLATE_KEY = "astral-dag-template-library-v1";
export const WORKFLOW_TEMPLATE_FORMAT = "project-astral-workflow-template";
export const WORKFLOW_TEMPLATE_SCHEMA = 1;
export const WORKFLOW_TEMPLATE_LIMIT = 50;
export interface WorkflowTemplate { id: string; name: string; description: string; graph: AdvancedWorkflowGraph; createdAt: number; updatedAt: number; source: "builtin" | "user" | "import"; }
export interface WorkflowTemplateStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export interface WorkflowTemplateBundle { format: typeof WORKFLOW_TEMPLATE_FORMAT; schemaVersion: number; minimumAppVersion: string; template: Pick<WorkflowTemplate, "name" | "description" | "graph">; }
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function validTemplate(value: unknown): value is WorkflowTemplate {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as WorkflowTemplate;
  return typeof item.id === "string" && idPattern.test(item.id) && typeof item.name === "string" && !!item.name.trim() && item.name.length <= 100 && typeof item.description === "string" && item.description.length <= 300 && ["builtin", "user", "import"].includes(item.source) && Number.isSafeInteger(item.createdAt) && Number.isSafeInteger(item.updatedAt) && validateAdvancedWorkflow(item.graph).valid;
}
export const BUILTIN_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  { id: "builtin-system-check", name: "System health check", description: "Run diagnostics and then export a local report.", source: "builtin", createdAt: 0, updatedAt: 0, graph: { version: 1, id: "health-check", name: "System health check", nodes: [{ id: "diagnostics", name: "System diagnostics", taskType: "system-diagnostics" }, { id: "report", name: "Export report", taskType: "export-report" }], edges: [{ from: "diagnostics", to: "report", rule: "on-success" }] } },
  { id: "builtin-parallel-review", name: "Parallel diagnostics review", description: "Run two independent diagnostics branches and join them at a report step.", source: "builtin", createdAt: 0, updatedAt: 0, graph: { version: 1, id: "parallel-review", name: "Parallel diagnostics review", nodes: [{ id: "start", name: "Initial diagnostics", taskType: "system-diagnostics" }, { id: "branch-a", name: "Diagnostics branch A", taskType: "system-diagnostics" }, { id: "branch-b", name: "Diagnostics branch B", taskType: "system-diagnostics" }, { id: "report", name: "Export report", taskType: "export-report" }], edges: [{ from: "start", to: "branch-a", rule: "on-success" }, { from: "start", to: "branch-b", rule: "on-success" }, { from: "branch-a", to: "report", rule: "on-success" }, { from: "branch-b", to: "report", rule: "on-success" }] } },
  { id: "builtin-failure-report", name: "Failure-aware report", description: "Run diagnostics and route either outcome to a report step.", source: "builtin", createdAt: 0, updatedAt: 0, graph: { version: 1, id: "failure-aware", name: "Failure-aware report", nodes: [{ id: "diagnostics", name: "System diagnostics", taskType: "system-diagnostics" }, { id: "success-report", name: "Success report", taskType: "export-report" }, { id: "failure-report", name: "Failure report", taskType: "export-report" }], edges: [{ from: "diagnostics", to: "success-report", rule: "on-success" }, { from: "diagnostics", to: "failure-report", rule: "on-failure" }] } }
];
export function readWorkflowTemplates(storage: WorkflowTemplateStorage | null): WorkflowTemplate[] {
  const builtins = clone(BUILTIN_WORKFLOW_TEMPLATES);
  try { const raw = storage?.getItem(WORKFLOW_TEMPLATE_KEY); if (!raw || raw.length > 512_000) return builtins; const parsed: unknown = JSON.parse(raw); if (!Array.isArray(parsed)) return builtins; const users = parsed.filter(validTemplate).filter(item => item.source !== "builtin").slice(-WORKFLOW_TEMPLATE_LIMIT); return [...builtins, ...users]; } catch { return builtins; }
}
export function writeWorkflowTemplates(storage: WorkflowTemplateStorage | null, templates: WorkflowTemplate[]): boolean {
  if (!storage) return false; const users = templates.filter(item => validTemplate(item) && item.source !== "builtin").slice(-WORKFLOW_TEMPLATE_LIMIT); try { const raw = JSON.stringify(users); if (raw.length > 512_000) return false; storage.setItem(WORKFLOW_TEMPLATE_KEY, raw); return true; } catch { return false; }
}
export function saveWorkflowTemplate(storage: WorkflowTemplateStorage | null, input: { id: string; name: string; description?: string; graph: AdvancedWorkflowGraph }, now = Date.now()): WorkflowTemplate {
  if (!idPattern.test(input.id) || !input.name.trim() || input.name.length > 100 || (input.description ?? "").length > 300 || !validateAdvancedWorkflow(input.graph).valid || !Number.isSafeInteger(now) || now < 0) throw new Error("Template metadata or workflow graph is invalid.");
  const current = readWorkflowTemplates(storage); if (current.some(item => item.id === input.id)) throw new Error("A template with this identifier already exists.");
  const item: WorkflowTemplate = { id: input.id, name: input.name.trim(), description: (input.description ?? "").trim(), graph: clone(input.graph), createdAt: now, updatedAt: now, source: "user" };
  if (!writeWorkflowTemplates(storage, [...current, item])) throw new Error("Could not save the template in local storage."); return item;
}
export function cloneWorkflowTemplate(storage: WorkflowTemplateStorage | null, id: string, newId: string, now = Date.now()): WorkflowTemplate {
  const source = readWorkflowTemplates(storage).find(item => item.id === id); if (!source) throw new Error("Workflow template not found.");
  const graph = clone(source.graph); graph.id = "graph-" + newId; graph.name = source.name + " copy";
  return saveWorkflowTemplate(storage, { id: newId, name: source.name + " copy", description: source.description, graph }, now);
}
export function deleteWorkflowTemplate(storage: WorkflowTemplateStorage | null, id: string): boolean {
  const current = readWorkflowTemplates(storage); const target = current.find(item => item.id === id); if (!target || target.source === "builtin") return false; return writeWorkflowTemplates(storage, current.filter(item => item.id !== id));
}
export function exportWorkflowTemplate(template: WorkflowTemplate): string {
  if (!validTemplate(template)) throw new Error("Cannot export an invalid workflow template.");
  const bundle: WorkflowTemplateBundle = { format: WORKFLOW_TEMPLATE_FORMAT, schemaVersion: WORKFLOW_TEMPLATE_SCHEMA, minimumAppVersion: "1.4.0", template: { name: template.name, description: template.description, graph: clone(template.graph) } };
  return JSON.stringify(bundle, null, 2);
}
export function importWorkflowTemplate(storage: WorkflowTemplateStorage | null, raw: string, id: string, now = Date.now()): WorkflowTemplate {
  if (raw.length > 64_000) throw new Error("Template import exceeds 64 KB.");
  let value: unknown; try { value = JSON.parse(raw); } catch { throw new Error("Template file is not valid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Template bundle must be an object.");
  const bundle = value as WorkflowTemplateBundle;
  if (bundle.format !== WORKFLOW_TEMPLATE_FORMAT || bundle.schemaVersion !== WORKFLOW_TEMPLATE_SCHEMA) throw new Error("Unsupported template format or schema version.");
  if (!bundle.template || typeof bundle.template.name !== "string" || typeof bundle.template.description !== "string" || !validateAdvancedWorkflow(bundle.template.graph).valid) throw new Error("Template graph is invalid or uses unsupported operations.");
  const graph = clone(bundle.template.graph); graph.id = "graph-" + id;
  return saveWorkflowTemplate(storage, { id, name: bundle.template.name, description: bundle.template.description, graph }, now);
}
export function templateCompatibility(template: WorkflowTemplate): { compatible: boolean; reason: string } {
  const validation = validateAdvancedWorkflow(template.graph); return validation.valid ? { compatible: true, reason: "Compatible with the current built-in workflow engine." } : { compatible: false, reason: validation.errors.join(" ") };
}
