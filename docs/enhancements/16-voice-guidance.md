# 16 — Turn-by-turn voice guidance

**Tier:** 6 · **Effort:** M (3–5 days) · **Depends on:** Stage 21 (`src/offline-maps.ts`) · **Status:** Proposed

## Problem

Stage 21 added turn-by-turn instruction display (maneuver descriptions, road names, segment distances) for routes returned by a local OSRM-compatible server, but the README's Stage 21 limitations note: "This stage displays route instructions but does not yet provide spoken guidance, automatic rerouting, turn alerts, or background navigation." A navigation app that requires the user to look at the screen for every turn is unsafe while driving or cycling. Voice guidance is the missing piece that makes Stage 21's routing actually usable in motion.

## Goals & Non-Goals

**Goals**
- Speak maneuver instructions in the user's selected locale using the Web Speech API (`speechSynthesis`), no external TTS service.
- Trigger speech based on distance-to-next-maneuver during live GPS tracking (Stage 21's `Start live GPS`).
- Provide two trigger modes: "early" (200 m before) and "immediate" (50 m before), with a Settings toggle.
- Mute/unmute button on the navigation panel.
- Fall back gracefully on browsers without `speechSynthesis` (Stage 10's "honest status" principle — surface unavailable, do not fabricate).

**Non-Goals**
- Background navigation when the tab is hidden or the app is closed (browser platform limitation).
- Custom neural TTS voices — only system-provided voices are used.
- Spatial audio or directional cues.
- Replace visual maneuver cards; voice is additive.

## Proposed Design

Add a `src/navigation/voice-guide.ts` module:

1. **Voice selection** — on first use, enumerate `speechSynthesis.getVoices()`, pick the first voice matching the user's locale (`navigator.language`), fall back to the default voice. Store the chosen voice URI in `localStorage`.
2. **Instruction templates** — per locale, a small map from OSRM maneuver type (`turn-left`, `turn-right`, `continue`, `merge`, `arrive`, `depart`, `roundabout`, `fork`, `end-of-road`) to a spoken phrase template. Default English templates: `"In 200 meters, turn left onto {road}."`. If the OSRM step lacks a road name, omit the `onto {road}` clause.
3. **Distance triggers** — during live GPS, compute the user's distance to the next maneuver point (Stage 21 already produces the step geometry). Trigger `speak()` when the user crosses the 200 m radius (early) or the 50 m radius (immediate), once per maneuver.
4. **Speech queue** — `speechSynthesis` is global and shared; queue utterances with a small in-module FIFO. If a new instruction arrives while one is speaking, cancel and replace only if the new one is higher-priority (immediate > early).
5. **Mute** — a boolean flag short-circuits `speak()`. Visual cards continue to update.
6. **Locale fallback** — if no voice matches the user's locale, fall back to English templates spoken in any available voice, with a one-time toast: "No voice for your language; using English navigation prompts."

## New Files & Modules

- `src/navigation/voice-guide.ts` — voice selection, instruction templates, trigger logic, queue, mute.
- `src/navigation/instruction-templates.ts` — locale → template map (English default, German, French, Spanish, Russian, Mandarin).
- `tests/navigation/voice-guide.test.ts` — template rendering, queue ordering, mute behaviour (with `speechSynthesis` mocked).
- Patches to `src/offline-maps.ts` and `main.ts` to wire triggers into the live-GPS loop.

## Data Model / API Changes

- New `astral-preferences` field `voiceGuide` with: `enabled`, `locale`, `earlyTriggerMeters` (default 200), `immediateTriggerMeters` (default 50), `voiceUri`.
- No schema migration; the field is optional and defaults to disabled.

## Library Choices

- **TTS:** Web Speech API `speechSynthesis` — built into every modern browser and Tauri's webview. Zero dependencies.
- **Templates:** hand-authored JSON, no i18n framework (see #25 for the broader i18n story; voice templates stay self-contained for v1).

## Integration Points

- `main.ts` live-GPS loop → after each accepted fix, call `voiceGuide.onPosition({lat, lon}, currentRouteSteps, stepIndex)`.
- Settings → "Voice guidance" panel under Navigation: enable, locale, voice picker, trigger distances, test button.
- Stage 12 Performance profiles → Power Saver and Low Resource disable voice guidance automatically (it wakes the audio subsystem).
- Stage 13 security event history → no logging of spoken content (privacy).

## Effort Estimate

- Voice-guide module + queue: 1d
- Instruction templates (6 locales): 1d
- Trigger logic + distance computation: 1d
- Settings UI + voice picker: 1d
- Tests + docs: 1d

Total ≈ 5 days (M).

## Risks & Tradeoffs

- **Browser TTS quality varies wildly** — some Linux installs have no system voice at all. Mitigation: detect availability, surface a clear "unavailable" status, fall back to visual-only.
- **Web Speech in Tauri** — confirmed supported on macOS/Windows; Linux requires `speech-dispatcher` or `espeak`. Document the Linux prerequisite.
- **Trigger timing under poor GPS** — a 100 m accuracy fix may cross the 200 m radius without the user actually being there. Mitigation: require two consecutive fixes inside the trigger radius before speaking (Stage 23's accuracy filter already exists; reuse it).
- **Voice duplication** — if the user loops back through the same maneuver (e.g. missed turn), the same instruction would re-fire. Mitigation: track `spokenManeuverIds` set, reset on step advance.
- **No background navigation** — browser tabs throttle when hidden; voice may not fire. Document this as a Stage-21-style limitation; do not claim hands-free background use.

## Acceptance Criteria

- With voice guidance enabled and a route loaded, crossing the 200 m radius of the next maneuver speaks the early instruction once.
- The mute button stops all speech immediately and prevents further speech until unmuted.
- On a browser without `speechSynthesis`, the Settings panel shows "Voice guidance unavailable in this browser" and the feature is disabled.
- A vitest case verifies that a higher-priority immediate instruction pre-empts a queued early instruction.
- A vitest case verifies the same maneuver ID is not spoken twice in a row.
- The README's Stage 21 limitations entry is updated: "voice guidance is available when `speechSynthesis` is supported; background navigation is still not provided."

## Open Questions

- Should voice guidance also announce the trip destination on `Start live GPS`? Propose yes, as a single "Navigating to {saved place name}." utterance.
- Should we support user-edited instruction templates? Defer to a future tier; v1 ships fixed templates per locale.
