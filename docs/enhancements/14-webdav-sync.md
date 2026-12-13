# 14 — WebDAV / Nextcloud sync target

**Tier:** 5 · **Effort:** L (1–2 weeks) · **Depends on:** Stage 9 (`src/backup-manager.ts`) · **Status:** Proposed

## Problem

Stage 9 vaults must be moved between devices by hand. The README's Stage 9 limitations list explicitly notes "no cloud storage" as a missing capability. Users who already operate a personal Nextcloud instance, a Synology NAS, or any WebDAV-capable server have no way to push an encrypted vault to that endpoint on a schedule or after every change. The privacy-first principle is preserved as long as the vault is encrypted client-side before upload — which the existing AES-256-GCM Data Vault already is.

## Goals & Non-Goals

**Goals**
- Push an encrypted `.astralvault` file to a user-configured WebDAV endpoint on demand and on an optional schedule (every N minutes, or after every library change).
- Pull and restore from the same endpoint without re-entering the password (the password is still required to decrypt, but the file is fetched automatically).
- Support standard WebDAV (RFC 4918), Nextcloud's extended sharing API, and `basic_auth` / bearer tokens.
- Treat the WebDAV server as untrusted storage: only encrypted `.astralvault` blobs are ever uploaded; the password never leaves the device.

**Non-Goals**
- Replace #13 peer sync — WebDAV is one-directional storage, not real-time multi-device convergence.
- Sync individual records — the unit of transfer is the whole vault.
- Built-in support for proprietary clouds (Google Drive, OneDrive, Dropbox). WebDAV is the open baseline; users can bridge those via davfs2 etc.
- Server-side decryption or processing.

## Proposed Design

Add a `src/sync/webdav-client.ts` module:

1. **HTTP layer** — `fetch`-based WebDAV client implementing `PUT`, `GET`, `PROPFIND`, `DELETE`, `MKCOL`. No external WebDAV library; the four methods are ~200 lines of code and keep the bundle lean.
2. **Auth** — `Authorization: Basic <base64>` or `Bearer <token>` header, stored in `localStorage` (clearly documented as browser-local, not synced). For Nextcloud, an app password is the recommended credential.
3. **Path layout** — `/{base_path}/astral-vault-{timestamp}.astralvault` plus a `latest.json` pointer file. The pointer lets a restore find the newest vault without a `PROPFIND` listing on every check.
4. **Schedule** — a `setInterval` loop that re-runs the export-vault-then-upload flow. The loop is paused when the tab is hidden (Stage 12 Performance profile already gates background work) and stopped when the user disables sync.
5. **Conflict handling** — vault files are append-only by timestamp; `latest.json` is the only mutable file and is written atomically (PUT + overwrite). If two devices upload simultaneously, both vaults persist; restore offers the user a choice of timestamp.
6. **Restore UI** — a "Restore from WebDAV" action that calls `PROPFIND`, lists available vaults by date, downloads the chosen one and feeds it to the existing Stage 9 restore path.

## New Files & Modules

- `src/sync/webdav-client.ts` — minimal WebDAV HTTP client.
- `src/sync/webdav-sync.ts` — orchestration: export → upload → pointer update; download → restore.
- `src/sync/sync-scheduler.ts` — interval loop, pause-on-hidden, retry-with-backoff.
- `tests/sync/webdav-client.test.ts` — fetch-mock based tests for each method.
- `tests/sync/webdav-sync.test.ts` — round-trip with a mocked vault export.

## Data Model / API Changes

- New Settings section "Cloud sync" with: enable toggle, server URL, base path, auth type, username, app password / token, schedule selector, "Sync now" button, "Restore from cloud" action.
- New `astral-preferences` field `webdavSync` holding everything except the password (password stays in `localStorage` keyed separately, never in the sync transport).
- No changes to the Stage 9 vault format.

## Library Choices

- **HTTP:** native `fetch`. Tauri's HTTP plugin is used in the desktop build to bypass CORS for servers that do not send CORS headers.
- **Auth:** basic auth + bearer token. OAuth2 is intentionally out of scope (Nextcloud app passwords cover the common case).
- **No `webdav` npm package** — the surface area is small enough that vendoring the four methods keeps the dependency tree clean.

## Integration Points

- Settings → "Cloud sync" panel beside "Data Vault".
- `backup-manager.ts` → expose a `createVaultBuffer(): Promise<ArrayBuffer>` so the WebDAV uploader can stream the encrypted vault without first saving it to disk.
- `main.ts` → after every successful document import, place note edit, or settings change, debounce-trigger the scheduler.
- Stage 13 security event history → record sync start, success, failure, and auth errors.
- Stage 15 storage diagnostics → surface last-sync timestamp and remote vault count.

## Effort Estimate

- WebDAV HTTP client + tests: 2d
- Sync orchestration (export → upload → pointer): 1.5d
- Scheduler + retry/backoff: 1d
- Settings UI + restore flow: 2d
- Tauri HTTP plugin integration for CORS-free desktop: 1d
- Docs + auth handling review: 1d

Total ≈ 8.5 days (L).

## Risks & Tradeoffs

- **CORS:** browser-side WebDAV servers must send CORS headers; many self-hosted setups do not by default. Mitigation: document required headers; in the Tauri build, use the Tauri HTTP plugin which bypasses CORS.
- **Credential storage:** `localStorage` is not encrypted at rest (Stage 13's known limitation). Document that the WebDAV password grants server access and should be an app-specific password, not the user's primary account password.
- **Vault size on slow links:** a 500 MB vault on a 1 Mbps uplink is impractical. Mitigation: warn before upload if estimated time exceeds N minutes; allow cancellation.
- **Server trust:** the server sees only ciphertext, but can delete or withhold vaults. The user should keep an independent local backup (Stage 9 vault on disk).
- **No partial sync:** the unit is the whole vault. Users with large libraries will see long upload times; chunked sync is a future tier (see #13 CRDT for fine-grained sync).

## Acceptance Criteria

- Configuring a Nextcloud WebDAV endpoint and pressing "Sync now" uploads an encrypted `.astralvault` and updates `latest.json`.
- "Restore from cloud" lists available vaults by timestamp and restores the selected one via the existing Stage 9 path.
- A failed upload (network error) is retried with exponential backoff up to 3 times, then surfaced in the security event history.
- The scheduler pauses when the tab is hidden and resumes on focus.
- Disabling sync clears the in-memory scheduler but keeps the configuration and local password.
- A vitest case verifies the WebDAV client's `PUT`, `GET`, `PROPFIND` and `DELETE` against a mocked fetch implementation.
- No plaintext vault content appears in the network panel during upload — only the encrypted `.astralvault` blob.

## Open Questions

- Should we offer a built-in "test connection" action that does a `PROPFIND` on the base path and reports success/failure? Propose yes.
- Default schedule: every 15 minutes, every hour, or "manual only"? Propose manual-only default; user opts in to a schedule.
- Should the WebDAV password be promoted to WebAuthn-protected storage on supported platforms? Defer to the WebAuthn design (#26).
