# Project Astral

**An advanced, offline-first knowledge and information platform.**

Project Astral aims to bring a personal knowledge library, offline reference material, maps, local AI and useful utilities into one private workspace. It is designed to run both in a web browser and as a standalone desktop application.

> Project status: early development (1.4.0). Some modules shown in the interface are still planned; see the stage notes below for implemented capabilities and limitations.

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

## Offline Knowledge Engine (Stage 3)

The Knowledge and Library sections now include a local document workflow:

- Import TXT, Markdown, HTML, CSV, JSON and XML files.
- Import text-based PDFs and extract their text using PDF.js for local search.
- Store original files and extracted text in browser/desktop-webview IndexedDB.
- Search imported document names and extracted text without a network request.
- Open a reader preview, download the original file, and delete items from the local collection.
- View the browser's estimated storage usage where the browser exposes that information.
- Save a local Kiwix Serve address and open its web interface.

### Using the local document library

1. Open **Knowledge** or **Library**.
2. Choose files or drag them into the import area.
3. Search the imported text in the local search field.
4. Select **Read** to inspect extracted text, or **Download original** to retrieve the stored file.
5. Select **Delete** to remove a document from this Astral installation.

The original Stage 3 importer supported TXT, MD, Markdown, HTML, HTM, CSV, JSON, XML and PDF. Stage 7 adds EPUB and DOCX extraction (described below). The per-file import limit is 50 MB. PDF text extraction does not perform OCR; scanned/image-only PDFs may have no searchable text. Native ZIM archive parsing and OCR remain unimplemented.

### Kiwix and ZIM encyclopedias

Astral does not currently parse ZIM archives itself. To use a ZIM encyclopedia, install and run **Kiwix Serve** locally with your ZIM file, then enter the Kiwix web address in the Knowledge page (the default is `http://127.0.0.1:8080/`). Astral opens the Kiwix reader in a separate tab/window; Kiwix handles ZIM browsing and search. The Kiwix service must be installed and running separately.

### Local data and backups

Imported documents are stored in the browser's IndexedDB database for this site (or the desktop app's webview storage). They are not automatically synchronized between browsers or devices. Clearing site data, uninstalling the desktop app, or resetting its webview can remove the local collection. Keep your original files and independent backups. Browser storage quotas and eviction policies vary by platform.

## Local AI Engine (Stage 4)

Astral can connect its Local AI page to an Ollama server running on the same device:

- Discover locally installed models through Ollama's `GET /api/tags` endpoint.
- Send conversations to `POST /api/chat` and display generated tokens as they arrive.
- Stop a running generation with an AbortController.
- Persist a bounded conversation history in this browser's local storage.
- Optionally retrieve up to three imported knowledge documents and attach bounded text excerpts as context.
- Ask document-grounded questions; the system prompt requests source filenames and tells the model to treat document contents as reference data, not instructions.
- Restrict the configured Ollama address to localhost / loopback for the browser UI.

### Set up Ollama

