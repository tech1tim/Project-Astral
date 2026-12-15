// Translate page UI -- extracted into its own module to keep the main.ts diff small.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/38
//
// Wire-up: see INTEGRATION.md at the repo root for the small patch that
// imports these exports into src/main.ts. Once applied, the sidebar shows a
// "Translate" entry and the page renders via renderTranslatePage().

import { translateText, languageName, supportedSourceLanguages, supportedTargetLanguages, type TranslationEngine } from "./translate-engine";
import { clearTranslationCache } from "./translate-store";

export interface TranslatePageState {
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  targetText: string;
  busy: boolean;
  status: string;
  engineUsed: TranslationEngine | null;
  bypassCache: boolean;
}

export interface TranslatePageContext {
  app: HTMLDivElement;
  ollamaBaseUrl: string;
  ollamaModel: string;
  escapeHtml: (s: string) => string;
  render: () => void;
}

function readLocalSetting(key: string, fallback: string): string {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}

let abortController: AbortController | null = null;

export function createTranslatePageState(): TranslatePageState {
  return {
    sourceLang: readLocalSetting("astral-translate-source", "en"),
    targetLang: readLocalSetting("astral-translate-target", "es"),
    sourceText: "",
    targetText: "",
    busy: false,
    status: "Type or paste text, pick source/target languages, then choose Translate.",
    engineUsed: null,
    bypassCache: false,
  };
}

export function renderTranslatePage(state: TranslatePageState, escapeHtml: (s: string) => string): string {
  const sourceLangs = supportedSourceLanguages();
  const targetLangs = supportedTargetLanguages();
  const sourceOptions = sourceLangs.map((code) => `<option value="${code}" ${code === state.sourceLang ? "selected" : "">>${languageName(code)}</option>`).join("");
  const targetOptions = targetLangs.map((code) => `<option value="${code}" ${code === state.targetLang ? "selected" : "">>${languageName(code)}</option>`).join("");
  const engineLabel = state.engineUsed ? `Engine: ${state.engineUsed}${state.engineUsed === "cache" ? " (cached)" : ""}` : "Engine: idle";
  return `<div class="page-heading"><div><p class="eyebrow">ASTRAL MODULE / OFFLINE TRANSLATION \u00b7 ISSUE #38</p><h1>Offline Translation</h1><p class="lead">Translate text and documents privately, on this device. The engine checks a local cache first, then a Bergamot WASM pack if one is installed for the language pair, then your local Ollama model as a fallback. Cached results stay in this device's IndexedDB.</p></div><span class="module-icon large-icon">\u21c4</span></div>
    <section class="panel translate-panel"><div class="panel-heading"><div><h3>Translate</h3><p>Source and target languages follow ISO 639-1 (en, es, fr, de, ja, zh, ar, etc.).</p></div><span class="status-tag">LOCAL</span></div>
      <div class="translate-language-row"><label class="field-label" for="translate-source-lang">From<select id="translate-source-lang">${sourceOptions}</select></label><button type="button" class="small-action" data-action="translate-swap" title="Swap source and target">\u21c4</button><label class="field-label" for="translate-target-lang">To<select id="translate-target-lang">${targetOptions}</select></label></div>
      <div class="translate-text-grid"><label class="field-label" for="translate-source">Source text<textarea id="translate-source" rows="8" maxlength="20000" placeholder="Type or paste text to translate\u2026">${escapeHtml(state.sourceText)}</textarea></label><label class="field-label" for="translate-target">Translation (read-only)<textarea id="translate-target" rows="8" readonly placeholder="Translation will appear here\u2026">${escapeHtml(state.targetText)}</textarea></label></div>
      <div class="translate-actions"><button type="button" class="primary-button" data-action="translate-run" ${state.busy ? "disabled" : ""}>${state.busy ? "Translating\u2026" : "Translate"}</button><button type="button" class="small-action" data-action="translate-stop" ${state.busy ? "" : "hidden"}>Stop</button><button type="button" class="small-action" data-action="translate-copy" ${state.targetText ? "" : "disabled"}>Copy result</button><label class="semantic-toggle"><input id="translate-bypass-cache" type="checkbox" ${state.bypassCache ? "checked" : ""} /><span>Skip cache (re-translate)</span></label><button type="button" class="small-action danger-action" data-action="translate-clear-cache">Clear cache</button></div>
      <p id="translate-status" class="helper-copy" role="status">${escapeHtml(state.status)} \u00b7 ${engineLabel}</p>
      <p class="helper-copy">Bergamot WASM packs are not yet bundled with Astral. Without a pack installed, translations are produced by your configured Ollama model. Connect Ollama in Local AI first. See <a href="https://github.com/tech1tim/Project-Astral/issues/38" target="_blank" rel="noreferrer">issue #38</a> for the Bergamot pack installer roadmap.</p>
    </section>`;
}

