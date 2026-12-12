import { describe, expect, it } from "vitest";
import { DEFAULT_LOCAL_AI_SETTINGS, LOCAL_AI_PRESETS, normalizeLocalAISettings, readLocalAISettings } from "../src/ai-settings";

describe("local AI settings", () => {
  it("provides stable defaults", () => {
    expect(normalizeLocalAISettings(undefined)).toEqual(DEFAULT_LOCAL_AI_SETTINGS);
  });
  it("clamps temperature and token limits", () => {
    expect(normalizeLocalAISettings({ temperature: 9, maxTokens: 90000 })).toEqual({ temperature: 2, maxTokens: 8192 });
    expect(normalizeLocalAISettings({ temperature: -1, maxTokens: 1 })).toEqual({ temperature: 0, maxTokens: 64 });
  });
  it("recovers safely from invalid persisted settings", () => {
    expect(readLocalAISettings({ getItem: () => "{bad json" })).toEqual(DEFAULT_LOCAL_AI_SETTINGS);
    expect(readLocalAISettings({ getItem: () => null })).toEqual(DEFAULT_LOCAL_AI_SETTINGS);
  });
  it("loads saved settings and exposes useful prompt templates", () => {
    expect(readLocalAISettings({ getItem: () => JSON.stringify({ temperature: 0.8, maxTokens: 2048 }) })).toEqual({ temperature: 0.8, maxTokens: 2048 });
    expect(LOCAL_AI_PRESETS.map((preset) => preset.id)).toEqual(["summarize", "explain", "study", "compare"]);
  });
});
