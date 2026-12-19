import test from "node:test";
import assert from "node:assert/strict";
import { createEditionBuildManifest, EDITION_BUILD_PROFILES, forbiddenEditionModules, assertEditionArtifactWithinCeiling } from "./edition-build-metadata.mjs";

test("all edition profiles use the requested decimal storage ceilings", () => {
  assert.equal(EDITION_BUILD_PROFILES.lite.storageCeilingBytes, 5_000_000_000);
  assert.equal(EDITION_BUILD_PROFILES.standard.storageCeilingBytes, 15_000_000_000);
  assert.equal(EDITION_BUILD_PROFILES.full.storageCeilingBytes, 30_000_000_000);
});

test("manifest records emitted assets, sizes and dynamic imports", () => {
  const manifest = createEditionBuildManifest("lite", {
    "index.js": { type: "chunk", fileName: "index.js", code: "1234", imports: ["vendor.js"], dynamicImports: ["maps.js"] },
    "logo.svg": { type: "asset", fileName: "logo.svg", source: "<svg/>" }
  });
  assert.equal(manifest.buildArtifact.assetCount, 2);
  assert.equal(manifest.buildArtifact.totalBytes, 10);
  assert.deepEqual(manifest.buildArtifact.assets[1].dynamicImports, ["maps.js"]);
  assert.equal(manifest.edition, "lite");
});

test("manifest rejects unknown editions", () => { assert.throws(() => createEditionBuildManifest("enterprise", {}), /Unknown Astral edition/); });

test("Lite excludes optional map, AI and graph engine modules", () => {
  assert.deepEqual(forbiddenEditionModules("lite", [
    "/src/offline-maps.ts", "/node_modules/leaflet/dist/leaflet-src.js",
    "/src/ollama-client.ts", "/src/knowledge-graph.ts", "/src/vector-index.ts"
  ]), [
    "/src/offline-maps.ts", "/node_modules/leaflet/dist/leaflet-src.js",
    "/src/ollama-client.ts", "/src/knowledge-graph.ts", "/src/vector-index.ts"
  ]);
});
test("Standard excludes graph and vector engines but retains maps and local AI", () => {
  assert.deepEqual(forbiddenEditionModules("standard", [
    "/src/offline-maps.ts", "/src/ollama-client.ts",
    "/src/knowledge-graph.ts", "/src/vector-index.ts"
  ]), ["/src/knowledge-graph.ts", "/src/vector-index.ts"]);
});
test("Full may include every optional engine", () => {
  assert.deepEqual(forbiddenEditionModules("full", [
    "/src/offline-maps.ts", "/src/ollama-client.ts",
    "/src/knowledge-graph.ts", "/src/vector-index.ts"
  ]), []);
});
test("manifest rejects a Lite bundle that contains a forbidden engine", () => {
  assert.throws(() => createEditionBuildManifest("lite", {
    "index.js": { type: "chunk", fileName: "index.js", code: "x", imports: [], dynamicImports: [], modules: { "/src/ollama-client.ts": {} } }
  }), /contains excluded feature modules/);
});

test("Full artifact ceiling accepts 30 GB and rejects one byte above", () => {
  assert.deepEqual(assertEditionArtifactWithinCeiling("full", 30_000_000_000), {
    edition: "full", measuredBytes: 30_000_000_000, limitBytes: 30_000_000_000, withinBudget: true
  });
  assert.throws(() => assertEditionArtifactWithinCeiling("full", 30_000_000_001), /full build exceeds/);
});


test("optional edition engines stay dynamically imported from the application entry point", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
  const staticImportLines = source.split("\\n").filter((line) => /^\\s*import\\s/.test(line) && !/^\\s*import\\s+type\\b/.test(line));

  for (const modulePath of ["./offline-maps", "./ollama-client", "./knowledge-graph", "./vector-index"]) {
    assert.equal(staticImportLines.some((line) => line.includes(modulePath)), false, modulePath + " must not be statically imported");
    assert.equal(source.includes('import("' + modulePath + '")'), true, modulePath + " must remain a dynamic import");
  }

  assert.ok(source.includes('if (!__ASTRAL_HAS_MAPS__)'));
  assert.ok(source.includes('if (!__ASTRAL_HAS_LOCAL_AI__)'));
  assert.ok(source.includes('if (!__ASTRAL_HAS_KNOWLEDGE_GRAPH__)'));
});
