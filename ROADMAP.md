# Project Astral — Enhancement Roadmap

This document indexes twenty-nine proposed enhancements, grouped into six tiers, each with a dedicated technical design under [`docs/enhancements/`](./docs/enhancements/). Every entry ties back to a limitation explicitly documented in the project README's per-stage notes, so nothing here is speculative scope creep — these are the gaps the maintainers already named.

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

## Tier 4 — Local intelligence (search, geocoding, navigation)

| # | Enhancement | Closes (stage) | Effort | Depends on |
|---|---|---|---|---|
| 11 | [Reverse geocoding (coordinates → nearest place)](docs/enhancements/11-reverse-geocoding.md) | Stage 6 reverse geocoding not implemented | S | Stage 6 |
| 12 | [Fuzzy typo-tolerant lexical search](docs/enhancements/12-fuzzy-search.md) | Stage 6 fuzzy typo correction not implemented | S | Stage 17 |
| 16 | [Turn-by-turn voice guidance](docs/enhancements/16-voice-guidance.md) | Stage 21 no spoken guidance | M | Stage 21 |
| 17 | [Automatic rerouting on deviation](docs/enhancements/17-automatic-rerouting.md) | Stage 21 no automatic rerouting | M | Stage 21, #16 |
| 18 | [Valhalla and GraphHopper routing engine support](docs/enhancements/18-valhalla-graphhopper.md) | Stage 21 OSRM-only | L | Stage 21 |
| 19 | [Offline elevation profile & hillshade](docs/enhancements/19-elevation-profile.md) | Stage 24 elevation unavailable for browser-GPS trips | L | Stage 23/24, #18 |

## Tier 5 — Sync, collaboration & platform reach

| # | Enhancement | Closes (stage) | Effort | Depends on |
|---|---|---|---|---|
| 13 | [CRDT-based peer sync over WebRTC](docs/enhancements/13-crdt-peer-sync.md) | Stage 9 no peer-to-peer sync | XL | Stage 9, WebRTC |
| 14 | [WebDAV / Nextcloud sync target](docs/enhancements/14-webdav-sync.md) | Stage 9 no cloud storage | L | Stage 9 |
| 15 | [Conflict resolution UI for sync & restore](docs/enhancements/15-conflict-resolution-ui.md) | Stage 9 no conflict resolution | M | #13, #14, Stage 9 |
| 20 | [Local AI tool calling (function calling)](docs/enhancements/20-ai-tool-calling.md) | Stage 18 model cannot act on Astral's behalf | L | Stage 18 |
| 21 | [Multi-model routing for local AI](docs/enhancements/21-multi-model-routing.md) | Stage 18 one model per conversation | M | Stage 18 |
| 22 | [Conversation branching and forks](docs/enhancements/22-conversation-branching.md) | Stage 18 linear history only | M | Stage 18 |
| 23 | [Local Whisper transcription for voice notes](docs/enhancements/23-whisper-transcription.md) | Stage 3 no audio import path | L | Stage 3, Stage 18 |
| 24 | [PWA + service worker for installable offline web app](docs/enhancements/24-pwa-service-worker.md) | Web build not installable, no offline shell | M | Stage 28, Vite |
| 25 | [Internationalization (i18n) framework](docs/enhancements/25-i18n-framework.md) | UI English-only, no translation path | M | — |
| 26 | [WebAuthn for app unlock](docs/enhancements/26-webauthn-unlock.md) | Stage 13 password-only unlock friction | M | Stage 13 |
| 27 | [Speech-to-text input (voice prompts for Local AI)](docs/enhancements/27-voice-input.md) | Stage 18 chat is text-only | S | Stage 18, #23 |

## Tier 6 — Content & learning (making Astral useful on day one)

| # | Enhancement | Closes | Effort | Depends on |
|---|---|---|---|---|
| 28 | [Curated Offline Knowledge Library (Astral Shelf)](docs/enhancements/28-curated-offline-library.md) | Empty-container problem: no starter content | M | Stage 3, Stage 7 |
| 29 | [Offline Study Tools (Astral Study)](docs/enhancements/29-offline-study-tools.md) | No active-recall / spaced-repetition / annotation tools | L | Stage 7, Stage 18, #28 |

