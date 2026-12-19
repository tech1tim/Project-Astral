import test from "node:test";
import assert from "node:assert/strict";
import { lstat, mkdtemp, mkdir, symlink, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { auditInstalledFootprint, EDITION_STORAGE_LIMITS, EDITION_RESERVED_BYTES, EDITION_MANAGED_DATA_BUDGETS, evaluateFootprint, measureTree, parseFootprintArgs } from "./check-installed-footprint.mjs";
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "astral-footprint-"));
  const app = path.join(root, "application"), data = path.join(root, "user-data");
  await mkdir(path.join(app, "resources"), { recursive: true }); await mkdir(data, { recursive: true });
  return { root, app, data };
}
test("installed footprint reserves capacity for OS and filesystem overhead", () => {
  assert.deepEqual(EDITION_STORAGE_LIMITS, { lite: 5_000_000_000, standard: 15_000_000_000, full: 30_000_000_000 });
  assert.deepEqual(EDITION_RESERVED_BYTES, { lite: 500_000_000, standard: 1_000_000_000, full: 2_000_000_000 });
  assert.deepEqual(EDITION_MANAGED_DATA_BUDGETS, { lite: 4_500_000_000, standard: 14_000_000_000, full: 28_000_000_000 });
});
test("measures application and user data together", async () => {
  const f = await fixture(); try {
    await writeFile(path.join(f.app, "app.bin"), "123456"); await writeFile(path.join(f.app, "resources", "engine.bin"), "1234"); await writeFile(path.join(f.data, "workspace.db"), "12345678");
    const r = await auditInstalledFootprint("lite", f.app, f.data);
    assert.equal(r.application.bytes, 10); assert.equal(r.userData.bytes, 8); assert.equal(r.totalBytes, 18); assert.equal(r.withinBudget, true);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("counts symbolic links as link entries without following their targets", async (t) => {
  const f = await fixture();
  try {
    const target = path.join(f.app, "target.bin");
    const link = path.join(f.app, "target-link.bin");
    await writeFile(target, "123456");
    try {
      await symlink("target.bin", link);
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP", "EOPNOTSUPP"].includes(error?.code)) {
        t.skip(`Symbolic links are unavailable in this environment: ${error.code}`);
        return;
      }
      throw error;
    }
    const linkBytes = (await lstat(link)).size;
    const measured = await measureTree(f.app);
    assert.equal(measured.bytes, 6 + linkBytes);
    assert.equal(measured.fileCount, 2);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("rejects overlapping app and user-data paths", async () => { const f = await fixture(); try { await assert.rejects(() => auditInstalledFootprint("lite", f.root, f.data), /must be separate/); } finally { await rm(f.root, { recursive: true, force: true }); } });
test("rejects unknown editions and missing paths", async () => {
  await assert.rejects(() => auditInstalledFootprint("enterprise", "/tmp/app", "/tmp/data"), /Unknown edition/);
  await assert.rejects(() => auditInstalledFootprint("lite", "", "/tmp/data"), /Both --app-path and --data-path/);
});
test("CLI accepts separated and equals-form arguments", () => {
  assert.deepEqual(parseFootprintArgs(["--edition=full", "--app-path=/opt/astral", "--data-path", "/home/user/.local/share/astral"]), { edition: "full", appPath: "/opt/astral", dataPath: "/home/user/.local/share/astral" });
  assert.deepEqual(parseFootprintArgs(["--edition", "lite", "--app-path", "app", "--data-path", "data"]), { edition: "lite", appPath: "app", dataPath: "data" });
});
test("reports exact remaining space for measured app and data", async () => {
  const f = await fixture(); try {
    await writeFile(path.join(f.app, "app.bin"), "123456"); await writeFile(path.join(f.data, "data.bin"), "12345678");
    const r = await auditInstalledFootprint("lite", f.app, f.data);
    assert.equal(r.withinBudget, true); assert.equal(r.remainingBytes, 4_499_999_986);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("accepts an installed footprint at the managed budget while preserving reserve", () => {
  const r = evaluateFootprint("lite", 3_500_000_000, 1_000_000_000);
  assert.equal(r.totalBytes, 4_500_000_000); assert.equal(r.limitBytes, 4_500_000_000);
  assert.equal(r.storageCeilingBytes, 5_000_000_000); assert.equal(r.reservedBytes, 500_000_000);
  assert.equal(r.remainingBytes, 0); assert.equal(r.withinBudget, true);
});
test("rejects an installed footprint one byte over the managed budget", () => {
  const r = evaluateFootprint("lite", 3_500_000_001, 1_000_000_000);
  assert.equal(r.totalBytes, 4_500_000_001); assert.equal(r.remainingBytes, 0); assert.equal(r.withinBudget, false);
});
test("validates synthetic footprint byte counts", () => {
  assert.throws(() => evaluateFootprint("lite", -1, 0), /non-negative safe integer/);
  assert.throws(() => evaluateFootprint("lite", 1.5, 0), /non-negative safe integer/);
  assert.throws(() => evaluateFootprint("lite", Number.MAX_SAFE_INTEGER, 1), /safe integer range/);
});
