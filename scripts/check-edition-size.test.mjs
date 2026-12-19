import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkEditionBudget, measureDirectory, EDITION_LIMITS, EDITION_STORAGE_CEILINGS, EDITION_RESERVED_BYTES, parseArgs } from "./check-edition-size.mjs";


test("size audit CLI accepts both separated and equals-form options", () => {
  assert.deepEqual(parseArgs(["--edition=lite", "--path=dist", "--extensions=.deb,.AppImage", "--exclude-directories=tools"]), {
    edition: "lite",
    path: "dist",
    extensions: [".deb", ".AppImage"],
    excludeDirectories: ["tools"],
  });
  assert.deepEqual(parseArgs(["--edition", "standard", "--path", "bundle", "--extensions", ".dmg"]), {
    edition: "standard",
    path: "bundle",
    extensions: [".dmg"],
  });
});

test("edition budgets preserve reserved capacity", () => {
  assert.deepEqual(EDITION_STORAGE_CEILINGS, { lite: 5_000_000_000, standard: 15_000_000_000, full: 30_000_000_000 });
  assert.deepEqual(EDITION_RESERVED_BYTES, { lite: 500_000_000, standard: 1_000_000_000, full: 2_000_000_000 });
  assert.deepEqual(EDITION_LIMITS, { lite: 4_500_000_000, standard: 14_000_000_000, full: 28_000_000_000 });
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

test("desktop size audit counts only final installer package extensions", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "astral-desktop-audit-"));
  try {
    await mkdir(path.join(root, "appimage", "tools"), { recursive: true });
    await mkdir(path.join(root, "deb"), { recursive: true });
    await writeFile(path.join(root, "appimage", "Project Astral.AppImage"), "12345678");
    await writeFile(path.join(root, "deb", "project-astral.deb"), "1234");
    await writeFile(path.join(root, "appimage", "temporary.AppDir"), "temporary-build-files");
    await writeFile(path.join(root, "appimage", "tools", "linuxdeploy.AppImage"), "tooling-not-an-installer");
    const measured = await measureDirectory(root, { extensions: [".deb", ".AppImage"], excludeDirectories: ["tools"] });
    assert.equal(measured.bytes, 12);
    assert.equal(measured.fileCount, 2);
    assert.deepEqual(measured.files.map(file => path.extname(file.path).toLowerCase()).sort(), [".appimage", ".deb"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("desktop size audit rejects an empty installer selection", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "astral-desktop-empty-"));
  try {
    await writeFile(path.join(root, "notes.txt"), "not an installer");
    await assert.rejects(() => measureDirectory(root, { extensions: [".msi"] }), /No regular files found.*\.msi/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("edition audit enforces managed budgets below the storage ceilings", () => {
  assert.equal(checkEditionBudget("lite", 4_500_000_000).withinBudget, true);
  assert.equal(checkEditionBudget("lite", 4_500_000_001).withinBudget, false);
  assert.equal(checkEditionBudget("full", 28_000_000_000).withinBudget, true);
  assert.equal(checkEditionBudget("full", 28_000_000_001).withinBudget, false);
  const standard = checkEditionBudget("standard", 14_000_000_000);
  assert.equal(standard.storageCeilingBytes, 15_000_000_000);
  assert.equal(standard.reservedBytes, 1_000_000_000);
  assert.throws(() => checkEditionBudget("unknown", 1), /Unknown edition/);
});
