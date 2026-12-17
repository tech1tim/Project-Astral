export interface VoiceGuidanceSettings {
  enabled: boolean;
  language: string;
  rate: number;
  pitch: number;
  volume: number;
}
export const DEFAULT_VOICE_SETTINGS: VoiceGuidanceSettings = {
  enabled: true, language: "", rate: 1, pitch: 1, volume: 1
};
const STORAGE_KEY = "astral-voice-guidance-v1";
export function normalizeVoiceSettings(value: Partial<VoiceGuidanceSettings> | null | undefined): VoiceGuidanceSettings {
  const rate = Number(value?.rate), pitch = Number(value?.pitch), volume = Number(value?.volume);
  return {
    enabled: value?.enabled !== false,
    language: typeof value?.language === "string" && value.language.length <= 35 ? value.language : "",
    rate: Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1,
    pitch: Number.isFinite(pitch) ? Math.min(2, Math.max(0, pitch)) : 1,
    volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1
  };
}
export function readVoiceSettings(storage?: Pick<Storage, "getItem">): VoiceGuidanceSettings {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return normalizeVoiceSettings(raw ? JSON.parse(raw) as Partial<VoiceGuidanceSettings> : undefined);
  } catch { return { ...DEFAULT_VOICE_SETTINGS }; }
}
export function saveVoiceSettings(settings: Partial<VoiceGuidanceSettings>, storage?: Pick<Storage, "setItem">): VoiceGuidanceSettings {
  const normalized = normalizeVoiceSettings(settings);
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(normalized)); } catch { /* Storage is optional. */ }
  return normalized;
}
export function speakGuidance(message: string, settings: VoiceGuidanceSettings, speech: Pick<Window, "speechSynthesis">, Utterance: typeof SpeechSynthesisUtterance, language = "en-US"): boolean {
  if (!settings.enabled || !message.trim() || !speech.speechSynthesis || typeof Utterance !== "function") return false;
  speech.speechSynthesis.cancel();
  const utterance = new Utterance(message);
  utterance.lang = settings.language || language;
  utterance.rate = settings.rate;
  utterance.pitch = settings.pitch;
  utterance.volume = settings.volume;
  speech.speechSynthesis.speak(utterance);
  return true;
}
