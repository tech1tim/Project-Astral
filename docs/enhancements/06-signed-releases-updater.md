# 06 — Signed releases + in-app updater

**Tier:** 2 · **Effort:** M (3–5 days) · **Depends on:** Tauri 2 updater plugin, CI (`.github/workflows/ci.yml`) · **Status:** Proposed

## Problem

Stage 27/28: "Unsigned development builds may display operating-system security warnings; public distribution should use platform code signing and notarization." Today users reinstall from CI artifacts (14-day retention), and desktop users have no in-app update path.

## Goals & Non-Goals

**Goals**
- Code-sign Windows MSI and macOS DMG/App in CI; notarize macOS.
- Ship a Tauri 2 updater endpoint so desktop users update in-app.
- Publish releases with signed update artifacts and a `latest.json` manifest.

**Non-Goals**
- Linux signing (`.deb`/`.AppImage` rely on package-manager trust; AppImage can be GPG-signed later).
- Auto-update without user consent (prompt, do not force).
- A self-hosted release server (use GitHub Releases as the update source).

## Proposed Design

1. **Signing secrets in CI.** Add repository secrets: a Windows code-signing certificate (base64-encoded PFX) + password; a macOS Developer ID Application certificate + key + notarization Apple ID/team/password.
2. **Tauri updater config.** Add the `updater` plugin to `src-tauri/Cargo.toml` (`tauri-plugin-updater`) and configure `tauri.conf.json` `plugins.updater` with endpoints pointing at GitHub Releases (`https://github.com/tech1tim/Project-Astral/releases/latest/download/latest.json`), plus the public key used to verify signatures.
3. **CI signing job.** A new `release` workflow (on tag push) that runs `npm run tauri build`, signs artifacts with `tauri signer` (Windows: `TAURI_SIGNING_PRIVATE_KEY` env; macOS: `codesign` + `notarytool`), and uploads MSI, DMG, `latest.json`, and `.sig` files to a GitHub Release.
4. **In-app update UI.** Settings → "Check for updates": queries the endpoint, compares version (`tauri.conf.json` `version` = 1.4.0), shows release notes, prompts to install; Tauri verifies the `.sig` before applying.

## New Files & Modules

- `.github/workflows/release.yml` — tag-triggered signing + release publishing.
- `src-tauri/capabilities/updater.json` — updater permission scope.
- `src/update-manager.ts` — frontend wrapper over `@tauri-apps/plugin-updater`: check, prompt, download, verify, install.
- Settings UI block in `main.ts`.

## Data Model / API Changes

- `tauri.conf.json`: add `plugins.updater` config (endpoints, pubkey) and `bundle.windows.certificateThumbprint` / `macOS.signingIdentity` as applicable.
- `src-tauri/Cargo.toml`: add `tauri-plugin-updater = "2"`.

## Library Choices

- **`tauri-plugin-updater`** (official Tauri 2 plugin) — built-in signature verification. No alternative; it is the supported path.
- **Signing:** Windows `signtool` (via cert), macOS `codesign` + `notarytool`. Standard toolchain.

## Integration Points

- CI `release.yml` reuses the existing `ci.yml` build matrix.
- The Settings page (Stage 13/15 area) gains an "Updates" section.
- Version metadata is already aligned at 1.4.0 across web/Rust/Tauri (Stage 16) — bump all three together per release.

## Effort Estimate

- Tauri updater plugin wiring + config: 1.5d
- `update-manager.ts` + Settings UI: 1.5d
- CI signing workflow (Windows + macOS notarization): 2d (mostly secrets/debugging)
- Generate signing keypair, publish pubkey, end-to-end test: 1d

Total ≈ 6 days (M) — assumes signing certificates are already obtained.

## Risks & Tradeoffs

- **Certificate acquisition** is out of scope here but is a prerequisite (cost + identity verification). Document the requirement.
- **Notarization flakiness** in CI. Mitigation: retry step, cache notarization tickets.
- **Update failures** mid-install. Mitigation: the Tauri updater downloads to temp and verifies the `.sig` before swapping; on failure the old build remains.
- **Key compromise:** the updater private key signs releases; protect it as a repo secret. Rotation path: bump the pubkey in `tauri.conf.json` and ship a release the old build cannot auto-apply (manual install once).

## Acceptance Criteria

- Tagging a release produces a GitHub Release with signed MSI, signed+notarized DMG, `latest.json`, and `.sig` files.
- An installed older build detects the new version, verifies the signature, and updates in-app after user consent.
- Tampering with the update artifact fails signature verification and is refused.
- CI signs on all three platforms in the matrix.

## Open Questions

- Update channel strategy (stable only, or a beta channel)?
- Whether to enforce "check on startup" vs. manual-only (recommend: manual + an optional startup-check toggle).
