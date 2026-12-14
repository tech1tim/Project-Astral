# 28 — Curated Offline Knowledge Library (Astral Shelf)

**Tier:** 6 · **Effort:** M (3–5 days) · **Depends on:** Stage 3 (`src/content-parser.ts`), Stage 7 (Library) · **Status:** Proposed

## Problem

Astral's knowledge library (Stage 3 / Stage 7) is an empty container. After install, the user must find, evaluate, and import their own documents before the platform is useful. For the headline use cases the README names — "personal knowledge library, offline reference material" — there is no starter content. A user who installs Astral to study, learn practical skills, or have offline reference for survival, gadget repair, or automotive maintenance gets an empty page and must solve the content-sourcing problem themselves.

This is the single biggest gap between "Astral is a platform" and "Astral is useful on day one." The existing enhancement roadmap (#01–#27) adds capabilities to the container but does not fill it.

## Goals & Non-Goals

**Goals**
- Ship a curated catalog of **freely-licensed books** as a versioned JSON file in the repository.
- Cover the categories the project README and the requesting user named: survival & preparedness, automotive repair, electronics & gadget repair, mechanics & workshop, study & learning, and general reference.
- Provide a one-click **"Download Astral Shelf"** action that fetches every catalog entry and stores it as a normal knowledge-library record (reusing Stage 3 / Stage 7 storage, search, and reader).
- Respect every source's license: store attribution metadata per book; surface license and source URL in the reader; never strip or alter license text.
- Work fully offline after the initial download. The catalog itself ships in the repo; the books download on first run.
- Support **partial download** — the user can pick categories or individual titles, and resume an interrupted download.
- Keep the catalog maintainable: each entry has a stable `id`, a `source` URL, a `license` field, and a `lastVerified` date so stale links can be found and fixed.

**Non-Goals**
- Bundle copyrighted books. Every entry must be public domain, Creative Commons, or another license that permits free redistribution.
- Replace Project Gutenberg, OpenStax, Wikibooks, or iFixit as sources. Astral is a consumer of those sources, not a mirror.
- Auto-update books in the background. The catalog is versioned with the app; the user can re-download the shelf to get any updated entries.
- Sell or paywall content.
- Ship the books inside the repo binary. The repo ships the catalog; books are fetched on demand to keep the repo small and respect sources that prefer direct downloads.

## Proposed Design

### Catalog file

A new file `docs/shelf-catalog.json` is checked into the repository. It is the single source of truth for the curated shelf. Structure:

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-14T00:00:00Z",
  "categories": [
    {
      "id": "survival",
      "name": "Survival & Preparedness",
      "description": "Wilderness survival, first aid, emergency preparedness."
    },
    // ... automotive, electronics-repair, mechanics-workshop, study-learning, reference
  ],
  "books": [
    {
      "id": "fm21-76-survival",
      "title": "U.S. Army Survival Manual FM 21-76",
      "author": "U.S. Department of the Army",
      "category": "survival",
      "description": "The standard field manual on survival in all environments...",
      "source": "https://commons.wikimedia.org/wiki/File:FM_3-05.70_(FM_21-76)_Survival_-_May_2002.pdf",
      "sourceType": "pdf",
      "format": "pdf",
      "license": "Public Domain (U.S. Government work)",
      "licenseUrl": "https://www.usa.gov/government-works",
      "language": "en",
      "sizeEstimateBytes": 12000000,
      "lastVerified": "2026-12-14"
    },
    // ... 40–80 more entries
  ]
}
```

The full catalog with real entries is included in this PR as `docs/shelf-catalog.json` and a human-readable companion `docs/shelf-catalog.md`.

### Downloader module

`src/shelf/downloader.ts`:

1. **Fetch** — for each selected book, `fetch(book.source)` to get the file blob. Handle HTTP redirects, 404s, and CORS (some sources like Wikimedia and Project Gutenberg send permissive CORS headers; OpenStax serves from a CDN; for sources that do not, the Tauri HTTP plugin is used in the desktop build).
2. **Import** — feed the blob into the existing `content-parser.ts` extraction pipeline (PDF.js for PDFs, the EPUB parser for EPUBs, etc.). The book becomes a normal `knowledge-store` record with `type: "shelf-book"`, the original file retained, and extracted text searchable.
3. **Attribution** — store `book.license`, `book.licenseUrl`, `book.source`, and `book.author` in the record's metadata. The reader displays these alongside the title.
4. **Progress** — emit per-book progress events (`queued`, `downloading`, `extracting`, `done`, `error`) for the UI to render a progress list.
5. **Resume** — a `shelfDownloadState` record in `astral-preferences` tracks which book IDs have been downloaded; re-running "Download shelf" skips completed entries and retries failed ones.
6. **Cancel** — an `AbortController` per book; the user can cancel the whole batch or individual downloads.

### Catalog loader

`src/shelf/catalog.ts`:

1. Loads `docs/shelf-catalog.json` via `fetch('/shelf-catalog.json')` in the browser build (Vite copies it to `dist/`), or via the Tauri asset protocol in the desktop build.
2. Validates the schema; logs and skips entries with missing required fields.
3. Exposes `getCategories()`, `getBooksByCategory(id)`, `getBook(id)`, and `getCatalogStats()` (total books, total estimated size, per-category counts).

### UI

A new **Shelf** section in the primary navigation (or a panel inside the existing Library module — propose a top-level entry to match the user's mental model of "the shelf" as distinct from "my imported documents"):

- Category cards with book count and estimated download size.
- Per-category checkbox to select/deselect all books in that category.
- Per-book row: title, author, license badge, size, download status.
- A "Download selected" button and a "Download entire shelf" button.
- A "Storage impact" estimate before download (reusing Stage 15 storage diagnostics).
- After download, shelf books appear in the normal Library list with a "Shelf" badge, and are searchable via Stage 17 search and retrievable via Stage 8 semantic search.

## New Files & Modules

- `docs/shelf-catalog.json` — the curated catalog (shipped in this PR).
- `docs/shelf-catalog.md` — human-readable companion with descriptions and source links.
- `src/shelf/catalog.ts` — catalog loader and validator.
- `src/shelf/downloader.ts` — fetch, extract, store, progress, resume.
- `tests/shelf/catalog.test.ts` — schema validation, category lookup, stats.
- `tests/shelf/downloader.test.ts` — mocked fetch, partial download, resume, cancel.

## Data Model / API Changes

- `knowledge-store` record gains `type: "shelf-book"` as a valid value and optional `shelfMetadata: { license, licenseUrl, source, category, catalogId }`.
- No IndexedDB schema migration; existing records' `type` field already accepts new values.
- `astral-preferences` gains `shelfDownloadState: { downloaded: string[], failed: string[], lastRunAt: string }`.
- No changes to the Stage 9 vault format — shelf books are normal records and back up like any other.

## Library Choices

- **HTTP:** native `fetch` in the browser; Tauri HTTP plugin in the desktop build for sources that don't send CORS headers.
- **Extraction:** reuse existing `content-parser.ts` (PDF.js, EPUB parser, DOCX parser). No new dependency.
- **No bundling of books in the repo.** The catalog is ~20 KB of JSON; the books total ~500 MB–2 GB depending on selection and are fetched on demand.

## Integration Points

- Library module → shelf books appear alongside user-imported documents with a "Shelf" badge.
- Stage 17 search → shelf books are searchable like any text document.
- Stage 8 semantic search → shelf books are embedded (one embedding per book until #01 chunk-level RAG lands).
- Stage 18 Local AI → "Use my documents" can pull shelf book excerpts as context.
- `#29` Offline Study Tools → pre-built deck and quiz templates reference shelf book IDs.
- Stage 15 storage diagnostics → surface shelf download size separately.
- Stage 12 performance profiles → shelf download runs at low concurrency in Power Saver / Low Resource.

