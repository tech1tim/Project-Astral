# 26 — WebAuthn for app unlock

**Tier:** 8 · **Effort:** M (3–5 days) · **Depends on:** Stage 13 (`src/security.ts` or equivalent) · **Status:** Proposed

## Problem

Stage 13 added an optional app password lock derived with PBKDF2-HMAC-SHA-256. The README's Stage 13 limitations note the lock is "access-control, not encryption at rest" and that "if the app-lock password is forgotten, Astral cannot recover it; there is no password-reset bypass." A 12-character minimum password typed on every app launch is friction that pushes users toward weak, reused passwords or disabling the lock entirely. Modern browsers and Tauri webviews support WebAuthn (passkeys, platform biometrics, hardware security keys), which would let users unlock Astral with Touch ID, Windows Hello, or a YubiKey instead of a typed password.

## Goals & Non-Goals

**Goals**
- Allow the user to register a WebAuthn credential as an alternative unlock factor alongside or instead of the Stage 13 password.
- Use the WebAuthn credential to derive or unwrap the Stage 13 PBKDF2 verifier, so the existing access-control path is reused (no separate WebAuthn-only state).
- Support platform authenticators (Touch ID, Windows Hello, Android fingerprint) and roaming authenticators (USB/NFC security keys).
- Degrade gracefully on browsers without WebAuthn: the Stage 13 password path remains the default, and WebAuthn is offered as an opt-in upgrade.
- Stay fully local: no account, no server-side challenge, no cloud sync of credentials. WebAuthn is used in a local "passwordless" pattern, not as a service authenticator.

