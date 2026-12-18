import type { NativeStorageBatterySnapshot } from "./native-monitor";

export interface HardwareHealthHistorySample {
  capturedAt: number;
  batteryPresent: boolean;
  chargePercent: number | null;
  healthPercent: number | null;
  cycleCount: number | null;
  smartDevices: Array<{ device: string; status: "PASSED" | "FAILED" | "UNKNOWN" | "UNAVAILABLE"; temperatureCelsius?: number | null; powerOnHours?: number | null; percentageUsed?: number | null; availableSparePercent?: number | null; reallocatedSectors?: number | null; ssdLifeRemainingPercent?: number | null; dataUnitsWritten?: number | null }>;
}
export const HARDWARE_HEALTH_HISTORY_LIMIT = 120;
const validPercent = (value: unknown, max = 150): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
function cleanSample(value: unknown): HardwareHealthHistorySample | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.capturedAt !== "number" || !Number.isFinite(item.capturedAt) || item.capturedAt <= 0 || item.capturedAt > 8640000000000000 || typeof item.batteryPresent !== "boolean") return null;
  const devices = Array.isArray(item.smartDevices) ? item.smartDevices.slice(0, 16).flatMap(device => {
    if (!device || typeof device !== "object") return [];
    const entry = device as Record<string, unknown>;
    if (typeof entry.device !== "string" || !entry.device.trim() || typeof entry.status !== "string" || !["PASSED", "FAILED", "UNKNOWN", "UNAVAILABLE"].includes(entry.status)) return [];
    const safeMetric = (metric: unknown, max = Number.MAX_SAFE_INTEGER): number | null => typeof metric === "number" && Number.isFinite(metric) && metric >= 0 && metric <= max ? metric : null;
    return [{ device: entry.device.slice(0, 160), status: entry.status as HardwareHealthHistorySample["smartDevices"][number]["status"], ...(Object.prototype.hasOwnProperty.call(entry, "temperatureCelsius") ? { temperatureCelsius: safeMetric(entry.temperatureCelsius, 150) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "powerOnHours") ? { powerOnHours: safeMetric(entry.powerOnHours) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "percentageUsed") ? { percentageUsed: safeMetric(entry.percentageUsed, 1000) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "availableSparePercent") ? { availableSparePercent: safeMetric(entry.availableSparePercent, 100) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "reallocatedSectors") ? { reallocatedSectors: safeMetric(entry.reallocatedSectors) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "ssdLifeRemainingPercent") ? { ssdLifeRemainingPercent: safeMetric(entry.ssdLifeRemainingPercent, 100) } : {}), ...(Object.prototype.hasOwnProperty.call(entry, "dataUnitsWritten") ? { dataUnitsWritten: safeMetric(entry.dataUnitsWritten) } : {}) }];
  }) : [];
  return {
    capturedAt: item.capturedAt,
    batteryPresent: item.batteryPresent,
    chargePercent: validPercent(item.chargePercent, 100) ? item.chargePercent : null,
    healthPercent: validPercent(item.healthPercent) ? item.healthPercent : null,
    cycleCount: typeof item.cycleCount === "number" && Number.isSafeInteger(item.cycleCount) && item.cycleCount >= 0 ? item.cycleCount : null,
    smartDevices: devices,
  };
}
export function readHardwareHealthHistory(raw: string | null): HardwareHealthHistorySample[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(cleanSample).filter((sample): sample is HardwareHealthHistorySample => sample !== null).slice(-HARDWARE_HEALTH_HISTORY_LIMIT);
  } catch { return []; }
}
export function appendHardwareHealthSample(history: HardwareHealthHistorySample[], snapshot: NativeStorageBatterySnapshot, capturedAt = Date.now()): HardwareHealthHistorySample[] {
  const sample = cleanSample({
    capturedAt,
    batteryPresent: snapshot.battery.present,
    chargePercent: snapshot.battery.charge_percent,
    healthPercent: snapshot.battery.health_percent,
    cycleCount: snapshot.battery.cycle_count,
    smartDevices: snapshot.smart_devices.map(device => ({ device: device.device, status: device.status, temperatureCelsius: device.temperature_celsius, powerOnHours: device.power_on_hours, percentageUsed: device.percentage_used, availableSparePercent: device.available_spare_percent, reallocatedSectors: device.reallocated_sectors, ssdLifeRemainingPercent: device.ssd_life_remaining_percent, dataUnitsWritten: device.data_units_written })),
  });
  if (!sample) return history.slice(-HARDWARE_HEALTH_HISTORY_LIMIT);
  const withoutDuplicate = history.filter(item => item.capturedAt !== capturedAt);
  return [...withoutDuplicate, sample].sort((a, b) => a.capturedAt - b.capturedAt).slice(-HARDWARE_HEALTH_HISTORY_LIMIT);
}
export function hardwareHealthAlerts(previous: HardwareHealthHistorySample | null, current: HardwareHealthHistorySample): string[] {
  const alerts: string[] = [];
  for (const device of current.smartDevices) {
    if (device.status === "FAILED") alerts.push("SMART reports FAILED for " + device.device + ". Back up important data and investigate the drive.");
  }
  if (previous?.batteryPresent && current.batteryPresent && previous.healthPercent !== null && current.healthPercent !== null && previous.healthPercent - current.healthPercent >= 5) {
    alerts.push("Reported battery health decreased by " + (previous.healthPercent - current.healthPercent).toFixed(1) + " percentage points since the previous check.");
  }
  return alerts;
}
function csv(value: string): string { return '"' + value.replace(/"/g, '""') + '"'; }
export function hardwareHealthHistoryCsv(history: HardwareHealthHistorySample[]): string {
  const rows = ["captured_at,battery_present,charge_percent,battery_health_percent,cycle_count,smart_device,smart_status"];
  for (const sample of history) {
    const base = [csv(new Date(sample.capturedAt).toISOString()), String(sample.batteryPresent), sample.chargePercent ?? "", sample.healthPercent ?? "", sample.cycleCount ?? ""];
    if (!sample.smartDevices.length) rows.push([...base, "", "", "", "", "", "", "", "", ""].join(","));
    else for (const device of sample.smartDevices) rows.push([...base, csv(device.device), device.status, device.temperatureCelsius ?? "", device.powerOnHours ?? "", device.percentageUsed ?? "", device.availableSparePercent ?? "", device.reallocatedSectors ?? "", device.ssdLifeRemainingPercent ?? "", device.dataUnitsWritten ?? ""].join(","));
  }
  return rows.join("\n") + "\n";
}
