# 13 — CRDT-based peer sync over WebRTC

**Tier:** 5 · **Effort:** XL (2+ weeks) · **Depends on:** Stage 9 (`src/backup-manager.ts`), WebRTC · **Status:** Proposed

## Problem

Stage 9's Data Vault provides manual export/import transfer of an encrypted `.astralvault` file between devices, and the README's Stage 9 limitations state plainly: it is "manual export/import transfer, not continuous background synchronization, conflict resolution, cloud storage, or a peer-to-peer sync service." Users running Astral on a laptop and a desktop must re-export after every meaningful change. There is no peer-to-peer, serverless sync path that respects the project's privacy-first principle.

## Goals & Non-Goals

**Goals**
- Synchronise documents, extracted text, reading metadata, saved places, POIs, gazetteer, AI chat history and settings between two or more Astral instances on the same local network or over a relayed WebRTC channel.
- Stay serverless from Astral's perspective: no Astral-operated sync backend. An optional user-supplied signaling endpoint and TURN server are the only external dependencies.
- Conflict-free merges: both devices' edits survive; no "last writer wins" data loss.
- End-to-end encryption of all sync traffic using a shared peer secret derived from a user-supplied passphrase (separate from the Stage 13 app-lock password).

**Non-Goals**
- Replace Stage 9 vault export (kept as the offline cold-backup path).
- Sync imported MBTiles packages (too large for peer sync; vault transfer remains the path).
- Sync local Ollama model installs or OSRM routing graphs.
- Cloud storage integration (see #14 for WebDAV/Nextcloud).

## Proposed Design

Adopt **Yjs** as the CRDT layer and `y-webrtc` as the transport:

1. **Yjs documents per store** — one `Y.Doc` per Astral store (knowledge, places, gazetteer, AI history, settings). Each record becomes a `Y.Map` entry inside a `Y.Map<id, record>` shared type. Binary deltas sync over the WebRTC data channel.
2. **Provider** — `WebrtcProvider` from `y-webrtc` with a user-supplied room name and signaling server URL. Default signaling is the public `y-webrtc` demo server (clearly marked as best-effort); production users supply their own.
3. **Persistence bridge** — a `y-indexeddb` adapter writes the Yjs document into a separate IndexedDB database `astral-sync`, decoupled from the existing per-feature stores. On startup, Astral reconciles the Yjs state back into the feature stores via an `applyYjsToStore()` mapper per store.
4. **Encryption** — wrap the WebRTC data channel with `libsodium-wrappers` symmetric encryption (XSalsa20-Poly1305) using a key derived from a user-supplied passphrase via Argon2id. The signaling server only sees ciphertext.
5. **Awareness** — Yjs awareness protocol powers a "peers online" indicator and per-user cursors in the future reader.

Conflict resolution is intrinsic to Yjs CRDTs: concurrent edits to the same field merge deterministically without data loss. The README's "honest status" principle is preserved by surfacing a sync activity log that shows the last merged change per store.

## New Files & Modules

- `src/sync/sync-manager.ts` — lifecycle: start, stop, peer events, room management.
- `src/sync/yjs-bridge.ts` — bidirectional mapper between Yjs shared maps and the existing IndexedDB stores.
- `src/sync/crypto.ts` — Argon2id key derivation + XSalsa20-Poly1305 channel wrap.
- `src/sync/signaling.ts` — configurable signaling URL, fallback strategy.
- `tests/sync/yjs-bridge.test.ts` — apply/extract round-trips, concurrent edit merge.

## Data Model / API Changes

- New IndexedDB database `astral-sync` managed by `y-indexeddb`. Existing per-feature databases are unchanged; the bridge copies data between them.
- New Settings section "Peer sync" with: enable toggle, room name, passphrase, signaling URL, TURN URL (optional), peer list.
- No changes to Stage 9 vault format; vault and peer sync are independent transfer paths.

## Library Choices

- **Yjs** (`yjs`) — mature CRDT library, small runtime, broad ecosystem. MIT licensed.
- **y-webrtc** — built-in WebRTC provider; works on Tauri webviews.
- **y-indexeddb** — offline persistence for Yjs documents.
- **libsodium-wrappers** — audited symmetric crypto; WASM, lazy-loaded to honour Stage 28's chunking strategy.
- **argon2-browser** — WASM Argon2id for KDF.

Alternatives considered: Automerge (heavier, more flexible schema), Y-Sweet (requires a server — violates serverless goal).

## Integration Points

- Settings → "Peer sync" panel.
- `main.ts` → on startup, if sync is enabled, initialise `SyncManager` before feature modules read their stores, so the bridge can apply remote updates first.
- Stage 13 security event history → record peer join/leave and sync errors.
- Stage 15 storage diagnostics → surface `astral-sync` database size separately.

## Effort Estimate

- Crypto + KDF: 2d
- Yjs bridge per store (5 stores × ~0.5d): 2.5d
- WebRTC provider integration + signaling: 2d
- Settings UI + peer list: 1.5d
- Conflict-resolution test harness: 2d
- Docs + security review: 2d

Total ≈ 12 days (XL).

## Risks & Tradeoffs

- **Bundle size:** Yjs + y-webrtc + y-indexeddb + libsodium is ~150 KB gzipped. Mitigation: lazy-load the whole sync module only when the user enables it; Stage 28's chunking already established this pattern.
- **WebRTC in Tauri:** the platform webviews support WebRTC but TURN is often required for cross-network peers. Document this clearly; do not imply LAN-only setups always work cross-network.
- **Key recovery:** if the user forgets the sync passphrase, sync data is unrecoverable. Stage 9 vault remains the cold-backup path. Document this prominently.
- **Merge semantics:** Yjs merges are conflict-free but not semantically meaningful — e.g. two users editing the same note's body produce a interleaved merge, not a diff. Acceptable for v1; richer merge UI is a future tier.
- **Trust model:** anyone with the room name and passphrase can read and mutate. The room name must be unguessable; the UI generates a 16-byte random room name by default.

## Acceptance Criteria

- Two browser tabs with the same room + passphrase converge on identical stores within 2 seconds of a write on either side.
- Concurrent edits to the same document's `tags` field on two peers both survive (no lost tags).
- Disabling sync leaves all stores readable; the `astral-sync` database is preserved but quiescent.
- Sync traffic captured in a devtools network panel is ciphertext only (no plaintext document names or content).
- A vitest case verifies the bridge round-trips a synthetic store through Yjs and back without record loss.
- The README's Stage 9 limitations entry is updated to note peer sync as an opt-in path, with its own documented limitations.

## Open Questions

- Default signaling: bundle the public `y-webrtc` signaling server (convenient but a trust boundary) or require the user to configure one? Propose: bundle with a clear warning, allow override.
- Should the bridge sync deleted records (tombstones) or treat "delete" as a local-only operation until vault transfer? Propose: Yjs tombstones, with a 30-day GC.
- TURN server: ship a default (cost, trust) or require user-supplied? Propose user-supplied, documented.
