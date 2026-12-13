# 27 — Speech-to-text input (voice prompts for Local AI)

**Tier:** 7 · **Effort:** S (1–2 days) · **Depends on:** Stage 18 (Local AI), #23 (Whisper sidecar) · **Status:** Proposed

## Problem

Stage 18's Local AI panel is text-only. Users who want to ask a question by voice — a natural fit for a "local AI assistant" — must type. On mobile or while walking, typing is impractical. #23 ships Whisper transcription for file-based audio import, but does not expose a microphone button in the chat input. A small wiring of the Whisper runtime to a "hold to speak" button in the Local AI panel would let users dictate prompts, transcribed locally, then sent to the model.

## Goals & Non-Goals

**Goals**
- Add a microphone button next to the Local AI chat input.
- Capture microphone audio via `MediaRecorder`, transcribe via the #23 Whisper runtime (sidecar or WASM), and insert the transcript into the chat input.
- Show a recording indicator and a "Transcribing..." state while the Whisper runtime processes.
- Stay fully local: no audio or transcript leaves the device.
- Degrade gracefully when no Whisper runtime is configured: the microphone button is greyed out with a tooltip explaining the prerequisite.

**Non-Goals**
- Live streaming transcription (Whisper processes 30-second chunks; live partial transcripts are a future tier).
- Wake-word activation ("Hey Astral").
- Voice output from the model (see #16 voice guidance — that is navigation-specific; chat TTS is a separate future tier).
- Multi-speaker attribution.

## Proposed Design

1. **UI** — a microphone icon button next to the chat input textarea. Click to start recording; click again to stop and transcribe. A pulsing red dot and timer ("0:07") indicate recording.
2. **Capture** — `navigator.mediaDevices.getUserMedia({ audio: true })` requests microphone permission. `MediaRecorder` records to `audio/webm;codecs=opus` chunks; chunks are concatenated into a single `Blob` on stop.
3. **Transcribe** — the `Blob` is passed to `transcribe.transcribe(blob)` from #23, which handles decoding, chunking, and runtime selection (whisper.cpp sidecar or WASM).
4. **Insert** — the transcript is appended to the chat input textarea (or replaces the current selection). The user can edit before sending.
5. **Permission handling** — if `getUserMedia` rejects, surface a toast: "Microphone access denied. Check browser permissions." Do not loop or retry silently.
6. **Settings** — the "Audio transcription" Settings panel from #23 gains a checkbox "Show microphone button in Local AI".

## New Files & Modules

- `src/ai/voice-input.ts` — `MediaRecorder` lifecycle, transcription call, transcript insertion.
- `tests/ai/voice-input.test.ts` — recording lifecycle, permission rejection, transcript insertion (with `getUserMedia` and `MediaRecorder` mocked).

## Data Model / API Changes

- `astral-preferences` gains `aiVoiceInput: { enabled: boolean }`.
- No IndexedDB changes.

## Library Choices

- **`MediaRecorder`:** browser-native. Supported in Chrome, Firefox, Safari, and Tauri webviews.
- **Transcription runtime:** reuses #23's `transcribe.transcribe()`. No new dependency.

## Integration Points

- `main.ts` Local AI panel → microphone button next to chat input.
- `#23` transcription runtime → the same `transcribe.transcribe()` function is reused; no duplicate runtime.
- `#21` multi-model routing → the transcribed prompt is sent to the active role's model, identical to a typed prompt.
- `#22` conversation branching → the transcribed prompt is a normal user message; branching works as usual.
- Stage 13 security event history → log microphone permission grants and denials (no audio content).

## Effort Estimate

- `voice-input.ts` + tests: 1d
- UI button + recording indicator: 0.5d
- Settings checkbox + docs: 0.5d

Total ≈ 2 days (S).

## Risks & Tradeoffs

- **Microphone permission fatigue:** prompting on every session is annoying. Mitigation: once granted, the permission persists in the browser; document this.
- **Transcription latency:** WASM Whisper on a 30-second clip takes ~30 seconds. Mitigation: show a "Transcribing..." spinner; allow the user to cancel and type instead.
- **Audio format support:** `MediaRecorder` produces WebM/Opus on Chrome, MP4 on Safari. The #23 transcribe pipeline handles both via `decodeAudioData`.
- **Privacy:** microphone capture is sensitive. Mitigation: never store the raw audio unless the user explicitly imports it as a knowledge document; the chat-input recording is discarded after transcription.
- **No background recording:** the recording stops when the tab is hidden. Document this.

## Acceptance Criteria

- Clicking the microphone button with permission granted starts recording; the timer counts up.
- Clicking again stops recording and shows "Transcribing..." for the duration of the Whisper call.
- The transcript is inserted into the chat input textarea; the user can edit before sending.
- With no Whisper runtime configured, the microphone button is disabled with a tooltip: "Configure audio transcription in Settings."
- A denied microphone permission shows the toast and does not retry.
- A vitest case verifies the recording lifecycle (start → stop → blob produced → transcribe called).
- A vitest case verifies the permission-rejection path surfaces the toast.

## Open Questions

- Should we support push-to-talk (hold spacebar to record) in addition to click-to-toggle? Defer to a future tier.
- Should the transcript be auto-sent, or always require the user to press Enter? Propose: always require Enter; the user may want to edit.
