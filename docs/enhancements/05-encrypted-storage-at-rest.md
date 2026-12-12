# 05 — Encrypted storage at rest

**Tier:** 2 · **Effort:** XL (2+ weeks) · **Depends on:** IndexedDB stores, Tauri Rust shell, Stage 13 app lock · **Status:** Proposed

## Problem

Stage 13 is explicit: the app lock "is an access-control screen, **not encryption at rest**. It does not encrypt IndexedDB, browser local storage, chat history, imported files or the operating-system user profile." For a product whose pitch is "your data stays on your device," this is the most consequential trust gap.

## Goals & Non-Goals

**Goals**
- Optionally encrypt the on-device document/map/chat/vector stores at rest, keyed by a user passphrase.
- Work in both the web build (Web Crypto) and the desktop build (Tauri Rust side).
- Keep Stage 9 encrypted vault unchanged (it remains the *transfer* mechanism).

**Non-Goals**
- Encrypt the entire OS user profile.
- Continuous cloud sync (still absent).
- Hide the fact that data exists (store names and listing metadata remain visible).

## Proposed Design

A two-tier approach, because the web and desktop builds have different capabilities:

**Web build — field-level encryption with Web Crypto.**
- On enabling "Encrypt local data" in Settings, derive a key from the user passphrase via PBKDF2-HMAC-SHA-256 (reuse Stage 9/13 parameters: ≥ 310,000 iterations + 128-bit salt).
- Encrypt the *content* fields (extracted text, original file blob, chat messages, vector embeddings) of each record with AES-256-GCM; keep index/metadata (ids, titles for listing) plaintext so the UI can list documents without unlocking everything.
- Store the salt and a verifier (encrypted known-value) alongside; never store the passphrase or raw key. Hold the derived key only in memory while unlocked; clear on lock (Stage 13 lock already clears transient state).

**Desktop build — Tauri-side encrypted SQLite.**
- Add a Rust-side SQLite database (`rusqlite` + `bundled-sqlcipher` feature) for document/map/chat/vector stores when encryption is enabled. The frontend talks to it via Tauri commands instead of IndexedDB for encrypted stores.
- Key derived in Rust from the passphrase; key held in process memory while unlocked.

**Hybrid store layer.**
- Introduce `src/storage-backend.ts` abstraction: `get`, `put`, `delete`, `search`, etc. Two implementations: `IndexedDBBackend` (current behavior, default) and `EncryptedBackend` (web-crypto field encryption, or Tauri-command-backed SQLite on desktop). Existing modules (`knowledge-store`, `map-store`, `vector-store`) call through the backend.

## New Files & Modules

- `src/storage-backend.ts` — backend interface.
- `src/encrypted-idb-backend.ts` — web-build field-level encryption implementation.
- `src-tauri/src/storage.rs` — Rust SQLite + SQLCipher storage + Tauri commands.
- `src/crypto-keys.ts` — PBKDF2 key derivation, in-memory key vault, lock/unlock.

## Data Model / API Changes

- Document record: `title`, `tags`, `collection` stay plaintext (listing); `text`, `fileBlob`, `embeddings` become ciphertext + nonce.
- New per-store flag `encrypted: true` and a `keyVersion` for rotation.
- Migration: an explicit "Encrypt existing data" action that walks existing records and rewrites them encrypted (with progress + cancel); reversible via "Decrypt" (writes plaintext back).

## Library Choices

- **Web Crypto** (`window.crypto.subtle`) — no dependency, already used by Stage 9/13.
- **Rust:** `rusqlite` with the `bundled-sqlcipher` feature. Alternative: keep web IndexedDB even on desktop and only field-encrypt — simpler, less Rust work, but slower for large libraries. Recommend the SQLCipher path for desktop long-term.
- **Key derivation:** reuse Stage 13's PBKDF2 parameters for consistency.

## Integration Points

- `knowledge-store.ts`, `map-store.ts`, `vector-store.ts`, and chat history (Stage 4) all route through `storage-backend.ts`.
- Stage 13 app lock: clearing the in-memory key on lock.
- Stage 9 vault: include encrypted stores unchanged (they are already encrypted; the vault re-encrypts the bundle).
- Stage 15 storage diagnostics: show encryption status.

## Effort Estimate

- Backend abstraction + IndexedDB impl refactor: 3d
- Web-crypto field encryption + key vault: 3d
- Migration (encrypt/decrypt existing) + UI: 2d
- Rust SQLCipher storage + Tauri commands: 4d
- Tests (wrong-passphrase, lock-clears-key, migration round-trip): 3d
- Docs + threat model: 1.5d

Total ≈ 16.5 days (XL).

## Risks & Tradeoffs

- **Forgotten passphrase = total data loss** (already true for Stage 13/9; must be communicated clearly).
- **Search over ciphertext:** encrypted `text` cannot be keyword-searched without unlocking. Mitigation: when unlocked, build an in-memory search index; when locked, search is unavailable. Semantic/vector search needs the key in memory.
- **Performance:** field-level AES per record read. Mitigation: batch-decrypt on unlock for the active collection; lazy-decrypt others.
- **Web-build weakness:** browser storage is still accessible to a determined attacker with profile access; encryption raises the bar but is not absolute. Document this honestly (Stage 13 precedent).

## Acceptance Criteria

- With encryption enabled and the app locked, reading the IndexedDB/SQLite store yields only ciphertext + plaintext listing metadata.
- Search and chat work while unlocked; fail closed (prompt for unlock) while locked.
- "Encrypt existing data" migrates a plaintext library without loss; "Decrypt" reverses it.
- A vitest/Rust test covers wrong-passphrase rejection, key clearing on lock, and migration round-trip.
- A threat-model section documents what is and is not protected.

## Open Questions

- Unify the encryption passphrase with the Stage 13 access-lock passphrase, or keep them separate? (Recommend: unified, single unlock UX.)
- Default-off or opt-in prompt at first run? (Recommend opt-in, surfaced via the wizard from #08.)
