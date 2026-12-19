import test from "node:test";
import assert from "node:assert/strict";
import { createEditionBuildManifest, EDITION_BUILD_PROFILES } from "./edition-build-metadata.mjs";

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
