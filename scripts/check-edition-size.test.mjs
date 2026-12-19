import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkEditionBudget, measureDirectory, EDITION_LIMITS } from "./check-edition-size.mjs";

test("edition budgets use exact decimal GB limits", () => {
  assert.equal(EDITION_LIMITS.lite, 5_000_000_000);
  assert.equal(EDITION_LIMITS.standard, 15_000_000_000);
  assert.equal(EDITION_LIMITS.full, 25_000_000_000);
});

test("size audit measures nested regular files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "astral-size-audit-"));
  try {
    await mkdir(path.join(root, "assets"));
    await writeFile(path.join(root, "index.html"), "1234");
    await writeFile(path.join(root, "assets", "app.js"), "123456");
    const measured = await measureDirectory(root);
    assert.equal(measured.bytes, 10);
    assert.equal(measured.fileCount, 2);
    assert.equal(measured.files[0].path, path.join("assets", "app.js"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("edition audit rejects overflow and unknown editions", () => {
  assert.equal(checkEditionBudget("lite", 5_000_000_000).withinBudget, true);
  assert.equal(checkEditionBudget("lite", 5_000_000_001).withinBudget, false);
  assert.equal(checkEditionBudget("full", 25_000_000_000).withinBudget, true);
  assert.equal(checkEditionBudget("full", 25_000_000_001).withinBudget, false);
  assert.throws(() => checkEditionBudget("unknown", 1), /Unknown edition/);
});
