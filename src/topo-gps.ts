// Topo + satellite + GPS track module -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/45

export interface GpsTrack {
  id: string;
  name: string;
  points: Array<{ lat: number; lon: number; elevationM?: number; timestampMs: number }>;
  distanceMeters: number;
  ascentMeters: number;
  descentMeters: number;
  createdAt: number;
  sourceFormat: "gpx" | "kml" | "manual";
}

export interface CachedTileRegion {
  id: string;
  layer: "topo" | "satellite";
  boundsNorth: number;
  boundsSouth: number;
  boundsEast: number;
  boundsWest: number;
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  cachedAt: number;
}

const DATABASE_NAME = "project-astral-topo-gps";
export const DATABASE_VERSION = 1;

// TODO see issue #45 -- extend the existing Maps module with USGS topo +
// ESRI satellite layer switcher, GPX/KML track import/export, elevation
// profile chart, route planning with elevation gain, and offline tile
// pre-fetch for a drawn polygon.

export async function listTracks(): Promise<GpsTrack[]> {
  // TODO see issue #45
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