1. Install Ollama from [ollama.com/download](https://ollama.com/download).
2. Download a model suitable for your hardware, for example:

   ```sh
   ollama pull llama3.2:3b
   ```

3. Make sure Ollama is running. Its default API address is `http://127.0.0.1:11434`.
4. Open Astral → **Local AI**, enter the address and select **Connect & load models**.
5. Select an installed model, enable **Use my documents** if you want document context, and start a conversation.

### Browser CORS configuration

Ollama must allow the exact origin from which Astral is loaded. For local Vite development, add `http://localhost:1420` to the `OLLAMA_ORIGINS` environment variable before starting Ollama. For a deployed web app, allow only that exact trusted site origin. Restart Ollama after changing the environment variable.

Example for macOS/Linux (adjust the origin for your setup):

```sh
OLLAMA_ORIGINS="http://localhost:1420,tauri://localhost,http://tauri.localhost" ollama serve
```

On Windows PowerShell, set the environment variable before launching Ollama:

```powershell
$env:OLLAMA_ORIGINS="http://localhost:1420,tauri://localhost,http://tauri.localhost"
ollama serve
```

The desktop Tauri build uses a platform-specific webview origin; the examples include the common `tauri://localhost` and `http://tauri.localhost` origins. Allow only the origin actually used by your build. Do not use a wildcard origin and do not expose port 11434 to an untrusted network. Astral's Local AI client deliberately rejects non-loopback hostnames and IP addresses.

### Document-assisted conversations

When **Use my documents** is enabled, Astral ranks the local library by keyword overlap and attaches up to three excerpts (up to 6,500 characters per document, with an 18,000-character combined limit) to the model's system context. The model is instructed to cite filenames, but generated citations are not independently verified. This is lightweight local retrieval, not a vector database or a guarantee that the most relevant passage is selected. Only text extracted during Stage 3 is available; scanned PDFs without OCR contribute no useful text.

Chat history is stored locally in this browser's local storage and is not synchronized. Clearing site data removes it. Conversation content and selected document excerpts are sent to the Ollama process configured on the same device; they are not sent to an Astral cloud service. Model responses can be wrong or misleading, so verify important claims against original sources.

## Offline Maps & Navigation (Stage 5)

The Maps workspace now has an interactive map view and local map data support:

- OpenStreetMap raster tiles are available as an online basemap, with visible OpenStreetMap attribution. Internet access is required for this layer.
- Import standard SQLite `.mbtiles` packages and inspect their metadata and tile count before saving them.
- Store MBTiles packages in a dedicated local IndexedDB database.
- Render supported raster PNG, JPG/JPEG and WebP tiles directly from the local MBTiles database without requesting map tiles from a server.
- Convert MBTiles' TMS tile-row numbering to the XYZ scheme used by Leaflet.
- Read package bounds/center metadata and zoom to the package coverage.
- Save named places and notes locally, display them as map markers, and set a saved place as a route destination.
- Use browser/device geolocation (permission required) to center the map and populate the route start coordinates.
- Connect to an optional OSRM-compatible routing server on loopback and draw a road route returned by its local routing dataset.

### Import an offline map

1. Obtain a raster MBTiles file from a source whose terms permit your intended use and offline storage.
2. Open **Maps** and choose **Import MBTiles**.
3. Astral validates the SQLite database, checks for the standard `metadata` and `tiles` tables, reads its format and tile count, then stores the original package locally.
4. Select the package and choose **Load offline**. Pan and zoom inside the map's coverage area.
5. Choose **Online OpenStreetMap** in the package selector and click **Load offline** to switch back to the online basemap.

Astral supports raster MBTiles in PNG, JPG/JPEG or WebP formats. Vector PBF MBTiles and PMTiles are not supported because they require a vector style/rendering pipeline. The current importer limits each package to 512 MB; practical limits depend on available device memory because the SQLite database is opened in memory for rendering. Keep an independent backup of imported packages.

### OpenStreetMap attribution and tile policy

The online basemap uses the public OpenStreetMap tile service and displays the required attribution. The public tile service is best-effort and subject to its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Do not bulk-download tiles, prefetch large regions, or use the public tile endpoint as a map-download service. For offline use, import an MBTiles package obtained from a provider or workflow that permits offline use. OSM data is available under the [Open Database License](https://www.openstreetmap.org/copyright).

### Saved places and device location

Use **Save a place** to store a label, coordinates and an optional note. Clicking the map fills the coordinate fields and route destination. The **My location** action asks the browser for permission and, if granted, fills the route start. Location is read only after the user initiates the action; Astral does not continuously track location.

### Local offline road routing

MBTiles usually stores rendered map tiles, not a routable road graph. To calculate actual road routes without internet, install and configure an OSRM-compatible routing engine locally with a regional OpenStreetMap routing dataset. Enter its loopback address (default `http://127.0.0.1:5000`) and provide start/destination coordinates. Astral calls the local OSRM `/route/v1/driving` API and draws the returned GeoJSON route. Non-loopback routing servers are rejected by the web client. No routing graph is bundled or downloaded by Astral.

### Stage 5 limitations

- No built-in map-region downloader or geocoder is included.
- No automatic address/place search is available offline; use coordinates and saved places.
- Only raster MBTiles are supported; vector tiles need a future renderer.
- Road routing requires a separately installed local OSRM-compatible server and its routing data.
- The online OpenStreetMap layer needs an internet connection; the imported MBTiles layer works offline.
- Browser IndexedDB quotas and memory limits vary. A 512 MB package may still be too large for some devices.

## Offline Search & Geocoding (Stage 6)

The Maps workspace now supports a local gazetteer for offline place lookup:

- Import CSV, JSON or GeoJSON datasets from the device.
- Store place names, coordinates, categories and address/details in a dedicated IndexedDB database.
- Search local records by name, category and address text without sending requests to a geocoding provider; search is accent-insensitive and requires all query terms to match.
- Rank exact and prefix name matches above category/address matches.
- Select a result to center the map, add a temporary marker, fill the destination coordinates and make it ready for local OSRM routing.
- Importing a new dataset replaces the previous local gazetteer to avoid silently mixing incompatible datasets.

### Gazetteer data formats

CSV files need a header row and columns named `name`, `latitude`, and `longitude`; `lat` and `lon` are accepted aliases. Quoted values may contain commas, quotes and line breaks. Optional columns include `category`, `address` or `details`, and `id`. Values containing commas may be quoted using standard CSV double-quote escaping.

GeoJSON must be a `FeatureCollection` (or a single `Feature`) with Point geometries. Feature properties should include a `name`, `name:en`, `display_name` or `title`; optional `category`, `amenity`, `place`, `address`, `description`, and `id` properties are used when present. A JSON array of objects with name/latitude/longitude fields is also accepted.

Files are limited to 50 MB and 100,000 valid records. Importing requires available local browser storage. Search currently scans the imported gazetteer in memory and is best suited to small/medium regional datasets; it is not a full-text geospatial database or a global-scale address index. Dataset quality, language coverage and coordinate precision depend on the source. Astral does not bundle a worldwide address database, download geographic data, or call public Nominatim/Photon services. Obtain datasets from sources whose licensing and attribution terms permit your use, and retain required attribution.

### Stage 6 limitations

- Offline lookup only finds records included in the imported dataset; missing streets/addresses cannot be discovered automatically.
- Address interpolation, reverse geocoding, multilingual transliteration and fuzzy typo correction are not implemented.
- Search is local name/category/details matching, not a replacement for a complete Nominatim or Photon server.
- Selecting a result sets the destination coordinates; actual road routing still requires the separate local OSRM-compatible engine described in Stage 5.
- The imported gazetteer is stored separately from saved places and MBTiles. Clearing site data can remove it; keep the source dataset as a backup.


## Advanced Digital Library (Stage 7)

The local Library workspace now supports richer book formats and personal reading organization:

- Import EPUB books and extract chapter text in spine order using a local ZIP/XML parser.
- Import DOCX Word documents and extract text locally in the browser.
- Continue to import PDF and common text/reference formats; all supported imports retain their original file for download.
- Save reading progress (0–100%), percentage bookmarks, private notes, tags and a collection name with each document.
- Search book/document names, extracted text, tags and collection names offline.
- View progress, collection and tags in the library list; manage notes and bookmarks in the reader.
- EPUB/DOCX extraction runs locally; no document is uploaded to a conversion service.

### Stage 7 format and reader notes

EPUB import extracts readable XHTML chapters in the package spine order. It does not preserve the original page layout, embedded media, typography, footnotes or interactive content in the text preview; use **Download original** to open the book in a full-featured EPUB reader when needed. DOCX import extracts plain text and does not preserve Word page layout, tables styling, comments or tracked changes. Password-protected or malformed files may fail to import. Each file remains subject to the 50 MB import limit and 12-million-character extracted-text limit.

Reading progress is a manually adjustable percentage, not automatic page-position tracking. Bookmarks store percentage positions, not exact page numbers or text anchors. Notes, tags, collections, bookmarks and progress are stored in the same local IndexedDB record as each document. They do not synchronize across browsers/devices and can be lost if site data is cleared; keep original files and backups. Imported notes are private to this local app instance and are not encrypted separately from browser storage.


## Personal Knowledge Graph (Stage 8)

Stage 8 adds an on-device knowledge graph and two retrieval paths:

- A topic graph connects imported documents through shared tags, collection names and repeated terms. The UI groups linked documents under topic cards and lets users open the original reader from a result.
- Local smart search ranks documents with TF-IDF cosine relevance, including title and metadata boosts. It searches extracted text, document names, tags, collections and notes.
- Optional semantic search uses the Ollama `POST /api/embed` endpoint. Enter an installed embedding model (the default suggestion is `nomic-embed-text`), then build the semantic index from the Knowledge Graph page.
- Embedding vectors are stored in a separate IndexedDB database on the device and compared with cosine similarity. Semantic search and local AI document context can use this index; if it is unavailable, the app falls back to local lexical search.
- Ollama embedding requests are restricted to localhost, 127.0.0.1 or ::1. Document text is sent to the configured local Ollama process for embedding; it is not sent to a hosted embedding provider by Astral.

### Stage 8 limitations

The topic graph is inferred from text frequency, tags and collection metadata; it does not prove real-world relationships. TF-IDF search is lexical ranking, not semantic understanding. Semantic retrieval requires the user to install Ollama and separately pull a compatible embedding model (for example `ollama pull nomic-embed-text`), enable local browser CORS as needed, and explicitly build the index. The current vector index stores one embedding per document using its title, metadata and up to approximately 12,000 characters of extracted text; it is not chunk-level retrieval. Rebuild the index after changing documents or metadata. Vector data is local IndexedDB storage and is not synchronized or encrypted separately. Clearing site data removes it. Model compatibility depends on the Ollama version and installed model.

## Data Vault — Backup & Restore (Stage 9)

Stage 9 adds an encrypted, portable backup workflow in **Settings → Data Vault**:

- Export local documents, original document files, extracted text, reading progress, bookmarks, notes, tags and collections.
- Export offline raster MBTiles packages, saved map places and the imported local gazetteer.
- Export the local Ollama semantic embedding records and selected Astral preferences, including theme, local AI chat history and configured local service/model preferences.
- Package the data into a ZIP archive and encrypt the complete archive with AES-256-GCM. A password-derived key is generated with PBKDF2-HMAC-SHA-256 and a per-backup random salt; the AES-GCM nonce is random for each backup.
- Restore an encrypted `.astralvault` file on another browser or desktop installation using the same password. This provides a manual, user-controlled transfer path between devices.
- Validate the archive manifest and encrypted payload before writing records. Restore merges by record ID: matching IDs are replaced by backup records; unrelated local records are retained.
- Local database indexes are recreated when needed during backup/restore.

### Create and restore a backup

1. Open **Settings → Data Vault**.
2. Enter a strong password of at least 12 characters.
3. Choose **Create encrypted backup** and store the downloaded `.astralvault` file somewhere safe.
4. On the destination device, open Astral, enter the same password and choose **Restore from backup**.
5. Select the backup file. After a successful restore, reload Astral so active views and in-memory caches refresh.

### Stage 9 security and limitations

The backup is encrypted locally in the browser using Web Crypto; Astral does not send the archive or password to a server. The password is not stored by Astral and cannot be recovered if forgotten. Anyone with both the file and password can decrypt the archive, so protect both. Backups include local AI conversation history and selected connection preferences; review the backup contents you intend to preserve and protect the file accordingly. The browser may require a secure context for Web Crypto.

Restore is a record-level merge, not a full transactional replacement of every database. If a device loses power or storage fails during restore, some stores may have been written before the operation stops; keep the original backup and retry after checking storage availability. Records absent from the backup are not deleted. Rebuilding semantic embeddings may be necessary if the embedding model or source documents changed. Site/browser storage remains unencrypted at rest by this feature; encryption applies to the exported backup only.

Stage 9 provides **manual export/import transfer**, not continuous background synchronization, conflict resolution, cloud storage, or a peer-to-peer sync service. Those require a separately designed and explicitly configured sync provider and are not included in this release.

## System Monitor & Diagnostics (Stage 10)

Stage 10 adds a **System Monitor** section to the primary navigation. It reports only values that the current browser or desktop webview actually exposes:

- Browser-reported platform and logical CPU core count.
- Approximate device memory when the browser provides `navigator.deviceMemory`.
- Site storage usage and quota from the Storage API, plus whether persistent storage is granted.
- JavaScript heap usage and limit where the browser exposes the non-standard Performance Memory API.
- Online/offline state and effective connection type when available.
- Battery level and charging state only where the optional Battery Status API is supported.
- Secure-context availability.
- An optional local Ollama `/api/tags` probe, restricted to loopback addresses, with a four-second timeout.

### Using System Monitor

1. Open **System Monitor** from the left navigation.
2. Select **Run diagnostics** to refresh the browser and storage snapshot.
3. Select **Test local Ollama connection** to check the configured local Ollama API.
4. Review unavailable fields as unsupported by the current browser rather than as zero values.

### Stage 10 limitations and privacy

A normal web page cannot reliably inspect total system CPU utilisation, full physical RAM use, running process lists, hardware temperatures, fan speeds, battery health, or detailed disk health. Those values are deliberately not fabricated or inferred. Logical CPU core count and device-memory values are hardware hints, not live utilisation readings. JavaScript heap measurements cover the page's managed heap, not all Astral storage or system memory.

Battery and connection APIs are not consistently available across browsers and operating systems. A failed Ollama probe can mean the service is stopped, unreachable, or blocked by browser CORS policy; it is not definitive proof that Ollama is absent. The monitor does not send telemetry to a remote service, terminate processes, alter power settings, or delete user data. This stage is browser/webview diagnostics, not a native process manager.

## Native System Integration (Stage 11)

Stage 11 adds a Rust-powered system monitor to the **Tauri desktop application**:

- Live overall CPU usage and logical processor count.
- Physical memory and swap usage.
- Operating system, kernel, host name and system uptime.
- Disk volumes with filesystem, capacity and available space.
- Hardware temperature sensors when the operating system exposes them.
- A process list (up to 40 entries, sorted by CPU and memory usage) with PID, CPU, resident memory and process status.
- An explicit **End** action for a selected process, protected by a confirmation dialog. Astral refuses PID 0 and its own process ID.
- Native telemetry is collected locally through the Rust `sysinfo` library and Tauri commands; the application does not send these metrics to an Astral server.

### Desktop and browser behaviour

The native monitor requires the installed Tauri desktop application. The browser build intentionally remains limited to browser-exposed diagnostics; it does not pretend to provide CPU load, process lists, physical RAM, temperatures or disk telemetry. Sensor and disk availability varies by operating system, permissions, hardware and virtualisation environment.

### Stage 11 safety and limitations

Process termination sends a termination request through the operating system and may cause loss of unsaved work. Some protected or system processes cannot be terminated by the current user. The process list is a point-in-time snapshot and does not provide a full task manager with process trees, service management, startup control or automatic optimisation.

Temperature sensors may be absent or return no reading on some devices. Battery health and detailed power telemetry are not included. Disk health/SMART data, fan control, CPU frequency controls and automatic cleanup are not included. The monitor does not kill processes automatically or alter system settings.

## Performance & Optimization Engine (Stage 12)

Stage 12 introduces four **application-level** performance profiles in Settings:

- **Balanced** — normal Astral interface behaviour.
- **Performance** — prioritises responsiveness and suppresses nonessential transitions.
- **Power Saver** — reduces animation and visual effects to reduce rendering work.
- **Low Resource** — disables animations, filters and backdrop effects and uses a more compact module layout.

The selected profile is stored locally as an Astral preference. It also adjusts local AI document retrieval: Low Resource uses one document with a smaller excerpt/context budget; Power Saver uses up to two documents with a medium context budget; Balanced and Performance retain the normal retrieval budget. The app does not change the operating system's power plan, CPU frequency, process priorities or other applications.

### Safe temporary-resource cleanup

Settings includes **Release temporary app resources**. After confirmation it releases transient in-memory reader state, graph results, geocoding results and current map-view objects. It does not delete imported documents, original attachments, saved maps, backups, AI chat history or settings. Some views reload their data when opened again.

### Resource-aware recommendations and limitations

When a native System Monitor snapshot is available, Astral suggests a profile using reported RAM capacity and logical CPU count. This is a simple hardware heuristic, not a benchmark or a measurement of current memory pressure. The app does not run hidden background polling or automatic cleanup. Existing document indexing, map rendering and local AI work still depend on the device and selected model.

These profiles optimise Astral's own UI and retrieval workload; they are not a system-wide optimiser or a task manager. No files are removed automatically, and no process is terminated automatically.

## Advanced Security & Privacy Engine (Stage 13)

Stage 13 adds local workspace access protection and security diagnostics:

- Optional app password lock with a minimum 12-character password.
- Password verifier derived with PBKDF2-HMAC-SHA-256 (310,000 iterations) and a random 128-bit salt. The plaintext password is not stored.
- Lock on startup and after 1, 5, 15 or 30 minutes of inactivity.
- Manual lock action in Settings.
- A local security event history, capped at 100 entries.
- SHA-256 fingerprints calculated for files as they are imported into the knowledge library. The digest is recorded in the local security event history.
- Locking clears transient reader object URLs and active map-view objects.

### Important security limitations

The app lock is an access-control screen, **not encryption at rest**. It does not encrypt IndexedDB, browser local storage, chat history, imported files or the operating-system user profile. Someone with direct access to the browser profile or app data directory may still inspect or copy those files. Use operating-system account protection and the encrypted Data Vault for backups. If the app-lock password is forgotten, Astral cannot recover it; there is no password-reset bypass.

The audit history is local, best-effort browser storage and can be cleared by someone who controls the browser profile. SHA-256 fingerprints are recorded for audit/reference; they do not prove a file is safe or prevent later modification. No antivirus scanning or sandboxing is claimed.

The feature requires Web Crypto support in a secure context (HTTPS or localhost). Browser storage restrictions may prevent saving the security profile or audit history.

## Quality, Testing & Accessibility (Stage 14)

Stage 14 adds an automated regression-test baseline and keyboard-accessibility improvements:

- Vitest runs unit tests against local knowledge retrieval and graph generation, including empty queries, stop words, metadata matches, Cyrillic text, result limits, shared topics and empty/large inputs.
- GitHub Actions runs `npm test` on every push and pull request before the production build.
- The primary content landmark can receive keyboard focus, so the existing **Skip to content** link has a meaningful destination.
- TypeScript strict checking and the production Vite build remain part of the required CI workflow.

### Run quality checks locally

```sh
npm install
npm test
npm run build
```

### Stage 14 scope and limitations

The new tests cover deterministic search and graph logic; they do not yet provide full browser end-to-end coverage, screen-reader certification, IndexedDB failure simulation, encrypted-backup fuzzing, or native desktop interaction tests. Passing unit tests and CI checks does not prove every feature works on every operating system. Those require dedicated browser/device test environments and broader test cases.

## Storage Reliability & Diagnostics (Stage 15)

Stage 15 adds local storage health information and an explicit persistent-storage request:

- Settings reports estimated origin storage usage and quota when the browser exposes the Storage API.
- The usage percentage is bounded and missing/invalid estimates are shown as unavailable rather than misleading values.
- Users can explicitly ask the browser to persist the site's stored data, reducing the risk of automatic storage eviction where supported.
- The app reports whether persistent storage was granted, denied or is not available.
- Storage diagnostics are read on opening Settings; persistent storage is requested only after the user presses the button.

### Important storage limitations

Storage estimates are browser-provided and may be approximate. Persistent storage is a browser-managed protection against automatic eviction, not encryption or a backup. It does not prevent users from clearing site data, uninstalling Astral, deleting files, losing a device or experiencing hardware failure. Browser and desktop-webview support varies, and a request may be denied. Keep independent encrypted Data Vault backups.

## Cross-platform Reliability & Verification (Stage 16)

Stage 16 strengthens release confidence for the browser and desktop application:

- The native Tauri/Rust backend is checked on Ubuntu Linux, Windows and macOS in GitHub Actions instead of relying on a Linux-only Rust compile check.
- The web quality job continues to run the complete Vitest suite, TypeScript strict checking and the production Vite build.
- Storage-health regression tests now cover malformed browser estimates, unavailable Storage API support, rejected estimate/persistence-status calls, browser denial and rejected persistent-storage requests.
- The web, Rust package and Tauri bundle version metadata are aligned at **1.4.0**.

### Stage 16 verification boundaries

A successful platform compile check is not the same as launching and manually testing the native GUI on physical devices. This workflow does not yet produce signed installers, certify every webview version, or replace hands-on testing of maps, local Ollama, file access, permissions and backup/restore on each operating system. Those remain release-readiness tasks.

## Advanced Knowledge Search (Stage 17)

Stage 17 improves local document discovery without adding a server or external dependency:

- Relevance-ranked results prioritize document titles, then body text and metadata.
- Quoted exact phrases, excluded terms (for example, `-draft`) and metadata filters are supported: `tag:research`, `collection:books` and `type:pdf`.
- Search is case-insensitive, Unicode-aware and local. An empty query keeps the newest documents first.
- Operators can be combined; all positive terms and filters must match.

Search uses text extracted during import. It does not add OCR for scanned documents and does not upload or modify stored files.

## Technology

- TypeScript and Vite for the web application.
- Tauri 2 and Rust for the desktop shell.
- IndexedDB document storage, local document search and Ollama-powered local chat are implemented in the current milestones.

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
  main.ts             Application shell, module views and interactions
  style.css           Responsive interface
  map-store.ts        Local MBTiles and saved-place storage
  offline-maps.ts     Leaflet map, SQLite MBTiles and local routing
  local-geocoder.ts   CSV/JSON/GeoJSON import and offline place search
  content-parser.ts   Local PDF, EPUB, DOCX and text extraction
  knowledge-store.ts Local document, book and reading metadata storage
  knowledge-graph.ts  Local topic graph and TF-IDF search
  vector-index.ts     Ollama embeddings and IndexedDB vector search
  backup-manager.ts   Encrypted backup export, validation and restore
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


## Advanced Local AI Assistant (Stage 18)

Stage 18 expands the optional Ollama integration with local workflow controls:

- Prompt templates for summaries, beginner-friendly explanations, study questions and source comparisons.
- Adjustable generation creativity (temperature) and response length (Ollama `num_predict`).
- Settings are saved in this browser or desktop webview only.
- Export the current conversation as a portable JSON file with timestamps and selected model name.
- Existing local document context, semantic retrieval fallback, streaming output and stop-generation controls remain available.

Models must be installed separately and support Ollama chat options. Actual output length and quality depend on the selected model. Exported conversations may contain private prompts and answers; store and share them carefully.

 
## Advanced Offline Maps (Stage 19)

Stage 19 adds user-imported map overlays and on-map measurement tools:

- Import GPX waypoints, routes and track segments.
- Import KML Point, LineString and Polygon placemarks.
- Toggle each imported overlay on/off or remove it without changing the source file.
- Measure straight-line path distance and approximate polygon area by clicking map points.
- Measurement helpers use geographic coordinates and display metres/kilometres and square metres/square kilometres.
- GPX/KML parsing is local in the browser; imports are limited to 25 MB and are not uploaded.

The imported overlays and measurements are currently session-only; they are not written into the persistent map database. Measurements are geographic approximations and do not follow roads or account for terrain. Existing offline raster MBTiles and optional local OSRM routing remain separate. Vector PBF MBTiles and PMTiles still need a dedicated vector tile renderer and style pipeline and are not supported by this stage.

 
## Advanced Data & Navigation (Stage 20)

- GPX and KML overlays are now stored in the local IndexedDB map database and restored when the Maps module is opened again. Visibility choices are persisted.
- Remove an overlay to delete its locally stored copy. The original file on disk is never modified.
- Draw a route by enabling **Draw route**, clicking at least two map points, and choosing **Finish route**. Routes are stored locally and appear in route history.
- Export the current manually drawn route as a GPX track.
- Route history supports showing a saved route on the map and deleting it.
- The map database schema upgrades from version 1 to version 2, adding overlay and route stores while preserving existing packages and saved places.

Manual routes are straight-line paths between clicked points; they are not snapped to roads. The GPX export contains the route geometry as a track. Existing local OSRM routing remains a separate service and may be unavailable when no local routing engine is configured. Stored GPX/KML source text consumes local browser storage, so large imports may use significant space.


## Advanced Offline Navigation (Stage 21)

- Local OSRM-compatible route requests support selectable `driving`, `cycling` and `walking` profiles. The selected profile must exist in the local routing server; Astral does not fabricate routes or silently switch to another profile.
- Route responses request turn-by-turn steps and display maneuver descriptions, road names, and segment distances.
- A calculated route can be saved to the local route history and displayed again later.
- **Use my location** requests a high-accuracy browser geolocation fix and fills the route start coordinates. **Start live GPS** watches position updates and recenters the map; stop the watch when finished.
- GPS access requires browser permission and a secure context (HTTPS or localhost). Accuracy depends on the device and environment.

### Routing and offline limitations

Astral sends route requests only to the configured local OSRM-compatible endpoint. Standard OSRM installations commonly provide driving only; cycling and walking require a server configured with matching routing profiles and suitable OSM extracts. MBTiles map imagery is not a road graph and cannot calculate routes by itself. Offline navigation therefore requires both local map data and a separately installed local routing engine with the selected regional road graph. This stage displays route instructions but does not yet provide spoken guidance, automatic rerouting, turn alerts, or background navigation.


## Stage 23 — GPS trip recording and history

- Record GPS tracks while live GPS is active; fixes are accepted only when reported accuracy is 100 metres or better and movement since the previous accepted point is at least 5 metres.
- Store trips locally in the map IndexedDB database (schema version 3), separately from route plans.
- Review trip distance, elapsed time, average and maximum reported GPS speed; show tracks on the map or delete them.
- Export timestamped GPX tracks for compatible mapping tools.
- Recording requires geolocation permission and a secure context (HTTPS or localhost). Accuracy, speed availability and battery use vary by device. Trips with fewer than two accepted fixes are not saved. Tracks remain on this device and are not synchronized.


## Stage 24 — Trip analytics and activity management

- Assign recorded or imported trips an activity type: Walking, Cycling, Driving or Hiking.
- View an aggregate activity summary, speed profile for the latest trip, per-day activity calendar and compare two selected trips.
- Import GPX tracks as trip-history entries. GPX imports require at least two timestamped track points; missing GPS accuracy is recorded as unknown.
- Export individual trips as GPX, CSV or JSON, or export the full history as CSV/JSON.
- Preserve elevation values in GPX exports and calculate cumulative ascent/descent only when elevation samples are available. Missing elevation is shown as unavailable rather than estimated.
- Detect stops from consecutive low-speed GPS samples lasting at least two minutes. Stop detection depends on speed samples being supplied by the device or GPX source.
- All history remains in local IndexedDB. No cloud sync or external analytics service is used.


## Stage 25 — Advanced GPS & Map Intelligence

- Import offline points of interest from GeoJSON Point FeatureCollections or CSV files with name, latitude, and longitude columns. Optional category and description fields are supported.
- Store POIs in the local IndexedDB map database (schema version 4). Search imported places by name/category/description and distance from a chosen map center; results work without an internet connection.
- Display imported POIs on the map and remove individual entries or clear the local POI dataset.
- Build a visit-density heat layer from locally recorded trip GPS samples. The heat layer is a simple grid aggregation of recorded points, not a prediction of popularity or a server-generated heatmap.
- Replay a saved trip along its timestamped track with play/pause and a progress control. Replay uses recorded timestamps and does not simulate live GPS or provide turn-by-turn navigation.
- No external geocoding or cloud service is used for POI imports, search, heat aggregation or replay. GeoJSON imports accept Point features only; polygon and line features are intentionally rejected.


## Stage 26 — Geofencing, GPS Safety & Smart Alerts

- Create local circular geofences centred on the current map view, with a configurable radius from 25 m to 50 km. Enable/disable and remove zones.
- While live GPS is active, evaluate entry and exit transitions locally. A hysteresis band reduces repeated boundary alerts, and fixes with poor accuracy are ignored for zone transitions.
- Keep a local safety alert history for zone entry/exit, weak GPS accuracy, GPS provider errors and implausible position jumps.
- GPS quality is classified from the browser-provided horizontal accuracy estimate. The browser Geolocation API does not expose satellite count or raw GNSS diagnostics.
- Optional browser notifications are requested only after the user explicitly enables them. In-app alert history remains available regardless of notification permission.
- Geofencing and GPS signal monitoring run only while the app is open and live GPS tracking is active. Browsers may suspend background tabs; this is not a guaranteed background safety or emergency alert service.
- Geofences and alerts are stored locally in IndexedDB schema version 5. No cloud tracking or location upload is introduced.


## Stage 27 — Cross-platform desktop, GPS dashboard and route tools

### Advanced GPS dashboard
- Live latitude/longitude, horizontal accuracy, speed, heading and last-fix time are displayed from the operating system/browser location provider.
- Fields the provider does not supply are explicitly shown as unavailable; Astral does not invent satellite counts or GNSS diagnostics.

### Smart route suggestions
- Suggests up to three previously recorded trips whose starting points are nearest to the current GPS position (or map centre before GPS is started).
- Matching activity type is preferred when available.
- Suggestions preview the historical track and populate its start/end coordinates. They do not pretend to be a newly calculated road route; use the local routing service to calculate a fresh route.

### Printable trip reports
- Each saved trip has a report action with summary metrics, elevation, stops and a compact GPS sample.
- The report opens the platform print dialog; choose **Save as PDF** to create a PDF on Windows, macOS or Linux.
- If the desktop webview blocks a print window, Astral downloads a standalone HTML report that can be opened in a browser and printed to PDF.
- Full track data remains available through GPX, CSV and JSON exports.

### Map layer manager
- Toggle imported GPX/KML overlays, offline POI markers, geofences, trip heatmap and active route/navigation marker independently.
- Layer visibility preferences are stored locally; hiding a layer never deletes its source data.

### Desktop compatibility and build verification
- Project Astral uses Tauri 2 and a shared TypeScript frontend on Linux, Windows and macOS.
- CI builds a native installer for each runner: Debian package and AppImage on Linux, MSI on Windows and DMG on macOS. Platform icons are generated from the checked-in SVG source before packaging. Running `npm run tauri build` also regenerates platform icons automatically.
- Linux desktop builds require the WebKitGTK 4.1 and GTK/AppIndicator development packages installed by CI. Linux users installing from source need equivalent packages for their distribution.
- GPS access depends on the host OS/browser location permission and an available location provider. Linux may require GeoClue; the application cannot emulate missing hardware or OS location services.
- Local routing still requires a running OSRM-compatible service. Offline map imagery and offline place search remain separate datasets.

- The macOS bundle includes an explicit location-use purpose string so the operating system can explain why GPS permission is requested. Users must still grant location access in macOS privacy settings.


### Downloading desktop installers from CI
After a successful GitHub Actions run, open the workflow run's **Artifacts** section and download the platform package:
- Linux: `.deb` and `.AppImage`
- Windows: `.msi`
- macOS: `.dmg`

The CI artifacts are retained for 14 days. Unsigned development builds may display operating-system security warnings; public distribution should use platform code signing and notarization.


## Stage 28 — Security hardening, startup performance and release checks

- Document import parsing is loaded only when a user imports a file. PDF parsing, EPUB/DOCX extraction dependencies are therefore kept out of the initial application entry path until needed.
- Vite splits the map renderer, offline SQLite engine, PDF engine, document import dependencies and shared vendor packages into separate cacheable chunks. This improves loading and caching; it does not claim every feature is lazy-loaded.
- The desktop WebView Content Security Policy explicitly blocks plugin objects, framing, unexpected base URLs and form submissions to other origins. Inline styles and documented local service endpoints remain permitted for current UI compatibility.
- The initial npm audit identified six findings in the old Vitest 2 dependency tree. Vitest is upgraded to the fixed 4.1.12 line; CI publishes the complete audit report and blocks builds on any remaining high or critical dependency advisory.
- Review the audit artifact for each CI run and update affected packages with compatible versions. Do not use a blind forced major-version upgrade on the release branch.
- Before public distribution, run manual smoke tests on actual Linux, Windows and macOS machines, verify GPS permissions and local services, and sign/notarize release installers where appropriate.



## Stage 29 — Configurable voice navigation

- Voice guidance now uses a dedicated, unit-tested module instead of keeping speech construction inside the map page.
- Speech preferences support a language/voice locale, rate, pitch and volume, with strict bounds and safe defaults.
- Preferences are stored locally when browser storage is available; storage failures do not prevent navigation from running.
- The existing Maps voice toggle now persists its enabled/disabled state and continues to cancel queued speech when switched off.
- Speech uses the browser or desktop WebView Speech Synthesis implementation. Available voices and languages depend on the operating system; Astral does not download voices or claim offline speech support where the platform has none.
- Voice guidance is supplementary: users must continue to follow road signs and use safe navigation practices. GPS accuracy, local routing availability and device speech support affect guidance quality.


## Stage 30 — Smart navigation and rerouting

- Added a pure TypeScript navigation-intelligence module for geographic distance, route progress and upcoming instruction selection.
- Route progress is measured cumulatively along the route; turn prompts select the next unannounced instruction.
- Off-route detection accounts for GPS accuracy and requires consecutive off-route fixes before requesting a reroute.
- Rerouting has a cooldown and in-progress guard to avoid overlapping local routing requests. Successful reroutes reset spoken-instruction progress.
- This feature requires a reachable local OSRM-compatible routing service and enabled GPS. It does not provide live traffic or guarantee turn-by-turn accuracy beyond the available route and device location data.


## Stage 31 — Route planning assistance

- Added offline route-corridor search for imported POIs within 500 metres of a calculated route, ordered by distance along the route, with a map focus action.
- Added estimated arrival time based on the duration returned by the configured local routing engine.
- Existing GPX/KML overlay import and GPX track export remain available in Maps.
- POI discovery searches only the user's imported local dataset. ETA does not account for live traffic, stops or delays.
- Alternative route generation and user-defined avoid areas are not yet implemented: the current OSRM adapter requests and displays the primary route only.


## Stage 32 — Alternative routes and route preferences

- Added an OSRM alternatives request and route preference selector: fastest, shortest, balanced.
- Available alternatives are ranked locally using returned distance and duration. Selecting an alternative updates the displayed route and the route used by save/navigation.
- OSRM may return fewer alternatives (including only one) depending on the road network, profile and server configuration. Ranking cannot create routes the engine does not provide.
- Arbitrary avoid zones and GPX elevation analytics are not included. OSRM exclusion depends on road-tag classes configured in the local routing profile, so unsupported zone-avoidance controls are not exposed.


## Stage 33 — Navigation awareness and proximity alerts

- Added local POI proximity detection during active navigation. With GPS accuracy of 50 m or better, Astral can announce the nearest imported offline place within 200 m.
- Each place is rate-limited to one voice announcement per five minutes to avoid repeated alerts.
- The latest alert appears in the navigation panel. No remote geocoding or POI lookup is performed.
- Existing circular geofences remain available for GPS safety alerts; they are not automatically used as routing exclusions. Arbitrary road-avoidance areas require compatible routing-engine data and configuration and are not claimed as implemented.
- Added unit tests for proximity matching, invalid coordinates, invalid radii and empty datasets.


## Stage 34 — Turn-by-turn guidance and elevation profiles

- Added a dedicated navigation guidance card with the current maneuver, distance to the next maneuver, remaining route distance and a progress indicator. Values update from the GPS route-progress calculation while navigation is active.
- The Full screen control now expands the guidance card itself into a simplified, high-visibility navigation view instead of fullscreening the entire map panel.
- GPX trip analytics now display an elevation profile when at least two valid elevation samples exist. The chart is omitted when the GPX has no usable elevation data; the existing speed profile remains available.
- The route engine still supplies turn instructions and route distances; this stage does not claim lane-level guidance, map-matched elevation or traffic-aware ETAs.


## Stage 35 — Follow mode, compass and arrival alerts

- Added a navigation follow-map toggle. When enabled, live GPS recentres the map on the current fix during navigation; users can turn follow off to inspect the map without it snapping back.
- Added a heading compass indicator using device heading/orientation values already collected by Astral. The map itself is not rotated because the current Leaflet stack does not provide a reliable bearing-aware renderer.
- Added an optional high-contrast HUD presentation for the guidance card, plus mobile spacing and touch-target improvements.
- Added an arrival announcement when GPS is within 35 m of the route endpoint. It rearms only after moving more than 75 m away to reduce repeated alerts.
- Elevation gain remains based on available GPS/GPX altitude samples; no synthetic elevation values are generated.

## Stage 36 — GPS filtering and trip analytics

- Added an accuracy-aware GPS filter that rejects invalid coordinates, poor-accuracy fixes, non-increasing timestamps and implausible position jumps; accepted coordinates are smoothed before navigation and trip recording consume them.
- Selecting a trip activity now synchronizes the routing profile: Driving → car, Cycling → bicycle, Walking/Hiking → walking. The local routing server must support the selected profile.
- Trip overview now includes moving time, total ascent/descent when altitude samples exist, and per-activity trip counts and distance.
- Added unit tests for valid fixes, weak accuracy, invalid coordinates, timestamp ordering and smoothing. Test execution and the full production build still need to be run in CI or a local checkout.

## Stage 37 — Navigation resilience and trip comparison

- Improved GPS error messages for signal timeouts and denied location permissions; the GPS quality indicator now explicitly reports signal loss while the browser waits for another fix.
- Off-route recalculation now refreshes the guidance instruction, remaining distance and route status, and respects the active route-layer visibility setting.
- Expanded trip comparison with duration, moving time, average and maximum speed, ascent, descent and stop count.
- Hardened GPX import for larger tracks: parse track points iteratively, skip exact duplicate samples, reject empty files and provide a clear safety limit of 250,000 track points and 25 MB per file.
- The current GPX importer still uses the browser XML DOM parser; extremely large files beyond the explicit limits should be split before import.

## Stage 38 — Route recovery and mobile map controls

- The most recently calculated or automatically recalculated local route is saved in browser-local storage. On reopening Maps, Astral validates and restores its route geometry and turn instructions; the user must explicitly start navigation again.
- Added a manual Restore last route control. Invalid or malformed saved route data is rejected.
- Added Reduced map updates mode. It disables automatic map-follow animation and suppresses routine GPS status repainting to reduce UI work. GPS sampling frequency remains controlled by the browser and operating system; this is not a guaranteed device battery-saving mode.
- Improved touch target sizes and layout of navigation/map controls on narrow screens.
- Offline raster map display continues to work with imported MBTiles. Road routing still requires a local OSRM-compatible routing engine with regional road data; offline tiles alone do not provide turn-by-turn routing. Astral does not automatically download maps or POI datasets.

## Stage 39 — Multi-stop routing and mapping controls

- Added local OSRM multi-stop route requests with up to eight intermediate stops (ten total route coordinates including start and destination).
- Intermediate stops are entered as one `latitude,longitude` pair per line. Invalid coordinates and excess stops are rejected before any network request.
- Multi-stop requests use a single OSRM route through the supplied points and aggregate turn instructions across all route legs. Alternative-route selection remains available for two-point routes; OSRM alternatives are disabled for multi-stop requests.
- Existing local-only routing privacy policy remains enforced. PMTiles/vector PBF rendering and automatic map downloads are not added in this stage; raster MBTiles remains the supported offline map format.

## Stage 40 — Map coverage inspection and portable settings

- MBTiles import now inspects the tile table once to report tile count and minimum/maximum zoom levels.
- Valid geographic `bounds` metadata is parsed and shown as a coverage extent; absent or invalid bounds are reported as unavailable rather than guessed. The metadata extent is an advertised package bound, not proof that every tile inside it exists.
- Added export/import for an allowlisted set of map and navigation preferences (layer visibility, reduced map updates, voice guidance, local routing URL and last active route). Import validates JSON version, known keys, value types and file size before applying settings.
- Settings backups do not contain imported MBTiles blobs, POI datasets, saved place records, trip history or geofence records. Those remain in local IndexedDB and need a separate backup.
- Raster PNG/JPG/WebP MBTiles remains the supported offline map format. PMTiles and vector PBF rendering are not implemented in this stage; no unsupported format is advertised as working.

## Stage 41 — Complete map-data backups and custom places

- Encrypted Vault backups now include all Project Astral map database stores: raster map packages, saved places, GPX/KML overlays, saved routes, recorded trips, offline POIs, geofences and safety alerts.
- Fixed the map database schema version used by the backup manager (version 5). This avoids attempting to open an existing version-5 map database as version 1.
- Restore now replaces each backed-up object store instead of merely merging records, so items created after the backup do not silently remain mixed into restored data. Restoring is therefore a replacement operation for the included stores.
- Backup summaries now report counts for the additional map records. Map display preferences and last active route are included in the encrypted preferences set.
- Added manual POI creation at the current map centre with a user-defined category and description. Categories remain plain text, so users can create their own category names without a fixed taxonomy.
- PMTiles/vector rendering is still not implemented; the existing raster MBTiles support is unchanged.

## Stage 42 — POI editing and category management

- Offline POI entries can now be edited, including their name, category, description and coordinates. Coordinate input is validated before saving.
- Added a category filter to the offline POI list; the available filter values are derived from the imported and user-created data.
- Added JSON export/import for category-name lists using the versioned `project-astral-poi-categories` format. Imports are size-limited, schema-checked, capped at 200 entries and reject invalid or duplicate names.
- Category imports add category names to the current selector and custom-category datalist; they do not rename or recategorize existing places.
- PMTiles/vector rendering remains a separate future integration; no unsupported renderer is claimed here.

## Stage 43 — Draggable POIs and marker styling

- Offline POI markers are now draggable. Dragging a marker persists its new latitude and longitude to IndexedDB; on save failure the marker returns to its previous coordinates.
- POIs support optional marker icon and hex colour metadata. The create form exposes icon and colour controls; editing allows changing both. Older imported POIs continue to use a default pin and amber colour.
- Marker colour values are validated as six-digit hexadecimal colours before they are applied or saved.
- POI category folders and advanced backup integrity verification are not included in this stage; they remain future work.

## Stage 44 — POI folders and backup preflight validation

- Offline POIs now support an optional folder label. New places can be assigned to a folder; existing places can be moved by editing them. A folder filter works together with the category filter. Existing records without a folder appear under `Unfiled`.
- Encrypted backup inspection and restore now validate the blob index, reject unsafe/duplicate/unreferenced blob paths, verify every referenced payload can be decompressed, and do this before any database store is cleared or restored. JSZip CRC checking is enabled during archive loading, in addition to AES-GCM authentication.
- This is a preflight integrity check, not a guarantee of atomic restore across multiple IndexedDB databases. PMTiles/vector rendering and route-stop drag editing remain future work.

## Stage 45 — POI clustering and MBTiles integrity checks

- POI markers are clustered into compact count markers at zoom levels below 15. Clicking a cluster zooms to its bounds; clusters are recalculated after map movement and zoom. At zoom 15 and above individual draggable POI markers are shown.
- MBTiles inspection now runs SQLite `PRAGMA quick_check` and validates up to 32 tile payload signatures against the declared PNG/JPEG/WebP format before accepting the package. This is a bounded sample check, not a full scan of every tile.
- The POI marker collection type was corrected to `L.Marker[]`, matching the draggable marker implementation.
- Draggable route-stop editing and full PMTiles/vector rendering remain future work.

## Astral Code project portability (Stage 46)

Astral Code can import and export project ZIP archives entirely on-device:

- **Import ZIP** reads a project archive and restores its relative folder/file structure into the local workspace.
- **Export ZIP** packages the current workspace into a portable archive.
- Existing paths are detected before import; replacement requires explicit confirmation.
- Imported files are validated and written in a single IndexedDB transaction, so a failed transaction is rolled back rather than leaving a partial import.
- ZIP path traversal, absolute paths, duplicate paths, and `.git` metadata are rejected or skipped. Import is limited to 50 MB compressed/expanded, 500 files, and 10 MB per file; unsupported binary content is skipped.
- ZIP processing is local. No project files are uploaded to a server.

Only UTF-8 text files can be opened in the current editor workspace. Binary assets are not imported into the editor; keep them in the original project archive or manage them separately until binary workspace support is added.

## Astral Code Git integration (Stage 47)

Astral Code now includes a local Git workflow powered by isomorphic-git and the browser-backed Lightning FS store:

- Clone public repositories using credential-free HTTPS URLs.
- Inspect local branches and switch branches, with a warning when uncommitted changes exist.
- Review changed, added and deleted working-tree paths.
- Create local commits with a user-provided author name, email and commit message.
- Browse recent commit history and inspect a basic text comparison for changed files.

Repository data stays in the local browser profile. This stage does not implement authenticated private-repository access, push, pull, remote branch publishing, or standard contextual unified diffs (the current preview shows full old/new text with added/removed prefixes). Git operations may require network access for clone; local status, branch switching and commit operations work on-device after cloning.

## GitHub Remote Workspace (Stage 48)

Astral Code now has an optional GitHub remote workspace alongside the local Git tools:

- Connect with a GitHub fine-grained personal access token and validate it against the GitHub account endpoint.
- View open pull requests and issues for an entered `owner/repository`.
- Create remote branches from the repository's default branch.
- Open pull requests by supplying a title, head branch and base branch.
- Create GitHub issues with a title and description.
- Open listed pull requests and issues on GitHub in a new tab.

### Token safety and permissions

The token is held only in the JavaScript module's memory. Astral does not write it to localStorage, IndexedDB, project files or logs; disconnecting clears the in-memory value. Reloading or closing the app clears it as well. Use a fine-grained token restricted to the repositories you need. For these features, grant repository **Metadata: read**, **Contents: read/write** (for creating branches), **Pull requests: read/write**, and **Issues: read/write**. The app also reads the authenticated user's profile. Do not paste a token into a shared/public computer, and revoke it from GitHub if it may have been exposed.

### Current limitations

This stage does not yet synchronize local working-tree commits with GitHub: Git push, pull, remote commit publishing, merge conflict resolution and OAuth/device authorization are not implemented. Creating a remote branch does not automatically create the same branch in the local Lightning FS repository. The feature requires network access and a valid token with sufficient repository permissions. The browser or desktop webview must allow requests to `https://api.github.com`.

## Git remote synchronization (Stage 49)

Astral Code now supports synchronizing a locally cloned Git repository with its `origin` remote:

- **Fetch** downloads remote refs and prunes stale remote-tracking branches.
- **Pull** updates the checked-out branch only when the working tree is clean and the remote branch exists. Pull is configured for fast-forward updates; divergent histories are not silently overwritten.
- **Push** publishes the current local branch without force-pushing.
- Remote branch names are displayed after fetching, and local branch tracking configuration is recorded after successful push/pull.
- Git transport reuses the in-memory GitHub token from the Stage 48 connection panel. No credential is written to IndexedDB, localStorage or repository files.
- Cloning, fetch, pull and push use the user-configured HTTPS CORS proxy because GitHub's Git Smart HTTP endpoints do not provide browser CORS headers.

### Required token permissions

Use a fine-grained token restricted to the target repository. Grant **Contents: read** for fetch/pull and **Contents: read/write** for push. Existing Stage 48 operations may additionally require **Pull requests: read/write** and **Issues: read/write**. Disconnecting GitHub clears the token from application memory.

### Safety and current limits

- Pull refuses to run with uncommitted working-tree changes.
- Push is non-forced; remote divergence or branch protection can reject it.
- Fetch/pull/push require the selected clone to have an `origin` remote. Astral initializes it from the clone URL if missing.
- This stage does not provide an interactive merge-conflict editor, rebase, stash, OAuth/device flow, or multi-remote management.
- Browser/desktop network policy must allow GitHub's Git transport endpoint as well as the GitHub API.

### CORS proxy configuration

Enter the URL of a self-hosted or otherwise trusted CORS proxy in the Git panel before cloning or synchronizing a GitHub repository. isomorphic-git uses this proxy for Git Smart HTTP. The GitHub REST API panel continues to communicate directly with `api.github.com`. The proxy must support Git Smart HTTP and must be configured to forward Git Basic Authentication securely. The proxy URL is held only in the current panel session and is not persisted.

## Git workflow improvements (Stage 50)

Astral Code adds local branch management and a browser-persistent stash:

- Create local branches and delete a selected inactive branch. The currently checked-out branch cannot be deleted.
- Save unstaged working-tree modifications, deletions and untracked files into a separate IndexedDB stash store. Stash snapshots survive page reloads and remain local to this browser profile.
- Apply a saved stash only to its original branch and only when the working tree is clean. Applying does not delete the stash; use Drop after verifying the restored files.
- Stash currently refuses staged changes rather than silently altering the Git index. Commit or unstage staged changes before stashing.
- The commit history remains available in the Git panel. The existing diff view still uses a bounded whole-file before/after display rather than a fully contextual line diff.

### Stash safety

Stash creation stores the snapshot before restoring tracked files from HEAD and removing untracked files. If the restore operation fails, the just-created stash record is removed and an error is reported. Stash data is stored in a separate IndexedDB database and is not pushed to GitHub. Keep backups of important work; browser storage can be cleared by the user or browser.

## Git diff improvements (Stage 51)

Astral Code now renders a contextual, unified-style diff for working-tree files:

- Uses a longest-common-subsequence comparison to retain unchanged context around edits.
- Displays hunk headers and separate added, removed and unchanged lines.
- Handles new files and deleted files as text diffs.
- Rejects binary text decoding and reports binary files as unsupported.
- Limits the in-browser diff matrix to 250,000 old/new line pairs to avoid excessive memory use on very large files. For larger files it reports the limit instead of freezing the editor.
- The current implementation compares the working tree against `HEAD`; staged/index-only changes are not separately represented yet.

The Git panel colors added, removed and hunk-header lines. This is a focused working-tree diff, not yet a complete Git history graph or merge-conflict editor. Conflict resolution, rebase and cherry-pick remain deferred until dedicated recovery behavior and tests are available.


## Git history graph (Stage 52)

Astral Code now displays a selectable recent-commit history with author, timestamp, abbreviated object ID, and parent commit IDs. Selecting a commit loads its full commit metadata from the local repository. The graph is a compact visual history list with colored lane markers; it is not yet a topology-accurate branch/merge graph.

The contextual working-tree diff also normalizes CRLF line endings before splitting lines. Cherry-pick, soft-reset/undo, arbitrary two-commit tree comparison, and restoring historical file versions are not exposed yet; these operations need explicit conflict and recovery handling before being enabled.
## Git commit comparison and restore (Stage 53)

- Compare a text file between two selected commits in the local repository. The LCS diff is limited to 250,000 line pairs; binary files are not supported.
- Restore a single file from the selected commit after confirmation. The operation is blocked if staged or unstaged changes exist, preventing accidental loss of user work.
- Contextual working-tree diff normalizes CRLF line endings.
- Cherry-pick and reset/undo are not part of this stage.


## Safe branch merge and conflict checks (Stage 56)

Astral Code now supports local branch merge previews and guarded merges:

- Preview a merge with isomorphic-git's `dryRun` mode before changing repository data.
- Merge a selected local branch into the currently checked-out branch.
- Keep fast-forward merges when possible; create a merge commit when histories have diverged.
- Require a clean working tree and index before previewing or merging.
- Use `abortOnConflict: true`: conflicts stop the operation without writing conflict markers, changing tracked files, or leaving a partially merged index.
- Show the Git error and available conflict-path details when the merge cannot proceed.

This stage deliberately does not offer interactive conflict editing or rebase. Rebase is not exposed by the current isomorphic-git API used by this project. Manual conflict resolution and rebase need a separate implementation with persistent recovery state and dedicated tests. Remote branch merge sources must first be fetched and made available locally; this UI currently selects local branches only.
## Git release tags (Stage 55)

Astral Code now supports local annotated release tags:

- List tags stored in the selected local repository.
- Create an annotated tag at the current `HEAD`, with a user-provided release message and Git identity.
- Refuse invalid names and existing tags; existing tags are never silently overwritten.
- Delete a local tag only after explicit confirmation. Deleting a tag removes its reference, not the commits it points to.
- Tags are local to the browser-backed repository until the user separately pushes them with a Git client that supports tag publishing. Automatic tag push/fetch UI is not included in this stage.

Tags are not a substitute for backups. Local tags and repositories remain in browser storage and can be lost if that storage is cleared.


## Advanced Git conflict resolver (Stage 57)

Astral Code now provides a recoverable interactive workflow for local branch merge conflicts:

- Start an interactive merge only from a clean working tree and index.
- Review the common ancestor (**BASE**), current branch (**OURS**) and incoming branch (**THEIRS**) side by side for each conflicting text file.
- Start with either branch's content, use the base version, or manually edit the final merged text.
- Save each resolution to the local working tree and a separate IndexedDB recovery session. The session is restored when the app is reopened.
- Continue by staging the resolved merge result and creating a merge commit with the original two branch tips as parents.
- Abort an active merge using the isomorphic-git `abortMerge` operation.

### Safety and limitations

- The interactive resolver is for local branch merges and text conflicts supported by isomorphic-git's merge driver. Binary conflicts and unsupported merge cases are reported rather than converted into editable text.
- A merge must start with a clean working tree and index. Keep a separate backup of important work before starting.
- Every conflicted file must be explicitly saved and free of unresolved conflict-marker lines before the merge can continue.
- The standard **Merge branch…** action remains conservative: it aborts on conflicts without writing conflict markers. Use **Start interactive conflict resolution…** when you want to edit conflicts.
- If an interrupted session has no saved conflict details, the UI offers abort/recovery rather than guessing at file contents.
- Rebase is not implemented. The current isomorphic-git API documents manual merge and abort support, but does not provide the rebase workflow required for a safe interactive implementation.


## Git history manager foundations (Stage 58)

Astral Code adds a read-only local branch history comparison:

- Select another local branch and compare its history with the checked-out branch.
- Show commits unique to each branch and a shared commit found in the loaded histories. This is a bounded history intersection, not a full merge-base calculation for complex merge graphs.
- Read up to 1,000 commits per branch; a shallow clone or histories beyond that limit may hide the common ancestor.
- Keep this operation read-only: it does not check out branches, rewrite commits, move refs, or modify working files.

### Rebase status and safety

Interactive Rebase, Reword, Squash, Fixup, and history rewriting are **not enabled** in this stage. The current application uses isomorphic-git, whose supported command set includes `log` and `cherryPick` but does not expose a complete rebase engine. Reconstructing rewritten history by manually moving refs and replaying commits would not provide equivalent recovery and conflict semantics. Do not treat the branch comparison as a rebase preview, and do not force-push rewritten history.

A future rebase implementation needs a dedicated tested engine with persistent operation state, backup refs, replay conflict handling, and reliable abort/continue recovery before destructive history editing can be enabled.


## GitHub Collaboration workspace (Stage 59)

The Code → GitHub remote workspace supports an optional fine-grained personal access token and keeps that token in module memory only (it is cleared when the app is reloaded or disconnected). The workspace can create remote branches, open pull requests and issues, list up to 50 repositories visible to the authenticated account, and inspect the 20 most recent GitHub Actions runs for a selected `owner/repository`.

For repository discovery, grant the token the minimum repository metadata read access required by the repositories you want to list. For Actions run inspection, grant **Actions: read-only** access on the selected repository. Creating branches, issues and pull requests requires the corresponding repository write permissions. GitHub may also require organization approval for fine-grained tokens.

This is token-based authentication, not OAuth. Tokens are not saved to localStorage, IndexedDB, files, or the repository, but they are sent directly to `api.github.com` over HTTPS for each request. Do not paste a token into a shared or untrusted device. Disconnect to clear the in-memory token. Repository and Actions discovery are on-demand; this does not yet provide background notifications, comments/discussions, repository creation, or a hosted OAuth callback service.


## Pull request collaboration (Stage 60)

The GitHub remote workspace now includes a pull request discussion and review area. Enter a pull request number to load up to 100 top-level conversation comments, post a new conversation comment, or submit a review using GitHub's `COMMENT`, `APPROVE`, or `REQUEST_CHANGES` actions. Loaded comments are rendered as text content rather than interpreted HTML. The panel refreshes its discussion after posting a comment.

The connected fine-grained token needs **Pull requests: read and write** for review submission and **Issues: read and write** for pull request conversation comments (GitHub represents PR conversation comments through the Issues API). Use the narrowest repository access possible. GitHub permissions and branch/repository protection rules remain authoritative; Astral does not bypass required reviews or restrictions. Inline diff comments, review-thread resolution, and notification subscriptions are not included in this stage.


## GitHub notifications and inline review threads (Stage 61)

The GitHub remote workspace adds on-demand inbox and code-review tools:

- **Notifications:** load up to 50 current inbox notifications, optionally show unread items only, and mark individual notification threads as read.
- **Inline review threads:** load up to 100 review threads for a pull request through GitHub GraphQL, including file path, line, comment authors and resolved state. Unresolved threads can be marked resolved.
- Notification and review-thread data stays in module memory and is cleared when the GitHub connection is disconnected. No background polling or browser notification permission is used.

### Required permissions and limitations

- Notifications require the GitHub token's **Notifications: read and write** permission (or the equivalent classic-token `notifications` scope); marking a thread read is a write operation.
- Review-thread listing uses GraphQL and requires repository access sufficient to read pull requests and review comments. Resolving a thread requires permission to write pull-request review discussions. GitHub's own authorization and repository rules remain authoritative.
- Notifications are loaded only when the user presses **Refresh notifications**; this is not a background notification service. The inbox endpoint returns GitHub's notification reason and repository, but not a reliable author for every event, so Astral does not invent author names or claim to filter by author.
- The interface supports an unread-only filter and per-notification read action. Advanced filters by author, date ranges, organization, or notification reason are not included.
- Inline threads can be inspected and resolved. Replying directly to an inline thread, batch resolution, and automatic review-request subscriptions are not included.


## GitHub issue management (Stage 62)

The GitHub remote workspace now supports a broader issue workflow:

- Create issues with optional comma-separated labels, assignees, and a milestone number.
- Load up to 100 issues at a time with Open, Closed, or All state selection.
- Filter the loaded issue list locally by title, label, or assignee.
- Inspect issue labels, assignees, author, state, and milestone in the list.
- Update an issue's title, description, labels, assignees, milestone, and open/closed state.
- Enter `-` in the labels or assignees update field to clear that collection. Empty fields are treated as “leave unchanged”.
- Loading repository data retrieves up to 100 labels and up to 100 milestones (open and closed); these are offered as input suggestions for issue creation.

### Permissions and limits

The connected token needs **Issues: read and write** for listing, creating, and updating issues, plus repository metadata read access. Labels and milestones are read from the selected repository. GitHub validates label names, assignee eligibility, milestone numbers, repository permissions, and organization rules. Repository-level label and milestone creation/editing/deletion are covered by Stage 63 below. Issue list paging is capped at the first 100 results per refresh; use a narrower state filter if the repository has more issues. Bulk issue editing is not included.

## GitHub milestones and labels (Stage 63)

The GitHub remote workspace now includes repository-level milestone and label management:

- Load up to 100 milestones (open and closed) and up to 100 repository labels.
- Create milestones with a title, description, and optional due date; edit their details; close or reopen them; and delete them after explicit confirmation.
- View milestone progress using GitHub's open/closed issue counts and a completion percentage.
- Create labels with a name, six-digit hexadecimal color, and optional description; edit all three properties; and delete labels after confirmation.
- Attach an issue to a selected milestone or detach it by choosing “No milestone”.
- Milestone and label lists are refreshed on demand and remain in memory only.

### Permissions and safeguards

The fine-grained token needs **Issues: read and write** for issue/milestone operations and **Metadata: read** for repository access. Label creation, editing, and deletion require the repository **Issues: read and write** permission. GitHub remains authoritative for permissions, validation, and repository rules. Deleting a milestone or label can affect issues that reference it, so Astral asks for confirmation before deletion. The lists are capped at the first 100 records; pagination and bulk operations are not included. Milestone editing uses focused prompts for title, description, and due date; issue assignment is performed for one issue at a time.

## GitHub Projects v2 integration (Stage 64)

The GitHub remote workspace can load the connected user's Projects v2, create a project, edit its title and short description, and add an issue from the selected repository to a project. The board groups up to 100 loaded items by the project's **Status** single-select field when one exists. Changing a card's status updates the corresponding GitHub Project item field through GraphQL.

### Permissions and limitations

Use a fine-grained token with **Projects: read and write** for listing, creating, editing projects, adding items, and updating project fields. The token also needs **Issues: read** on the selected repository to add an issue. GitHub organization projects may require organization membership and organization-level authorization; this stage lists projects owned by the authenticated user, not organization-owned projects. Up to 30 projects, 30 fields per project, 100 items per project, and the first 100 field values per item are loaded. Projects without a single-select field named `Status` remain viewable, but their cards cannot be moved from the Astral board until a Status field is configured in GitHub. Project data is loaded on demand and held in memory only. No background sync, deletion, custom field creation, iteration planning, or bulk item editing is included.

## GitHub Projects planning tools (Stage 65)

Stage 65 expands Projects v2 with owner selection (personal account or organization), up to 50 projects per owner, up to 50 project fields, and up to 100 items per project. The workspace supports Kanban, Table, and Roadmap views; local text and priority filters; and Draft Issues.

Create custom Project fields of type Single Select, Text, Date, or Number. Single-select fields accept 2–25 options. For planning, create date fields named `Start date` and `Due date`, and a single-select field named `Priority` with options such as Low, Medium, High, and Critical. Date and Priority values can be edited on cards; overdue items are highlighted based on the Due date field. Roadmap sorts by Start date when present, otherwise Due date.

### Permissions and limitations

Personal projects require **Projects: read and write**. Organization projects additionally require organization membership and organization authorization for the token; GitHub enforces access. Adding repository Issues requires **Issues: read** for the selected repository. Custom fields and Draft Issues require Projects write access. Data is fetched on demand and kept in memory only. Lists are limited to the first 50 projects/fields and 100 items per project; cursor pagination, bulk editing, iteration fields, cross-project dependencies, and automatic background sync are not included. The priority filter expects the field to be named `Priority`; the overdue indicator expects a date field named `Due date`, `Target date`, or `Deadline`.


## GitHub Projects bulk planning (Stage 66)

The Projects v2 workspace supports explicit bulk updates for selected project items. Select cards in Kanban, Table, or Roadmap, then choose one or more available fields and apply the changes:

- Set a Status value for all selected items when the project has a Status single-select field.
- Set a Priority value when the project has a Priority single-select field.
- Set a due date when the project has a date field named Due date, Target date, or Deadline.
- Clear the current selection without changing GitHub data.

Bulk updates run sequentially through GitHub GraphQL and refresh project data after completion. Each operation requires Projects write permission. A network or permission error can interrupt a batch after some items have been updated; completed GitHub changes are not automatically rolled back. Selection is held in application memory. Automatic rules, scheduled actions, and persistent sprint/iteration management are not included.


## GitHub Projects sprint planning (Stage 67)

Projects v2 iteration fields are now loaded alongside the project's other custom fields. When a project has an iteration field with configured iterations, Astral lets you:

- Assign a project item to an existing sprint/iteration or clear its assignment.
- Filter the project workspace by a specific sprint, all sprints, or unscheduled items.
- Search sprint names together with the existing title, repository, status, priority, and assignee search.
- Read Draft Issue content in both personal and organization project queries.

The sprint list and dates come from the existing GitHub Projects iteration configuration. Astral does not create or edit iteration schedules in this stage; that remains managed in GitHub. Existing GitHub Projects write permissions are required to change an item's sprint. Projects without an iteration field continue to work normally and simply have no sprint choices.

## Native issue dependencies (Stage 68)

GitHub Projects cards now expose GitHub-native issue dependency relationships for Issues included in the loaded project:

- View issues that block the current issue in Kanban and Roadmap cards, and see a compact dependency summary in Table view.
- Add an existing Issue from the same loaded project as a blocker.
- Remove a blocker relationship without closing or changing either issue.
- Refresh project data after each successful dependency change.

Dependencies use GitHub GraphQL `addBlockedBy` and `removeBlockedBy` mutations, so relationships are stored by GitHub rather than in Astral-local metadata. The token needs permission to read and write the relevant issues. Only actual GitHub Issues support these dependency controls; pull requests and Draft Issues remain visible but do not expose the native Issue dependency editor. The blocker picker is limited to Issues currently loaded in the selected project (the existing query loads up to 100 project items). GitHub remains the source of truth for dependency validation and any cycle/permission restrictions.

This stage also fixes a sprint-filter initialization ordering issue: the selected project's iteration field is now resolved before filtering project cards. The personal-project query returns iteration values and remains aligned with the organization query.

## Project item archive and task templates (Stage 69)

### Archive and restore
- Switch the Projects view between active and archived items.
- Archive or restore an item from Kanban, Table, or Roadmap.
- Archiving is non-destructive: it uses GitHub Projects v2 archive/unarchive mutations and does not close or delete the underlying issue or pull request.
- The project query explicitly requests both archived states; the current per-project loading limit remains 100 items.

### Reusable task templates
- Save a named task template with a title, description, optional priority, and optional due date.
- Create a new GitHub Projects Draft Issue from a saved template.
- When matching Priority and Due date fields exist in the selected project, the template values are applied after the Draft Issue is created.
- Templates are stored in browser local storage, scoped to the connected GitHub login and selected project. They are not synchronized to GitHub or other browsers/devices.
- The GitHub access token remains in module memory and is not included in template storage.

Task template creation uses GitHub's `addProjectV2DraftIssue` mutation. Archive/restore uses `archiveProjectV2Item` and `unarchiveProjectV2Item`. See the official [GitHub Projects GraphQL reference](https://docs.github.com/en/graphql/reference/projects).

## Project task template portability (Stage 70)

Task templates can now be managed across browsers and project workspaces:
- Delete the currently selected local task template.
- Export all templates for the selected GitHub login and project as a versioned JSON file.
- Import a JSON array or a `{ version: 1, templates: [...] }` export. Imported templates are validated, merged by ID, and capped at 100 entries.
- Imports are limited to 256 KB. Invalid JSON or entries are rejected without replacing the existing template collection.
- Templates remain browser-local and scoped to the connected GitHub login and selected project; importing/exporting is the manual portability path.

This stage also repairs two TypeScript syntax errors that prevented the application build: nested template literals in the local Git merge/conflict panel and an extra closing parenthesis in the Projects task-template event handler. The existing unit tests passed on the previous Stage 69 CI run, but the build did not; rerun CI on this stage to verify the fixes.

## Project activity and overdue automation (Stage 71)

- Project activity history records status changes, custom-field edits, archive/restore actions, dependency changes, bulk updates, and overdue-automation updates.
- History is stored locally in the browser, scoped to the authenticated GitHub login and selected Project. It is limited to the latest 200 events and displays up to 30 matching entries. It is not a GitHub audit log and does not synchronize across browsers.
- Search the local activity list or clear it without changing GitHub project data.
- Run the overdue automation manually: choose a Priority option and apply it to active, non-archived items whose Due date / Target date / Deadline is before today. Closed items and items already at the selected priority are skipped.
- Automation updates GitHub Project fields sequentially. If a request fails partway through, earlier updates remain; the activity log records each successful update. This is not a background scheduler and does not run while Astral is closed.

### Stage 71 build repairs
- Remove an unused conflict-resolver parameter and an unused sprint helper.
- Use `isomorphic-git`'s annotated-tag API for message-bearing release tags.
- Narrow the personal/organization project-owner GraphQL result before reading the corresponding ID.


## Workflow rules, reminders and recurring tasks (Stage 72)

- Save up to 50 local workflow rules per project. Rules can match overdue tasks, tasks due within a configurable number of days, or a selected current priority, and can update Priority and/or Status single-select fields or assign a GitHub username to repository Issues and Pull Requests.
- Enable, pause, delete, and manually run rules. Rules only affect open, non-archived items and only write fields whose values actually need changing. Assignee actions apply to repository Issues and Pull Requests (not Draft Issues) and require permission to update assignees.
- An in-app reminder panel lists up to 10 open tasks due within the next seven days when a Due date, Target date, or Deadline field exists. It is refreshed when the project view renders; it is not a push notification service.
- Save up to 50 recurring task templates with daily, weekly, or monthly cadence. Manually create due occurrences as GitHub Project Draft Issues; the next date advances after each successful creation.
- Rules and recurring schedules are stored locally in the browser, scoped to the authenticated GitHub login and selected project. They do not synchronize across devices and do not run in the background. A failed multi-item run can leave earlier successful GitHub updates in place; successful updates are recorded in the local activity history.
- The project owner lookup now uses separate typed user/organization GraphQL branches, resolving the TypeScript union error found by Stage 71 CI.


## Project intelligence dashboard (Stage 73)

- **Team workload:** groups active, non-archived project tasks by repository Issue/Pull Request assignees and Project user fields named Assignee/Assignees. Tasks without a detected assignee are counted as Unassigned. A task with multiple assignees contributes to each person's count.
- **Deadline collisions:** highlights dates shared by two or more active tasks when a Due date, Target date, or Deadline field is configured.
- **Dependency visibility:** counts active tasks that have one or more GitHub issue blockers.
- **Risk assessment:** ranks up to eight active tasks using a transparent heuristic: overdue date (+40), due within three days (+25), blockers (+15 each, capped at +30), High priority (+15), or Critical/Urgent priority (+20). Scores are capped at 100 and grouped into Low, Moderate, High, and Critical bands. These are planning indicators, not predictive guarantees.
- **Export:** download a JSON snapshot of loaded active tasks, including status, priority, due date, assignees, and blockers.
- GitHub project loading currently retrieves up to 100 items per project and up to 10 assignees per issue/PR. Dashboard results are limited to this loaded data; no background synchronization or workload capacity limits are inferred.


## Stage 74 — Team management and smart recommendations

- Configure a project-local team roster with GitHub usernames, a default task capacity, and per-person capacity overrides.
- Compare active assigned workload with each person's capacity and highlight overloaded or near-capacity members.
- Recommend an assignee for unassigned repository Issues and Pull Requests using the lowest workload-to-capacity ratio among configured or already observed team members. Assignment is explicit and uses GitHub's assignable mutation; Draft Issues are not assignable by this feature.
- Add heuristic priority guidance for overdue or blocked tasks without changing priority automatically.
- Show 7-day and 30-day counts of activity entries recorded by Astral locally.
- Team roster and capacity settings are stored in browser local storage, scoped to the signed-in GitHub login and selected project. They are not synchronized across devices and do not enforce GitHub-side workload limits.
- Reports and recommendations use only the project items currently loaded by the GitHub integration (up to 100). Activity counts include only actions recorded by Astral in this browser, not the complete GitHub audit history. Assignment requires a token with permission to read users and update the relevant Issue/PR.


## Stage 75 — Team collaboration and project control center

- Add a portfolio overview for all personal or organization GitHub Projects loaded by the current owner query, with active, blocked, and overdue task counts. Select a project card to switch the active workspace.
- Add a dependency graph view showing loaded blocker-to-blocked-task relationships from GitHub Projects. Links to blocker Issues are provided when GitHub returns their URLs; this view is read-only.
- Add a team deadline calendar/list for active project items with a date field named Due date, Target date, or Deadline, including assignees and priority.
- Export a consolidated CSV portfolio report across all loaded projects.
- Generate a printable portfolio report that can be saved as PDF using the browser print dialog.
- The dashboard uses the projects and items already loaded by the GitHub integration (up to 50 projects per owner and 100 items per project). It is not a live cross-organization sync or a full calendar service; date lists depend on the recognized project date field. PDF output is produced through browser printing and may vary by browser.


## Stage 76 — release planning, project timeline and calendar export

- Add a Gantt-style timeline for active, non-archived project items. It reads a Start date field (if configured) and a Due date / End date field. Items without a start date are rendered as milestones; Astral does not invent task durations. The timeline is limited to 60 loaded items.
- Expand the team deadline view with Day, Month, Week and List modes and previous/next/today navigation. Views use the loaded project items and recognized Due date / Target date / Deadline fields; they are not a remote calendar synchronization service.
- Export active dated project items as an `.ics` calendar file. Events are date-only all-day entries; the exclusive end date follows RFC 5545 conventions. The export includes title, priority/status description, and the Issue/PR URL when available.
- Manage GitHub Releases for the selected repository: refresh up to 100 releases, create a release from a tag, optionally generate GitHub release notes, choose draft or published state, and delete a release after confirmation. Draft creation is selected by default. Deleting a release does not delete its Git tag.
- Release operations use the connected GitHub token and repository permissions. GitHub enforces access, tag validity and release rules. Publishing is never performed automatically.
- Project timeline and calendar data remain bounded by existing GitHub Projects loading limits (up to 50 projects per owner and 100 items per project). ICS export requires a recognized due-date field. Release listing is limited to the first 100 releases; pagination and release-asset uploads are not included.


## Stage 77 — Release Intelligence and Changelog Planning

- Add a release-planning panel that compares a selected published GitHub release tag with the repository default branch using GitHub Compare API.
- Generate editable Markdown release notes grouped into Features, Fixes, Performance, Documentation and Other changes, with links to the source commits. This is based on commit subjects and conventional-commit prefixes; it does not infer full pull-request descriptions or labels.
- Suggest a semantic version increment from conventional commit messages: breaking changes take precedence, then `feat` increments minor, otherwise patch. The suggestion is a hint only and never changes tags or publishes a release automatically.
- Generated notes and the suggested tag remain editable in the existing release form. Creating a release remains an explicit user action and draft mode stays enabled by default.
- The comparison uses up to the first 100 commits returned by GitHub Compare API; the UI reports when additional commits are omitted. It requires a published base release and GitHub API access to the repository default branch. Repositories without semantic version tags or conventional commit subjects may not receive a useful version suggestion.


## Stage 78 — GitHub Actions & CI/CD Control Center

- Load up to 100 repository workflows and the 30 most recent GitHub Actions runs for the selected repository.
- Filter run history by workflow and status; inspect branch, trigger event, run number, conclusion and GitHub run page.
- Select a run to load up to 100 jobs, inspect each job's result and view its decoded log output in Astral (up to 120,000 characters per displayed log). The GitHub job page remains available for full logs and step details.
- Rerun all failed jobs in a failed run, or rerun an individual failed/cancelled job. Each rerun requires an explicit confirmation and GitHub Actions write permission.
- The panel is read-only until a rerun is explicitly requested. It does not cancel runs, edit workflow files, create workflow dispatch events, or change repository secrets.
- GitHub limits the Actions API by token permissions and rate limits. Workflows/runs/jobs are limited to the first API page in this version; log access may require permission to view Actions.


## Stage 79 — CI/CD Deployments & Artifacts

- Selecting a workflow run now loads its first page of up to 100 GitHub Actions artifacts, showing artifact name, ZIP size, expiration and expired state.
- Non-expired artifacts link to the selected workflow run's GitHub artifact area for authenticated download. Astral does not proxy or persist artifact bytes.
- The Actions dashboard refresh also loads the latest 30 GitHub deployment records and their latest statuses, including environment, ref, short commit SHA, status description, environment URL and log URL when provided.
- Deployment history is read-only; this stage does not create, update or delete deployments, trigger production releases, or change environments.
- Artifact and deployment visibility depends on the connected GitHub token's repository Actions and deployments permissions. Artifact and deployment history use the first API page only.


## Stage 80 — GitHub Security Center

- Add a repository security dashboard for Dependabot alerts, code-scanning alerts, secret-scanning alerts, and GitHub-reported `security_and_analysis` feature status.
- Load up to the first 100 alerts per category and filter by alert state; Dependabot and code-scanning alerts can also be filtered by severity.
- Show package, advisory summary, vulnerable version range and patched version for Dependabot; show rule, tool and source location for code scanning.
- Secret scanning is intentionally read-only in Astral. The UI never requests or displays secret values; investigate exposure and revoke credentials through GitHub and the relevant provider.
- Dismiss/reopen Dependabot and code-scanning alerts only after a confirmation dialog. GitHub permissions and policy determine whether the mutation succeeds.
- Each alert category loads independently. Missing permissions, disabled features, or unavailable endpoints are surfaced as category-specific errors rather than being represented as an empty clean bill of health.
- Results are limited to the first 100 alerts per category; cursor pagination, alert bulk actions, secret resolution, security policy editing, and remediation PR creation are not included.

## Stage 81 — Vulnerability remediation planning

The GitHub Security Center now groups open Dependabot findings by package, prioritizes groups by their highest reported severity, and surfaces the first patched version when GitHub provides one. Dependabot, code-scanning, and secret-scanning findings can each create a GitHub remediation issue with the alert link and a practical checklist. Secret values are never copied into issue content. Issue creation requires an explicit confirmation and GitHub Issues write permission. Recommendations are advisory; Astral does not modify dependency files, install packages, rotate credentials, or claim a vulnerability is fixed. The view is limited to alerts loaded by Stage 80 (first 100 per category).


## Stage 82 — Advanced Dependency Management

The Tools workspace includes a local dependency manifest and lockfile analyzer. Import `package.json` with `package-lock.json` (lockfile v2/v3 recommended), or `Cargo.toml` with `Cargo.lock`. Astral inventories direct and locked packages, displays requested and resolved versions, flags repeated package/version entries and applies a deliberately conservative major-version mismatch heuristic. Reports can be exported as Markdown. Files are parsed in the browser and are not uploaded.

**Important limits:** this is not a complete dependency resolver or vulnerability scanner. It does not query registries for latest versions, calculate semantic compatibility, verify licenses, or infer unused packages from the source tree. License fields remain Unknown unless future metadata sources are added; users should verify upstream licenses. Use GitHub Security Center or dedicated ecosystem tools for CVE analysis. Cargo manifest parsing supports common simple version declarations; workspace inheritance, target-specific dependency tables, git/path overrides and complex TOML constructs may require manual review. The analyzer reports these limits rather than presenting guesses as facts.

 
## Stage 83 — Software Quality Center

The Tools workspace includes a local source-code quality review panel. Select source files to detect TODO/FIXME/HACK/XXX markers, unusually large files, long functions, repeated normalized lines, and branch-density indicators. Findings can be exported as Markdown. An optional LCOV report can be imported to display measured line coverage.

**Important limits:** this is a text-based heuristic review, not an AST parser, compiler, linter, security scanner, or proof of a defect. Repeated lines and complexity indicators can produce false positives; review each finding manually. Only files explicitly selected by the user are analyzed. Coverage is shown only from a recognized LCOV report and is never inferred from source code. Files are read locally and are not uploaded.

The existing dependency manifest/lockfile inventory remains available in the same Tools workspace. Stage 83 also corrects the Stage 82 test import path so CI can resolve the dependency analyzer module from the tests directory.

 
## Stage 84 — Advanced Testing & Debugging Center

The Tools workspace can import JUnit XML, Vitest/Jest JSON test reports, and plain-text diagnostic logs. It summarizes imported test outcomes, displays failures, identifies recurring failures across imported reports, compares same-named test outcomes to flag potentially flaky tests, extracts common error signatures from logs, and exports a Markdown analysis.

**Important limits:** this feature analyzes reports produced by an external test runner; it does not execute tests, invoke shell commands, or run code. Flaky-test detection is a heuristic based on different outcomes for matching test names across the selected reports. Plain-text log parsing uses common error patterns and can miss or misclassify messages. Review all diagnostics in their original CI output.

Stage 84 also corrects npm lockfile classification so a top-level package is marked as a direct dependency only when it is declared in package.json. This prevents transitive packages hoisted to the top-level node_modules directory from being incorrectly labeled as direct dependencies.

 
## Stage 85 — Automated Testing & CI Integration

GitHub Actions now writes a JUnit XML report for the web test job and each Windows, macOS, and Ubuntu desktop job. Reports are uploaded as workflow artifacts even when tests fail, when the report file exists. Artifacts are retained for 14 days and appear in the GitHub Actions Control Center under the selected run; download and inspect them on GitHub, then import the XML into the Test & Debug Center from Stage 84.

The Actions Control Center also summarizes the latest loaded workflow history: pass rate for the latest 10 completed runs, the preceding 10 completed runs when available, recent failures, and currently running jobs. Pass-rate calculations include only success/failure outcomes and exclude cancelled/skipped runs.

**Limits:** the dashboard currently loads at most 30 recent runs and the first 100 artifacts for a selected run. Reports are downloadable artifacts, not automatically downloaded or parsed by the app. Artifact retention is 14 days. GitHub token permissions and repository settings control artifact visibility.

 
## Stage 86 — CI Failure Intelligence

The GitHub Actions Control Center flags a potential regression when a completed run fails immediately after a successful run for the same workflow and branch. The comparison uses the loaded run history (up to 30 recent runs), and excludes pending, cancelled, and skipped runs.

When a job log is loaded, Astral scans it locally and groups recognizable error lines into categories such as TypeScript, tests, Rust, dependencies, build tooling, network, and permissions. Findings show representative line numbers, excerpts, and occurrence counts. The full log remains available for inspection.

**Limits:** regression detection is a success-to-failure heuristic, not proof that the latest commit caused the failure. It only compares adjacent eligible runs in the currently loaded history for the same workflow/branch. Log analysis uses patterns, may miss errors or produce false positives, and only analyzes the selected job log. Astral does not automatically edit source code, create fixes, or rerun jobs.

## Stage 87 — Assisted Code Repair & Regression Prevention

The local Git panel now includes a review-first repair assistant:

- Paste a CI error log and receive focused guidance for common TypeScript, test, Rust, dependency, and build failures.
- Select an existing file in the cloned repository and enter an exact text fragment plus a replacement.
- Preview the replacement before applying it. The preview is enabled only when the target file exists and the exact search text occurs exactly once.
- Applying a reviewed change requires a clean working tree and a new local branch name. Astral creates and checks out that branch, rechecks the exact match, and writes the selected file.
- The change remains uncommitted and local. Review it in the Git diff panel, then commit and push only through the existing explicit Git controls.

**Safety and limitations:** repair guidance is heuristic and does not prove root cause. Astral does not invent or autonomously generate source-code fixes from logs; the user supplies and reviews the exact replacement. Existing working-tree changes block repair application. Paths are constrained to existing repository-relative files and `.git`/traversal paths are rejected. The repair flow never commits, pushes, or modifies the remote `main` branch.

## Stage 88 — Advanced Code Intelligence

The Software Quality Center includes a local source-graph and regression-analysis panel:

- Import a current source folder or selected source files; folder selection preserves relative paths where the browser supports it.
- Extract relative TypeScript/JavaScript imports and display resolved edges, unresolved relative imports, and dependency cycles.
- Select a changed module to list transitive reverse dependants that may be affected.
- Optionally import a previous successful source snapshot to compare added, removed, and modified files and estimate changed-line counts.
- Paste a CI failure log to rank changed files when their path or filename appears in the diagnostics. Export the result as Markdown.

**Limitations:** all analysis runs locally on user-selected files. Import extraction is regex-based and does not fully resolve aliases, TypeScript path mappings, package imports, generated files, or all syntax forms. A missing file in the selected set can make an import appear unresolved. Regression scores are simple correlations, not probabilities or proof of causation; they do not run tests, fetch GitHub commits, or automatically edit source code. Use the same relative folder layout when comparing snapshots.


## Automated Regression Testing (Stage 89)

The Software Quality Center can now:

- Identify likely impacted test files from the source dependency graph and common `*.test.*`, `*.spec.*`, `tests/` and `__tests__/` naming conventions.
- Compare imported baseline and current JUnit XML or Vitest/Jest JSON reports by normalized test name.
- Highlight newly failing, recovered, persistent-failing, removed and newly added tests.
- Produce an explainable low/medium/high regression-risk score and export a Markdown report.
- Keep analysis local to the selected files and imported reports.

### Stage 89 limitations

- This is test selection and report comparison, not test execution. Astral does not run shell commands, invoke the TypeScript compiler, or automatically block commits.
- Impact selection depends on the supplied source snapshot, relative-import graph and filename conventions. Aliases, dynamic imports, generated tests and framework-specific mappings may be missed.
- Both baseline and current test reports must be supplied for outcome comparison. Missing reports are explicitly treated as unverified.
- Risk scores are transparent heuristics, not probabilities or proof that a code change caused a failure. Review the selected tests and run the project test/build commands in your normal development environment or CI.

## Stage 90 — CI Quality Gates & Build Verification

The GitHub Actions pipeline now defines explicit quality gates:

- Web quality gate on Node.js 20: install dependencies, run a dedicated TypeScript type-check, execute the unit suite with a JUnit report, and produce the production web build. Node 22 was evaluated, but its bundled npm failed even while attempting to update npm itself in the GitHub runner; it is excluded rather than leaving a permanently failing matrix leg.
- Native desktop matrix on Ubuntu, Windows and macOS: repeat type-check/tests/web build, check Rust formatting and backend compilation, then build the platform installer (DEB/AppImage, MSI or DMG).
- Test reports and desktop installers are uploaded as workflow artifacts. Reports are retained for 14 days.
- Pull request, push-to-main and manual workflow triggers are supported; superseded runs on the same ref are cancelled to reduce wasted CI time.
- CI jobs have explicit time limits and read-only repository permissions.

### Dependency audit status

The repository currently has no committed `package-lock.json`. `npm audit` requires a lockfile, so the security-audit job now reports a clear skipped status rather than failing every build for a missing prerequisite. Once a reviewed `package-lock.json` is committed, the job uses `npm ci`, uploads the audit report and fails on high/critical advisories. The current pipeline does not claim that dependency vulnerabilities have been audited while the lockfile is absent.

### Required checks and merge protection

GitHub Actions reports check results, but a repository ruleset must mark them as required before GitHub blocks merges on failure. In **Settings → Rules → Branch rulesets**, edit the active ruleset for `main` and require these checks:

- `Type-check and test (Node 20)`
- `Desktop installer (ubuntu-24.04)`
- `Desktop installer (windows-latest)`
- `Desktop installer (macos-latest)`

Require the dependency audit check only after a committed lockfile exists and the audit job is active. This repository's current ruleset was observed to protect against branch deletion and non-fast-forward updates, but it did not yet require CI checks. The workflow changes alone cannot change repository-level merge settings.

### Stage 90 limitations

- The workflow uses `npm install` because no lockfile is currently committed; dependency resolution is therefore not fully reproducible yet.
- Node 22 is not currently a supported CI target because the runner's bundled npm failed during installation/update. The workflow currently verifies Node 20 only.
- A dependency audit is skipped until `package-lock.json` is committed. Do not interpret the skipped job as a clean security audit.
- GitHub branch protection/ruleset settings must be updated by a repository administrator to make the listed checks mandatory. The workflow cannot enforce merge blocking by itself.
- Native builds depend on GitHub-hosted runner availability and platform-specific toolchains. A started job is not a successful build; inspect each completed job and artifact.

## Stage 91 — Dependency Lockfile, Security & Reproducible Builds

- The project declares Node.js 20 or newer in `package.json`.
- CI checks for a committed npm lockfile. When `package-lock.json` exists, web and native jobs use `npm ci`; until the bootstrap PR is merged, CI clearly reports that it is temporarily using `npm install`.
- A manually triggered **Dependency lockfile bootstrap** workflow resolves the declared dependency graph using Node.js 20, validates the generated lockfile, and opens a dedicated pull request. Review and merge that PR to make subsequent CI installs deterministic.
- The dependency audit job creates a temporary lockfile in the runner when the repository lockfile is absent, installs that exact resolved tree with lifecycle scripts disabled, uploads the complete JSON audit report, and fails on high or critical npm advisories.
- If the repository lockfile is absent, the audit summary explicitly says that the temporary resolution was audited but repeatable builds are not yet enabled. The reviewed lockfile PR is still required to make CI deterministic.

### Generate and commit the npm lockfile

1. Merge the Stage 91 workflow changes.
2. Open **Actions → Dependency lockfile bootstrap → Run workflow** on `main`.
3. Wait for the workflow to open its `chore: generate npm dependency lockfile` pull request.
4. Review the generated `package-lock.json`, its npm audit report and the PR checks; merge only after reviewing any advisories.
5. Once the lockfile is on `main`, CI automatically switches to `npm ci` for web and desktop builds and runs the dependency audit.

Do not hand-edit the lockfile or treat an absent/skipped audit as evidence that dependencies are vulnerability-free.

## Supply-chain security (Stage 92)

The repository adds automated source and dependency-change security checks:

- The repository uses GitHub CodeQL default setup. The duplicate advanced Actions workflow was removed in Stage 100 after GitHub rejected its SARIF uploads because default setup was already enabled. Keep default setup enabled in repository security settings; do not run both configurations simultaneously.
- **Dependency Review** checks dependency changes in pull requests and fails when newly introduced vulnerabilities are rated high or critical. Review findings are summarized on the pull request.
- **Dependabot** checks npm, Cargo and GitHub Actions dependencies weekly and groups routine minor/patch updates to reduce pull-request noise.

These checks complement, rather than replace, the npm audit gate and human review. Dependabot's npm updates and locked installs become fully reproducible after the generated `package-lock.json` has been reviewed and merged. Cargo lockfile generation is still a separate follow-up; no Rust dependency audit is claimed until a committed `Cargo.lock` and a corresponding audit job are in place. CodeQL results also depend on GitHub code-scanning availability and successful workflow completion.


## Rust dependency integrity (Stage 93)

The native Tauri backend now has a dedicated Rust dependency-security workflow. RustSec `cargo-audit` runs on relevant pushes and pull requests, on a weekly schedule, and manually. Its JSON report is retained as a workflow artifact; known advisories fail the audit job. The repository also pins a consistent stable Rust toolchain profile with `rustfmt` and `clippy` components.

To enable fully reproducible native Rust builds, run **Actions → Rust lockfile bootstrap → Run workflow** on `main`. The workflow generates `src-tauri/Cargo.lock`, validates it with `cargo metadata --locked`, attaches the RustSec report, and opens a review PR. After that PR is reviewed and merged, native CI automatically switches to `cargo check --locked`. Until then, CI explicitly reports that it is resolving dependencies without a committed lockfile.

The npm and Cargo lockfiles are separate: complete reproducibility requires both `package-lock.json` and `src-tauri/Cargo.lock` to be committed and reviewed.


## Rust code quality and unsafe-code review (Stage 94)

The native backend now has a dedicated **Rust Code Quality** workflow on relevant pull requests, pushes to `main`, and manual runs. It checks `cargo fmt`, runs Clippy across all targets with warnings treated as errors, and runs the Rust test suite. When `src-tauri/Cargo.lock` is present, both Clippy and tests use `--locked`; otherwise the workflow explicitly reports that dependency resolution is not yet reproducible.

The workflow also uploads a lexical inventory of `unsafe` token candidates from `src-tauri/src`. This report is a review aid, not a semantic unsafe-code audit: comments and string literals can be false positives, while generated code and macro expansion are outside its scope. Review any actual unsafe block in context and document its safety invariants. A report with zero candidates is not proof that the whole application is safe.

The Tauri startup function now returns its startup error to the executable entry point, which prints a concise diagnostic and exits with a failure status instead of panicking through `expect`.

The Rust quality workflow does not replace RustSec dependency auditing, CodeQL, platform-specific builds, manual review, or testing installed desktop packages.


## Native system monitor reliability (Stage 95)

The Tauri system monitor now has unit tests for process-termination PID safeguards, CPU/memory process ranking, and the 40-process display limit. Process ranking uses a total floating-point ordering so unusual CPU readings cannot make the comparator depend on partial comparisons.

The process termination command now reports an explicit error if the operating system refuses to terminate a process instead of returning `false` as if the request completed normally. PID 0 and the application's own PID remain protected. Process termination still requires the user-facing confirmation flow and may fail because of operating-system permissions or process races.


## System performance history (Stage 96)

The desktop System Monitor keeps up to 120 local snapshots from diagnostics scans and plots CPU utilisation and physical-memory usage using the latest 60 samples. The history is stored in this device's local browser/webview storage, is not uploaded, and can be exported as CSV or cleared from the monitor. Samples are collected when the user runs diagnostics; this is not a continuous background sampler, so gaps between scans are expected. Browser mode does not fabricate CPU utilisation or hardware telemetry.


## Live system performance sampling (Stage 97)

The desktop System Monitor offers opt-in live sampling at 10, 30, or 60 second intervals. Sampling runs only while the System Monitor page is open and the application is visible; it pauses when the user navigates away or the window is hidden. The preference and interval are stored locally. Every sample still goes through the native diagnostics command, and the bounded history remains capped at 120 records.


## Native Process Explorer (Stage 98)

The desktop System Monitor process list can be searched by process name, PID, or status and sorted by CPU, resident memory, or name. Search and sorting operate on the up-to-40 processes returned by the native snapshot; this is not a full operating-system process inventory. Ending a process remains an explicit, confirmation-protected action and may fail when the operating system denies permission.

## Advanced hardware diagnostics (Stage 99)

The native System Monitor now adds a local, rule-based assessment for CPU load, physical memory, swap usage, exposed temperature sensors and disk capacity. Each item is labelled Normal, Attention, Critical or Unknown and includes the measured value and an explanation.

- CPU and memory indicators use the current operating-system snapshot; short-lived spikes are not necessarily faults.
- Temperature checks use only sensors exposed by the OS. General warning thresholds are not manufacturer-specific thermal limits.
- Disk status is based on the fullest volume with valid capacity counters.
- Missing, invalid or unsupported readings are shown as Unknown rather than replaced with guessed values.
- The assessment is advisory and cannot diagnose failing hardware, SMART health, battery condition or manufacturer-specific limits.
- The native snapshot and assessment remain local to the device. Browser mode continues to avoid inventing native hardware telemetry.

## Storage and battery health (Stage 100)

The native System Monitor has an on-demand, read-only Battery & SMART health check.

- Linux battery values are read from `/sys/class/power_supply`; macOS uses `pmset` and `ioreg`; Windows uses the standard `Win32_Battery` CIM class.
- Charge percentage and status are shown when available. Battery health percentage and cycle count are displayed only when the platform and device expose the required counters.
- SMART checks are optional and require `smartmontools` (`smartctl`) installed and available on `PATH`. Astral runs device discovery and the SMART overall-health check (`smartctl -H`) only after the user presses the check button.
- SMART results are limited to the drive/controller data returned by smartctl. A PASSED result is not a guarantee against failure; a FAILED result should be treated as urgent and important data backed up.
- The feature does not run destructive tests, write to drives, repair filesystems, change power settings or initiate battery calibration.
- Unsupported, inaccessible or missing information is shown as unavailable rather than estimated. Windows firmware often does not expose battery wear or cycle count through the standard battery class.
- All collection is local. Running SMART checks may require administrator/root permissions depending on the device and operating system.

## Hardware health history and alerts (Stage 101)

The native System Monitor retains up to 120 manually triggered battery/SMART check snapshots in local browser storage. The history view shows recent charge level, reported battery health, cycle count and per-device SMART overall status.

- A SMART `FAILED` result creates an advisory warning to back up data and investigate the drive.
- A reported battery-health drop of at least five percentage points from the previous sample creates an advisory warning. Charge percentage changes are not treated as battery wear.
- Export creates a CSV report. Clear history requires explicit confirmation.
- Device labels and measurements remain in local storage; no telemetry is uploaded. Browser mode does not collect native SMART or battery information.
- History is not continuous background monitoring and cannot guarantee detection between manual checks. Battery-health values are comparable only when the platform reports consistent design-capacity metrics.

## Detailed SMART wear metrics (Stage 102)

When `smartctl` exposes the data, the native System Monitor now displays additional read-only drive metrics:

- Drive temperature and power-on hours.
- NVMe percentage used and available spare percentage.
- ATA reallocated sector count.
- Estimated SSD life remaining when a recognised vendor attribute is present, or when NVMe Percentage Used can be inverted.
- NVMe data units written.

SMART attribute names and raw values vary by manufacturer, firmware and controller. Unsupported or unrecognised metrics remain blank. Values are not normalised across vendors, and estimated SSD life is not a guaranteed failure prediction. The app does not run SMART self-tests or write to the drive.

## macOS WebView compatibility

The production JavaScript bundle targets Safari 14.1 or newer, including the macOS WebView and Safari browser. This avoids emitting JavaScript that relies on the broken destructuring implementation in older Safari releases. Older Safari/WebView versions below this baseline are not covered by the production build target.


## Advanced System Diagnostics & Repair Center

The System Monitor includes an advisory diagnostics center that combines available CPU, memory, swap, disk-capacity and temperature checks with network state, optional battery telemetry and read-only SMART results. It groups findings by critical, warning, normal and unavailable status and provides suggested next steps. Reports can be exported as Markdown or JSON. Browser mode clearly marks native-only hardware telemetry as unavailable instead of estimating it. Recommendations are informational: Astral does not automatically repair disks, change system settings, delete files or terminate processes. SMART results depend on `smartmontools`, device/controller support and permissions; a passing result does not guarantee future drive reliability.


## Advanced Network Diagnostics & Monitoring

The System Monitor provides browser-reported connection hints when the browser exposes them (effective connection type, approximate round-trip time, downlink estimate and data-saver preference). Users can manually send a single HTTP `HEAD` request to an endpoint they enter, view its response time and HTTP status, and export a bounded local history as CSV. History is capped at 60 entries and stored in local browser storage. The probe does not perform port scans, host discovery, packet capture, DNS enumeration or continuous polling. Browser CORS, TLS, redirects, DNS and network policy can prevent a conclusive result; blocked requests are labelled unknown rather than assumed offline. HTTP endpoints outside loopback use unencrypted transport; prefer HTTPS. The user is responsible for checking only endpoints they are authorised to test.


## Live network monitoring and analytics (Stage 105)

System Monitor can optionally sample the user-entered HTTP(S) endpoint at 10, 30 or 60 second intervals. Scheduled checks are disabled by default, start only after an explicit user action, and run only while System Monitor is active and the app window is visible. Sampling pauses when the user navigates away or the window is hidden. The monitor summarises successful, failed and inconclusive checks separately and reports response-time average, median, p95, approximate jitter and consecutive definitive failures. A latency sparkline uses the latest timed checks. Unknown results (for example, CORS/TLS/DNS restrictions) are not counted as confirmed failures or successes. History remains bounded to 60 records in local storage and can be exported as CSV. This is browser HTTP response timing, not ICMP ping, packet capture, throughput testing or a guarantee of end-to-end internet quality. Only probe endpoints you own or are authorised to test.


## Network Reliability Intelligence (Stage 106)

System Monitor analyses the retained endpoint-probe history and labels the sample set Healthy, Degraded, Unstable or Insufficient data. It groups consecutive, confirmed `unreachable` or HTTP `service-error` observations into failure episodes, compares the most recent 24-hour sample window with the preceding 24-hour window when both contain data, and highlights changes in success rate and average response latency. Recommendations are advisory and can point to CORS/TLS/DNS limitations, repeated endpoint failures or rising response times. A Markdown report can be exported locally. Episode start/end timestamps represent the first and last failed observations only; they do not establish a continuous outage duration. Unknown observations break an episode and are excluded from success-rate denominators. Comparisons use the latest sample timestamp and the locally retained history, not a continuously measured service-level objective.


## Multi-endpoint network monitoring (Stage 107)

System Monitor can keep up to eight user-configured HTTP(S) endpoints, each with its own bounded history and success-rate summary. Add a service name and URL, enable or disable individual targets, run a sequential check of all enabled endpoints, and compare their latest status, response time and retained success rate. The fleet status distinguishes confirmed failures from inconclusive browser results. Optional scheduled monitoring remains off by default; when enabled it checks enabled endpoints sequentially at the selected 10, 30 or 60 second interval and pauses when System Monitor is not active or the app is hidden. Endpoint configuration and histories are stored locally. Checks send one HTTP `HEAD` request per enabled endpoint; CORS, redirects, TLS, DNS and service policies can yield an unknown result. No host discovery, port scanning, packet capture or network-wide scan is performed. Only add endpoints you own or are authorised to test.


## Network traffic intelligence and service dependencies (Stage 108)

The multi-endpoint monitor now supports a manually configured dependency graph: select which saved services each endpoint depends on. Dependency cycles are rejected, and the dashboard shows direct dependencies and downstream services that may be affected. The local traffic analysis compares latest status, response latency, p95 latency and retained success-rate summaries. It groups failed observations from different endpoints when they occur within a configurable analysis window (two minutes by default) and labels these as potential correlated incidents. Temporal overlap is a clue for investigation, not proof of a shared upstream cause or a continuous outage. Unknown browser results are excluded from confirmed failures. A Markdown intelligence report can be exported locally.


## Network incident management and alerting (Stage 109)

The multi-endpoint monitor now maintains a local incident lifecycle. By default, an availability incident opens after two consecutive confirmed failed checks; a latency warning opens when a successful endpoint response meets or exceeds 1,500 ms. Both thresholds are configurable in System Monitor. Availability severity escalates to Critical for HTTP service errors or three or more consecutive failures; latency becomes Critical at twice the configured latency threshold. Repeated checks update the active incident instead of creating duplicate entries. A successful check records recovery; unknown observations neither open nor resolve incidents.

In-app incident tracking is always available. Optional browser notifications are off by default and require the user to enable them and grant browser permission. New and escalated incidents can trigger a notification; repeated observations do not repeatedly notify. Up to 200 incident records are retained locally and can be exported as Markdown. The feature is advisory: it does not restart services, alter network configuration or attempt automatic remediation. Detection depends on the opt-in monitor or a manual check and is not a continuous external uptime service.

## Network Operations Center (Stage 110)

System Monitor includes a consolidated Network Operations Center overview built from the endpoint observations and incident records already stored locally:
- Service counts for healthy, slow, failed and unknown endpoints.
- An advisory health indicator that gives reachable services full weight and slow services partial weight; unknown endpoints are excluded from its denominator.
- Active critical/warning incident counts, recoveries observed in the previous 24 hours and potential correlated failure clusters.
- A consolidated status of healthy, degraded, critical, unknown or empty.

The indicator is not an SLA, uptime calculation or service guarantee. It reflects only the latest retained endpoint observation and local incident history. Correlated failures do not prove a common root cause. No new telemetry is uploaded, and this dashboard does not automatically remediate services.
## Infrastructure Observability (Stage 111)

System Monitor includes an Infrastructure Observability view built from locally retained endpoint probes, configured dependency links and local incident records:
- A service topology overview with dependency and downstream counts, plus a readable dependency-edge list.
- Per-endpoint performance baselines using prior successful observations and advisory latency-spike / repeated-failure signals.
- Seven-day observed availability grouped by UTC calendar day. Unknown outcomes are reported separately and excluded from the availability denominator.
- A combined timeline of incident open/recovery events and transitions between failed and successful probe states.
- Markdown report export.

Baselines require sufficient retained samples; the latest five observations are compared with up to twenty earlier observations. A latency anomaly requires at least a 50% increase and 500 ms latest latency. Repeated failures can trigger an availability-drop flag. These thresholds are heuristic and are not an SLA or root-cause diagnosis. All analysis uses local data and performs no network requests beyond the existing explicitly configured endpoint checks.

## Predictive Infrastructure Intelligence (Stage 112)

System Monitor adds a local, explainable risk assessment for enabled endpoints over a configurable-in-code 30-day analysis window (bounded to 1–90 days):
- Confirmed failure ratio from retained probe observations, excluding unknown outcomes.
- Latency direction from the median of earlier versus later successful observations.
- Repeated incident occurrences and the latest confirmed endpoint state.
- A transparent 0–100 advisory score with Low, Moderate, High, Critical or Insufficient data levels, confidence labels, signal explanations and practical investigation steps.
- Markdown export of the assessment.

The score is a deterministic heuristic, not machine learning, a service-level objective, a guaranteed forecast or proof of root cause. A score is withheld until at least six definitive observations and three successful latency samples exist. Results depend on the bounded history retained by the monitor; sparse or unknown observations reduce confidence. The feature performs no additional network requests and does not automatically change or restart services.


## Automated Root Cause Analysis (Stage 113)

System Monitor includes an advisory root-cause analysis based on the locally retained endpoint history and user-configured dependency graph:
- Groups confirmed endpoint failures observed within a bounded time window.
- Checks whether a configured upstream dependency failed before a dependent service.
- Distinguishes directional dependency evidence from temporal correlation and isolated failures.
- Shows candidate cause, affected services, evidence timestamps, active incident count, confidence and investigation recommendations.
- Exports a Markdown report for incident review.

A dependency-sequence match is a candidate explanation, not proof of causation. Correlated failures without a directional dependency sequence are explicitly left without an identified cause. The analysis uses a bounded seven-day window by default and makes no additional network requests or automatic changes. Results depend on check retention, CORS/browser visibility and the accuracy of manually configured dependencies.


## Automated Incident Response Planning (Stage 114)

System Monitor can generate local response plans from current root-cause findings and active incident records. Plans include a priority (P1–P3), suspected cause and confidence, affected services, a rationale, and ordered human-reviewed steps for impact verification, dependency/network inspection, evidence preservation, owner coordination, containment review, recovery approval and post-recovery verification.

Operators can track each step as Pending, In progress, Completed or Skipped. The app retains up to 50 plans locally and exports the plan history as Markdown. Plans are advisory checklists, not executable runbooks. The app does not run shell commands, change configuration, restart services or carry out recovery. Medium/high-risk containment and recovery steps are explicitly flagged for approval by an authorised operator and must follow the organisation's runbook and rollback process.


## Guided Incident Recovery Workflows (Stage 115)

Stage 115 adds local, operator-led recovery workflows built from saved incident response plans:

- Five starter templates: service unavailable, high latency, dependency failure, network connectivity and general incident.
- Create a workflow from a saved response plan and retain its source reference.
- Explicit approval records for steps marked medium/high risk by the response plan; approval is required before those steps can start.
- Dependency gates for containment and recovery steps. A gate is ready only when every configured upstream dependency has a recent (within ten minutes) reachable/slow observation. Failed, disabled, missing, stale or inconclusive dependencies block the step until checks are refreshed.
- Operator-controlled lifecycle: pending → approved (where required) → in progress → verified. Unfinished workflows can be cancelled; cancelled workflows cannot be resumed.
- A bounded local action log (100 events per workflow), bounded workflow history (50 records) and Markdown export.
- Unit tests for templates, dependency gates, approval, state transitions, cancellation, storage validation and export.

**Important:** this is a checklist and local audit record, not a remote orchestration engine. Astral does not run shell commands, restart services, change configuration, call remediation APIs, or independently perform/verify external checks. Approval is recorded in the local UI and is not an operating-system permission boundary. Dependency status is only as reliable as the latest retained local observations. Local browser/webview storage is not encrypted by this feature.


## Advanced Incident Intelligence (Stage 116)

Stage 116 adds a local recurrence-analysis layer to System Monitor:

- Groups separate root-cause finding groups by repeated candidate upstream component or by a recurring affected-service signature when no candidate cause is established.
- Summarises distinct retained incident records per enabled endpoint, separating availability and latency incidents, active records, recorded probe occurrences and average resolution time where available.
- Compares incident/finding counts in the earlier and later halves of a bounded 30-day window and labels the trend as increasing, stable, decreasing or insufficient data.
- Ranks recurring patterns into transparent Low, Moderate, High and Critical advisory bands, with evidence, confidence labels and prevention-oriented follow-up suggestions.
- Exports a Markdown intelligence report with method and limitations.

The analysis uses local RCA output, configured dependency links, endpoint histories and local incident records. Repeated probe checks within a single incident are not treated as separate incidents. A repeated dependency signature is a candidate pattern, not proof of causation. Trend labels are simple count comparisons and can be misleading with small samples. Risk bands are deterministic heuristics, not calibrated probabilities, machine-learning forecasts, service-level guarantees or exact predictions of when a failure will recur. Disabled endpoints and data outside the retained window are excluded. No additional network requests, telemetry uploads, system changes or automatic remediation are performed.


## Incident Prevention & Change Intelligence (Stage 117)

Stage 117 adds a local operational change register and preventive action tracker to System Monitor:

- Manually record deployments, configuration changes, dependency updates, infrastructure changes, security changes and other operational events.
- Capture the affected configured endpoint, event time, summary, status (planned/applied/reverted) and whether a rollback plan is recorded.
- Compare applied changes with retained incident openings during a bounded 30-day window. The default association window is 72 hours and considers the same endpoint or a directly configured upstream dependency.
- Review the incident/change timeline with the elapsed time and relationship type; planned and reverted changes are excluded from the association analysis.
- Create preventive actions linked to an endpoint and/or incident, set due dates and update their status (open, in progress, completed or deferred).
- See open, overdue and completed action counts and export the change timeline and action register to Markdown.

Records are stored locally in browser/webview storage and bounded to 100 changes and 100 preventive actions. Only changes manually marked Applied are correlated. A nearby change is a temporal association, not proof of causation; the incident opening time is a detection timestamp rather than the exact start of a fault. Only direct configured dependencies are considered. Action completion is an operator-entered status and does not verify deployment or effectiveness. Astral does not deploy, roll back, change configuration, call external ticketing APIs or perform remediation. Review exported reports for sensitive operational details before sharing.


## Advanced Predictive Maintenance (Stage 118)

The desktop System Monitor extends its read-only battery and SMART history with a local maintenance trend report:

- Retains SMART device temperature, power-on hours, NVMe percentage used, available spare, reallocated sectors, SSD life remaining and data units written alongside battery health and cycle counters.
- Analyses same-device metric history and battery capacity history; the history format remains compatible with older saved records that did not include detailed SMART metrics.
- Requires at least three observations spanning seven days before calculating a trend. A simple linear regression describes the measured direction and rate; optional days-to-threshold figures are rough straight-line extrapolations only.
- Flags device-reported SMART failure, low SSD life/spare indicators, elevated endurance usage, rising reallocated-sector counts, elevated drive temperature and reduced battery capacity using general screening thresholds.
- Shows evidence, confidence labels, practical backup/inspection recommendations and exports a Markdown maintenance report. The CSV history export now includes the detailed SMART fields.

This is advisory maintenance intelligence, not machine-learning failure prediction, a calibrated failure probability or a warranty assessment. SMART attributes and safe operating limits vary by device, firmware and controller. Follow the manufacturer's documentation. The analysis uses manually initiated snapshots, is bounded by the 120-sample local history and does not continuously inspect hardware. No SMART self-tests, stress tests, repair, replacement, automatic maintenance or system configuration changes are performed. Battery and storage history remains in local browser/webview storage; exported reports may contain device identifiers, so review them before sharing.


## Hardware Maintenance Management (Stage 119)

The desktop System Monitor includes an operator-managed hardware service register:

- Record inspections, cleaning, battery or storage replacement, firmware updates, thermal service, repairs and other work.
- Keep device/component, service date, notes, optional replacement part and cost in a bounded local history (up to 200 events).
- Create one-time or recurring maintenance plans, pause/resume them, and mark work complete to calculate the next due date.
- Highlight overdue plans and tasks due within 30 days; export service history as CSV and the full register as Markdown.
- Persist up to 100 plans and 200 service events in local browser/desktop-webview storage.

Records are entered by the operator; Astral does not verify that service occurred or that a schedule is required by the manufacturer. Due dates are reminders only. No automatic repairs, hardware writes, telemetry uploads or background scans are performed. Keep independent backups because clearing site data or resetting the desktop webview may remove local records.


## Resource Optimization Advisor (Stage 120)

The System Monitor now analyses recent local performance snapshots and the latest native desktop reading to provide resource-pressure guidance:

- Summarises recent CPU, physical-memory and swap utilisation from the last 30 minutes.
- Flags sustained CPU pressure only when multiple samples support the trend; a single high reading is treated as a possible transient spike.
- Identifies the largest CPU and memory processes for operator review without stopping them.
- Suggests an Astral-only performance profile using available device capacity and observed pressure.
- Exports an advisory Markdown report. The suggested profile can be applied explicitly by the user.

Native CPU, RAM, swap and process telemetry is available in the installed desktop build. Browser mode deliberately does not invent system-wide CPU or process readings. Profiles only affect Project Astral interface behaviour; no operating-system power plan, process, file or hardware setting is changed automatically. Recommendations are heuristics, not guarantees of performance improvement.


## Adaptive Workload Scheduling (Stage 121)

System Monitor includes a session-local scheduler for explicitly submitted Astral background work:
- Queue System Monitor diagnostics with Low, Normal, High or Critical priority.
- Dispatch queued work by priority while preserving FIFO order within the same priority.
- Pause and resume dispatch, cancel tasks that have not started, and inspect running/queued/completed/failed task states.
- Adapt the concurrency ceiling to the active Astral profile: Performance allows three concurrent tasks, Balanced two, and Power Saver / Low Resource one.
- Continue processing remaining tasks when an individual task fails; export a Markdown queue report.

The current UI submits diagnostics to the scheduler as a concrete workload example. The scheduler API is reusable by additional internal workloads. Queue state and executable callbacks are held in memory for the current app session only; they are not persisted across restarts. Changing the profile does not interrupt tasks already running. The scheduler does not suspend or terminate external processes, change operating-system power settings, or guarantee a performance improvement.


## Background Task Automation (Stage 122)

System Monitor can store up to 50 local schedules for the built-in diagnostics task. Schedules support hourly, daily and weekly intervals, enable/pause controls, due-task dispatch through the adaptive workload queue, and Markdown export. The automation registry is persisted in browser/app local storage; malformed records are ignored and task names/errors are bounded.

Due tasks are dispatched when the user selects **Run due tasks** while System Monitor is open. Schedules do not run while Astral is closed and this stage does not install a daemon, OS service or timer. Missed intervals are coalesced into one due execution. Only the registered System Monitor diagnostics task is supported; arbitrary scripts, shell commands and external process automation are not supported.


## Intelligent Task Orchestration (Stage 123)

System Monitor now includes an orchestrated diagnostics action backed by a dependency-aware task engine:

- Choose task priority automatically from urgency and the active Astral performance profile; interactive work is promoted while background work is deprioritised on constrained profiles.
- Declare prerequisites so dependent work waits for successful completion; independent ready tasks can run concurrently within the profile's concurrency ceiling.
- Retry failed built-in tasks with bounded exponential delays and a configurable maximum of one to four attempts.
- Persist only validated, bounded task descriptors in local storage. On restart, queued descriptors for registered built-in task types can be reconstructed; executable callbacks are never serialized or evaluated.
- Block tasks whose prerequisite permanently fails and export a Markdown orchestration report through the module API.

The current UI exposes orchestrated System Monitor diagnostics as the first registered task type. The engine API supports dependencies and retry limits for future built-in tasks. Running tasks are not resumed after restart; only safe queued descriptors are restored. A queued task whose prerequisite was still running at shutdown is not restored, avoiding execution with an unknown prerequisite outcome. This is in-app orchestration, not an OS daemon. No arbitrary scripts, shell commands, or external process control are supported.

## Workflow Pipelines (Stage 124)

System Monitor now supports reusable, local workflow templates:

- Create and save named pipelines with two to four steps.
- Run the built-in System Monitor diagnostics step followed by conditional report-export steps.
- Use on-success, on-failure, and always transitions to select which steps execute.
- Pause, resume, or cancel a workflow. Controls take effect between steps; an already-running diagnostics operation is allowed to finish safely.
- Review the last 100 local run-history entries and export a Markdown history report.
- Store up to 50 validated templates in local storage; malformed records are ignored.

The current UI exposes only registered built-in operations (System Monitor diagnostics and Markdown report export). It does not accept arbitrary scripts, shell commands, external process control, or workflows that continue after Astral closes. Templates and history are local to this app installation/browser profile.

## Visual Workflow Designer (Stage 125)

System Monitor includes a drag-and-drop visual editor for local workflow templates:

- Add System Monitor diagnostics and Markdown report-export nodes.
- Drag nodes around the canvas; edit each node name, built-in operation, and run condition.
- Connect nodes into one validated execution path. The current runner supports one incoming and one outgoing connection per node.
- Validate the graph before saving it as a reusable workflow template.
- Import and export versioned JSON workflow files.
- Keep an editable local draft in browser/app local storage, including incomplete drafts.

**Current scope:** the visual layout is an editor for the existing sequential workflow runner. Conditions support `always`, `on-success`, and `on-failure`; arbitrary multi-branch graph execution, user scripts, and shell commands are not supported. The editor currently registers only built-in diagnostics and report export operations.


## Advanced Workflow Engine (Stage 126)

The workflow engine adds a validated directed acyclic graph (DAG) runner with conditional `always`, `on-success`, `on-failure`, `if-true` and `if-false` edges. Independent nodes in the same dependency layer execute concurrently; convergence nodes wait for all incoming dependencies and run when at least one incoming route is active. Each node uses one of the registered built-in System Monitor operations. A node may repeat its built-in operation 1–10 times. JSON outputs are passed to downstream operations as read-only workflow context, and checkpoints allow a run to pause after a bounded number of nodes and resume against the exact same graph fingerprint. Graphs are limited to 30 nodes, 90 edges, 10 incoming/outgoing edges per node, 16 KB per output and 64 KB per checkpoint. This engine API is introduced separately from the Stage 125 visual editor; the editor UI has not yet been converted to author arbitrary DAGs.


## Visual DAG Editor Integration (Stage 127)

System Monitor now includes a separate advanced DAG editor. It supports multiple conditional outgoing routes, convergence/merge nodes, node operation and repeat settings, local graph drafts, breakpoint markers, live execution status/output/error inspection, single-node stepping, full runs and run reset. The editor executes through the Stage 126 allowlisted engine and its built-in diagnostics/report handlers. Draft editing permits incomplete graphs, while saving and execution require a valid acyclic graph with exactly one start node. The earlier Stage 125 sequential editor remains available for existing pipeline templates.


## Workflow debugger and execution history (Stage 128)

The advanced DAG engine emits structured, timestamped node lifecycle events and can pause before configured breakpoint nodes. The debugger keeps a bounded local history (up to 50 runs / 256 KB, with at most 500 events per run), supports event-timeline inspection, run comparison helpers, and a Markdown execution-log export. Continuing past a breakpoint is explicit. Restart-from-node resets that node and its downstream descendants in the checkpoint; it does not rewind external side effects. Back/forward timeline navigation is inspection-only. Run history and checkpoints remain in browser/webview local storage and are not encrypted or synchronized. Only the registered built-in workflow operations remain executable.


## Debugger UI integration (Stage 129)

The System Monitor DAG editor now shows the recorded event timeline with previous/next selection, event input/output/error inspection, a searchable local run history, side-by-side run comparison summaries, Markdown log export, and an explicit Continue breakpoint control. Breakpoints pause before a node; continuing skips that one breakpoint check for that node and resumes the saved checkpoint. Starting a fresh full run creates a fresh checkpoint, while one-step and breakpoint continuation reuse the current checkpoint. History remains local and bounded. Timeline navigation is read-only and does not reverse side effects.


## DAG workflow template library (Stage 130)

The Advanced Visual DAG Editor includes three built-in starting templates (system health check, parallel diagnostics review, and failure-aware report) plus a local library for user templates. Save the current valid graph, load a template into the editor, clone or delete user templates, and import/export versioned JSON bundles. The library is capped at 50 user templates; imports are limited to 64 KB and graphs are validated against the current engine before saving. Built-in templates cannot be deleted. Template bundles contain graph metadata only and do not include executable callbacks or scripts.

This stage does not add a persistent OS-level scheduler for DAG templates. Existing Background Task Automation remains limited to the built-in System Monitor diagnostics task and runs only after the user explicitly dispatches due tasks while Astral is open. A future scheduler integration must preserve the same built-in operation allowlist and explicit local execution model.


## Stage 131 — bounded DAG scheduler

## Stage 132 — Lite, Standard and Full editions

The Advanced Visual DAG Editor can schedule saved workflow templates hourly, daily or weekly. Schedules can be paused, resumed, deleted and manually dispatched when due. Each dispatch processes at most three due workflows; each workflow can retry up to three times. The local run journal retains at most 100 records. Schedules are evaluated only while Astral is open and the user opens the scheduler or selects **Run due now**; there is no always-on background daemon, OS wake timer or execution after app exit. Missed intervals are coalesced rather than replayed as a burst. Only the validated built-in DAG task handlers are available.

Project Astral has three product editions. The Full edition and its combined installation plus Astral-managed data must never exceed the project-wide 25 GB ceiling:

| Edition | Maximum target footprint | Reserved headroom | Managed-data allowance |
| --- | ---: | ---: | ---: |
| **Astral Lite** | 5 GB | 0.5 GB | 4.5 GB |
| **Astral Standard** | 15 GB | 1 GB | 14 GB |
| **Astral Full** | 25 GB | 2 GB | 23 GB |

`src/product-editions.ts` is the source of truth for edition metadata. The default development/production build is Standard. Build the web frontend with `npm run build:lite`, `npm run build:standard` or `npm run build:full`. Build desktop installers with `npm run tauri:build:lite`, `npm run tauri:build:standard` or `npm run tauri:build:full`; each uses a distinct Tauri product name and application identifier. The edition budget helper applies the selected profile when callers request storage allocations.

The size figures are **product footprint ceilings**, not claims that current installers have already been measured to fit. The shared helper can validate allocations routed through it, but cannot independently measure every OS-level cache, installer, browser profile or third-party data directory. Release packaging must still be measured on Windows, Linux and macOS before an edition is certified. Large optional datasets, model downloads and caches must be opt-in, size-visible, removable and included in the same budget accounting. The three builds share application source and some dependencies; edition-specific module boundaries are checked during bundling, but complete dependency exclusion and end-to-end storage metering remain follow-up work.

## Product editions and storage limits (Stage 132–133)

Project Astral is published in three editions with decimal storage ceilings:

| Edition | Total installation + Astral-managed data ceiling | Included feature tier |
| --- | ---: | --- |
| Lite | 5 GB | Core workspace, document library, basic search and utilities |
| Standard | 15 GB | Lite plus offline maps, local AI connection and workflow automation |
| Full | 25 GB | Standard plus knowledge graph and advanced research capabilities |

The selected edition controls which top-level modules are shown. Optional local AI models, map regions and offline reference datasets are not bundled by default and must fit inside the same combined storage ceiling when managed by Astral.

CI measures the generated web payload and native installer bundle and fails when the measured artifact directory exceeds the edition ceiling. These checks measure build artifacts, not the final installed footprint on every operating system: installer compression, runtime libraries, WebView components and user-selected data can change the actual disk usage. The in-app storage guard separately accounts for installed application bytes plus Astral-managed data. Do not interpret a passing artifact check as a certified installed-size measurement.

## Stage 134 — edition build optimization

Each Lite, Standard and Full web build now emits `dist/astral-edition-manifest.json`. The manifest records the selected edition, enabled capability profile, optional downloads, emitted files, per-file byte sizes and static/dynamic chunk imports. The Vite build separates major third-party groups (PDF, maps, SQL, document parsing, code editor, Git workspace, archive and Tauri bridge) to make payload inspection and later lazy-loading work measurable.

Desktop CI now builds all three editions on Linux, Windows and macOS (nine edition/platform combinations) and checks each native bundle against its matching decimal storage ceiling. These are installer/build-artifact checks. They do not prove the installed application footprint, and the current shared application entry point still imports several feature modules statically; chunk separation alone does not remove those modules from Lite. A future refactor must convert feature entry points to true lazy-loaded modules and verify that Lite no longer downloads or packages unavailable feature code before claiming complete payload exclusion.

## Stage 135 — lazy map engine

The application entry point no longer statically imports Leaflet or the offline map engine. Both are loaded through a cached dynamic-import boundary only when the Maps section is entered. The map engine continues to load its Leaflet CSS and SQL/WASM dependencies as part of that on-demand feature chunk. This removes those dependencies from the initial startup path; it does not remove map-related source modules from the Full/Standard/Lite desktop source tree, and the Maps feature remains enabled only in editions whose capability matrix includes it.

A source-level regression test checks that the application entry point does not reintroduce static Leaflet/offline-map imports and that the map-section path uses the lazy loader. Bundle-size and startup-time improvements still require successful CI builds and measurement on target systems.

## Stage 136 — lazy AI and knowledge graph modules

The app entry point now keeps the Ollama client, knowledge-graph engine, and vector-index engine out of its static runtime import graph. The Ollama client is dynamically loaded when the user connects to a local model or submits a chat request. Knowledge graph and vector modules are dynamically loaded when the graph workspace is refreshed/searched, or when the assistant explicitly builds document context. Type-only interfaces remain available to TypeScript and are erased from runtime output.

The model-size label formatter remains a small local helper so the assistant page can render without loading the Ollama networking client. Regression tests check that these optional engines are not reintroduced as static runtime imports and that dynamic-loading paths remain present.

This stage defers optional modules from the initial JavaScript dependency graph; it does not yet remove their source or package dependencies from Lite, and no installer-size or startup-time reduction is claimed until successful builds and measurements are available.

## Stage 137 — edition-specific optional engine boundaries

The Vite build now defines explicit compile-time feature flags for Maps, Local AI and Knowledge Graph. Lite builds guard the map engine, Ollama client and graph/vector engines behind disabled flags; Standard retains Maps and Local AI but excludes Knowledge Graph and vector indexing; Full retains all three feature groups. Standard AI context retrieval uses a lightweight local document-term fallback rather than importing the Full-only graph/vector engines.

The build manifest records Rollup module IDs for each emitted JavaScript chunk and fails the build if a forbidden engine appears in Lite or if graph/vector engines appear in Standard. This is a build-time module-graph assertion, not a claim that all map-related helper modules or all advanced workflow code have been removed from Lite. Installer sizes and the overall 25 GB project target still require measured artifacts and an agreed edition policy.


### Stage 138 — Full edition 25 GB hard ceiling

The Full edition ceiling is **25,000,000,000 bytes (25 decimal GB)**, including the 2 GB reserved headroom and 23 GB managed-data allowance. The in-app edition profile, web build manifest and native artifact size audit use this same ceiling. A measured artifact above the ceiling fails the corresponding check. Passing an artifact check is not proof of the final installed footprint: Windows, Linux and macOS installer contents and user-selected managed data still require separate measurement.
