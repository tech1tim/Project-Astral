import { describe, expect, it } from "vitest";
import { filterAndSortProcesses, normaliseProcessSortMode } from "../src/process-explorer";
import type { NativeProcess } from "../src/native-monitor";

const processes: NativeProcess[] = [
  { pid: 20, name: "Browser", cpu_percent: 40, memory_bytes: 1000, status: "Run" },
  { pid: 10, name: "Editor", cpu_percent: 10, memory_bytes: 3000, status: "Sleep" },
  { pid: 30, name: "browser-helper", cpu_percent: 10, memory_bytes: 2000, status: "Run" }
];

describe("process explorer", () => {
  it("filters by process name without case sensitivity", () => {
    expect(filterAndSortProcesses(processes, "BROWSER", "cpu").map(item => item.pid)).toEqual([20, 30]);
  });

  it("filters by PID and process status", () => {
    expect(filterAndSortProcesses(processes, "10", "cpu").map(item => item.pid)).toEqual([10]);
    expect(filterAndSortProcesses(processes, "sleep", "cpu").map(item => item.pid)).toEqual([10]);
  });

  it("sorts by CPU, memory and name with stable tie-breakers", () => {
    expect(filterAndSortProcesses(processes, "", "cpu").map(item => item.pid)).toEqual([20, 30, 10]);
    expect(filterAndSortProcesses(processes, "", "memory").map(item => item.pid)).toEqual([10, 30, 20]);
    expect(filterAndSortProcesses(processes, "", "name").map(item => item.name)).toEqual(["Browser", "browser-helper", "Editor"]);
  });

  it("normalises unsupported sort values to CPU", () => {
    expect(normaliseProcessSortMode("memory")).toBe("memory");
    expect(normaliseProcessSortMode("name")).toBe("name");
    expect(normaliseProcessSortMode("pid")).toBe("cpu");
  });
});
