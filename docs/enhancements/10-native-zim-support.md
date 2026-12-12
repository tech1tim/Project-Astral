# 10 — Native ZIM support

**Tier:** 3 · **Effort:** L (1–2 weeks) · **Depends on:** Knowledge module, `content-parser.ts` · **Status:** Proposed

## Problem

Stage 3: "Astral does not currently parse ZIM archives itself. To use a ZIM encyclopedia, install and run Kiwix Serve locally." This external dependency breaks the offline-first, self-contained promise. ZIM is the standard offline-encyclopedia format (Wikipedia, Stack Exchange, Project Gutenberg).

## Goals & Non-Goals

**Goals**
- Import a `.zim` file and browse/search its articles in-app, with no external service.
- Store the archive locally (or reference by path on desktop to save space).
- Integrate ZIM search into the module search (`Ctrl+K`/`Cmd+K`).

**Non-Goals**
- Editing or authoring ZIM files.
- Streaming remote ZIM (local files only for v1).
- Removing the Stage 3 Kiwix link (keep as a fallback).

## Proposed Design

1. **Reader** — use `@openzim/libzim-wasm` (or the `libzim` WASM build used by kiwix-js) to read a local `.zim` file: list articles, fetch article HTML by URL/path, and run full-text search via the ZIM search API.
2. **Storage** — web build: store the `.zim` blob in IndexedDB (gated by size; warn above e.g. 2 GB). Desktop build: store a path reference and stream from disk via a Tauri command (avoids duplicating a 20 GB Wikipedia file in storage).
3. **Reader view** — render ZIM article HTML in a sandboxed iframe with the existing CSP; rewrite internal ZIM links to in-app navigation; sanitize scripts.
4. **Search** — surface ZIM article titles + search results in the global module search, alongside imported documents.

## New Files & Modules

- `src/zim-reader.ts` — wraps the WASM libzim: open, list, getArticle, search.
- `src/zim-store.ts` — storage (IndexedDB blob or desktop path ref).
- `src/zim-view.ts` — article rendering + link rewriting + sandbox.
- UI in Knowledge page: "Import ZIM".

## Data Model / API Changes

- New IndexedDB store `zim-archives`: `{ id, name, blobOrPath, size, articleCount, source }`.
- Module-search index includes ZIM article titles.
- `src-tauri/src/zim.rs` — desktop path-based streaming + Tauri commands.

## Library Choices

- **`@openzim/libzim-wasm`** — official WASM build of libzim. Alternative: the kiwix-js pure-JS reader — lighter and dependency-free but slower and less complete. Recommend the WASM build for correctness; fall back to kiwix-js if bundle size is a blocker.
- **Sanitization:** DOMPurify for article HTML before rendering (new small dependency).

## Integration Points

- Knowledge page import UI gains "Import ZIM".
- Module search returns matching ZIM article titles.
- Stage 9 vault: ZIM archive references (paths/ids) included; blobs optionally excluded by size.
- Stage 15 storage diagnostics: show ZIM archive sizes.
- `vite.config.ts` `manualChunks`: add a `zim-engine` chunk, lazy-loaded when a ZIM is opened.

## Effort Estimate

- WASM libzim integration + open/list/getArticle: 3d
- Storage (web blob + desktop path) + Tauri commands: 2d
- Article rendering + link rewriting + sanitization: 2d
- Search integration + module-search wiring: 1.5d
- Tests + docs: 1.5d

Total ≈ 10 days (L).

## Risks & Tradeoffs

- **WASM size/perf:** libzim WASM is non-trivial; lazy-load only when a ZIM is opened (new `zim-engine` chunk in `vite.config.ts`).
- **Large archives:** a 20 GB Wikipedia ZIM in IndexedDB is impractical; the desktop path-ref path is essential. Document the web/desktop difference.
- **HTML safety:** ZIM article HTML must be sanitized. Mitigation: DOMPurify + sandboxed iframe + strict CSP.
- **Search scale:** ZIM full-text search over a huge archive is slow; show progress and cap the result count.

## Acceptance Criteria

- Importing a `.zim` file lets the user browse articles in-app with no Kiwix Serve.
- Internal article links navigate within the app.
- Module search returns matching ZIM article titles.
- The desktop build can reference a large ZIM by path without copying it into storage.
- Article HTML is sanitized (a script-injection test article is rendered inert).

## Open Questions

- WASM libzim vs. kiwix-js reader — decide based on bundle-size budget.
- Whether to keep the existing Kiwix-Server link alongside native import (recommend: keep both; the link serves users who already run Kiwix).
