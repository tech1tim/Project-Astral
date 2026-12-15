// Extra navigation entries + module cards for the 14 proposed offline modules.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/38..#51
//
// Wire-up: see INTEGRATION.md at the repo root for the small patch that
// imports these exports into src/main.ts. Once applied, all 14 modules
// appear in the sidebar and the Overview grid.

export interface NavEntry {
  id: string;
  label: string;
  icon: string;
}

export interface ModuleCard {
  id: string;
  label: string;
  title: string;
  icon: string;
  description: string;
  detail: string;
  features: string[];
  status: string;
}

// The 14 new Section IDs. The main.ts Section type union should be extended
// with these (see INTEGRATION.md).
export type ExtraSection =
  | "translate" | "flashcards" | "notes" | "transcription"
  | "media" | "passwords" | "calendar" | "topo-gps"
  | "gallery" | "image-gen" | "mesh-sync" | "emergency"
  | "cheatsheets" | "rss";

export const EXTRA_NAVIGATION: NavEntry[] = [
  { id: "translate", label: "Translate", icon: "\u21c4" },
  { id: "flashcards", label: "Flashcards", icon: "\u25f0" },
  { id: "notes", label: "Notes", icon: "\u270e" },
  { id: "transcription", label: "Transcribe", icon: "\u23fa" },
  { id: "media", label: "Media", icon: "\u266b" },
  { id: "passwords", label: "Passwords", icon: "\u26bf" },
  { id: "calendar", label: "Calendar", icon: "\u25a6" },
  { id: "topo-gps", label: "Topo & GPS", icon: "\u25b3" },
  { id: "gallery", label: "Gallery", icon: "\u25eb" },
  { id: "image-gen", label: "Image Gen", icon: "\u2726" },
  { id: "mesh-sync", label: "Sync", icon: "\u21c6" },
  { id: "emergency", label: "Emergency", icon: "\u271a" },
  { id: "cheatsheets", label: "Cheat Sheets", icon: "\u2752" },
  { id: "rss", label: "RSS", icon: "\u2261" },
];

