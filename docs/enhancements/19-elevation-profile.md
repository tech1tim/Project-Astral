# 19 — Offline elevation profile & hillshade

**Tier:** 6 · **Effort:** L (1–2 weeks) · **Depends on:** Stage 23 (trip recorder), Stage 24 (trip analytics), #18 multi-engine routing · **Status:** Proposed

## Problem

Stage 24 computes cumulative ascent/descent only when elevation samples are present in the GPX source. The README notes: "Missing elevation is shown as unavailable rather than estimated." In practice, most recorded GPX tracks from the browser Geolocation API lack elevation entirely (the API does not expose altitude on most platforms), so trip analytics show "elevation unavailable" for almost every recorded trip. There is no offline path to enrich a track with elevation data, no elevation profile chart, and no hillshade overlay on the map to give visual context for hiking/cycling trips.

## Goals & Non-Goals

**Goals**
- Import user-supplied elevation raster tiles (Mapbox Terrain-RGB, AWS Terrain Tiles, or MapzenTerrarium) stored locally as MBTiles — reusing the Stage 5 MBTiles infrastructure.
- Sample elevation along a GPX track and populate the missing elevation field on each track point.
- Render an SVG elevation profile chart in the trip detail view, with distance on the X axis and elevation on the Y axis, plus ascent/descent markers.
- Optional hillshade overlay on the Maps view, computed client-side from the elevation tiles.
- Stay fully offline once the elevation MBTiles is imported.

