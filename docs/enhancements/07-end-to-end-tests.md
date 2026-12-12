# 07 — End-to-end tests (Playwright)

**Tier:** 2 · **Effort:** M (3–5 days) · **Depends on:** Vitest suite (Stage 14), CI · **Status:** Proposed

## Problem

Stage 14: tests "do not yet provide full browser end-to-end coverage... IndexedDB failure simulation, encrypted-backup fuzzing, or native desktop interaction tests." Unit tests cover deterministic search/graph logic only. Critical user flows (import → search → backup → restore) are unguarded against regressions.

## Goals & Non-Goals

**Goals**
- Cover the critical web-build paths with Playwright e2e: document import + search, map MBTiles import + offline render, Ollama chat (mocked), and backup create + restore round-trip.
- Run in CI on every PR (web build; desktop e2e is a later phase).
- Simulate IndexedDB quota/failure.

**Non-Goals**
- Screen-reader certification (accessibility audit is separate).
- Native desktop (Tauri) e2e (requires a different harness; phase 2).
- Visual regression testing (add later if needed).

## Proposed Design

1. **Harness** — Playwright launches a `vite preview` of the production build (`npm run build && npm run preview`) on a deterministic port; tests run against that.
2. **Fixtures** — small sample files (a 2-page PDF, a tiny MBTiles, a CSV gazetteer) committed under `tests/e2e/fixtures/`.
3. **Critical-path specs:**
   - `knowledge.spec.ts` — import PDF → appears in list → search hits extracted text → reader opens.
   - `maps.spec.ts` — import MBTiles → "Load offline" renders tiles (assert tile/canvas present) → saved-place marker appears.
   - `local-ai.spec.ts` — with Ollama mocked via Playwright route interception on `127.0.0.1:11434`, connect → send message → streamed token appears → stop cancels.
   - `backup.spec.ts` — create encrypted backup → wipe IndexedDB → restore from file → documents reappear.
4. **IndexedDB failure simulation** — a Playwright init script that wraps IndexedDB to throw on quota-exceeding writes; assert the app surfaces a graceful error rather than crashing.
5. **CI job** — an `e2e` job in `ci.yml` running after the build job.

## New Files & Modules

- `tests/e2e/` — `playwright.config.ts`, `knowledge.spec.ts`, `maps.spec.ts`, `local-ai.spec.ts`, `backup.spec.ts`, `fixtures/`.
- `package.json` devDependencies: `@playwright/test`; script `"test:e2e": "playwright test"`.

## Data Model / API Changes

None.

## Library Choices

- **Playwright** — cross-browser, reliable, good API for route mocking. Alternative: Cypress (rejected — single browser, heavier). Playwright also has a Tauri experiment for later desktop e2e.
- **Mocking Ollama:** Playwright `page.route` intercepting `/api/tags` and `/api/chat` with canned streaming responses.

## Integration Points

- CI `ci.yml`: add an `e2e` job depending on the web build job.
- `npm test` (unit) and `npm run test:e2e` remain separate scripts; CI runs both.

## Effort Estimate

- Playwright install + config + preview harness: 1d
- knowledge + maps specs: 1.5d
- local-ai (mocked Ollama) + backup specs: 2d
- IndexedDB failure sim + CI job: 1d
- Docs + flake-hardening: 0.5d

Total ≈ 6 days (M).

## Risks & Tradeoffs

- **Flakiness** from async IndexedDB/timing. Mitigation: Playwright auto-waiting, deterministic fixtures, retry in CI (max 2).
- **CI time** increases (~2–3 min). Acceptable; gate only on PRs to `main`.
- **Maintenance** when UI changes. Mitigation: rely on stable roles/text, not brittle selectors; the project already targets keyboard-accessible UI (Stage 14).

## Acceptance Criteria

- `npm run test:e2e` passes locally against `npm run preview`.
- The CI e2e job is green on a clean PR.
- A deliberate regression (break search) fails a spec.
- The IndexedDB quota-failure sim surfaces a graceful error, not a crash.

## Open Questions

- Run e2e against Chromium only in CI, or also Firefox? (Recommend Chromium-only in CI for speed; multi-browser locally.)
- Phase-2 desktop e2e via `tauri-driver`/Playwright Tauri experiment — schedule separately.
