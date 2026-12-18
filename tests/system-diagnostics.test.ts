import { describe, expect, it } from "vitest";
import { createSystemDiagnosticReport, systemDiagnosticReportJson, systemDiagnosticReportMarkdown } from "../src/system-diagnostics";
import type { HardwareDiagnostic } from "../src/hardware-diagnostics";
const hardware: HardwareDiagnostic[] = [{ id: "cpu", label: "CPU load", level: "warning", value: "88%", detail: "High load" }];
describe("system diagnostics center", () => {
  it("combines hardware, network, battery, SMART and process findings", () => {
    const report = createSystemDiagnosticReport({ hardware, networkOnline: false, battery: { present: true, chargePercent: 10, charging: false, healthPercent: 55 }, smartDevices: [{ device: "/dev/sda", status: "FAILED" }], processCount: 40 }, 1234);
    expect(report.generatedAt).toBe(1234);
    expect(report.summary.critical).toBe(2);
    expect(report.summary.warning).toBe(3);
    expect(report.findings.find(item => item.id === "network")?.severity).toBe("warning");
    expect(report.findings.find(item => item.id === "smart-/dev/sda")?.recommendation).toContain("Back up");
  });
  it("marks missing battery and network telemetry unknown rather than guessing", () => {
    const report = createSystemDiagnosticReport({ hardware: [], networkOnline: null }, 2000);
    expect(report.findings.map(item => item.severity)).toEqual(["unknown", "unknown", "unknown"]);
  });
  it("does not warn for a healthy battery or SMART pass", () => {
    const report = createSystemDiagnosticReport({ hardware: [], networkOnline: true, battery: { present: true, chargePercent: 80, charging: true, healthPercent: 92 }, smartDevices: [{ device: "disk0", status: "PASSED" }] });
    expect(report.summary.critical).toBe(0);
    expect(report.summary.warning).toBe(0);
    expect(report.findings.find(item => item.id === "battery-health")?.severity).toBe("normal");
  });
  it("exports readable Markdown and valid JSON without performing repairs", () => {
    const report = createSystemDiagnosticReport({ hardware, networkOnline: true }, 3000);
    expect(systemDiagnosticReportMarkdown(report)).toContain("does not change system settings");
    expect(JSON.parse(systemDiagnosticReportJson(report)).summary.warning).toBe(1);
  });
});