## Effort Estimate

- Catalog curation (sourcing, verifying licenses, writing descriptions): 1.5d
- `catalog.ts` + tests: 0.5d
- `downloader.ts` + progress + resume + tests: 2d
- Shelf UI (category cards, per-book rows, progress): 1.5d
- License attribution in reader + docs: 0.5d

Total ≈ 6 days (M). The catalog curation is the variable cost; the initial catalog in this PR has ~30 verified entries and is designed to grow.

## Risks & Tradeoffs

- **Link rot:** Project Gutenberg, OpenStax, Wikimedia, and iFixit are stable, but individual URLs can change. Mitigation: `lastVerified` date per entry; CI job (future tier) checks all URLs monthly and opens an issue on 404.
- **License compliance:** a book that is public domain in the US may not be in other jurisdictions. Mitigation: store `license` and `licenseUrl` per entry; surface in the reader; document that the user is responsible for their jurisdiction. Do not strip license text from any file.
- **Source CORS:** Project Gutenberg and Wikimedia send permissive CORS headers; some sources may not. Mitigation: Tauri HTTP plugin for desktop; document that browser-only users may need to download some books manually if CORS blocks them.
- **Storage size:** a full shelf download is ~500 MB–2 GB. Mitigation: per-category selection; storage-impact estimate before download; warning if estimated size exceeds 80% of available quota (Stage 15).
- **Content quality:** public-domain automotive books are from the early 1900s and describe pre-modern vehicles. Mitigation: description text is honest about era; the catalog includes modern OpenStax textbooks for current science/math; iFixit guides (CC BY-NC-SA) cover modern gadgets but are referenced, not bundled, because they require a separate Kiwix ZIM download.
- **No automatic refresh:** the catalog is versioned with the app. A user who wants the latest OpenStax edition must update Astral and re-download. Document this.

## Acceptance Criteria

- `docs/shelf-catalog.json` exists with at least 25 verified entries across the 6 categories.
- Every entry has a non-empty `title`, `author`, `source`, `license`, `licenseUrl`, and `lastVerified` field.
- The Shelf UI shows categories with book counts and estimated sizes.
- "Download entire shelf" fetches every entry and creates a knowledge-library record for each, with the original file and extracted text.
- A shelf book is searchable via Stage 17 search after download.
- The reader shows the license and source URL for every shelf book.
- An interrupted download can be resumed; completed books are not re-downloaded.
- A vitest case verifies the catalog schema (required fields, valid category IDs, non-empty sources).
- A vitest case verifies the downloader creates records and emits progress events (with `fetch` mocked).
- The README mentions the Astral Shelf and its source licenses.

## Open Questions

- Top-level "Shelf" nav entry, or a panel inside Library? Propose top-level for discoverability; revisit if it clutters the nav.
- Should the catalog ship inside the npm bundle (always available) or as a separate fetch on first shelf open? Propose inside the bundle — it is ~20 KB and avoids a network dependency to see the catalog.
- Should we offer a "Shelf RSS" for catalog updates, or tie catalog version to app version? Propose app version for v1; RSS is a future tier.
- Should iFixit guides be bundled via a Kiwix ZIM download flow (Stage 3 already supports pointing at Kiwix), or referenced as external links? Propose reference + Kiwix integration; do not bundle iFixit content directly.