**Non-Goals**
- Bundle worldwide elevation data. The user imports a regional elevation MBTiles covering their area.
- Real-time 3D terrain rendering (that would require MapLibre GL's terrain extension — see #03).
- Replace the existing Stage 24 ascent/descent calculation; this enriches the input data so the existing calculation has something to work with.
- Hydrological or viewshed analysis.

## Proposed Design

1. **Elevation tile import** — extend `map-store.ts` to recognise elevation-format MBTiles. Two encodings are supported:
   - **Mapbox Terrain-RGB:** PNG with red/green/blue channels encoding elevation as `(r * 256² + g * 256 + b) * 0.1 − 10000` metres.
   - **Mapzen Terrarium:** PNG with `(r * 256² + g * 256 + b) * 0.1 − 32768` metres.
   The format is detected from the MBTiles `metadata.format` field; if absent, the user picks in the import dialog.
2. **Sampling** — for each GPX track point, find the corresponding tile at zoom 12–15 (the standard elevation-tile zoom), decode the pixel at the point's tile-coordinate, and apply the encoding formula. Bilinear interpolation between the four nearest pixels smooths the result.
3. **Profile chart** — an inline SVG renderer in `src/trips/elevation-profile.ts` draws the polyline, axis labels, and ascent/descent markers. No charting library; ~150 lines of SVG generation.
4. **Hillshade overlay** — a separate canvas layer that, for each visible tile, decodes the elevation, computes slope and aspect, applies a diffuse-lighting formula, and composites the result over the basemap. This is expensive; gated behind a "Show hillshade" toggle and disabled in Low Resource / Power Saver profiles.
5. **Cache** — sampled elevations are cached on the trip record so re-renders do not re-sample.

## New Files & Modules

- `src/maps/elevation-tiles.ts` — Terrain-RGB / Terrarium decoding, bilinear sampling.
- `src/trips/elevation-profile.ts` — SVG chart renderer.
- `src/maps/hillshade-layer.ts` — Leaflet canvas layer for hillshade overlay.
- `tests/maps/elevation-tiles.test.ts` — encoding/decoding, bilinear interpolation, missing-tile handling.
- `tests/trips/elevation-profile.test.ts` — chart SVG structure assertions.

## Data Model / API Changes

- `map-store` MBTiles record gains an optional `kind: "raster" | "elevation-rgb" | "elevation-terrarium"` field. Existing records default to `"raster"`.
- Trip record gains `elevationProfile?: number[]` (one elevation per track point, in metres) and `elevationSource: "gps" | "tiles" | "mixed"`.
- No migration; fields are optional.

## Library Choices

- **PNG decoding:** reuse `pdfjs-dist`'s underlying PNG decoder? No — too indirect. Use the browser's `createImageBitmap` + a `<canvas>` to read pixels; works in Tauri webview.
- **Hillshade canvas:** Leaflet's `L.GridLayer` with a custom `createTile` that draws to a `<canvas>`. No `leaflet-canvas-layer` dependency.
- **SVG profile:** hand-authored. No `d3` or `chart.js` — Stage 28's lean-bundle principle.

## Integration Points

- `main.ts` Maps view → "Import elevation tiles" action beside the existing MBTiles import.
- `main.ts` trip detail view → render `elevation-profile.ts` below the existing trip summary.
- `trip-analytics.ts` → when computing ascent/descent, prefer `elevationProfile` over raw GPX elevations (more accurate when sampled from tiles).
- `#18` Valhalla/GraphHopper adapters → accept the `elevation: true` flag in route requests; the resulting `RouteStep` geometry carries elevation, which the rerouter and trip recorder can consume.
- Stage 12 Performance profiles → Low Resource disables hillshade rendering; Power Saver uses a coarser hillshade zoom.

## Effort Estimate

- Terrain-RGB / Terrarium decoder + tests: 1.5d
- Bilinear sampling + tile-coordinate math: 1d
- SVG profile chart + tests: 1.5d
- Hillshade canvas layer + perf gating: 2d
- Import dialog + format detection: 1d
- Trip enrichment pipeline + cache: 1d
- Docs: 0.5d

Total ≈ 8.5 days (L).

## Risks & Tradeoffs

- **Elevation tile size:** a regional Terrain-RGB MBTiles at zoom 12 can be hundreds of MB. Mitigation: document expected sizes; surface storage usage (Stage 15); cap import at 1 GB.
- **Sampling speed:** a 5,000-point track × 4-pixel decode per point ≈ 20k canvas reads. Each tile is decoded once and cached in memory; subsequent points in the same tile read from cache. ~2 seconds for a typical trip.
- **Hillshade performance:** rendering hillshade for the visible viewport at zoom 12 is ~16 tiles × decode + slope calc ≈ 100 ms per pan. Acceptable; throttle on rapid pan.
- **Encoding ambiguity:** if a user imports a regular raster MBTiles as elevation, decoding produces garbage elevations. Mitigation: require explicit format selection in the import dialog; do not auto-detect silently.
- **Mapbox tile licensing:** Mapbox Terrain-RGB tiles are not free for offline redistribution. Document that users must obtain elevation tiles from a source whose licence permits offline use (e.g. AWS Open Data Terrain Tiles, or self-generated from SRTM).

## Acceptance Criteria

- Importing a Terrain-RGB MBTiles and a GPX track with no elevation produces a trip record with `elevationProfile` populated and `elevationSource: "tiles"`.
- The trip detail view renders an SVG elevation profile with distance on X, elevation on Y, and ascent/descent totals matching `trip-analytics.ts` output.
- Enabling hillshade overlays a shaded-relief layer on the map; disabling it removes the overlay without affecting basemap or saved places.
- A vitest case verifies Terrain-RGB decoding for a known pixel value (e.g. pure red `#ff0000` → 10 m above the reference).
- A vitest case verifies bilinear interpolation between four known pixel values produces the expected midpoint.
- The README's Stage 24 limitations entry is updated: "elevation can be enriched from imported Terrain-RGB or Terrarium MBTiles; trips without elevation sources remain unavailable."

## Open Questions

- Default hillshade zoom: 12 (regional) or 14 (local detail)? Propose 12, with a Settings slider.
- Should we offer a one-click "Fetch elevation for this track" that uses the OSRM Valhalla `/height` endpoint if available? Defer; offline-tiles path is the privacy-preserving default.
