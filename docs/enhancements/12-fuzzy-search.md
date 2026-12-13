# 12 — Fuzzy typo-tolerant lexical search

**Tier:** 4 · **Effort:** S (1–2 days) · **Depends on:** Stage 17 (`src/knowledge-search.ts`) · **Status:** Proposed

## Problem

Stage 17 added quoted phrases, exclusion terms and metadata filters to local document search, but matching is still exact-substring based: a search for "efficiency" does not find "eficiency" or "eficiencia". The README's Stage 6 limitations list (which mirrors the same gap for the gazetteer) calls out "fuzzy typo correction" as unimplemented. Users importing mixed-quality PDFs and OCR-less scans frequently miss documents because of a single mistyped query term or an extraction error in the source text.

## Goals & Non-Goals

**Goals**
- Tolerate 1–2 character edits (insertion, deletion, substitution) per term in document and gazetteer search.
- Rank exact matches above fuzzy matches so precision does not regress for clean queries.
- Stay local and dependency-free: no external spell-check service.
- Gate fuzziness behind a query operator (`~term`) and a Settings toggle so users who want strict matching keep current behaviour.

**Non-Goals**
- Phonetic matching (Soundex/Metaphone) — different feature, separate design if needed.
- Cross-language stemming or lemmatisation.
- Replace Stage 8 semantic search; fuzzy is lexical-only.

## Proposed Design

Add a `src/fuzzy.ts` module exposing:

1. `levenshtein(a, b, maxDistance)` — bounded Wagner-Fischer with early exit when the rolling row exceeds `maxDistance`. Returns `Infinity` if exceeded, else the edit count.
2. `fuzzyMatchTerm(term, candidate, maxDistance = 2)` — true if `levenshtein(term, candidate) <= maxDistance` OR `candidate.includes(term)` (preserves the existing substring behaviour).
3. `expandQuery(query)` — parses a query string, detects `~term` markers, returns `{ strict: string[], fuzzy: string[], ...existing Stage 17 operators }`.

Wire into `knowledge-search.ts`:
- For each fuzzy term, scan the same inverted index but accept any token with `fuzzyMatchTerm(term, token)` as a hit, scored lower than an exact match (e.g. `score -= maxDistance - distance + 1`).
- Keep the Stage 17 quoted-phrase and `-excluded` paths untouched.

Wire into `local-geocoder.ts`:
- Reuse `fuzzyMatchTerm` inside `searchLocalPlaces` when the `~` prefix is present on a term.
- Fuzzy gazetteer hits receive a small score penalty so exact name matches still win.

## New Files & Modules

- `src/fuzzy.ts` — `levenshtein`, `fuzzyMatchTerm`, `expandQuery`, types.
- `tests/fuzzy.test.ts` — edit-distance matrix, early-exit boundary, query parser.
- Patches to `src/knowledge-search.ts` and `src/local-geocoder.ts` to consume the new functions.

## Data Model / API Changes

- No schema changes.
- `searchDocuments(query)` in `knowledge-search.ts` accepts the same string; the `~` prefix is parsed internally. Existing callers see no change unless they opt in.

## Library Choices

- Pure TypeScript Levenshtein. No `fuse.js` or `fast-levenshtein` dependency — the bounded variant is ~30 lines and avoids adding to the bundle that Stage 28 worked to keep lean.
- If a future tier wants prefix-trie fuzzy over millions of tokens, evaluate `trie-hard` or `ukkonen` — explicitly out of scope here.

## Integration Points

- Settings → new toggle "Allow fuzzy search" (default on, off restores strict Stage 17 behaviour).
- `main.ts` search inputs show a small `~` hint chip when the toggle is on.
- Stage 17 quoted-phrase and `-excluded` operators compose with `~`: `~"misspelled phrase"` fuzzy-matches each token inside the phrase.

## Effort Estimate

- `fuzzy.ts` + tests: 1d
- `knowledge-search.ts` integration + scoring: 0.5d
- `local-geocoder.ts` integration: 0.25d
- Settings toggle + UI hint: 0.25d

Total ≈ 2 days (S).

## Risks & Tradeoffs

- **Recall vs precision:** fuzzy increases recall (more hits) but can drop precision. Mitigation: always rank exact hits first; cap fuzzy at distance 2.
- **Performance:** Levenshtein is O(m·n) per token pair; bounded early-exit keeps it cheap for short terms. For very large indexes, pre-filter candidates by length difference (|len(a) − len(b)| > maxDistance → skip).
- **Unicode:** the bounded implementation operates on UTF-16 code units. Combining marks (NFKD-normalised already by Stage 6/17) are handled correctly; grapheme clusters (e.g. emoji with ZWJ) are not — acceptable for natural-language search.

## Acceptance Criteria

- `levenshtein("cat", "cut")` is 1; `levenshtein("cat", "cats")` is 1; `levenshtein("cat", "dog")` is 3.
- `levenshtein("cat", "elephant", 2)` returns `Infinity` (early exit).
- A document containing "efficiency" is returned for the query `~eficiency` with a lower score than for `efficiency`.
- The Stage 17 operator suite (`-excluded`, `tag:`, `collection:`, `type:`, `"quoted"`) still passes the existing `knowledge-search.test.ts` unchanged.
- Disabling the Settings toggle restores strict Stage 17 behaviour byte-for-byte (verified by snapshotting the result IDs for a fixed corpus).

## Open Questions

- Default `maxDistance`: 1 (conservative, fewer false positives) or 2 (catches transposition + typo)? Propose 2 with a Settings slider 0–2.
- Should fuzzy also apply to Stage 8 semantic fallback? Propose no — semantic is its own path.
