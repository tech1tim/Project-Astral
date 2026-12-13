// Enhancement #11 — Reverse geocoding (coordinates → nearest place)
// Design: docs/enhancements/11-reverse-geocoding.md
//
// Given a {lat, lon} coordinate, return the nearest N imported gazetteer
// records with bearing and distance. Reuses the Stage 6 geocoder cache and
// the Stage 5 distanceMeters helper. Fully offline; never calls an external
// reverse-geocoding service.

import { distanceMeters } from "./map-tools";
import { getCachedPlaces, type GeoPlace } from "./local-geocoder";

export type ReverseResult = {
  place: GeoPlace;
  distanceMeters: number;
  bearingDegrees: number;
  bearingLabel: BearingLabel;
};

export type BearingLabel = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export type ReverseSearchOptions = {
  /** Number of nearest places to return. Clamped to [1, 25]. Default 5. */
  limit?: number;
  /** Optional cutoff; places farther than this are excluded. */
  maxDistanceMeters?: number;
};

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 25;

const EARTH_RADIUS_METERS = 6_371_008.8;

/**
 * Initial bearing from `from` to `to` in degrees clockwise from north.
 * Inputs are [lat, lon] in degrees. Returns a value in [0, 360).
 */
export function bearingDegrees(from: readonly [number, number], to: readonly [number, number]): number {
  const [lat1, lon1] = from;
  const [lat2, lon2] = to;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const θ = Math.atan2(y, x);
  return (θ * 180) / Math.PI;
}

/**
 * Map a bearing in degrees to one of N/NE/E/SE/S/SW/W/NW.
 * Boundaries belong to the lower octant: [0, 22.5) → N, [22.5, 67.5) → NE, …
 * 22.5 itself maps to N (the start of the N octant when wrapping from 337.5–22.5).
 */
export function bearingLabel(bearing: number): BearingLabel {
  const normalised = ((bearing % 360) + 360) % 360;
  // Shift by -22.5 so that N occupies [337.5, 22.5); then divide into 45° buckets.
  const shifted = (normalised + 22.5) % 360;
  const index = Math.floor(shifted / 45);
  const labels: readonly BearingLabel[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return labels[index] ?? "N";
}

function validateLatitude(lat: number): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(`Latitude must be a finite number in [-90, 90]; received ${lat}.`);
  }
}

function validateLongitude(lon: number): void {
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error(`Longitude must be a finite number in [-180, 180]; received ${lon}.`);
  }
}

function rankPlaces(query: readonly [number, number], places: readonly GeoPlace[]): Array<{ place: GeoPlace; distance: number; bearing: number }> {
  const ranked: Array<{ place: GeoPlace; distance: number; bearing: number }> = [];
  for (const place of places) {
    const placeCoord: readonly [number, number] = [place.latitude, place.longitude];
    const distance = distanceMeters(query, placeCoord);
    if (!Number.isFinite(distance)) continue;
    const bearing = bearingDegrees(query, placeCoord);
    ranked.push({ place, distance, bearing });
  }
  ranked.sort((a, b) => a.distance - b.distance || a.place.name.localeCompare(b.place.name));
  return ranked;
}

/**
 * Reverse-search the imported gazetteer for the nearest places to a coordinate.
 *
 * @returns An array of {@link ReverseResult} sorted by ascending distance.
 *          Empty if no gazetteer is imported or no place is within `maxDistanceMeters`.
 * @throws  if `latitude` or `longitude` is outside the valid range.
 */
export async function reverseSearch(
  latitude: number,
  longitude: number,
  options: ReverseSearchOptions = {}
): Promise<ReverseResult[]> {
  validateLatitude(latitude);
  validateLongitude(longitude);

  const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
  const maxDistance = options.maxDistanceMeters;

  const places = getCachedPlaces();
  if (places.length === 0) return [];

  const query: readonly [number, number] = [latitude, longitude];
  const ranked = rankPlaces(query, places);

  const out: ReverseResult[] = [];
  for (const entry of ranked) {
    if (maxDistance !== undefined && entry.distance > maxDistance) break;
    out.push({
      place: entry.place,
      distanceMeters: entry.distance,
      bearingDegrees: entry.bearing,
      bearingLabel: bearingLabel(entry.bearing)
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Convenience: return the single nearest place, or `null` if none is within
 * `maxDistanceMeters` (or no gazetteer is imported).
 */
export async function nearestPlace(
  latitude: number,
  longitude: number,
  maxDistanceMeters?: number
): Promise<ReverseResult | null> {
  const results = await reverseSearch(latitude, longitude, { limit: 1, maxDistanceMeters });
  return results[0] ?? null;
}

/**
 * Great-circle distance in metres between two [lat, lon] points.
 * Exposed for callers that want the raw haversine without depending on map-tools.
 * Mirrors the constant used by `map-tools.distanceMeters` for documentation.
 */
export const EARTH_RADIUS_METERS_CONSTANT = EARTH_RADIUS_METERS;
