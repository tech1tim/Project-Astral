import { describe, expect, it, vi } from "vitest";
import { DEFAULT_VOICE_SETTINGS, normalizeVoiceSettings, readVoiceSettings, saveVoiceSettings, speakGuidance } from "../src/voice-guidance";
describe("voice guidance settings", () => {
  it("clamps invalid speech controls to supported ranges", () => {
    expect(normalizeVoiceSettings({ rate: 9, pitch: -2, volume: 4 })).toEqual({ ...DEFAULT_VOICE_SETTINGS, rate: 2, pitch: 0, volume: 1 });
  });
  it("uses defaults for malformed persisted data", () => {
    expect(readVoiceSettings({ getItem: () => "{" })).toEqual(DEFAULT_VOICE_SETTINGS);
  });
  it("persists normalized preferences", () => {
    let saved = "";
    const result = saveVoiceSettings({ language: "ru-RU", rate: 1.2 }, { setItem: (_key, value) => { saved = value; } });
    expect(JSON.parse(saved)).toEqual(result);
    expect(readVoiceSettings({ getItem: () => saved })).toEqual(result);
  });
  it("speaks using the selected language and controls", () => {
    const speak = vi.fn(), cancel = vi.fn();
    class MockUtterance { lang=""; rate=1; pitch=1; volume=1; constructor(public text:string) {} }
    const settings = { ...DEFAULT_VOICE_SETTINGS, language: "ru-RU", rate: 1.2, pitch: 0.8, volume: 0.7 };
    expect(speakGuidance("Поверните направо", settings, { speechSynthesis: { cancel, speak } } as unknown as Pick<Window,"speechSynthesis">, MockUtterance as unknown as typeof SpeechSynthesisUtterance)).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
    expect(speak).toHaveBeenCalledOnce();
    const utterance = speak.mock.calls[0][0] as InstanceType<typeof MockUtterance>;
    expect(utterance.lang).toBe("ru-RU");
    expect(utterance.rate).toBe(1.2);
  });
  it("does not speak when guidance is disabled", () => {
    const speak = vi.fn(), cancel = vi.fn();
    class MockUtterance { lang=""; rate=1; pitch=1; volume=1; constructor(public text:string) {} }
    expect(speakGuidance("Next turn", { ...DEFAULT_VOICE_SETTINGS, enabled:false }, { speechSynthesis:{cancel,speak} } as unknown as Pick<Window,"speechSynthesis">, MockUtterance as unknown as typeof SpeechSynthesisUtterance)).toBe(false);
    expect(speak).not.toHaveBeenCalled();
  });
});
