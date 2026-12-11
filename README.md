# Project Astral

**An advanced, offline-first knowledge and information platform.**

Project Astral aims to bring a personal knowledge library, offline reference material, maps, local AI and useful utilities into one private workspace. It is designed to run both in a web browser and as a standalone desktop application.

> Project status: early development (0.1.0). Several modules shown in the interface are planned and are not yet implemented.

## Goals

- Keep personal knowledge and documents available locally.
- Make core features useful without an internet connection.
- Provide a unified interface for reference material, books, maps and tools.
- Support optional local AI runtimes without requiring a cloud account.
- Offer a browser experience and desktop builds from a shared codebase.
- Keep the application modular, transparent and maintainable.

## Current interface

The foundation interface includes:
- Workspace navigation for Knowledge, Library, Maps, Local AI and Tools.
- Module overview pages that distinguish planned functionality from implemented features.
- A module search field on the overview page (shortcut: `Ctrl+K` or `Cmd+K`).
- Dark and light themes, with the selected theme stored locally in the browser.
- Responsive layouts for desktop, tablet and mobile screens.
- Basic accessibility support, including keyboard focus styles and a skip-to-content link.

The module pages currently describe the roadmap; they are not yet connected to offline content, map data or an AI runtime.

## Technology

- TypeScript and Vite for the web application.
- Tauri 2 and Rust for the desktop shell.
- Local-first storage and offline indexing are planned for later milestones.

## Requirements

- Node.js 20 or newer and npm for the web development workflow.
- Rust stable and the platform-specific Tauri prerequisites for desktop builds.

## Run the web application

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://127.0.0.1:1420).

## Build the web application

```sh
npm run build
npm run preview
```

## Run the desktop application

After installing the prerequisites for Tauri 2:

```sh
npm install
npm run tauri dev
```

Create a desktop bundle:

```sh
npm run tauri build
```

Desktop packaging depends on the operating system and its native build dependencies. The project does not yet publish signed installers.

## Project structure

```text
src/                  Web application
  main.ts             Application shell and navigation
  style.css           Responsive interface
src-tauri/            Tauri 2 desktop application
  src/                Rust entry point and runtime
  capabilities/       Desktop permission policy
index.html             Web entry document
```

## Development principles

1. Offline-first: network access must never be assumed for local content.
2. Privacy: local data stays on the user's device unless the user explicitly exports or shares it.
3. Modularity: each major feature should be independently testable.
4. Accessibility: keyboard navigation, readable contrast and reduced-motion support.
5. Honest status: planned features must be clearly distinguished from working features.

## Security

See [SECURITY.md](SECURITY.md) for vulnerability reporting guidance. Do not include private data, credentials or exploit details in public issues.

## License

Project Astral is distributed under the Apache License 2.0. See [LICENSE](LICENSE).
