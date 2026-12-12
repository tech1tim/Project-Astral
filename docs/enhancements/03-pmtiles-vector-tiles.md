# 03 — PMTiles / vector tile support

**Tier:** 1 · **Effort:** L (1–2 weeks) · **Depends on:** Maps module (`src/offline-maps.ts`) · **Status:** Proposed

## Problem

Stage 5 / Stage 19 explicitly reject vector PBF MBTiles and PMTiles: "they require a vector style/rendering pipeline." Only raster PNG/JPG/WebP MBTiles work. This locks Astral out of the modern offline-maps ecosystem (Protomaps, OpenFreeMap, MapTiler, Stadia) which ships compact, styled vector tiles.

## Goals & Non-Goals

**Goals**
- Accept `.pmtiles` archives as a local map source alongside raster MBTiles.
- Render vector tiles with a style at offline speeds.
- Keep the existing raster MBTiles path unchanged.

**Non-Goals**
- Authoring or editing vector styles (ship a known-good default; allow user-supplied style JSON later).
- Replacing Leaflet entirely for raster layers.

## Proposed Design

Introduce **MapLibre GL JS** as the vector renderer, layered alongside the existing Leaflet raster path:

1. **Detection** — on import, inspect the file: SQLite with `metadata`/`tiles` → existing raster MBTiles path; PMTiles header (magic `PMTiles`) → new vector path; PBF tiles inside MBTiles → vector path.
2. **PMTiles reader** — use the official `pmtiles` JS package (a fetch-free, range-request reader that works on a local `File`/`Blob`).
3. **Renderer** — MapLibre GL with a PMTiles source and a default style (e.g. a Protomaps "light" style bundled or user-selectable).
4. **Coexistence** — the Maps view keeps a layer selector: "Online OSM", imported raster MBTiles (Leaflet), imported PMTiles (MapLibre). Only one basemap is active at a time; overlays (saved places, GPX/KML from Stage 19/20, routes) render on whichever engine is active.

## New Files & Modules

- `src/pmtiles-store.ts` — IndexedDB storage for `.pmtiles` blobs (parallel to `map-store.ts` MBTiles store), with the same 512 MB per-package guard.
- `src/vector-map.ts` — MapLibre GL initialization, PMTiles source, style loading, overlay bridge.
- `src/map-bridge.ts` — a thin abstraction so overlay code (saved places, routes, geofences) targets a common interface regardless of Leaflet vs. MapLibre.

## Data Model / API Changes

- `map-store.ts` IndexedDB schema bump (current v3 → v4) adding a `pmtiles` object store `{ id, name, blob, size, bounds, minZoom, maxZoom, styleId }`.
- Overlay APIs (`addMarker`, `drawRoute`, etc.) move behind the `map-bridge.ts` interface; Leaflet and MapLibre each implement it.

## Library Choices

- **`pmtiles`** (official, small) — range-request reader, works on local blobs.
- **`maplibre-gl`** — the only mature open-source vector renderer; MIT, no token. Alternative: keep Leaflet with a vector plugin — rejected, Leaflet vector support is limited and unmaintained.
- **Default style:** bundle a single Protomaps-derived style JSON; allow users to drop a `style.json` in later.

## Integration Points

- Maps import UI (`main.ts`) adds "Import PMTiles".
- Stage 5 layer selector gains a PMTiles entry.
- Stage 19/20 overlays route through `map-bridge.ts`.
- Stage 6 gazetteer and Stage 25 POIs remain engine-agnostic via the bridge.
- `vite.config.ts` `manualChunks`: add a `vector-map` chunk, lazy-loaded when a vector layer is first selected.

## Effort Estimate

- PMTiles store + import validation: 2d
- MapLibre init + style + PMTiles source: 3d
- Map bridge + overlay migration (Leaflet impl): 3d
- MapLibre overlay impl + coexistence UI: 2d
- Tests + docs: 1.5d

Total ≈ 11.5 days (L).

## Risks & Tradeoffs

- **Bundle size:** MapLibre GL is heavy. Mitigation: lazy-load only when a vector layer is first selected; add a `vector-map` chunk to `vite.config.ts` `manualChunks`.
- **Dual-engine complexity:** two renderers double the overlay maintenance. Mitigation: the `map-bridge.ts` interface contains this; overlays are written once.
- **Style licensing:** the default style must be licensed for offline use; verify the Protomaps license before bundling.

## Acceptance Criteria

- Importing a `.pmtiles` file renders a styled offline map with no network request.
- Saved places, routes, and geofences display on both Leaflet and MapLibre basemaps.
- The existing raster MBTiles path is unchanged; existing packages still load.
- Schema upgrade preserves existing MBTiles and saved places (v3 → v4 migration tested).

## Open Questions

- Bundle a default style or always require the user to supply one?
- Should MapLibre eventually replace Leaflet for the online OSM layer too (vector OSM), or keep Leaflet for raster online tiles?
