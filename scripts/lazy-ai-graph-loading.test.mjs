import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");

test("optional AI and knowledge modules have no static runtime imports", () => {
  for (const moduleName of ["ollama-client", "knowledge-graph", "vector-index"]) {
    const escaped = moduleName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const staticRuntimeImport = new RegExp(`^import\\s+(?!type\\b)[^;]*from\\s+["']\\./${escaped}["'];`, "m");
    assert.doesNotMatch(source, staticRuntimeImport, `${moduleName} must not be in the initial runtime import graph`);
  }
});

test("Ollama client is loaded only from user-triggered AI operations", () => {
  assert.match(source, /import\(["']\.\/ollama-client["']\)/);
  assert.match(source, /async function connectOllama[\s\S]{0,700}import\(["']\.\/ollama-client["']\)/);
  assert.match(source, /async function submitChat[\s\S]{0,5000}import\(["']\.\/ollama-client["']\)/);
});

test("knowledge graph and vector modules are loaded by graph and knowledge-context workflows", () => {
  assert.match(source, /import\(["']\.\/knowledge-graph["']\)/);
  assert.match(source, /import\(["']\.\/vector-index["']\)/);
  assert.match(source, /async function refreshKnowledgeGraph[\s\S]{0,800}import\(["']\.\/knowledge-graph["']\)/);
  assert.match(source, /async function buildKnowledgeContext[\s\S]{0,2400}import\(["']\.\/knowledge-graph["']\)/);
});