Tier 6 fills the gap between "Astral is a platform" and "Astral is useful on day one." Tiers 1–5 add capabilities to the container; Tier 6 fills it with curated, freely-licensed content (#28) and gives the user tools to study that content actively (#29). This PR ships the curated book catalog (`docs/shelf-catalog.json` + `docs/shelf-catalog.md`) alongside the two design docs — the catalog is real, with 22 verified entries across 6 categories (survival, automotive, electronics & gadget repair, mechanics & workshop, study & learning, reference) sourced from Project Gutenberg, OpenStax, Wikimedia Commons, iFixit, and Wikibooks.

## Recommended sequencing

If only one is done first, **#01 (chunk-level RAG)** delivers the most leverage on the project's headline "local AI + your documents" promise. A pragmatic order that respects dependencies:

1. **#07** (e2e tests) — establish the safety net before large changes.
2. **#01** (chunk-level RAG) — highest product leverage, builds on existing infra.
3. **#02** (OCR) — unblocks the most common knowledge-library use case.
4. **#06** (signed releases + updater) — unblocks distribution.
5. **#08** (first-run wizard) — surfaces everything above to new users.
6. **#03 → #04 → #10** — maps and ZIM are larger and parallelizable.
7. **#05** (encryption at rest) and **#09** (plugin API) — deep and foundational; schedule deliberately.

### Tier 4 / Tier 5 sequencing

The Tier 4 / Tier 5 entries (#11–#27) extend the roadmap with local-intelligence and sync/platform work. They are designed to compose with the original tiers without forcing a rewrite:

- **Quick wins first:** #11 (reverse geocoding) and #12 (fuzzy search) are both S-sized and touch only existing modules.
- **Navigation stack:** #16 (voice) → #17 (rerouting) → #18 (multi-engine routing) → #19 (elevation). Each is independently shippable; together they close the Stage 21 navigation gap end-to-end.
- **Sync stack:** #13 (peer sync) and #14 (WebDAV) are independent transport layers; #15 (conflict UI) depends on at least one of them landing.
- **AI stack:** #20 (tools) → #21 (multi-model) → #22 (branching) → #27 (voice input). #23 (Whisper) is a prerequisite for #27 and unblocks audio knowledge import independently.
- **Platform stack:** #24 (PWA), #25 (i18n), #26 (WebAuthn) are independent and can be parallelised across contributors.

### Tier 6 sequencing

- **#28 (Astral Shelf)** first — it fills the library with content and has no hard dependency beyond the existing Stage 3/7 import pipeline. The catalog ships in this PR.
- **#29 (Astral Study)** after #28 — study tools need content to study; the shelf provides it. #29's AI-generated flashcards also depend on #20 (tool calling), but manual flashcards work without it.

## Status

All entries are **proposed**. Tiers 1–3 (#01–#10) add documentation only — no source code or behavior changes. Each doc is intended to become the basis for a separate implementation PR.

Tier 4 entry **#11 (reverse geocoding)** is shipped as working code (`src/reverse-geocoder.ts` + `tests/reverse-geocoder.test.ts`), demonstrating the design-doc-to-implementation pipeline.

Tier 6 entry **#28 (Astral Shelf)** ships its curated catalog (`docs/shelf-catalog.json` + `docs/shelf-catalog.md`) in this PR — the 22-book, 6-category manifest is real content, ready for the downloader module to consume. The downloader (`src/shelf/`) and study tools (`src/study/`) remain to be implemented in follow-up PRs.

All other entries remain documentation-only pending separate implementation PRs.

## Relationship to the README stage notes

The README's per-stage "limitations" sections are the source of truth for the gaps addressed here. These designs do not contradict the documented stage contracts; they propose how to lift specific, named limitations while keeping the project's offline-first, privacy-first, and honesty-about-status principles intact.

Tier 6 (#28–#29) addresses a different kind of gap: not a per-stage limitation, but the platform-level gap that Astral ships as an empty container. The README's goals section names "personal knowledge library, offline reference material" as headline use cases; #28 makes that real on first install, and #29 gives users tools to learn from it.
