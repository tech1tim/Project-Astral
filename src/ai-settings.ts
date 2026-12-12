export interface LocalAISettings { temperature: number; maxTokens: number; }
export const DEFAULT_LOCAL_AI_SETTINGS: LocalAISettings = { temperature: 0.4, maxTokens: 1024 };
export const LOCAL_AI_PRESETS = [
  { id: "summarize", label: "Summarize", prompt: "Summarize the key ideas in the relevant material. Use concise headings and bullet points. Cite source filenames when using my documents." },
  { id: "explain", label: "Explain simply", prompt: "Explain this topic in simple language for a beginner. Define unfamiliar terms and give one practical example." },
  { id: "study", label: "Study questions", prompt: "Create 8 useful study questions from the relevant material, followed by a separate answer key. Cite source filenames when using my documents." },
  { id: "compare", label: "Compare sources", prompt: "Compare the relevant documents or ideas. Present agreements, differences and unresolved questions. Cite source filenames and do not invent evidence." }
] as const;
export function normalizeLocalAISettings(value: Partial<LocalAISettings> | null | undefined): LocalAISettings {
  const temperature = Number(value?.temperature), maxTokens = Number(value?.maxTokens);
  return { temperature: Number.isFinite(temperature) ? Math.min(2, Math.max(0, temperature)) : DEFAULT_LOCAL_AI_SETTINGS.temperature,
    maxTokens: Number.isFinite(maxTokens) ? Math.round(Math.min(8192, Math.max(64, maxTokens))) : DEFAULT_LOCAL_AI_SETTINGS.maxTokens };
}
export function readLocalAISettings(storage: Pick<Storage, "getItem">): LocalAISettings {
  try { const raw = storage.getItem("astral-local-ai-settings"); return raw ? normalizeLocalAISettings(JSON.parse(raw) as Partial<LocalAISettings>) : DEFAULT_LOCAL_AI_SETTINGS; }
  catch { return DEFAULT_LOCAL_AI_SETTINGS; }
}
