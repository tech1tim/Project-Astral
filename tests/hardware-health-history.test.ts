import { describe, expect, it } from "vitest";
import { appendHardwareHealthSample, hardwareHealthAlerts, hardwareHealthHistoryCsv, HARDWARE_HEALTH_HISTORY_LIMIT, readHardwareHealthHistory, type HardwareHealthHistorySample } from "../src/hardware-health-history";
import type { NativeStorageBatterySnapshot } from "../src/native-monitor";
const sample: HardwareHealthHistorySample = { capturedAt: 1000, batteryPresent: true, chargePercent: 80, healthPercent: 92, cycleCount: 120, smartDevices: [{ device: "/dev/sda", status: "PASSED" }] };
const snapshot: NativeStorageBatterySnapshot = { battery: { present: true, status: "Charging", charge_percent: 70, health_percent: 90, cycle_count: 121, source: "test", detail: "test" }, smart_devices: [{ device: "/dev/sda", status: "PASSED", detail: "ok" }], smartctl_available: true, smart_detail: "ok" };
describe("hardware health history", () => {
  it("loads valid samples and rejects invalid data", () => {
    expect(readHardwareHealthHistory(JSON.stringify([sample, { capturedAt: -1, batteryPresent: true }]))).toEqual([sample]);
    expect(readHardwareHealthHistory("not-json")).toEqual([]);
  });
  it("keeps only the newest bounded samples", () => {
    const many = Array.from({ length: HARDWARE_HEALTH_HISTORY_LIMIT + 5 }, (_, index) => ({ ...sample, capturedAt: index + 1 }));
    const result = readHardwareHealthHistory(JSON.stringify(many));
    expect(result).toHaveLength(HARDWARE_HEALTH_HISTORY_LIMIT);
    expect(result[0].capturedAt).toBe(6);
  });
  it("appends snapshots and replaces duplicate timestamps", () => {
    const result = appendHardwareHealthSample([sample], snapshot, 1000);
    expect(result).toHaveLength(1);
    expect(result[0].healthPercent).toBe(90);
    expect(result[0].cycleCount).toBe(121);
  });
  it("flags failed SMART status and significant battery health drops", () => {
    const current = { ...sample, healthPercent: 85, smartDevices: [{ device: "/dev/sda", status: "FAILED" as const }] };
    const alerts = hardwareHealthAlerts(sample, current);
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toContain("SMART reports FAILED");
    expect(alerts[1]).toContain("decreased by 7.0");
  });
  it("exports escaped CSV rows for each SMART device", () => {
    const csv = hardwareHealthHistoryCsv([{ ...sample, smartDevices: [{ device: "/dev/\\"disk", status: "PASSED" }, { device: "/dev/sdb", status: "UNKNOWN" }] }]);
    expect(csv).toContain('"/dev/""disk"');
    expect(csv.split("\n")).toHaveLength(4);
  });
});
