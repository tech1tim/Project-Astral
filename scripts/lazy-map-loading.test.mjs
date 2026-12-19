import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Leaflet and the offline map engine are loaded only through the map loader", async () => {
  const source = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^import\s+L\s+from\s+["']leaflet["'];/m);
  assert.doesNotMatch(source, /^import\s*\{[^\n]*\}\s*from\s*["']\.\/offline-maps["'];/m);
  assert.match(source, /import\(["']leaflet["']\)/);
  assert.match(source, /import\(["']\.\/offline-maps["']\)/);
  assert.match(source, /if\s*\(activeSection\s*===\s*"maps"\)[\s\S]{0,180}loadOfflineMapApi/);
});
