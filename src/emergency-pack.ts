// Pre-bundled emergency reference pack (Kiwix ZIMs) -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/49

export interface EmergencyReference {
  id: string;
  name: string;            // e.g. "Wikipedia Medical"
  zimUrl: string;          // source URL for the ZIM file
  sizeBytes: number;
  category: "medical" | "survival" | "first-aid" | "legal" | "shelter";
  installed: boolean;
  installedAt?: number;
  catalogVersion: string;  // matches the catalog file version
}

const DATABASE_NAME = "project-astral-emergency";
export const DATABASE_VERSION = 1;

// TODO see issue #49 -- implement a curated JSON catalog of emergency ZIM
// packs (Wikipedia Medical, SAS Survival, Red Cross First Aid, WikEM,
// country-specific legal), one-click installer, offline-only high-contrast
// "Emergency" view, cross-links into the Maps module for nearest hospitals
// / shelters, and update checker.

export async function listEmergencyReferences(): Promise<EmergencyReference[]> {
  // TODO see issue #49
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
