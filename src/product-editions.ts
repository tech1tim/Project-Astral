export type AstralEditionId = "lite" | "standard" | "full";
export interface AstralEditionProfile {
  id: AstralEditionId;
  name: string;
  maxDiskGiB: 5 | 15 | 30;
  maxDiskBytes: number;
  reservedBytes: number;
  managedDataBudgetBytes: number;
  summary: string;
  includedCapabilities: readonly string[];
  optionalDownloads: readonly string[];
}
const GiB = 1024 ** 3;
function profile(id: AstralEditionId, maxDiskGiB: 5 | 15 | 30, reservedGiB: number, summary: string, includedCapabilities: string[], optionalDownloads: string[]): AstralEditionProfile {
  const maxDiskBytes = maxDiskGiB * GiB;
  const reservedBytes = reservedGiB * GiB;
  return Object.freeze({ id, name: id === "lite" ? "Lite" : id === "standard" ? "Standard" : "Full", maxDiskGiB, maxDiskBytes, reservedBytes, managedDataBudgetBytes: maxDiskBytes - reservedBytes, summary, includedCapabilities: Object.freeze(includedCapabilities), optionalDownloads: Object.freeze(optionalDownloads) });
}
export const ASTRAL_EDITIONS: Readonly<Record<AstralEditionId, AstralEditionProfile>> = Object.freeze({
  lite: profile("lite", 5, 0.5, "Essential offline knowledge and core utilities for smaller devices.", ["Core workspace", "Local document library", "Basic search and utilities"], ["Offline map packs", "Local AI models", "Large reference collections"]),
  standard: profile("standard", 15, 1, "The recommended everyday edition with the main Astral workspaces.", ["Everything in Lite", "Offline maps and navigation tools", "Workflow templates and scheduler", "Local AI connection"], ["Large local AI models", "Extended offline datasets"]),
  full: profile("full", 30, 2, "The largest edition with room for extensive offline libraries and optional local models.", ["Everything in Standard", "Expanded offline library capacity", "Advanced workflow and research tools"], ["Additional AI models", "Regional map and reference packs"])
});
declare const __ASTRAL_EDITION__: string;
function resolveEdition(value: unknown): AstralEditionId {
  return value === "lite" || value === "full" || value === "standard" ? value : "standard";
}
export const ACTIVE_ASTRAL_EDITION: AstralEditionId = resolveEdition(typeof __ASTRAL_EDITION__ === "undefined" ? "standard" : __ASTRAL_EDITION__);
export function getAstralEdition(id: AstralEditionId = ACTIVE_ASTRAL_EDITION): AstralEditionProfile {
  return ASTRAL_EDITIONS[id];
}
