# 25 — Internationalization (i18n) framework

**Tier:** 8 · **Effort:** M (3–5 days) · **Depends on:** nothing (foundational) · **Status:** Proposed

## Problem

Astral's UI strings are hardcoded English in `main.ts` (188 KB single file) and `style.css`. The README does not mention any language other than English, and there is no i18n framework. Users who speak other languages — the project's author bio mentions Russian; the project is Apache 2.0 and openly welcoming — have no path to contribute translations. The Stage 18 prompt templates and Stage 16 (#16 voice guidance) templates are English-only. As the feature set grows, the cost of retrofitting i18n rises sharply.

## Goals & Non-Goals

**Goals**
- Extract every user-visible string in `main.ts` and `style.css` (button labels, headings, error messages, toast text, placeholder text) into a translation catalog.
- Provide a runtime i18n function `t(key, params?)` that resolves keys to the active locale's string, with parameter interpolation.
- Ship initial catalogs for English (default) and Russian (the author's native language); structure the catalog so community translations can be added without code changes.
- Persist the selected locale in `astral-preferences`; fall back to `navigator.language` on first run.
- Stay bundle-lean: locale catalogs are lazy-loaded per-locale, not bundled into the main chunk.

**Non-Goals**
- Right-to-left (RTL) layout mirroring (Arabic/Hebrew) — defer to a future tier; the framework must not preclude it, but no RTL CSS is shipped in v1.
- Machine translation of catalog gaps (e.g. Google Translate fallback) — offline-first; missing keys fall back to English.
- Translation of user-imported document content (that is the user's data, not the UI).
- Locale-aware date/number formatting beyond `Intl.DateTimeFormat` and `Intl.NumberFormat` (already browser-native).

## Proposed Design

1. **Catalog format** — JSON files in `src/locales/<lang>.json`, e.g. `en.json`, `ru.json`. Each file is a flat `Record<string, string>` with dotted keys: `"maps.title": "Maps"`, `"maps.import_mbtiles": "Import MBTiles"`.
2. **Runtime** — `src/i18n/index.ts` exposes `t(key, params?)`, `setLocale(lang)`, `getLocale()`, `loadLocale(lang)`. The active catalog is held in a module-level `Map<string, string>`; `setLocale` lazy-loads the JSON via `import()` and rebuilds the map.
3. **Interpolation** — `t("knowledge.search_results", { count: 5 })` resolves `"Found {count} results"` → `"Found 5 results"`. ICU MessageFormat is intentionally not adopted (adds a dependency); simple `{key}` substitution covers Astral's needs.
4. **Pluralisation** — `t("knowledge.documents", { count }, pluralRule)` where `pluralRule` is one of `one | few | many | other` computed via `Intl.PluralRules`. The catalog stores `"knowledge.documents.one": "1 document"`, `"knowledge.documents.other": "{count} documents"`.
5. **Extraction** — a one-time codemod (`scripts/i18n-extract.ts`) walks `main.ts`, finds string literals passed to DOM APIs (`textContent =`, `setAttribute("placeholder", ...)`, etc.), and replaces them with `t("key")` calls, emitting the keys to `en.json`. The codemod is idempotent.
6. **CSS** — `style.css` has few user-visible strings (mostly `::before { content: "..." }`); these are converted to `data-i18n` attributes and set via JS, with the CSS `content` removed.

## New Files & Modules

- `src/i18n/index.ts` — runtime: `t`, `setLocale`, `getLocale`, `loadLocale`.
- `src/i18n/plural.ts` — `Intl.PluralRules` wrapper.
- `src/locales/en.json` — default English catalog.
- `src/locales/ru.json` — initial Russian translation.
- `scripts/i18n-extract.ts` — codemod for one-time extraction.
- `tests/i18n/index.test.ts` — interpolation, plural, fallback, locale switching.

## Data Model / API Changes

- `astral-preferences` gains `locale: string` (default derived from `navigator.language` or `"en"`).
- No IndexedDB changes.

## Library Choices

- **No `i18next` or `vue-i18n`.** Astral is vanilla TypeScript; a 60-line `t()` function is sufficient and keeps the bundle lean (Stage 28 principle).
- **`Intl.PluralRules`** — browser-native, no dependency.
- **`Intl.DateTimeFormat`, `Intl.NumberFormat`** — already used implicitly via `toLocale*` methods; the codemod ensures consistent usage.

## Integration Points

- `main.ts` → every user-visible string becomes `t("key")`.
- `style.css` → `content: "..."` declarations are replaced with `data-i18n` attributes set via JS.
- Settings → "Language" dropdown listing available locales (auto-discovered from `src/locales/*.json`).
- Stage 18 prompt templates → templates are themselves translated via the same `t()` (template IDs become i18n keys).
- `#16` voice guidance → instruction templates live in `src/navigation/instruction-templates.ts` keyed by locale; the i18n locale drives selection.
- Stage 13 security event history → event messages are translated for display only; the stored record keeps a stable English event code for cross-locale consistency.

## Effort Estimate

- i18n runtime + tests: 1d
- Catalog schema + `en.json` skeleton: 0.5d
- Extraction codemod + one-time run on `main.ts`: 2d
- Russian initial translation: 1d
- Settings UI + locale picker: 0.5d
- Stage 18 template + Stage 16 voice template i18n wiring: 0.5d
- Docs: 0.5d

Total ≈ 6 days (M).

## Risks & Tradeoffs

- **Codemod risk:** automated extraction may miss strings or mis-handle dynamic concatenation (`"Found " + count + " results"`). Mitigation: codemod flags uncertain patterns for manual review; CI lint fails on any literal string in DOM API calls not wrapped in `t()`.
- **Translation drift:** as features ship, `en.json` grows; community translations lag. Mitigation: missing keys fall back to English silently; a CI check lists missing keys per locale as a non-blocking warning.
- **Bundle size:** each locale catalog is ~10–20 KB; lazy-loaded only when the user selects that locale. The default `en.json` is bundled into the main chunk (no extra request on first load).
- **RTL future-proofing:** the framework does not preclude RTL, but no RTL CSS is shipped. Document this; future RTL work is a separate tier.
- **Date/number locale mismatch:** if the user's UI locale differs from their system locale, `Intl.DateTimeFormat` uses the UI locale. This is intentional; document it.

## Acceptance Criteria

- Every user-visible string in `main.ts` is replaced with a `t("key")` call; `rg '"[^"]+"' src/main.ts` (excluding imports and comments) returns no DOM-API string literals.
- Switching the locale to Russian updates all visible UI text without a reload.
- A missing translation key falls back to English silently; a console warning is emitted in dev mode.
- `t("knowledge.documents", { count: 1 })` returns `"1 document"`; `t("knowledge.documents", { count: 5 })` returns `"5 documents"` in English and the appropriate Russian plural form for `ru`.
- `setLocale("ru")` lazy-loads `ru.json` and resolves subsequent `t()` calls from the Russian catalog.
- A vitest case verifies interpolation, plural, and fallback behaviour.
- A vitest case verifies `loadLocale` for an unsupported locale rejects with a clear error.
- The README mentions available locales and how to contribute translations.

## Open Questions

- Should we accept community translations via pull request (JSON in `src/locales/`) or via an external translation platform (Crowdin/Weblate)? Propose: JSON in-repo for v1; revisit if translation volume grows.
- Default locale on first run: `navigator.language` or always English? Propose `navigator.language` if a matching catalog exists, else English.
- Should the Stage 18 prompt-template system use i18n keys or remain English-only? Propose i18n keys; templates are user-visible.
