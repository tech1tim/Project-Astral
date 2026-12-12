# 02 — OCR for scanned PDFs

**Tier:** 1 · **Effort:** M (3–5 days) · **Depends on:** Stage 3 `src/content-parser.ts`, `pdfjs-dist` · **Status:** Proposed

## Problem

The README (Stage 3) states: "PDF text extraction does not perform OCR; scanned/image-only PDFs may have no searchable text." The Stage 4 / Stage 8 retrieval and chat features therefore see nothing from the most common knowledge-library input — scanned reference material. The existing 50 MB import limit and 12-million-character extracted-text limit still apply.

## Goals & Non-Goals

**Goals**
- Detect when a PDF page yields little/no text (likely scanned) and offer OCR as an opt-in step.
- Run OCR fully locally in the browser/desktop webview; no upload.
- Make OCR text first-class: stored alongside extracted text, searchable, citable.

**Non-Goals**
- OCR for non-PDF formats (raw images, TIFF).
- Layout or table reconstruction (text-only, matching the existing extraction contract).
- Replace `pdfjs-dist` rendering.

## Proposed Design

Add an OCR stage to the existing `content-parser.ts` PDF pipeline:

1. **Detection** — after `pdfjs-dist` extraction, if a page's text length is below a threshold (e.g. < 50 chars) and the page has a renderable image, flag it as `lowText`.
2. **Opt-in** — in the import flow, if any page is flagged, prompt the user: "N pages look scanned. Run OCR? (slower)". Default off to preserve import speed.
3. **Render → OCR** — for each flagged page, render it to a canvas at ~200–300 DPI via `pdfjs-dist` `page.render`, pass the canvas to `tesseract.js`, append recognized text to the document's extracted text with a page marker.
4. **Progress & cancel** — streaming progress per page; `AbortController` to cancel (mirrors Stage 4 generation abort).
5. **Storage** — OCR'd text is stored identically to extracted text in `knowledge-store.ts`; a flag `ocrApplied: true` and `ocrPageCount` recorded for transparency.

## New Files & Modules

- `src/ocr-engine.ts` — wraps `tesseract.js`: lazy worker init, page canvas → text, progress callbacks, cancel.
- Extend `content-parser.ts` `extractPdf()` to call into OCR for flagged pages when enabled.

## Data Model / API Changes

- `knowledge-store.ts` document record gains optional fields: `ocrApplied: boolean`, `ocrPageCount: number`, `ocrLang: string`.
- No schema migration for existing records (fields default to absent/false).

## Library Choices

- **`tesseract.js`** (WASM, ships language data on demand). Chosen because it runs offline in-browser, matches the project's no-upload ethos, and needs no Rust changes. Alternative: a Tauri-side Rust binding (`tesseract`/`leafwing`) — faster but adds a heavy native dependency and breaks web-build parity; **not recommended** for parity reasons.
- Language data is fetched on first OCR use and cached in IndexedDB/cache; surface a one-time download prompt.

## Integration Points

- Import UI in `main.ts` Knowledge/Library pages: surface the OCR prompt.
- Stage 12 Low Resource profile: disable the OCR prompt (too heavy).
- Stage 15 storage diagnostics: include OCR language-data cache size.
- `vite.config.ts` `manualChunks`: add an `ocr-engine` chunk so the WASM core stays out of the initial load.

## Effort Estimate

- OCR engine wrapper + tests: 1.5d
- Detection heuristic + import-flow prompt: 1d
- Render → OCR wiring + progress/cancel: 1.5d
- Language-data caching + docs: 1d

Total ≈ 5 days (M).

## Risks & Tradeoffs

- **Speed:** OCR is slow (~seconds/page). Mitigation: opt-in, per-page progress, cancel, and only flagged pages.
- **WASM size:** `tesseract.js` core + language files add weight; load lazily and exclude from the initial Vite chunk.
- **Accuracy:** on poor scans, output is noisy. The README already warns that generated citations are not independently verified; keep that contract.

## Acceptance Criteria

- Importing a scanned PDF with OCR enabled produces searchable text where Stage 3 produced none.
- OCR can be cancelled mid-run and partial text is discarded cleanly.
- OCR is never run without an explicit user opt-in.
- A vitest case covers the detection threshold and the `ocrApplied` flag.

## Open Questions

- Default OCR language (propose `eng`; UI to add more).
- DPI sweet spot for accuracy vs. speed (propose 250 pending tests).
