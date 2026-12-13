# 23 — Local Whisper transcription for voice notes

**Tier:** 7 · **Effort:** L (1–2 weeks) · **Depends on:** Stage 3 (`src/content-parser.ts`), Stage 18 (Local AI) · **Status:** Proposed

## Problem

Astral's knowledge library accepts text-based documents (TXT, MD, PDF, EPUB, DOCX) but has no path for audio. Users who record voice notes on their phone or laptop — meetings, lectures, field notes while hiking — must transcribe them externally before importing. The README's Stage 4 limitations note that "Model responses can be wrong or misleading"; the same trust issue applies to cloud transcription. A local transcription path keeps audio content on-device, matching Astral's privacy-first principle.

## Goals & Non-Goals

**Goals**
- Import common audio formats (WAV, MP3, M4A, OGG, WebM/Opus) and transcribe them locally using a Whisper model running through Ollama's or `whisper.cpp`'s local runtime.
- Store the transcript as a knowledge-library document (reusing the Stage 3 IndexedDB record format), with the original audio file retained for download.
- Optionally translate non-English audio to English during transcription (Whisper's built-in translation mode).
- Surface transcription progress (it is slow on CPU-only devices) with a cancel button.
- Stay fully local: no audio leaves the device.

**Non-Goals**
- Real-time transcription of live microphone input (defer to a future tier; this design covers file-based import).
- Speaker diarisation (Whisper does not natively separate speakers).
- Streaming partial transcripts during playback.
- Replace the Stage 3 PDF/EPUB/DOCX importers; this is a new format alongside them.

## Proposed Design

1. **Runtime selection** — Settings offers two transcription backends:
   - **Ollama Whisper** (if/when Ollama adds a Whisper endpoint; today Ollama is text-only, so this is a forward-compat path).
   - **whisper.cpp via Tauri sidecar** (desktop only) — a Rust-side `Command` that runs the `whisper-cpp` binary with the user-supplied model file (`.ggml.bin`). The transcript is returned as stdout.
   - **Browser fallback** — `transformers.js` (`Xenova/whisper-tiny.en`) running in WASM. Slow but works without a desktop install; gated behind a "Use browser WASM transcription" toggle.
2. **Audio decoding** — for non-WAV formats, decode to 16 kHz mono PCM using the Web Audio API's `AudioContext.decodeAudioData`. WAV files at 16 kHz mono are passed through unchanged.
3. **Chunking** — Whisper models accept up to 30 seconds of audio per call. Long files are split into 30-second segments with 1-second overlap; transcripts are stitched with a simple deduplication pass on the overlap.
4. **Storage** — the transcript is stored as a `knowledge-store` record with `type: "audio-transcript"`, the original audio file is retained as the `originalFile` blob, and metadata includes `language`, `durationSeconds`, `modelId`, `translated: boolean`.
5. **Search** — the transcript text is searchable via Stage 17 search and retrievable via Stage 8 semantic search, identical to any other document.
6. **Progress UI** — a modal showing `Transcribing segment N of M`, with a cancel button that aborts the Whisper process and discards partial results.

## New Files & Modules

- `src/audio/transcribe.ts` — runtime selection, audio decode, chunking, stitching.
- `src/audio/whisper-cpp-sidecar.ts` — Tauri command wrapper (desktop only).
- `src/audio/whisper-wasm.ts` — `transformers.js` wrapper (browser fallback).
- `tests/audio/transcribe.test.ts` — chunking logic, overlap stitching, language detection.
- `src-tauri/src/whisper.rs` — Rust sidecar command (desktop only).

## Data Model / API Changes

- `knowledge-store` record gains `type: "audio-transcript"` as a valid value; new optional fields `audioMetadata: { language, durationSeconds, modelId, translated }`.
- No IndexedDB schema migration; existing records' `type` field already accepts new values.
- Settings gain `audioTranscription: { backend: "auto" | "whisper-cpp" | "wasm" | "ollama", modelPath?, language?, translate: boolean }`.

## Library Choices

- **whisper.cpp** (desktop) — MIT-licensed C++ Whisper implementation; pre-built binaries available for Linux/macOS/Windows. The user supplies the `.ggml.bin` model file (e.g. `ggml-tiny.en.bin`, `ggml-base.bin`).
- **transformers.js** (`@xenova/transformers`, browser fallback) — WASM Whisper port, ~30 MB model download on first use. Lazy-loaded only when the user picks the WASM backend.
- **Audio decoding:** native Web Audio API. No `ffmpeg.wasm` dependency for the import path; if a format is not supported by `decodeAudioData` (rare for the listed formats), surface a clear error.

## Integration Points

- Knowledge / Library import dialog → new "Audio file" tab beside the existing file picker.
- `content-parser.ts` → dispatches to `transcribe.transcribe(file)` when the file's MIME type starts with `audio/`.
- Stage 17 search → audio transcripts are searchable like any text document.
- Stage 8 semantic search → transcripts are embedded like any text document.
- Stage 18 Local AI → "Use my documents" can pull transcript excerpts as context.
- Stage 9 vault → audio files are included in the vault (subject to the 50 MB per-file limit already in place).

## Effort Estimate

- `transcribe.ts` (runtime selection, decode, chunk, stitch): 2d
- `whisper-cpp-sidecar.ts` + Rust command: 1.5d
- `whisper-wasm.ts` (transformers.js wrapper): 1d
- Progress UI + cancel: 1d
- Settings panel + model file picker: 1d
- Tests + docs: 1.5d

Total ≈ 8 days (L).

## Risks & Tradeoffs

- **whisper.cpp binary distribution:** Astral cannot legally bundle the binary in some jurisdictions. Mitigation: the Tauri sidecar expects the user to install `whisper-cpp` and point Astral at the binary path; document the install steps per OS.
- **WASM Whisper performance:** the `tiny.en` model transcribes at roughly 0.5× real-time on a fast laptop; a 30-minute recording takes ~60 minutes. Mitigation: warn the user before starting; suggest the desktop sidecar for serious use.
- **Model file size:** `ggml-base.bin` is ~140 MB; `ggml-tiny.en.bin` is ~75 MB. The user supplies the file; Astral never downloads it.
- **Audio format support:** `decodeAudioData` supports MP3, M4A, WebM/Opus on most browsers; OGG Vorbis is supported on Firefox but not always on Safari. Surface unsupported formats with a clear error.
- **Privacy of audio content:** the audio file is stored in IndexedDB alongside the transcript. Stage 13's app lock does not encrypt IndexedDB at rest (known limitation; #05 addresses it). Document this.
- **Whisper hallucination:** on silent or noisy segments, Whisper can produce phantom transcripts ("Thank you. Thank you. Thank you."). Mitigation: a post-processing pass that collapses runs of identical short sentences.

## Acceptance Criteria

- Importing a 30-second WAV file with the WASM backend produces a transcript record in the knowledge library, searchable via Stage 17.
- The original audio file is downloadable from the record's "Download original" action.
- Cancelling mid-transcription aborts the process and does not create a partial record.
- A 5-minute audio file is split into 10 segments with 1-second overlap; the stitched transcript has no duplicated sentences at the overlap points.
- The desktop sidecar (`whisper.cpp`) runs the user-supplied model file and returns a transcript within 2× real-time on commodity hardware.
- A vitest case verifies the chunking logic produces correct segment boundaries for a 75-second input.
- A vitest case verifies the overlap-stitching deduplication collapses a repeated sentence at the boundary.
- The README's Stage 3 limitations entry is updated to note audio transcription as an optional local path.

## Open Questions

- Default backend on desktop: `whisper.cpp` (fast, requires install) or `wasm` (slow, zero install)? Propose `whisper.cpp` with a clear "install whisper.cpp" setup helper.
- Should we support live microphone transcription in a future tier? Yes, but explicitly out of scope here.
- Should transcripts support timestamps per word (Whisper provides them)? Defer; v1 stores plain text.
