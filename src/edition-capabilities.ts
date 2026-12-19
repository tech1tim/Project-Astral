export type AstralCapability = "core-workspace" | "document-library" | "basic-search" | "basic-utilities" | "offline-maps" | "local-ai" | "workflow-automation" | "knowledge-graph" | "advanced-research";

const editionCapabilities: Readonly<Record<"lite" | "standard" | "full", readonly AstralCapability[]>> = Object.freeze({
  lite: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities"]),
  standard: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities", "offline-maps", "local-ai", "workflow-automation"]),
  full: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities", "offline-maps", "local-ai", "workflow-automation", "knowledge-graph", "advanced-research"])
});

export function capabilitiesForEdition(edition: "lite" | "standard" | "full"): readonly AstralCapability[] {
  return editionCapabilities[edition];
}

export function hasEditionCapability(edition: "lite" | "standard" | "full", capability: AstralCapability): boolean {
  return editionCapabilities[edition].includes(capability);
}
