# 09 — Plugin / module API

**Tier:** 3 · **Effort:** XL (2+ weeks) · **Depends on:** Tauri commands, module registry in `main.ts` · **Status:** Proposed

## Problem

The README lists modularity as a core development principle, but modules (Knowledge, Library, Maps, Local AI, Tools) are hardcoded in `main.ts`. Extending Astral requires forking. A plugin contract would let others add tools without forking, growing a community around the platform.

## Goals & Non-Goals

**Goals**
- Define a stable module/plugin contract: a plugin declares an id, title, icon, a view factory, optional settings, and optional Tauri command handlers.
- Load built-in modules (the current five) through the same contract.
- Allow loading third-party plugins from a known directory (desktop) or a registry (web, sandboxed).

**Non-Goals**
- A full plugin marketplace.
- Hot-reloading of native Rust plugins (static registration at startup is enough for v1).
- Granting plugins arbitrary filesystem access (scoped capabilities only).

## Proposed Design

1. **Module interface (TS):**
   ```ts
   interface AstralModule {
     id: string;
     title: string;
     icon: string;
     view(container: HTMLElement, ctx: ModuleContext): void;
     settingsSchema?: SettingsSchema;
     commands?: Record<string, CommandHandler>; // desktop-only
   }
   ```
2. **Registry** — `src/module-registry.ts` holds a `Map<string, AstralModule>`. `main.ts` builds the workspace navigation from the registry instead of hardcoded entries.
3. **Built-in migration** — Knowledge, Library, Maps, Local AI, and Tools are each refactored into a module under `src/modules/<name>/` implementing `AstralModule`.
4. **Third-party plugins (desktop)** — a `plugins/` directory next to the app data; Tauri scans it at startup, loads JS via a sandboxed, `eval`-free loader (a bundled plugin manifest + a Web Worker), and registers Tauri commands from a Rust-side `plugin_commands` registry with explicit per-plugin capabilities.
5. **Capabilities** — each plugin declares needed capabilities (e.g. `fs:read`, `net:loopback`); `src-tauri/capabilities/` enforces them (Stage 11 capability model).

## New Files & Modules

- `src/module-registry.ts`, `src/module-types.ts`.
- `src/modules/{knowledge,library,maps,local-ai,tools}/index.ts` (refactored built-ins).
- `src-tauri/src/plugins.rs` — plugin discovery + command registration.
- `src/plugin-loader.ts` — desktop plugin sandbox loader.

## Data Model / API Changes

- Settings: `enabledPlugins: string[]`.
- Tauri capabilities: per-plugin capability files under `src-tauri/capabilities/plugins/<id>.json`.

## Library Choices

- **Loader:** no `eval`; load plugin JS in a Web Worker with a message-port API. Alternative: dynamic `import()` from a `blob:` URL with a capability gate — simpler but less isolated. Recommend the worker approach for v1.
- **Rust:** Tauri's command registry; no new crate.

## Integration Points

- `main.ts` workspace navigation and `Ctrl+K`/`Cmd+K` search read from the registry.
- Settings gains a "Plugins" section (enable/disable).
- Stage 12 performance profiles can disable nonessential plugins under Low Resource.

## Effort Estimate

- Module interface + registry + built-in refactor: 5d
- Desktop plugin loader (worker sandbox): 3d
- Tauri plugin discovery + per-plugin capabilities: 3d
- Settings UI + docs (plugin authoring guide): 2d

Total ≈ 13 days (XL).

## Risks & Tradeoffs

- **Security:** third-party code in a privacy-first app is risky. Mitigation: worker sandbox, explicit per-plugin capabilities, no FS/network by default, user approval per plugin.
- **API stability:** once external plugins exist, the contract is hard to change. Mitigation: version the API (`moduleAPIVersion`), ship v1 deliberately.
- **Complexity:** significant refactor of `main.ts`. Mitigation: do behind the registry with built-ins first; third-party loading is the last sub-task.

## Acceptance Criteria

- The five built-in modules render identically after the refactor.
- A sample third-party plugin (e.g. a "Unit converter" tool) loads from the `plugins/` directory, appears in navigation and `Ctrl+K`, and has no FS/network access unless its capability is granted.
- Disabling a plugin removes it from navigation and unloads its worker.
- A capability-violating plugin is refused.

## Open Questions

- Web-build third-party plugins (served from a registry) or desktop-only for v1? (Recommend desktop-only for v1; web plugins later with stricter CSP.)
- Plugin packaging format (a folder with `manifest.json` + `main.js`).
