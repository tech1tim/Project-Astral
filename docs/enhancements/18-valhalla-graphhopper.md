# 18 — Valhalla and GraphHopper routing engine support

**Tier:** 6 · **Effort:** L (1–2 weeks) · **Depends on:** Stage 21 (`src/offline-maps.ts`) · **Status:** Proposed

## Problem

Stage 21 routes through a local OSRM-compatible server only. The README's Stage 21 limitations note that "cycling and walking require a server configured with matching routing profiles" — OSRM's ecosystem makes cycling/walking support notoriously brittle (OSRM's bike profile is unmaintained upstream). Valhalla (Mapbox's open-source router) and GraphHopper both have first-class multi-profile support, elevation-aware routing, and turn-by-turn narrative outputs that exceed OSRM's. Users who already run Valhalla or GraphHopper locally for other tools cannot use them from Astral.

## Goals & Non-Goals

**Goals**
- Add Valhalla and GraphHopper as selectable routing engines alongside OSRM.
- Auto-detect the engine type from the configured URL, or let the user pick explicitly in Settings.
- Map each engine's response shape to Astral's internal `Route` type (steps with maneuver, road name, distance, geometry).
- Preserve Stage 21's loopback-only restriction for all three engines.
- Reuse the existing #16 voice-guidance templates — Valhalla's narrative already maps cleanly to OSRM maneuver types.

**Non-Goals**
- Bundle a routing engine binary. The user installs and runs Valhalla/GraphHopper separately.
- Support cloud-hosted Valhalla/GraphHopper endpoints. Loopback only, same as OSRM.
- Multi-criteria routing (fastest vs greenest vs shortest) for v1 — default profile only.
- Traffic-aware routing (no traffic data; offline-only).

## Proposed Design

Introduce a `RoutingEngine` interface and three implementations:

```ts
interface RoutingEngine {
  readonly id: "osrm" | "valhalla" | "graphhopper";
  detect(url: URL): Promise<boolean>;
  route(start: LatLng, end: LatLng, profile: Profile): Promise<Route>;
}
```

1. **OSRM adapter** — wraps the existing `requestRoute()` in `offline-maps.ts`, no behaviour change.
2. **Valhalla adapter** — calls `POST /route` with a JSON body `{ costing: "auto|bicycle|pedestrian", locations: [...] }`, parses `trip.legs[0].maneuvers` into Astral's `RouteStep[]`. Valhalla's `type` enum (`1` = left, `2` = right, etc.) is mapped to Astral's maneuver types via a lookup table.
3. **GraphHopper adapter** — calls `GET /route?point=lat,lon&point=lat,lon&profile=car|bike|foot`, parses `paths[0].instructions` into `RouteStep[]`. GraphHopper's `sign` enum (-98 = U-turn, -2 = left, etc.) is mapped similarly.
4. **Engine registry** — `src/routing/registry.ts` exposes `getEngine(url): Promise<RoutingEngine>` which tries `detect()` on each registered engine in order; the first match wins. A Settings dropdown lets the user pin an engine explicitly, bypassing detection.
5. **URL allow-list** — all three adapters share the loopback-only guard from Stage 21's web client.

## New Files & Modules

- `src/routing/types.ts` — `RoutingEngine`, `Route`, `RouteStep`, `Profile` shared types.
- `src/routing/osrm-adapter.ts` — wraps existing OSRM call.
- `src/routing/valhalla-adapter.ts` — Valhalla client + maneuver mapping.
- `src/routing/graphhopper-adapter.ts` — GraphHopper client + sign mapping.
- `src/routing/registry.ts` — engine selection and loopback guard.
- `tests/routing/valhalla-adapter.test.ts` — fixture-response parsing, maneuver mapping.
- `tests/routing/graphhopper-adapter.test.ts` — same.
- `tests/routing/registry.test.ts` — detection order, explicit pin, loopback rejection.

## Data Model / API Changes

- `astral-preferences` field `routing` extended with `engine: "auto" | "osrm" | "valhalla" | "graphhopper"` (default `"auto"`).
- `requestRoute` in `offline-maps.ts` becomes a thin shim that calls `registry.getEngine(url).route(...)`. Existing callers see no API change.
- No IndexedDB schema change.

## Library Choices

- **HTTP:** native `fetch`. No SDK for either engine — both have stable JSON REST APIs and we keep the bundle lean (Stage 28 principle).
- **Maneuver mapping tables:** hand-authored `Record<number, ManeuverType>` constants, one per engine.

## Integration Points

- Settings → "Routing engine" dropdown beside the existing OSRM URL field.
- `main.ts` Maps view → route calculation now goes through the registry; the displayed maneuver cards are identical regardless of engine.
- `#16` voice guidance → reads from the unified `RouteStep` shape; no per-engine templates needed.
- `#17` rerouter → calls `requestRoute` exactly as today; the registry handles engine selection transparently.

## Effort Estimate

- Shared types + registry: 1d
- OSRM adapter (refactor existing): 0.5d
- Valhalla adapter + maneuver map + tests: 2d
- GraphHopper adapter + sign map + tests: 2d
- Settings UI + engine picker: 1d
- Voice-guidance compatibility check + docs: 1d

Total ≈ 7.5 days (L).

## Risks & Tradeoffs

- **API drift:** Valhalla and GraphHopper both evolve their JSON shapes. Pin to documented stable versions (Valhalla 3.x, GraphHopper 8.x); document the supported versions in the README.
- **Maneuver mapping ambiguity:** OSRM, Valhalla and GraphHopper use different enums for the same maneuver (e.g. roundabout vs rotary). The mapping table is the source of truth; tests cover every enum value.
- **Profile naming divergence:** `car/bike/foot` (GraphHopper) vs `auto/bicycle/pedestrian` (Valhalla) vs `driving/cycling/walking` (OSRM/Astral). The adapter translates; the user sees only Astral's three profiles.
- **Elevation data:** Valhalla and GraphHopper can return elevation in geometry. Stage 21 did not; #19 will consume it. For v1 of #18 we accept but ignore elevation in the response.
- **Detection ambiguity:** some Valhalla deployments also expose an OSRM-compatible endpoint. The explicit Settings pin wins over auto-detection; document this.

## Acceptance Criteria

- With engine set to "auto" and a Valhalla server running at the configured URL, route calculation succeeds and produces the same maneuver-card layout as OSRM.
- With engine set to "graphhopper", a GraphHopper `/route` response is parsed into `RouteStep[]` with correct road names and maneuver types.
- A non-loopback URL is rejected for all three engines with the same error message as Stage 21.
- The existing `requestRoute` callers in `main.ts` and `rerouter.ts` work unchanged.
- A vitest case per engine verifies a fixture response parses to the expected `RouteStep[]`.
- A vitest case verifies the registry picks the explicit-pin engine even when auto-detection would disagree.
- The README's Stage 21 limitations entry is updated to note Valhalla and GraphHopper as supported engines, with their own version caveats.

## Open Questions

- Should we expose Valhalla's `costing_options` (e.g. avoid highways) in the UI? Defer to a future tier; v1 uses default costing.
- Should elevation-aware routing (#19) prefer Valhalla/GraphHopper over OSRM automatically when elevation is requested? Propose yes.
