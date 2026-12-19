export const EDITION_BUILD_PROFILES = Object.freeze({
  lite: Object.freeze({ id: "lite", displayName: "Astral Lite", storageCeilingBytes: 5_000_000_000, reservedBytes: 500_000_000, managedDataBudgetBytes: 4_500_000_000, includedCapabilities: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities"]), optionalDownloads: Object.freeze(["offline-map-packs", "local-ai-models", "extended-reference-collections"]) }),
  standard: Object.freeze({ id: "standard", displayName: "Astral Standard", storageCeilingBytes: 15_000_000_000, reservedBytes: 1_000_000_000, managedDataBudgetBytes: 14_000_000_000, includedCapabilities: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities", "offline-maps", "local-ai", "workflow-automation"]), optionalDownloads: Object.freeze(["large-local-ai-models", "extended-offline-datasets"]) }),
  full: Object.freeze({ id: "full", displayName: "Astral Full", storageCeilingBytes: 30_000_000_000, reservedBytes: 2_000_000_000, managedDataBudgetBytes: 28_000_000_000, includedCapabilities: Object.freeze(["core-workspace", "document-library", "basic-search", "basic-utilities", "offline-maps", "local-ai", "workflow-automation", "knowledge-graph", "advanced-research"]), optionalDownloads: Object.freeze(["additional-ai-models", "regional-map-packs", "extended-reference-collections"]) })
});

export function forbiddenEditionModules(edition, moduleIds) {
  const forbidden = [];
  for (const id of moduleIds) {
    const normalized = id.replaceAll("\\", "/");
    const isGraphEngine = /\/(?:knowledge-graph|vector-index)\.(?:[cm]?[jt]sx?)$/.test(normalized);
    const isMapEngine = /\/offline-maps\.(?:[cm]?[jt]sx?)$/.test(normalized) || /\/node_modules\/leaflet\//.test(normalized);
    const isLocalAiEngine = /\/ollama-client\.(?:[cm]?[jt]sx?)$/.test(normalized);
    if ((edition === "lite" && (isGraphEngine || isMapEngine || isLocalAiEngine)) || (edition === "standard" && isGraphEngine)) forbidden.push(id);
  }
  return forbidden;
}
export function assertEditionArtifactWithinCeiling(edition, measuredBytes) {
  const profile = EDITION_BUILD_PROFILES[edition];
  if (!profile) throw new Error("Unknown Astral edition: " + edition);
  if (!Number.isSafeInteger(measuredBytes) || measuredBytes < 0) throw new Error("Measured artifact size must be a non-negative safe integer.");
  if (measuredBytes > profile.managedDataBudgetBytes) throw new Error(edition + " build exceeds its " + profile.managedDataBudgetBytes + " byte managed data budget.");
  return { edition, measuredBytes, limitBytes: profile.managedDataBudgetBytes, storageCeilingBytes: profile.storageCeilingBytes, reservedBytes: profile.reservedBytes, withinBudget: true };
}

export function createEditionBuildManifest(edition, bundle) {
  const profile = EDITION_BUILD_PROFILES[edition];
  if (!profile) throw new Error(`Unknown Astral edition: ${edition}`);
  const assets = Object.values(bundle).map(item => ({
    file: item.fileName,
    type: item.type,
    bytes: typeof item.code === "string" ? Buffer.byteLength(item.code) : item.source == null ? 0 : typeof item.source === "string" ? Buffer.byteLength(item.source) : item.source.byteLength,
    imports: item.type === "chunk" ? [...item.imports] : [],
    dynamicImports: item.type === "chunk" ? [...item.dynamicImports] : [],
    modules: item.type === "chunk" ? Object.keys(item.modules ?? {}) : []
  })).sort((a, b) => b.bytes - a.bytes);
  const moduleIds = assets.flatMap(asset => asset.modules);
  const forbiddenModules = forbiddenEditionModules(edition, moduleIds);
  if (forbiddenModules.length) throw new Error(edition + " edition contains excluded feature modules: " + forbiddenModules.join(", "));
  const totalBytes = assets.reduce((sum, item) => sum + item.bytes, 0);
  assertEditionArtifactWithinCeiling(edition, totalBytes);
  return { schemaVersion: 1, edition: profile.id, displayName: profile.displayName, storageCeilingBytes: profile.storageCeilingBytes, reservedBytes: profile.reservedBytes, managedDataBudgetBytes: profile.managedDataBudgetBytes, includedCapabilities: [...profile.includedCapabilities], optionalDownloads: [...profile.optionalDownloads], buildArtifact: { totalBytes, withinManagedDataBudget: totalBytes <= profile.managedDataBudgetBytes, assetCount: assets.length, assets } };
}
