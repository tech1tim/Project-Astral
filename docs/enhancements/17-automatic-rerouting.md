# 17 — Automatic rerouting on deviation

**Tier:** 6 · **Effort:** M (3–5 days) · **Depends on:** Stage 21 (`src/offline-maps.ts`), #16 voice guidance · **Status:** Proposed

## Problem

Stage 21 calculates a route once and displays it; the README's Stage 21 limitations explicitly call out "automatic rerouting" as missing. If the user takes a wrong turn, the displayed route stays frozen on the original geometry and the voice guidance (#16) will keep announcing maneuvers that no longer match reality. Without rerouting, navigation is only correct as long as the user follows the line exactly — a fragile contract in real driving.

## Goals & Non-Goals

**Goals**
- Detect route deviation during live GPS: when the user's position is more than N meters off the route polyline for M consecutive accepted fixes.
- Re-request a route from the current position to the original destination via the configured local OSRM-compatible server.
- Swap the displayed route and the voice-guide step index atomically; announce "Recalculating route." before the request and "Route updated." on success.
- Respect a cooldown (default 15 seconds) to avoid reroute storms at intersections.
- Surface reroute failures to the user with a clear error and keep the previous route visible until a new one succeeds.

**Non-Goals**
- Predictive rerouting based on traffic or time-of-day (no traffic data; offline-only).
- Multi-route alternatives presented to the user (single best route only).
- Rerouting when no local OSRM server is configured — Stage 21 already requires it.
- Rerouting against the manual drawn-route (Stage 20); only OSRM-calculated routes are eligible.

## Proposed Design

Add `src/navigation/rerouter.ts`:

1. **Deviation detection** — for each accepted GPS fix, compute the perpendicular distance to the current route polyline (Stage 21 already has the geometry). If distance > `deviationThresholdMeters` (default 50) for `consecutiveDeviations` (default 3) accepted fixes, fire the reroute flow.
2. **Cooldown** — track `lastRerouteAt`; ignore deviation events within `rerouteCooldownSeconds` (default 15) of the last reroute.
3. **Recalculation** — call the existing `requestRoute(start, destination, profile)` from `offline-maps.ts` with `start = currentPosition`. Show a "Recalculating..." overlay on the navigation panel.
4. **Swap** — on success, replace the active route in `map-store` and reset `voiceGuide.spokenManeuverIds`. Announce "Route updated."
5. **Failure handling** — on network/HTTP error or non-200 OSRM response, surface a toast "Could not recalculate route; staying on the previous route." and keep the old geometry. Retry once after 5 seconds.
6. **User controls** — Settings toggle "Auto-reroute on deviation" (default ON); a manual "Reroute now" button in the navigation panel.

## New Files & Modules

- `src/navigation/rerouter.ts` — deviation detection, cooldown, recalc orchestration.
- `src/navigation/point-to-polyline.ts` — pure-function distance-from-point-to-polyline helper (reusable; tests with no DOM).
- `tests/navigation/rerouter.test.ts` — deviation trigger, cooldown, success/failure paths with mocked `requestRoute`.
- `tests/navigation/point-to-polyline.test.ts` — geometric edge cases.

## Data Model / API Changes

- New `astral-preferences` field `autoReroute` with: `enabled`, `deviationThresholdMeters`, `consecutiveDeviations`, `rerouteCooldownSeconds`.
- No schema migration; field is optional, defaults applied on first read.

## Library Choices

- **Geometry:** pure TypeScript, no `turf` dependency. The point-to-polyline distance is a small loop over segments with a perpendicular-distance formula; ~30 lines.
- **HTTP:** reuse the existing `requestRoute` from `offline-maps.ts`; no new transport.

## Integration Points

- `main.ts` live-GPS loop → after each accepted fix, call `rerouter.onPosition({lat, lon}, currentRoute)`.
- `#16` voice guide → `rerouter` calls `voiceGuide.speak("Recalculating route.")` and `voiceGuide.speak("Route updated.")` at the right moments; resets `spokenManeuverIds` on swap.
- Stage 13 security event history → log reroute trigger and result (no location data, just timestamps and outcomes).
- Stage 26 geofencing → both run during live GPS; they share the position stream but do not interact.

## Effort Estimate

- `point-to-polyline.ts` + tests: 1d
- `rerouter.ts` (detection, cooldown, swap): 1.5d
- UI: manual reroute button + recalculation overlay: 1d
- Voice integration: 0.5d
- Tests + docs: 1d

Total ≈ 5 days (M).

## Risks & Tradeoffs

- **GPS jitter false positives** — a 100 m accuracy fix near a dense road grid may register as "off route" even when the user is on the road. Mitigation: require `consecutiveDeviations` ≥ 3 and require fixes to be within accuracy ≤ 50 m (Stage 23's filter).
- **OSRM rate limits** — a local OSRM server has no rate limit, but a slow one could stall the recalc. Mitigation: 4-second timeout (matches Stage 10's Ollama probe); on timeout, fall back to keeping the old route.
- **Polyline distance cost** — for a 200-step route, distance-to-polyline is O(200) per fix. Negligible.
- **Voice interruption** — rerouting should pre-empt any in-progress maneuver announcement. The voice-guide queue (#16) already supports priority pre-emption.
- **Manual reroute spam** — the manual "Reroute now" button is debounced 3 seconds.

## Acceptance Criteria

- Driving 60 m off the route polyline for 3 consecutive accepted fixes triggers a reroute.
- A reroute is not triggered within 15 seconds of a previous one (cooldown).
- A successful reroute replaces the displayed route and resets the voice-guide spoken-maneuver set.
- A failed reroute (mocked `requestRoute` rejection) shows the error toast and keeps the previous route.
- Disabling the "Auto-reroute" toggle stops all automatic reroutes; the manual button still works.
- A vitest case verifies the point-to-polyline distance for a horizontal, vertical, and diagonal segment.
- A vitest case verifies the cooldown blocks a second reroute within the window.
- The README's Stage 21 limitations entry is updated: "automatic rerouting is available when a local OSRM server is configured; background navigation is still not provided."

## Open Questions

- Should the rerouter also trigger when the user's speed drops to zero for >2 minutes on a moving road? Propose no for v1; that belongs to a traffic-aware future tier.
- Default `deviationThresholdMeters`: 50 (urban-tight) or 100 (rural-generous)? Propose 50 with a Settings slider 25–200.
