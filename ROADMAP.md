# Project Astral — Enhancement Roadmap

This document indexes ten proposed enhancements, grouped into three tiers, each with a dedicated technical design under [`docs/enhancements/`](./docs/enhancements/). Every entry ties back to a limitation explicitly documented in the project README's per-stage notes, so nothing here is speculative scope creep — these are the gaps the maintainers already named.

## How to read this roadmap

Each design doc follows the same structure: **Problem, Goals & Non-Goals, Proposed Design, New Files & Modules, Data Model / API Changes, Library Choices, Integration Points, Effort Estimate, Risks & Tradeoffs, Acceptance Criteria, Open Questions.**

Effort is sized on a rough T-shirt scale for a single contributor familiar with the codebase: **S** ≈ 1–2 days, **M** ≈ 3–5 days, **L** ≈ 1–2 weeks, **XL** ≈ 2+ weeks.

## Tier 1 — Close the biggest documented feature gaps

| # | Enhancement | Closes (stage) | Effort | Depends on |
|---|---|---|---|---|
| 01 | [Chunk-level vector retrieval (real RAG)](docs/enhancements/01-chunk-level-vector-retrieval.md) | Stage 8 one-embedding-per-doc | L | Ollama, Stage 8 |
| 02 | [OCR for scanned PDFs](docs/enhancements/02-ocr-scanned-pdfs.md) | Stage 3 no-OCR gap | M | Stage 3, content-parser |
| 03 | [PMTiles / vector tile support](docs/enhancements/03-pmtiles-vector-tiles.md) | Stage 5 vector MBTiles rejected | L | Maps module |
| 04 | [Bounded map-region downloader](docs/enhancements/04-map-region-downloader.md) | Stage 5 no downloader | L | #03, OSM tile policy |

## Tier 2 — Robustness & trust (fits the privacy-first ethos)

| # | Enhancement | Closes (stage) | Effort | Depends on |
|---|---|---|---|---|
| 05 | [Encrypted storage at rest](docs/enhancements/05-encrypted-storage-at-rest.md) | Stage 13 lock≠encryption | XL | IndexedDB, Tauri Rust |
| 06 | [Signed releases + in-app updater](docs/enhancements/06-signed-releases-updater.md) | No signed installers (Stage 27/28) | M | Tauri updater, CI |
| 07 | [End-to-end tests (Playwright)](docs/enhancements/07-end-to-end-tests.md) | Stage 14 missing e2e | M | Vitest, CI |

## Tier 3 — Ecosystem & reach

| # | Enhancement | Closes (stage) | Effort | Depends on |
|---|---|---|---|---|
| 08 | [First-run setup wizard](docs/enhancements/08-first-run-setup-wizard.md) | Multi-service setup burden | M | Ollama, OSRM, MBTiles |
| 09 | [Plugin / module API](docs/enhancements/09-plugin-module-api.md) | Hardcoded modules | XL | Tauri commands |
| 10 | [Native ZIM support](docs/enhancements/10-native-zim-support.md) | External Kiwix dependency (Stage 3) | L | Knowledge module |

## Recommended sequencing

If only one is done first, **#01 (chunk-level RAG)** delivers the most leverage on the project's headline "local AI + your documents" promise. A pragmatic order that respects dependencies:

1. **#07** (e2e tests) — establish the safety net before large changes.
2. **#01** (chunk-level RAG) — highest product leverage, builds on existing infra.
3. **#02** (OCR) — unblocks the most common knowledge-library use case.
4. **#06** (signed releases + updater) — unblocks distribution.
5. **#08** (first-run wizard) — surfaces everything above to new users.
6. **#03 → #04 → #10** — maps and ZIM are larger and parallelizable.
7. **#05** (encryption at rest) and **#09** (plugin API) — deep and foundational; schedule deliberately.

## Status

All entries are **proposed**. This PR adds documentation only — no source code or behavior changes. Each doc is intended to become the basis for a separate implementation PR.

## Relationship to the README stage notes

The README's per-stage "limitations" sections are the source of truth for the gaps addressed here. These designs do not contradict the documented stage contracts; they propose how to lift specific, named limitations while keeping the project's offline-first, privacy-first, and honesty-about-status principles intact.