export const EXTRA_MODULES: ModuleCard[] = [
  { id: "translate", label: "Translate", title: "Offline Translation", icon: "\u21c4", description: "Translate text and documents privately, on this device.", detail: "Cache -> Bergamot WASM (planned) -> Ollama fallback. Translate imported documents from the Reader, or translate any text. Cached results stay in this device's IndexedDB.", features: ["Cache -> Bergamot WASM (planned) -> Ollama fallback", "Translate imported documents from the Reader", "Translate OCR'd text after image OCR (planned)", "Encrypted backups via Data Vault"], status: "In development" },
  { id: "flashcards", label: "Flashcards", title: "Spaced Repetition", icon: "\u25f0", description: "Turn your library into knowledge you actually remember.", detail: "Anki-style SM-2 flashcards. Auto-generate cloze deletions from imported chapters, review daily, track retention per deck, and use Ollama to suggest cards from selected text.", features: ["SM-2 scheduling with daily review queue", "Auto-cloze generation from imported chapters", "Ollama-powered 'Generate flashcards from this chapter'", "Per-deck statistics + retention forecast"], status: "Planned - see #39" },
  { id: "notes", label: "Notes", title: "Markdown Notes", icon: "\u270e", description: "Obsidian-style notes linking into your library.", detail: "Markdown-first note editor with [[wiki-links]], KaTeX math, backlinks, daily notes, and bidirectional links to imported Knowledge documents.", features: ["Markdown editor with live preview", "[[wiki-links]] with backlinks", "KaTeX math rendering", "Bidirectional links to Knowledge documents"], status: "Planned - see #40" },
  { id: "transcription", label: "Transcribe", title: "Voice Transcription", icon: "\u23fa", description: "Record audio and transcribe it locally with Whisper.", detail: "Whisper.cpp via Tauri sidecar (desktop) or WASM build (browser). Transcripts flow into the Knowledge Engine as searchable documents.", features: ["Record from microphone or drag audio files", "tiny / base / small / medium model selection", "Timestamped Markdown output", "Transcribe-then-summarize via Ollama"], status: "Planned - see #41" },
  { id: "media", label: "Media", title: "Media Library", icon: "\u266b", description: "Music, podcasts, and video - all offline.", detail: "MP3/FLAC/MP4 with playlists, background playback on desktop, subtitle search, sleep timer, and podcast RSS subscription with offline caching.", features: ["Audio and video with custom player", "Playlists with m3u import/export", "Podcast RSS subscription + offline caching", "Subtitle search"], status: "Planned - see #42" },
  { id: "passwords", label: "Passwords", title: "Password Vault", icon: "\u26bf", description: "Encrypted credentials and TOTP - local only.", detail: "AES-256-GCM credentials with optional TOTP seeds, master-password KDF, audit of weak/duplicate/reused passwords, and Bitwarden/1Password/KeePassXC import.", features: ["Master-password KDF (Argon2 or PBKDF2)", "RFC 6238 TOTP with 30-second rotation", "Clipboard auto-clear + global hotkey (desktop)", "Weak/duplicate/reused password audit"], status: "Planned - see #43" },
  { id: "calendar", label: "Calendar", title: "Calendar, Tasks & Habits", icon: "\u25a6", description: "A local-first Life OS layer.", detail: "Calendar with RRULE recurring events, tasks with projects/subtasks, habit tracker with streak heatmaps. Optional CalDAV sync when online.", features: ["Month/week/day views with RRULE recurrence", "Tasks with priority, tags, subtasks, projects", "Habit tracker with daily checkmarks + streaks", "ICS import/export + optional CalDAV sync"], status: "Planned - see #44" },
  { id: "topo-gps", label: "Topo & GPS", title: "Topo, Satellite & GPS Tracks", icon: "\u25b3", description: "Extends Maps with topo, satellite, and GPX/KML tracks.", detail: "USGS topo + ESRI satellite layer switcher, GPX/KML import/export, elevation profiles, route planning with elevation gain, and offline tile pre-fetch.", features: ["Topo + satellite layer switcher", "GPX/KML track import/export", "Elevation profile chart + Naismith walking time", "Offline tile pre-fetch for a drawn polygon"], status: "Planned - see #45" },
  { id: "gallery", label: "Gallery", title: "Image Gallery + OCR", icon: "\u25eb", description: "Photo library with EXIF, GPS pins, and OCR.", detail: "Image gallery with EXIF-based organization, GPS pins on the Maps module, tesseract.js OCR with downloadable language packs, feeding extracted text into the Knowledge Graph.", features: ["Thumbnail grid + full-screen viewer", "EXIF date/GPS/camera parsing", "tesseract.js OCR with batch queue", "OCR'd text feeds into Knowledge Graph search"], status: "Planned - see #46" },
  { id: "image-gen", label: "Image Gen", title: "Local Image Generation", icon: "\u2726", description: "Prompt-to-image, fully offline.", detail: "SDXL Turbo or SD 1.5 Turbo via ONNX Runtime Web (browser) or Tauri sidecar (desktop). Saved images flow into the Image Gallery with prompt as searchable metadata.", features: ["SDXL Turbo / SD 1.5 Turbo model selection", "Prompt + negative prompt + seed + steps + CFG", "Generation queue with progress bar", "Real-ESRGAN upscaling + inpainting (planned)"], status: "Planned - see #47" },
  { id: "mesh-sync", label: "Sync", title: "Mesh / Peer Sync", icon: "\u21c6", description: "Sync devices on the same Wi-Fi - no cloud.", detail: "WebRTC (browser) + libp2p (desktop) transport, mDNS LAN discovery, QR-code PAKE pairing, per-module selective sync, last-write-wins conflict resolution.", features: ["LAN-only sync, no third-party servers", "QR-code pairing with PAKE-derived shared key", "Per-module selective sync (e.g. exclude passwords)", "Last-write-wins with manual conflict resolution"], status: "Planned - see #48" },
  { id: "emergency", label: "Emergency", title: "Emergency Reference Pack", icon: "\u271a", description: "Pre-bundled Kiwix ZIMs for medical / survival / first-aid.", detail: "One-click installer for a curated set of emergency ZIM packs (Wikipedia Medical, SAS Survival, Red Cross First Aid, WikEM, country-specific legal). High-contrast offline-only view.", features: ["Curated catalog of emergency ZIM packs", "One-click installer (~2-5 GB total)", "High-contrast low-light reading view", "Cross-links to nearest cached hospitals on Maps"], status: "Planned - see #49" },
  { id: "cheatsheets", label: "Cheat Sheets", title: "Developer Docs (DevDocs-style)", icon: "\u2752", description: "Offline docs for Python, Rust, JavaScript, CSS, Git, etc.", detail: "DevDocs offline data (MIT-licensed), per-docset opt-in, integrated search via the existing Knowledge Engine, code blocks with copy + syntax highlighting, tabbed browsing.", features: ["Curated DevDocs offline data", "Per-docset opt-in download", "Search integrated with Knowledge Engine", "Code blocks with copy + syntax highlighting"], status: "Planned - see #50" },
  { id: "rss", label: "RSS", title: "RSS Aggregator", icon: "\u2261", description: "Subscribe, cache offline, read with the existing Reader.", detail: "RSS/Atom feeds fetched when online, articles cached in IndexedDB for offline reading with the existing Reader preview, OPML import/export, optional Ollama summarization.", features: ["OPML import/export for feed lists", "Mozilla Readability extraction + image caching", "Folders/categories + mark-as-read sync", "Optional Ollama 'summarize this feed'"], status: "Planned - see #51" },
];