**Non-Goals**
- Replace Stage 13's PBKDF2 verifier — WebAuthn wraps it, does not replace it.
- Sync WebAuthn credentials across devices (passkey sync is the platform's job; Astral does not operate a relying party).
- Multi-user accounts (Astral is single-user per profile).
- Encrypt IndexedDB at rest (see #05 for that; WebAuthn only unlocks the access-control screen).
- Use WebAuthn for sync authentication (#13, #14) — that is a separate design.

## Proposed Design

1. **Registration** — in Settings → Security, the user enables WebAuthn unlock. Astral calls `navigator.credentials.create()` with:
   - `challenge`: a 32-byte random value (generated client-side, stored alongside the verifier).
   - `rp.id`: the page's hostname (browser) or `tauri.localhost` (desktop).
   - `user.id`: a stable 16-byte random identifier per profile.
   - `authenticatorSelection: { userVerification: "required", authenticatorAttachment: "platform" | "cross-platform" }`.
   - `pubKeyCredParams`: ES256 and RS256.
2. **Verifier wrapping** — on registration, Astral generates a random 32-byte "vault key", encrypts the Stage 13 PBKDF2 verifier with this vault key using AES-GCM, and stores the encrypted verifier. The vault key is then wrapped by a key derived from the WebAuthn assertion's `signature` + `authenticatorData` (via HKDF-SHA-256). The wrapped vault key is stored alongside the credential record.
3. **Unlock** — on app launch with WebAuthn enabled, Astral calls `navigator.credentials.get()`. The returned assertion's signature is fed into the same HKDF to unwrap the vault key, which decrypts the verifier. The verifier is then used in the existing Stage 13 unlock path.
4. **Fallback** — if WebAuthn fails or is unavailable, the user is prompted for the Stage 13 password. The password path remains the unwrapping key for the verifier in that mode.
5. **Revocation** — the user can remove a WebAuthn credential from Settings; doing so reverts to password-only unlock and rotates the vault key (a new vault key is generated, wrapped by the password-derived key).
6. **Multiple credentials** — multiple WebAuthn credentials can be registered (e.g. platform + roaming backup); each has its own wrapped vault key. Losing one does not lock the user out as long as another is available.

## New Files & Modules

- `src/security/webauthn.ts` — registration, unlock, revocation, multi-credential management.
- `src/security/vault-key.ts` — AES-GCM wrap/unwrap, HKDF derivation.
- `tests/security/webauthn.test.ts` — wrap/unwrap round-trip, multi-credential, fallback (with `navigator.credentials` mocked).
- `tests/security/vault-key.test.ts` — AES-GCM, HKDF.

## Data Model / API Changes

- New IndexedDB store `astral-security` (or extension of the Stage 13 store) with records:
  - `{ id: "verifier", encryptedVerifier, iv, salt }` — the wrapped PBKDF2 verifier.
  - `{ id: "credential:<credId>", credId, publicKey, wrappedVaultKey, wrapIv, label, createdAt }` — one per WebAuthn credential.
- `astral-preferences.security` gains `webauthnEnabled: boolean`.
- Stage 13's password reset flow is updated: resetting the password re-wraps the vault key under the new password-derived key.

## Library Choices

- **WebAuthn:** native `navigator.credentials` API. No `@simplewebauthn/browser` dependency — the surface area (create, get, parse assertion) is ~150 lines and keeps the bundle lean. The library is helpful but not necessary for a single-relying-party local pattern.
- **Crypto:** native Web Crypto API (`crypto.subtle`) for AES-GCM, HKDF, ECDSA verification. Already used by Stage 9 and Stage 13.

## Integration Points

- Settings → Security panel → "Unlock with biometrics or security key" section beside the existing password lock.
- App launch → if `webauthnEnabled`, call `webauthn.unlock()` before showing the workspace; on failure, fall back to the Stage 13 password prompt.
- Stage 13 security event history → log credential registration, unlock success/failure, credential removal.
- Stage 13 lock-after-inactivity → WebAuthn unlock applies on re-lock just as on first launch.
- `#14` WebDAV sync → the WebAuthn credential is local-only; sync never transfers credentials. The vault key is re-derived on each device from that device's WebAuthn credential; the wrapped verifier is what syncs (encrypted, useless without a credential).

## Effort Estimate

- `webauthn.ts` registration + unlock: 2d
- `vault-key.ts` wrap/unwrap + HKDF: 1d
- Multi-credential + revocation: 1d
- Settings UI + fallback flow: 1d
- Tests + docs: 1d

Total ≈ 6 days (M).

## Risks & Tradeoffs

- **Platform support:** WebAuthn is supported in Chrome/Edge/Firefox/Safari and Tauri webviews on macOS/Windows; Linux desktop webviews vary. Mitigation: detect support; grey out the option where unavailable.
- **Credential loss:** if the user loses their only WebAuthn credential (e.g. biometric sensor fails, security key lost) and has no password fallback, they are locked out. Mitigation: require a password fallback to be set before enabling WebAuthn; recommend registering two credentials (platform + roaming).
- **Rp.id constraints:** the WebAuthn rp.id must match the page's hostname. In Tauri, the rp.id is `tauri.localhost`; the credential is bound to the desktop install. Moving the profile to a different machine requires re-registration. Document this.
- **Vault key rotation complexity:** on password change or credential removal, the vault key must be re-wrapped under every remaining credential and the password. A bug here can lock the user out. Mitigation: extensive tests; atomic IndexedDB transaction; backup of the old wrapped verifier until the new one is confirmed.
- **No encryption at rest:** WebAuthn unwraps the verifier, but IndexedDB itself is still unencrypted (Stage 13 limitation; #05 addresses it). Document this clearly: WebAuthn is a convenience unlock, not a disk-encryption guarantee.
- **Biometric prompt fatigue:** prompting on every re-lock (after 1 minute inactivity) may annoy users. Mitigation: a Settings slider for "WebAuthn unlock grace period" (0–15 minutes) during which re-unlock is skipped after a successful unlock.

## Acceptance Criteria

- On a WebAuthn-capable browser, registering a platform credential and locking the app, then unlocking with Touch ID/Windows Hello, succeeds and shows the workspace.
- Removing the only WebAuthn credential reverts to password-only unlock without data loss.
- A failed WebAuthn assertion (mocked rejection) falls back to the password prompt.
- Registering a second credential and removing the first still allows unlock via the second.
- Changing the Stage 13 password re-wraps the vault key under all registered credentials.
- A vitest case verifies the wrap/unwrap round-trip with a known vault key and credential signature.
- A vitest case verifies that removing a credential re-wraps under the remaining ones and the password.
- The README's Stage 13 limitations entry is updated: "WebAuthn unlock is available on supported platforms as a convenience factor; it does not encrypt IndexedDB at rest."

## Open Questions

- Default `userVerification`: "required" (safer, may exclude some roaming keys) or "preferred" (broader compat)? Propose "required" for platform, "preferred" for roaming.
- Should we support a "remember unlock for N minutes" grace period to reduce biometric prompts? Propose yes, default 5 minutes, configurable 0–15.
- Should WebAuthn credentials sync across devices via #13/#14? Propose no — credentials are device-bound by design; each device registers its own.
