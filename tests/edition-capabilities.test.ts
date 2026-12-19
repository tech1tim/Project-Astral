import { describe, expect, it } from "vitest";
import { capabilitiesForEdition, hasEditionCapability } from "../src/edition-capabilities";

describe("edition capability matrix", () => {
  it("keeps Lite focused on core offline workspace features", () => {
    expect(capabilitiesForEdition("lite")).toEqual(["core-workspace", "document-library", "basic-search", "basic-utilities"]);
    expect(hasEditionCapability("lite", "offline-maps")).toBe(false);
    expect(hasEditionCapability("lite", "local-ai")).toBe(false);
  });
  it("adds maps, local AI and workflow automation to Standard", () => {
    expect(hasEditionCapability("standard", "offline-maps")).toBe(true);
    expect(hasEditionCapability("standard", "local-ai")).toBe(true);
    expect(hasEditionCapability("standard", "workflow-automation")).toBe(true);
    expect(hasEditionCapability("standard", "knowledge-graph")).toBe(false);
  });
  it("reserves advanced research and knowledge graph for Full", () => {
    expect(hasEditionCapability("full", "knowledge-graph")).toBe(true);
    expect(hasEditionCapability("full", "advanced-research")).toBe(true);
  });
});
