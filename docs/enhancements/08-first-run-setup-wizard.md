# 08 — First-run setup wizard

**Tier:** 3 · **Effort:** M (3–5 days) · **Depends on:** Ollama, OSRM, MBTiles/PMTiles import, Stage 15 storage · **Status:** Proposed

## Problem

The optional services (Ollama + model pull + CORS, OSRM + routing data, MBTiles/PMTiles) are individually documented but collectively non-trivial to stand up. New users land on an empty workspace and may never discover the features that justify the app.

## Goals & Non-Goals

**Goals**
- On first launch (and re-runnable from Settings), walk the user through: (1) storage-persistence request (Stage 15), (2) optional Ollama probe + model-pull guidance, (3) optional offline-map source import, (4) optional OSRM address, (5) privacy choices (encryption #05 opt-in, app lock Stage 13).
- Detect each service's presence and guide configuration rather than assuming.

**Non-Goals**
- Auto-install Ollama or OSRM (out of scope; the wizard *detects and links* to install instructions).
- Force any option (every step is skippable).

## Proposed Design

- A multi-step modal wizard in `main.ts` driven by a `wizard-state` object; steps are conditionally shown based on prior answers and probe results.
- **Ollama probe** reuses the Stage 10 `/api/tags` loopback probe (4s timeout); if present, list models; if absent, show an install link and the `OLLAMA_ORIGINS` snippet pre-filled for the detected origin.
- **Map source** offers "Import MBTiles/PMTiles now" or "skip".
- **OSRM** prompts for the loopback address (default `127.0.0.1:5000`); probes `/route/v1/driving` health.
- **Privacy** offers enabling encryption (#05, if implemented) and the Stage 13 app lock.
- Completion writes a `wizardCompleted` flag to settings; re-runnable via Settings → "Run setup wizard".

## New Files & Modules

- `src/setup-wizard.ts` — step definitions, state, probe orchestration.
- UI in `main.ts`: a modal container and step components.

## Data Model / API Changes

- Settings gains `wizardCompleted: boolean` and `wizardVersion: number` (re-show on a major version bump).

## Library Choices

- No new dependencies; reuses Stage 10 probes and existing import flows.

## Integration Points

- Launch detection in `main.ts` (first run = no `wizardCompleted`).
- Stage 10 Ollama probe, Stage 5 OSRM address, Stage 3/5 import flows.
- Settings page gains "Run setup wizard".

## Effort Estimate

- Wizard shell + state + step routing: 1.5d
- Ollama/map/OSRM/privacy steps + probe wiring: 2d
- Settings integration + first-run detection + docs: 1d

Total ≈ 4.5 days (M).

## Risks & Tradeoffs

- **Staleness:** if optional services change, the wizard must track them. Mitigation: thin wrapper over existing probes, so logic stays in one place.
- **Annoyance:** do not trap users. Mitigation: every step is skippable, "Skip all", and the wizard never auto-re-runs except on a `wizardVersion` bump.

## Acceptance Criteria

- First launch shows the wizard; completing or skipping sets `wizardCompleted`.
- The Ollama step correctly detects presence and shows the right `OLLAMA_ORIGINS` snippet for the current origin (web vs. Tauri).
- Every step is skippable; the app is fully usable without completing it.
- Settings → "Run setup wizard" re-opens it.

## Open Questions

- Re-run on every major version, or only when `wizardVersion` bumps? (Recommend the latter.)
