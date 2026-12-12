# 04 — Bounded map-region downloader

**Tier:** 1 · **Effort:** L (1–2 weeks) · **Depends on:** #03 (for packaging), OSM tile usage policy · **Status:** Proposed

## Problem

Stage 5 lists "no built-in map-region downloader" as a limitation and is explicitly cautious about the OSM tile policy ("Do not bulk-download tiles..."). Today users must obtain MBTiles externally. A first-party, policy-respecting downloader makes the offline-maps story self-contained.

## Goals & Non-Goals

**Goals**
- Let the user draw a bounding box + zoom range and download raster tiles into a local MBTiles file.
- Strictly respect the OSM tile usage policy (rate limit, max concurrency, max area/zoom caps, attribution).
- Produce a standard MBTiles file consumable by the existing Stage 5 raster path.

**Non-Goals**
- Downloading vector tiles from the public OSM (policy-forbidden; users obtain PMTiles from a licensed provider).
- Routing-graph download (that is OSRM's job).
- Background or scheduled bulk downloads.

## Proposed Design

1. **UI** — a "Download region" tool in Maps: draw a bbox on the online OSM layer, pick min/max zoom (capped, e.g. max zoom 16 for raster), see an estimated tile count and size estimate before confirming.
2. **Caps & warnings** — refuse combinations exceeding a tile budget (e.g. > 50,000 tiles) with an explanation; warn that large downloads stress the public tile service.
3. **Fetcher** — a rate-limited concurrent fetcher: max 2 concurrent requests, a ≥1 req/sec ceiling, exponential backoff on 429/5xx, honors `Retry-After`.
4. **Packaging** — write tiles directly into a local SQLite MBTiles via `sql.js` (already a dependency), populating `metadata` (name, format, bounds, minzoom, maxzoom, attribution) and `tiles` (TMS row numbering).
5. **Attribution** — store OSM attribution in the package metadata and surface it on the rendered map (existing Stage 5 attribution path).

## New Files & Modules

- `src/region-downloader.ts` — bbox → tile-list math, rate-limited fetcher, progress, cancel, MBTiles writer.
- `src/tile-math.ts` — XYZ tile math (bbox → tile ranges per zoom).
- UI in `main.ts` Maps page: "Download region" panel.

## Data Model / API Changes

- No schema change; output is a standard MBTiles file written to `map-store.ts` via the existing import path (the downloader writes the SQLite blob, then calls the existing MBTiles import/validation).

## Library Choices

- **Fetcher:** native `fetch` + a small semaphore. No new dependency.
- **SQLite writer:** existing `sql.js`. Alternative: write to a Tauri-side Rust SQLite (faster, no WASM) — deferred; keep web-build parity.
- **Tile math:** small hand-rolled module (no dep needed) or `@mapbox/tilebelt`.

## Integration Points

- The online OSM layer (Stage 5) is the visual picker.
- Output feeds `map-store.ts` import → identical to externally-obtained MBTiles.
- Stage 15 storage diagnostics: show in-progress download size.
- A user-configurable tile-source endpoint so heavy users can point at their own tile server instead of the public OSM service.

## Effort Estimate

- Tile math + bbox UI: 1.5d
- Rate-limited fetcher + backoff: 2.5d
- MBTiles writer + metadata/attribution: 2d
- Progress/cancel + caps/warnings: 1.5d
- Tests + policy docs: 1.5d

Total ≈ 9 days (L).

## Risks & Tradeoffs

- **Policy/abuse:** bulk downloading violates the OSM tile policy. Mitigation: hard caps, low concurrency, prominent warnings, and documentation pointing users to licensed providers for large regions. Consider defaulting the tile source to a user-configurable endpoint.
- **Partial-failure state:** a cancelled download leaves a partial MBTiles. Mitigation: write to a temp blob and only commit to `map-store.ts` on completion; discard on cancel.
- **Quota:** large regions blow browser storage. Mitigation: pre-flight size estimate with a confirm dialog and the 512 MB package guard.

## Acceptance Criteria

- A drawn region + zoom range produces a valid MBTiles that loads offline in the existing raster path.
- Download respects ≤ 2 concurrent requests and backs off on 429.
- Attribution is preserved in metadata and shown on the rendered map.
- Cancel discards partial output; no half-written package appears in the library.
- A vitest case covers tile-range math and the cap logic.

## Open Questions

- Default tile source (public OSM `tile.openstreetmap.org` with strict caps, or require the user to configure an endpoint?).
- Default max zoom cap (propose 16).
