import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { createEditionBuildManifest, EDITION_BUILD_PROFILES, forbiddenEditionModules, assertEditionArtifactWithinCeiling } from "./edition-build-metadata.mjs";

test("edition profiles define storage ceilings, reserves and managed budgets", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(EDITION_BUILD_PROFILES).map(([id, p]) => [id, p.storageCeilingBytes])), { lite: 5_000_000_000, standard: 15_000_000_000, full: 30_000_000_000 });
  assert.deepEqual(Object.fromEntries(Object.entries(EDITION_BUILD_PROFILES).map(([id, p]) => [id, p.reservedBytes])), { lite: 500_000_000, standard: 1_000_000_000, full: 2_000_000_000 });
  assert.deepEqual(Object.fromEntries(Object.entries(EDITION_BUILD_PROFILES).map(([id, p]) => [id, p.managedDataBudgetBytes])), { lite: 4_500_000_000, standard: 14_000_000_000, full: 28_000_000_000 });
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

test("Full artifact budget preserves its 2 GB reserve", () => {
  assert.deepEqual(assertEditionArtifactWithinCeiling("full", 28_000_000_000), {
    edition: "full", measuredBytes: 28_000_000_000, limitBytes: 28_000_000_000,
    storageCeilingBytes: 30_000_000_000, reservedBytes: 2_000_000_000, withinBudget: true
  });
  assert.throws(() => assertEditionArtifactWithinCeiling("full", 28_000_000_001), /full build exceeds/);
});

test("optional edition engines stay dynamically imported from the application entry point", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");

  const sourceFile = ts.createSourceFile("main.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const expectedModules = new Set(["./offline-maps", "./ollama-client", "./knowledge-graph", "./vector-index"]);
  const staticRuntimeImports = sourceFile.statements
    .filter(ts.isImportDeclaration)
    .filter((declaration) => !declaration.importClause?.isTypeOnly)
    .map((declaration) => declaration.moduleSpecifier)
    .filter(ts.isStringLiteral)
    .map((moduleSpecifier) => moduleSpecifier.text);
  const dynamicImports = new Set();

  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      dynamicImports.add(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  for (const modulePath of expectedModules) {
    assert.equal(staticRuntimeImports.includes(modulePath), false, `${modulePath} must not be statically imported`);
    assert.equal(dynamicImports.has(modulePath), true, `${modulePath} must remain dynamically imported`);
  }

  assert.match(source, /if \(!__ASTRAL_HAS_MAPS__\) throw/);
  assert.match(source, /if \(!__ASTRAL_HAS_LOCAL_AI__\)/);
  assert.match(source, /if \(!__ASTRAL_HAS_KNOWLEDGE_GRAPH__\)/);
});
