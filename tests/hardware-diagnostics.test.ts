import { describe, expect, it } from "vitest";
import { analyseHardwareDiagnostics, diagnosticLevelLabel } from "../src/hardware-diagnostics";
const healthy = { cpuPercent: 22, usedMemoryBytes: 4, totalMemoryBytes: 16, usedSwapBytes: 1, totalSwapBytes: 8, temperatures: [{ label: "CPU", celsius: 55 }], disks: [{ name: "System", mount_point: "/", total_bytes: 1000, available_bytes: 600 }] };
describe("hardware diagnostics", () => {
  it("reports normal readings", () => {
    expect(analyseHardwareDiagnostics(healthy).map(item => item.level)).toEqual(["normal", "normal", "normal", "normal", "normal"]);
  });
  it("flags high CPU, memory, swap, temperature and disk use", () => {
    const results = analyseHardwareDiagnostics({ ...healthy, cpuPercent: 97, usedMemoryBytes: 15.5, usedSwapBytes: 7.7, temperatures: [{ label: "CPU", celsius: 94 }], disks: [{ name: "System", mount_point: "/", total_bytes: 1000, available_bytes: 20 }] });
    expect(results.map(item => item.level)).toEqual(["critical", "critical", "critical", "critical", "critical"]);
  });
  it("marks missing or invalid telemetry unknown instead of inventing values", () => {
    const results = analyseHardwareDiagnostics({ ...healthy, cpuPercent: Number.NaN, usedMemoryBytes: 10, totalMemoryBytes: 0, usedSwapBytes: 0, totalSwapBytes: 0, temperatures: [{ label: "CPU", celsius: null }, { label: "Bad", celsius: 999 }], disks: [] });
    expect(results.map(item => item.level)).toEqual(["unknown", "unknown", "unknown", "unknown", "unknown"]);
    expect(results[0].value).toBe("Unavailable");
    expect(results[3].value).toBe("No readings");
  });
  it("uses the fullest valid disk volume", () => {
    const results = analyseHardwareDiagnostics({ ...healthy, disks: [{ name: "A", mount_point: "/a", total_bytes: 100, available_bytes: 70 }, { name: "B", mount_point: "/b", total_bytes: 100, available_bytes: 5 }] });
    expect(results[4].value).toBe("95.0% used");
    expect(results[4].level).toBe("critical");
  });
  it("labels diagnostic levels for the UI", () => {
    expect(diagnosticLevelLabel("warning")).toBe("Attention");
    expect(diagnosticLevelLabel("unknown")).toBe("Unknown");
  });
});
