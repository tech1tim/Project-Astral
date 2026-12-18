export type DiagnosticLevel = "normal" | "warning" | "critical" | "unknown";
export interface HardwareDiagnostic { id: string; label: string; level: DiagnosticLevel; value: string; detail: string; }
export interface HardwareDiagnosticInput { cpuPercent: number; usedMemoryBytes: number; totalMemoryBytes: number; usedSwapBytes: number; totalSwapBytes: number; temperatures: Array<{ label: string; celsius: number | null }>; disks: Array<{ name: string; mount_point: string; total_bytes: number; available_bytes: number }>; }
const validPercent = (value: number): boolean => Number.isFinite(value) && value >= 0 && value <= 100;
const validBytes = (value: number): boolean => Number.isFinite(value) && value >= 0;
const percent = (used: number, total: number): number | null => validBytes(used) && validBytes(total) && total > 0 ? Math.min(100, used / total * 100) : null;
function levelForPercent(value: number | null, warning: number, critical: number): DiagnosticLevel {
  if (value === null || !Number.isFinite(value)) return "unknown";
  return value >= critical ? "critical" : value >= warning ? "warning" : "normal";
}
export function analyseHardwareDiagnostics(input: HardwareDiagnosticInput): HardwareDiagnostic[] {
  const cpu = validPercent(input.cpuPercent) ? input.cpuPercent : null;
  const memory = percent(input.usedMemoryBytes, input.totalMemoryBytes);
  const swap = percent(input.usedSwapBytes, input.totalSwapBytes);
  const results: HardwareDiagnostic[] = [
    { id: "cpu", label: "CPU load", level: levelForPercent(cpu, 85, 95), value: cpu === null ? "Unavailable" : cpu.toFixed(1) + "%", detail: "Snapshot utilisation; a short spike is not necessarily a fault." },
    { id: "memory", label: "Physical memory", level: levelForPercent(memory, 85, 95), value: memory === null ? "Unavailable" : memory.toFixed(1) + "% used", detail: "Based on operating-system used and total memory counters." },
    { id: "swap", label: "Swap usage", level: levelForPercent(swap, 80, 95), value: swap === null ? "Unavailable" : swap.toFixed(1) + "% used", detail: "High swap use can indicate memory pressure; some systems do not expose swap." },
  ];
  const readableTemperatures = input.temperatures.filter(item => item.celsius !== null && Number.isFinite(item.celsius) && item.celsius >= -40 && item.celsius <= 150);
  const hottest = readableTemperatures.reduce<number | null>((max, item) => max === null || (item.celsius as number) > max ? item.celsius : max, null);
  results.push({ id: "temperature", label: "Temperature sensors", level: hottest === null ? "unknown" : hottest >= 90 ? "critical" : hottest >= 80 ? "warning" : "normal", value: hottest === null ? "No readings" : hottest.toFixed(1) + " °C max", detail: readableTemperatures.length ? readableTemperatures.length + " readable sensor(s); thresholds are general indicators, not model-specific limits." : "No valid sensor readings were exposed by the operating system." });
  const diskUsages = input.disks.map(disk => percent(disk.total_bytes - disk.available_bytes, disk.total_bytes)).filter((value): value is number => value !== null);
  const worstDisk = diskUsages.length ? Math.max(...diskUsages) : null;
  results.push({ id: "storage", label: "Disk capacity", level: levelForPercent(worstDisk, 85, 95), value: worstDisk === null ? "Unavailable" : worstDisk.toFixed(1) + "% used", detail: diskUsages.length ? diskUsages.length + " volume(s) with valid capacity data; the fullest volume determines status." : "No valid disk capacity readings were reported." });
  return results;
}
export function diagnosticLevelLabel(level: DiagnosticLevel): string {
  return level === "normal" ? "Normal" : level === "warning" ? "Attention" : level === "critical" ? "Critical" : "Unknown";
}
