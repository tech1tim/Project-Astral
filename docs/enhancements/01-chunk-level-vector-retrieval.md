# 01 — Chunk-level vector retrieval (real RAG)

**Tier:** 1 · **Effort:** L (1–2 weeks) · **Depends on:** Ollama, Stage 8 (`src/vector-index.ts`) · **Status:** Proposed

## Problem

Stage 8 (`src/vector-index.ts`) stores **one embedding per document**, computed from the title + metadata + up to ~12,000 characters of extracted text. The README's Stage 8 limitations state plainly: "it is not chunk-level retrieval" and the index must be rebuilt manually after any change. As a result, "document-grounded" chat (Stage 4 / Stage 18) attaches whole-document excerpts ranked by keyword overlap, not the most relevant passage. For documents longer than the excerpt budget, the correct passage is frequently outside the attached context.

## Goals & Non-Goals

**Goals**
- Split each imported document into retrievable chunks and embed each independently.
- Retrieve the top-k most similar chunks (not whole documents) for chat context and semantic search.
- Persist the index incrementally (re-embed only changed chunks on edit).
- Stay fully local: Ollama `/api/embed` only, no external embedding API.

**Non-Goals**
- Replace TF-IDF lexical search (kept as fallback).
- Build a hosted or shared vector index.
- Cross-device sync of vectors (Stage 9 vault transfer remains the transfer path).

## Proposed Design

Introduce a chunking layer between `content-parser.ts` (extraction) and `vector-index.ts` (embedding):

1. **Chunking** — token-bounded sliding windows (~400 tokens, 50-token overlap) produced from the extracted text. Sentences are kept intact where possible via a cheap sentence-boundary split.
2. **Embedding** — batched calls to Ollama `POST /api/embed` (already used by Stage 8), one request per chunk, with a small concurrency limit (e.g. 3) to avoid saturating the local model.
3. **Storage** — a new IndexedDB object store `chunks` keyed by `{docId, chunkIndex}`, each record holding the chunk text, token span, embedding (`Float32Array`), and a content hash for change detection.
4. **Retrieval** — cosine similarity against the query embedding, top-k (default 5, configurable by performance profile — Stage 12). Results carry `docId`, `chunkIndex`, text, and score.
5. **Index maintenance** — on document import/edit, chunk the text, hash each chunk, re-embed only chunks whose hash changed; delete chunks for removed documents.

## New Files & Modules

- `src/chunker.ts` — token-aware sliding-window chunker with sentence-boundary preference.
- `src/vector-store.ts` — IndexedDB CRUD for the `chunks` store + cosine search.
- `src/retriever.ts` — orchestrates query embedding → top-k retrieval → context assembly (replaces the ad-hoc Stage 8 single-embedding path used by Local AI).

## Data Model / API Changes

- New IndexedDB database `astral-vectors-v2` (or bump the existing Stage 8 db) with store `chunks`: `{ docId, chunkIndex, text, tokenStart, tokenEnd, hash, embedding }`, index on `docId` and `hash`.
- Keep the existing per-document embedding record as a document-level summary for the topic graph (Stage 8 graph stays lexical).
- `vector-index.ts` exposes `buildIndex(docId)`, `search(query, k)`, `removeDoc(docId)`.

## Library Choices

- **Embedding:** existing Ollama `/api/embed` + `nomic-embed-text`. No new dependency.
- **Similarity:** pure-JS cosine over `Float32Array` is fine for thousands of chunks. If the index grows beyond ~50k chunks, layer in `hnswlib-wasm` (optional, lazy-loaded). Recommend starting with linear scan and gating HNSW behind a size threshold.
- **Tokenizer:** a lightweight estimator (`tiktoken`/`gpt-tokenizer` WASM, or a char-based heuristic). Keep it dependency-light; exact token counts are not required for chunk sizing.

## Integration Points

- `content-parser.ts` → after extraction, call `chunker.chunk(text)` then `vector-store.put`.
- `main.ts` Local AI "Use my documents" path → swap the Stage 4 keyword-rank excerpt attachment for `retriever.retrieve(query, k)`.
- Stage 12 performance profiles → adjust `k` and concurrency (Low Resource: k=3, concurrency=1).
- Stage 9 backup → include the `chunks` store in the vault export/restore manifest.

## Effort Estimate

- Chunker + tests: 1.5d
- Vector store + cosine search: 2d
- Retriever + Local AI wiring: 2d
- Incremental re-embed + backup integration: 2d
- Profile gating + docs: 1d

Total ≈ 8.5 days (L).

## Risks & Tradeoffs

- **Embedding latency:** embedding a 200-page book = hundreds of chunks = many Ollama calls. Mitigation: progress UI, background queue, per-document cancel.
- **IndexedDB size:** chunk embeddings are 768-dim × 4 bytes ≈ 3 KB each; 10k chunks ≈ 30 MB — within quotas but non-trivial. Surface size in Stage 15 storage diagnostics.
- **Model drift:** if the user switches embedding model, all vectors are invalid. Store `modelId` per chunk; refuse search and prompt rebuild on mismatch.

## Acceptance Criteria

- Importing a long PDF produces N chunk records (not 1).
- Local AI "Use my documents" answers cite the passage chunk, verifiable in the reader.
- Editing a document's tags/metadata does not re-embed any chunk; editing extracted text re-embeds only changed chunks.
- Backup/restore round-trips the chunk store.
- A vitest case covers chunk boundaries, incremental re-embed (hash unchanged → no re-embed), and model-mismatch handling.

## Open Questions

- Default chunk size / overlap (propose 400/50 tokens pending empirical eval against `nomic-embed-text`).
- Should chunk retrieval also feed the Stage 8 topic graph, or remain retrieval-only?
