import type { DiagnosticLevel, HardwareDiagnostic } from "./hardware-diagnostics";
export type SystemDiagnosticSeverity = "normal" | "warning" | "critical" | "unknown";
export interface SystemDiagnosticFinding { id: string; title: string; severity: SystemDiagnosticSeverity; value: string; explanation: string; recommendation: string; }
export interface SystemDiagnosticInput {
  hardware: HardwareDiagnostic[];
  networkOnline: boolean | null;
  battery?: { present: boolean; chargePercent: number | null; charging: boolean | null; healthPercent: number | null } | null;
  smartDevices?: Array<{ device: string; status: string }>;
  processCount?: number | null;
  capturedAt?: number;
}
export interface SystemDiagnosticReport { generatedAt: number; summary: { normal: number; warning: number; critical: number; unknown: number }; findings: SystemDiagnosticFinding[]; }
const level = (value: DiagnosticLevel): SystemDiagnosticSeverity => value;
const safePercent = (value: number | null): value is number => value !== null && Number.isFinite(value) && value >= 0 && value <= 100;
export function createSystemDiagnosticReport(input: SystemDiagnosticInput, generatedAt = input.capturedAt ?? Date.now()): SystemDiagnosticReport {
  const findings: SystemDiagnosticFinding[] = input.hardware.map(item => ({
    id: "hardware-" + item.id, title: item.label, severity: level(item.level), value: item.value, explanation: item.detail,
    recommendation: item.level === "critical" || item.level === "warning" ? ({
      cpu: "Open the process list, identify resource-heavy apps, and close only applications you recognise and no longer need.",
      memory: "Save your work, then close unused applications or browser tabs. Consider whether the device has enough RAM for your workload.",
      swap: "Check for memory pressure and close unused applications. Do not delete or resize swap files automatically.",
      temperature: "Ensure vents are unobstructed, use the device on a hard surface, and consult the manufacturer if high temperatures persist.",
      storage: "Review large personal files and uninstall software you no longer use. Back up important data before deleting anything.",
    } as Record<string, string>)[item.id] ?? "Review the operating-system or hardware vendor guidance before making changes." : "No immediate action indicated; continue monitoring."
  }));
  if (input.networkOnline === false) findings.push({ id: "network", title: "Network connectivity", severity: "warning", value: "Offline", explanation: "The operating system reports no active network connection.", recommendation: "Check Wi-Fi or Ethernet, airplane mode, router status, and network settings. No network settings were changed." });
  else if (input.networkOnline === true) findings.push({ id: "network", title: "Network connectivity", severity: "normal", value: "Online", explanation: "The operating system reports an active network connection; this does not verify internet reachability.", recommendation: "No action indicated." });
  else findings.push({ id: "network", title: "Network connectivity", severity: "unknown", value: "Unavailable", explanation: "Network state was not exposed by this runtime.", recommendation: "Check the operating-system network indicator if connectivity is important." });
  if (input.battery?.present) {
    const battery = input.battery;
    if (safePercent(battery.healthPercent)) {
      const severity: SystemDiagnosticSeverity = battery.healthPercent < 60 ? "critical" : battery.healthPercent < 80 ? "warning" : "normal";
      findings.push({ id: "battery-health", title: "Battery health", severity, value: battery.healthPercent.toFixed(1) + "%", explanation: "Reported full-charge capacity relative to design capacity; availability and accuracy depend on hardware support.", recommendation: severity === "normal" ? "No action indicated." : "Back up important work and consider a battery inspection or replacement through the device manufacturer or a qualified repair service." });
    } else findings.push({ id: "battery-health", title: "Battery health", severity: "unknown", value: "Not exposed", explanation: "The system did not report a reliable battery health percentage.", recommendation: "Use the manufacturer battery utility or service diagnostics if battery condition is a concern." });
    if (safePercent(battery.chargePercent)) {
      const low = battery.chargePercent < 15 && battery.charging !== true;
      findings.push({ id: "battery-charge", title: "Battery charge", severity: low ? "warning" : "normal", value: battery.chargePercent.toFixed(0) + "%", explanation: battery.charging === null ? "Charging state unavailable." : battery.charging ? "The battery is charging." : "The battery is not charging.", recommendation: low ? "Connect the device to its normal power adapter soon and save important work." : "No action indicated." });
    }
  } else findings.push({ id: "battery-health", title: "Battery", severity: "unknown", value: "Not detected or unavailable", explanation: "No supported battery telemetry was reported.", recommendation: "This is expected on desktops and some unsupported devices; no action is required." });
  for (const device of (input.smartDevices ?? []).slice(0, 16)) {
    const status = device.status.toUpperCase();
    const severity: SystemDiagnosticSeverity = status === "FAILED" ? "critical" : status === "PASSED" ? "normal" : "unknown";
    findings.push({ id: "smart-" + device.device.slice(0, 120), title: "Storage health · " + device.device.slice(0, 120), severity, value: status, explanation: "SMART status supplied by smartmontools; device and controller support may limit available data.", recommendation: status === "FAILED" ? "Back up important data immediately and arrange a drive health assessment. Do not run repair or self-test operations from this report." : status === "PASSED" ? "No SMART failure reported. Keep regular backups; PASSED does not guarantee that a drive will not fail." : "SMART status is unavailable or inconclusive. Check smartmontools installation and device permissions if a deeper check is needed." });
  }
  if (input.processCount !== undefined && input.processCount !== null && Number.isSafeInteger(input.processCount) && input.processCount >= 0) findings.push({ id: "processes", title: "Process inventory", severity: "normal", value: String(input.processCount) + " listed", explanation: "Count of processes included in the current native snapshot; this may be a capped list, not the complete system process count.", recommendation: "Review unfamiliar or unusually resource-intensive entries before taking action. Terminate a process only after checking it and confirming in the process explorer." });
  if (input.hardware.length === 0) findings.unshift({ id: "native-hardware", title: "Native hardware telemetry", severity: "unknown", value: "Unavailable", explanation: "Detailed CPU, memory, temperature and disk sensors require the installed desktop application and supported operating-system APIs.", recommendation: "Install or open the native desktop build and run diagnostics to inspect hardware telemetry." });
  const summary = { normal: 0, warning: 0, critical: 0, unknown: 0 };
  for (const item of findings) summary[item.severity] += 1;
  return { generatedAt: Number.isFinite(generatedAt) && generatedAt > 0 ? generatedAt : Date.now(), summary, findings };
}
export function systemDiagnosticReportMarkdown(report: SystemDiagnosticReport): string {
  const rows = report.findings.map(item => "| " + item.severity.toUpperCase() + " | " + item.title.replace(/\|/g, "\\|") + " | " + item.value.replace(/\|/g, "\\|") + " | " + item.explanation.replace(/\|/g, "\\|") + " | " + item.recommendation.replace(/\|/g, "\\|") + " |");
  return ["# Project Astral — System Diagnostics Report", "", "Generated: " + new Date(report.generatedAt).toISOString(), "", "## Summary", "", "- Critical: " + report.summary.critical, "- Warnings: " + report.summary.warning, "- Normal: " + report.summary.normal, "- Unknown / unavailable: " + report.summary.unknown, "", "## Findings", "", "| Status | Check | Value | Explanation | Suggested action |", "| --- | --- | --- | --- | ---", ...rows, "", "## Safety", "", "This report is informational. It does not change system settings, terminate processes, delete files, run disk repairs, or guarantee that hardware is healthy.", ""].join("\n");
}
export function systemDiagnosticReportJson(report: SystemDiagnosticReport): string { return JSON.stringify(report, null, 2) + "\n"; }