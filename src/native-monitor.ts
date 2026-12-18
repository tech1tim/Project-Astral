import { invoke, isTauri } from "@tauri-apps/api/core";

export interface NativeProcess {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_bytes: number;
  status: string;
}
export interface NativeDisk {
  name: string;
  mount_point: string;
  file_system: string;
  total_bytes: number;
  available_bytes: number;
}
export interface NativeTemperature {
  label: string;
  celsius: number | null;
}
export interface NativeSystemSnapshot {
  platform: string;
  os_name: string | null;
  os_version: string | null;
  kernel_version: string | null;
  host_name: string | null;
  uptime_seconds: number;
  cpu_usage_percent: number;
  logical_processors: number;
  total_memory_bytes: number;
  used_memory_bytes: number;
  total_swap_bytes: number;
  used_swap_bytes: number;
  processes: NativeProcess[];
  disks: NativeDisk[];
  temperatures: NativeTemperature[];
  captured_at_unix_ms: number;
}
export const isNativeDesktop = (): boolean => isTauri();
export async function getNativeSystemSnapshot(): Promise<NativeSystemSnapshot> {
  if (!isTauri()) throw new Error("Native system monitoring is available in the installed desktop app.");
  return invoke<NativeSystemSnapshot>("get_native_system_snapshot");
}
export async function terminateNativeProcess(pid: number): Promise<boolean> {
  if (!isTauri()) throw new Error("Process controls require the installed desktop app.");
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("Invalid process ID.");
  return invoke<boolean>("terminate_native_process", { pid });
}

export interface NativeBatteryHealth {
  present: boolean;
  status: string | null;
  charge_percent: number | null;
  health_percent: number | null;
  cycle_count: number | null;
  source: string;
  detail: string;
}
export interface NativeSmartDeviceHealth {
  device: string;
  status: string;
  detail: string;
  temperature_celsius: number | null;
  power_on_hours: number | null;
  percentage_used: number | null;
  available_spare_percent: number | null;
  reallocated_sectors: number | null;
  ssd_life_remaining_percent: number | null;
  data_units_written: number | null;
}
export interface NativeStorageBatterySnapshot {
  battery: NativeBatteryHealth;
  smart_devices: NativeSmartDeviceHealth[];
  smartctl_available: boolean;
  smart_detail: string;
}
export async function getStorageBatterySnapshot(): Promise<NativeStorageBatterySnapshot> {
  if (!isTauri()) throw new Error("Storage and battery diagnostics require the installed desktop app.");
  return invoke<NativeStorageBatterySnapshot>("get_storage_battery_snapshot");
}