export function bindTranslateEvents(state: TranslatePageState, ctx: TranslatePageContext): void {
  const { app, render } = ctx;
  app.querySelector<HTMLSelectElement>("#translate-source-lang")?.addEventListener("change", (event) => {
    state.sourceLang = (event.currentTarget as HTMLSelectElement).value;
    try { localStorage.setItem("astral-translate-source", state.sourceLang); } catch { /* optional */ }
  });
  app.querySelector<HTMLSelectElement>("#translate-target-lang")?.addEventListener("change", (event) => {
    state.targetLang = (event.currentTarget as HTMLSelectElement).value;
    try { localStorage.setItem("astral-translate-target", state.targetLang); } catch { /* optional */ }
  });
  app.querySelector<HTMLTextAreaElement>("#translate-source")?.addEventListener("input", (event) => {
    state.sourceText = (event.currentTarget as HTMLTextAreaElement).value;
  });
  app.querySelector<HTMLInputElement>("#translate-bypass-cache")?.addEventListener("change", (event) => {
    state.bypassCache = (event.currentTarget as HTMLInputElement).checked;
  });
  app.querySelector<HTMLButtonElement>('[data-action="translate-swap"]')?.addEventListener("click", () => {
    const nextSource = state.targetLang;
    state.targetLang = state.sourceLang;
    state.sourceLang = nextSource;
    const nextSourceText = state.targetText;
    state.targetText = state.sourceText;
    state.sourceText = nextSourceText;
    try {
      localStorage.setItem("astral-translate-source", state.sourceLang);
      localStorage.setItem("astral-translate-target", state.targetLang);
    } catch { /* optional */ }
    render();
  });
  app.querySelector<HTMLButtonElement>('[data-action="translate-run"]')?.addEventListener("click", () => void runTranslate(state, ctx));
  app.querySelector<HTMLButtonElement>('[data-action="translate-stop"]')?.addEventListener("click", () => abortController?.abort());
  app.querySelector<HTMLButtonElement>('[data-action="translate-copy"]')?.addEventListener("click", async () => {
    if (!state.targetText) return;
    try { await navigator.clipboard.writeText(state.targetText); state.status = "Copied to clipboard."; }
    catch { state.status = "Clipboard write failed. Select the text manually."; }
    const status = app.querySelector<HTMLElement>("#translate-status");
    if (status) status.textContent = `${state.status} \u00b7 Engine: ${state.engineUsed ?? "idle"}`;
  });
  app.querySelector<HTMLButtonElement>('[data-action="translate-clear-cache"]')?.addEventListener("click", async () => {
    if (!window.confirm("Clear the local translation cache? This does not delete installed Bergamot packs.")) return;
    try { await clearTranslationCache(); state.status = "Cache cleared."; render(); }
    catch (error) { state.status = error instanceof Error ? error.message : "Could not clear cache."; render(); }
  });
}

export async function runTranslate(state: TranslatePageState, ctx: TranslatePageContext): Promise<void> {
  const { app, ollamaBaseUrl, ollamaModel, render } = ctx;
  const text = state.sourceText.trim();
  if (!text) { state.status = "Enter some text to translate."; render(); return; }
  if (state.sourceLang === state.targetLang) {
    state.status = "Source and target languages are the same.";
    state.targetText = text;
    state.engineUsed = "cache";
    render();
    return;
  }
  if (!ollamaModel) {
    state.status = "No Ollama model selected. Connect Ollama in Local AI first (or wait for the Bergamot pack installer).";
    render();
    return;
  }
  state.busy = true;
  state.status = "Translating\u2026";
  state.engineUsed = null;
  abortController = new AbortController();
  state.targetText = "";
  render();
  try {
    const result = await translateText({
      text,
      sourceLang: state.sourceLang,
      targetLang: state.targetLang,
      ollamaBaseUrl,
      ollamaModel,
      signal: abortController.signal,
      bypassCache: state.bypassCache,
      onToken: (token) => {
        state.targetText += token;
        const live = app.querySelector<HTMLTextAreaElement>("#translate-target");
        if (live) live.value = state.targetText;
      },
    });
    state.targetText = result.text;
    state.engineUsed = result.engine;
    state.status = result.cached ? "Returned from local cache." : "Translation complete.";
  } catch (error) {
    const cancelled = error instanceof DOMException && error.name === "AbortError";
    state.status = cancelled ? "Translation stopped." : (error instanceof Error ? error.message : "Translation failed.");
    if (!cancelled) state.targetText = "";
  } finally {
    state.busy = false;
    abortController = null;
    render();
  }
}
