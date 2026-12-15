// Offline translation engine with cache -> Bergamot WASM (planned) -> Ollama fallback.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/38

import { streamOllamaChat, type OllamaMessage } from "./ollama-client";
import { getCachedTranslation, setCachedTranslation, listTranslatePacks, type TranslatePackMetadata } from "./translate-store";

export type TranslationEngine = "cache" | "bergamot-wasm" | "ollama";

export interface TranslateRequest {
  text: string;
  sourceLang: string;  // ISO 639-1, e.g. "en"
  targetLang: string;  // ISO 639-1, e.g. "es"
  ollamaBaseUrl: string;
  ollamaModel: string;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  /** Skip the cache lookup. Default false. */
  bypassCache?: boolean;
}

export interface TranslateResult {
  text: string;
  engine: TranslationEngine;
  cached: boolean;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian",
  pt: "Portuguese", ru: "Russian", zh: "Chinese (Simplified)", ja: "Japanese",
  ko: "Korean", ar: "Arabic", hi: "Hindi", tr: "Turkish", nl: "Dutch",
  pl: "Polish", sv: "Swedish", da: "Danish", fi: "Finnish", no: "Norwegian",
  cs: "Czech", el: "Greek", he: "Hebrew", id: "Indonesian", th: "Thai",
  vi: "Vietnamese", uk: "Ukrainian", ro: "Romanian", hu: "Hungarian",
};

export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code.toUpperCase();
}

export function supportedSourceLanguages(): string[] {
  return Object.keys(LANGUAGE_NAMES);
}

export function supportedTargetLanguages(): string[] {
  return Object.keys(LANGUAGE_NAMES);
}

// -- Bergamot WASM loader (planned) --------------------------------------------
// The offline-native path uses Mozilla's bergamot-translator WASM build.
// Models are stored as TranslatePackMetadata entries; the actual model blob
// would live in a separate IndexedDB store (TODO when first pack is added).
// Until a Bergamot pack is installed for the requested pair, this returns null
// and the engine falls back to Ollama.

async function tryBergamotTranslate(
  _request: TranslateRequest,
  _pack: TranslatePackMetadata,
): Promise<string | null> {
  // TODO see issue #38 -- load the bergamot-translator WASM module, instantiate
  // the model for `_pack.sourceLang -> _pack.targetLang`, run the translator
  // on `request.text`, and return the result. The WASM module and model
  // blobs are stored separately in IndexedDB (planned translate-pack-blobs.ts).
  return null;
}

async function findBergamotPack(sourceLang: string, targetLang: string): Promise<TranslatePackMetadata | undefined> {
  const packs = await listTranslatePacks();
  return packs.find((p) => p.sourceLang === sourceLang && p.targetLang === targetLang && p.modelKind === "bergamot-wasm");
}

// -- Ollama fallback -----------------------------------------------------------

async function translateViaOllama(request: TranslateRequest): Promise<string> {
  if (!request.ollamaModel.trim()) {
    throw new Error("No Ollama model selected. Connect Ollama in Local AI, or install a Bergamot language pack for offline translation.");
  }
  const sourceName = languageName(request.sourceLang);
  const targetName = languageName(request.targetLang);
  const system = `You are a precise translator. Translate the user's text from ${sourceName} (${request.sourceLang}) into ${targetName} (${request.targetLang}). Output only the translation. Do not add notes, explanations, or quotation marks unless they appear in the source.`;
  const messages: OllamaMessage[] = [
    { role: "system", content: system },
    { role: "user", content: request.text },
  ];
  const result = await streamOllamaChat({
    baseUrl: request.ollamaBaseUrl,
    model: request.ollamaModel,
    messages,
    signal: request.signal,
    options: { temperature: 0.2, num_predict: Math.max(512, Math.min(4096, request.text.length * 4)) },
    onToken: (token) => {
      request.onToken?.(token);
    },
  });
  return result.trim();
}

// -- Engine -------------------------------------------------------------------

export async function translateText(request: TranslateRequest): Promise<TranslateResult> {
  const trimmed = request.text;
  if (!trimmed.trim()) {
    return { text: "", engine: "cache", cached: false };
  }
  if (request.sourceLang === request.targetLang) {
    return { text: trimmed, engine: "cache", cached: false };
  }

  // 1. Cache hit?
  if (!request.bypassCache) {
    const cached = await getCachedTranslation(request.sourceLang, request.targetLang, trimmed);
    if (cached) {
      request.onToken?.(cached.targetText);
      return { text: cached.targetText, engine: cached.engine, cached: true };
    }
  }

  // 2. Bergamot WASM pack installed?
  const pack = await findBergamotPack(request.sourceLang, request.targetLang);
  if (pack) {
    const bergamotResult = await tryBergamotTranslate(request, pack);
    if (bergamotResult !== null) {
      const cleaned = bergamotResult.trim();
      await setCachedTranslation({
        sourceLang: request.sourceLang,
        targetLang: request.targetLang,
        sourceText: trimmed,
        targetText: cleaned,
        engine: "bergamot-wasm",
      });
      return { text: cleaned, engine: "bergamot-wasm", cached: false };
    }
    // Bergamot pack metadata exists but the WASM runtime is not yet wired up.
    // Fall through to Ollama fallback.
  }

  // 3. Ollama fallback.
  const ollamaResult = await translateViaOllama(request);
  await setCachedTranslation({
    sourceLang: request.sourceLang,
    targetLang: request.targetLang,
    sourceText: trimmed,
    targetText: ollamaResult,
    engine: "ollama",
  });
  return { text: ollamaResult, engine: "ollama", cached: false };
}

export async function listInstalledPacks(): Promise<TranslatePackMetadata[]> {
  return listTranslatePacks();
}

export type { TranslatePackMetadata };
