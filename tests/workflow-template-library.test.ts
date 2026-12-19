import { describe, expect, it } from "vitest";
import { BUILTIN_WORKFLOW_TEMPLATES, cloneWorkflowTemplate, deleteWorkflowTemplate, exportWorkflowTemplate, importWorkflowTemplate, readWorkflowTemplates, saveWorkflowTemplate, templateCompatibility, writeWorkflowTemplates } from "../src/workflow-template-library";
import type { WorkflowTemplateStorage } from "../src/workflow-template-library";

function storage(): WorkflowTemplateStorage { const values = new Map<string, string>(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }; }

describe("workflow template library", () => {
  it("provides compatible built-in DAG templates", () => {
    expect(BUILTIN_WORKFLOW_TEMPLATES.length).toBeGreaterThanOrEqual(3);
    expect(BUILTIN_WORKFLOW_TEMPLATES.every(template => templateCompatibility(template).compatible)).toBe(true);
  });
  it("saves, clones and deletes user templates without deleting built-ins", () => {
    const store = storage(); const graph = structuredClone(BUILTIN_WORKFLOW_TEMPLATES[0].graph); graph.id = "custom-graph";
    const saved = saveWorkflowTemplate(store, { id: "custom", name: "Custom check", graph }, 100);
    expect(readWorkflowTemplates(store).some(item => item.id === saved.id)).toBe(true);
    const copied = cloneWorkflowTemplate(store, "custom", "custom-copy", 200);
    expect(copied.graph.id).toBe("graph-custom-copy");
    expect(deleteWorkflowTemplate(store, "builtin-system-check")).toBe(false);
    expect(deleteWorkflowTemplate(store, "custom")).toBe(true);
  });
  it("round-trips a JSON bundle and rejects incompatible imports", () => {
    const store = storage(); const source = BUILTIN_WORKFLOW_TEMPLATES[1];
    const imported = importWorkflowTemplate(store, exportWorkflowTemplate(source), "imported", 300);
    expect(imported.source).toBe("user"); expect(imported.graph.nodes).toHaveLength(source.graph.nodes.length);
    expect(() => importWorkflowTemplate(store, JSON.stringify({ format: "other", schemaVersion: 1 }), "bad")).toThrow(/Unsupported/);
    expect(() => importWorkflowTemplate(store, "x".repeat(65_000), "large")).toThrow(/64 KB/);
  });
  it("bounds storage and ignores malformed persisted templates", () => {
    const store = storage();
    expect(writeWorkflowTemplates(store, [BUILTIN_WORKFLOW_TEMPLATES[0]])).toBe(true);
    expect(readWorkflowTemplates(store).map(item => item.id)).toContain("builtin-system-check");
    store.setItem("astral-dag-template-library-v1", "[{}]");
    expect(readWorkflowTemplates(store)).toHaveLength(BUILTIN_WORKFLOW_TEMPLATES.length);
  });
});
