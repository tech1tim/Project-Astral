# 11 — Reverse geocoding (coordinates → nearest place)

**Tier:** 4 · **Effort:** S (1–2 days) · **Depends on:** Stage 6 (`src/local-geocoder.ts`) · **Status:** Proposed

## Problem

Stage 6 added forward geocoding (place name → coordinates) against the imported local gazetteer, but the README's Stage 6 limitations list explicitly states: "Address interpolation, reverse geocoding, multilingual transliteration and fuzzy typo correction are not implemented." When the user clicks a point on the map or receives a GPS fix, Astral can store the coordinates but cannot tell them which imported place they are nearest to. Saved places (Stage 5) and trip points (Stage 23) therefore carry coordinates without a human-readable nearby-place label unless the user types one.

## Goals & Non-Goals

**Goals**
- Given a `{lat, lon}` coordinate, return the nearest N imported gazetteer records with bearing and distance.
- Reuse the existing `project-astral-geocoder` IndexedDB cache so no second copy of the dataset is needed.
- Power a "What is here?" action on the map and auto-label GPS trip points with the nearest place name.
- Stay fully offline; never call Nominatim, Photon or any external reverse-geocoding service.

**Non-Goals**
- Address interpolation (no street-number guessing).
- Multilingual transliteration of place names.
- Reverse lookup against saved places / MBTiles — only the imported gazetteer is searched (saved places have user-supplied labels already).
- Replace forward search; this is a sibling API.

## Proposed Design

Add a `reverseSearch(latitude, longitude, options)` function to a new `src/reverse-geocoder.ts` module that:

1. Loads the cached gazetteer via the existing `loadPlaces()`-equivalent path (refactor the cache getter in `local-geocoder.ts` to be exported, or duplicate the small reader — preferred: export a `getPlaces()` internal accessor).
2. Computes the great-circle distance from the query point to every cached place using the existing `distanceMeters()` helper from `src/map-tools.ts`.
3. Sorts ascending by distance, slices to `limit` (default 5, max 25).
4. Returns `{ place, distanceMeters, bearingDegrees, bearingLabel }[]` where `bearingLabel` is one of N/NE/E/SE/S/SW/W/NW.
5. Rejects coordinates outside [-90, 90] / [-180, 180] with a clear error.

For datasets above ~50k records, the linear scan is still fast enough (sub-50ms on commodity hardware) because each iteration is a single haversine. No spatial index is introduced at this tier.

## New Files & Modules

- `src/reverse-geocoder.ts` — `reverseSearch()`, `nearestPlace()`, bearing helpers, exported type `ReverseResult`.
- `tests/reverse-geocoder.test.ts` — pure-function tests over an injected in-memory place list (no IndexedDB required for the core math).

## Data Model / API Changes

- No schema changes. Reuses the Stage 6 `places` store and its in-memory cache.
- `local-geocoder.ts` exports a new `getCachedPlaces(): readonly GeoPlace[]` accessor so the reverse module does not duplicate the cache. If the cache is empty, the function returns `[]` and `reverseSearch` resolves to `[]`.

## Library Choices

- **Distance:** reuse `distanceMeters` from `src/map-tools.ts` (already tested). No new dependency.
- **Bearing:** pure-JS initial-bearing formula from `geodesy`'s formulas — implemented inline to avoid pulling a dependency for 5 lines of math.

## Integration Points

- `main.ts` Maps view → "What is here?" button next to the existing "Save a place" action calls `reverseSearch(lat, lon)` and shows results in the side panel.
- `main.ts` trip recorder → on each accepted fix, call `nearestPlace(lat, lon)` and store the name on the trip point as `nearestPlaceName` (optional field, omitted if no gazetteer is loaded).
- Stage 25 POI imports → the same `reverseSearch` API works against gazetteer records; POI search stays separate per Stage 25's contract.

## Effort Estimate

- Reverse module + bearing helpers: 0.5d
- `getCachedPlaces` accessor in `local-geocoder.ts`: 0.25d
- Tests (math, empty dataset, limit clamp, invalid coords): 0.5d
- "What is here?" UI wiring + trip-point label: 0.75d

Total ≈ 2 days (S).

## Risks & Tradeoffs

- **Linear scan cost:** for the documented 100k-record ceiling, a reverse scan is ~5ms in modern JS engines. If users import larger datasets in the future, layer a geohash bucket index — deferred until measured as a problem.
- **Bearing label ambiguity:** at exactly 22.5° the result is "N" (boundary belongs to the lower octant). Documented in the test.
- **No address interpolation:** the result is "nearest imported place", not "street address". UI copy must say this; do not imply Nominatim-level accuracy.

## Acceptance Criteria

- `reverseSearch(0, 0)` against a synthetic gazetteer with one place at (0.001, 0) returns that place, distance ≈ 111m, bearing "E".
- `reverseSearch(0, 0)` against an empty gazetteer resolves to `[]`, never throws.
- `reverseSearch(91, 0)` throws an `Error` with a clear message.
- `nearestPlace(lat, lon)` returns `null` when no place is within the optional `maxDistanceMeters` cutoff.
- A vitest case asserts the N/NE/E/SE/S/SW/W/NW boundaries at 0°, 45°, 90°, ... 315°.
- The README's Stage 6 limitations entry is updated to remove "reverse geocoding" from the not-implemented list.

## Open Questions

- Should reverse results also include saved places (Stage 5) and POIs (Stage 25), or stay gazetteer-only for v1? Propose gazetteer-only now, expand later.
- Default `limit`: 5 or 10? Propose 5 to match the existing forward-search default of 20 sliced to a side panel.
