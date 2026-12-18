import type { NativeProcess } from "./native-monitor";

export type ProcessSortMode = "cpu" | "memory" | "name";

export function filterAndSortProcesses(
  processes: NativeProcess[],
  query: string,
  sortMode: ProcessSortMode
): NativeProcess[] {
  const needle = query.trim().toLocaleLowerCase();
  const filtered = processes.filter(process => {
    if (!needle) return true;
    return process.name.toLocaleLowerCase().includes(needle) ||
      String(process.pid).includes(needle) || process.status.toLocaleLowerCase().includes(needle);
  });
  return filtered.sort((a, b) => {
    if (sortMode === "name") {
      return a.name.toLocaleLowerCase().localeCompare(b.name.toLocaleLowerCase()) || a.name.localeCompare(b.name) || a.pid - b.pid;
    }
    if (sortMode === "memory") {
      return b.memory_bytes - a.memory_bytes || b.cpu_percent - a.cpu_percent || a.pid - b.pid;
    }
    return b.cpu_percent - a.cpu_percent || b.memory_bytes - a.memory_bytes || a.pid - b.pid;
  });
}

export function normaliseProcessSortMode(value: unknown): ProcessSortMode {
  return value === "memory" || value === "name" ? value : "cpu";
}
