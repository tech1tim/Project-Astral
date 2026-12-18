import {describe,expect,it} from "vitest";
import {analysePredictiveMaintenance,predictiveMaintenanceMarkdown} from "../src/predictive-maintenance";
import type {HardwareHealthHistorySample} from "../src/hardware-health-history";
const DAY=86_400_000;
function sample(day:number,health=95,life=95,used=5,reallocated=0,temp=40,status:"PASSED"|"FAILED"|"UNKNOWN"="PASSED"):HardwareHealthHistorySample{
 return {capturedAt:day*DAY,batteryPresent:true,chargePercent:80,healthPercent:health,cycleCount:100+day,smartDevices:[{device:"/dev/nvme0",status,temperatureCelsius:temp,powerOnHours:day*24,percentageUsed:used,availableSparePercent:99,reallocatedSectors:reallocated,ssdLifeRemainingPercent:life,dataUnitsWritten:day*100}]};
}
describe("advanced predictive maintenance",()=>{
 it("requires at least three observations spanning seven days for trend estimates",()=>{
  const short=analysePredictiveMaintenance([sample(1,95),sample(3,94),sample(5,93)],10*DAY);
  expect(short.trends).toHaveLength(0);
  const report=analysePredictiveMaintenance([sample(1,95),sample(5,92),sample(10,89)],11*DAY);
  expect(report.trends.some(t=>t.metric==="Battery health")).toBe(true);
 });
 it("detects falling battery health and estimates a threshold only as a rough trend",()=>{
  const report=analysePredictiveMaintenance([sample(1,95),sample(10,92),sample(20,88)],21*DAY);
  const trend=report.trends.find(t=>t.metric==="Battery health");
  expect(trend?.change).toBeLessThan(0);
  expect(trend?.estimatedDaysToThreshold).not.toBeNull();
  expect(report.findings.some(f=>f.id==="battery-trend")).toBe(true);
 });
 it("flags failed SMART and low SSD remaining life",()=>{
  const report=analysePredictiveMaintenance([sample(1),sample(2),sample(3,95,9,95,0,40,"FAILED")],4*DAY);
  expect(report.findings.some(f=>f.severity==="critical"&&f.id.startsWith("smart-failed"))).toBe(true);
  expect(report.findings.some(f=>f.id.startsWith("ssd-life-critical"))).toBe(true);
 });
 it("detects growing reallocated sectors and elevated drive temperature",()=>{
  const report=analysePredictiveMaintenance([sample(1,95,90,10,0,40),sample(10,95,90,10,2,72),sample(20,95,90,10,5,87)],21*DAY);
  expect(report.findings.some(f=>f.id.startsWith("reallocated-trend"))).toBe(true);
  expect(report.findings.some(f=>f.id.startsWith("drive-temp-critical"))).toBe(true);
 });
 it("does not treat unknown SMART data or future samples as healthy evidence",()=>{
  const report=analysePredictiveMaintenance([sample(1,95,90,10,0,40,"UNKNOWN"),sample(2,95,90,10,0,40,"UNKNOWN"),sample(3,95,90,10,0,40,"UNKNOWN"),sample(30,50,1,99,100,120)],4*DAY);
  expect(report.sampleCount).toBe(3);
  expect(report.findings.some(f=>f.severity==="unknown")).toBe(true);
  expect(report.findings.some(f=>f.id.startsWith("smart-failed"))).toBe(false);
 });
 it("handles absent metrics and legacy samples without inventing readings",()=>{
  const legacy:HardwareHealthHistorySample={capturedAt:DAY,batteryPresent:false,chargePercent:null,healthPercent:null,cycleCount:null,smartDevices:[{device:"/dev/sda",status:"UNAVAILABLE"}]};
  const report=analysePredictiveMaintenance([legacy],2*DAY);
  expect(report.findings.some(f=>f.severity==="unknown")).toBe(true);
  expect(report.trends).toHaveLength(0);
 });
 it("exports method limitations and measured trends",()=>{
  const report=analysePredictiveMaintenance([sample(1,95),sample(10,92),sample(20,88)],21*DAY);
  const markdown=predictiveMaintenanceMarkdown(report);
  expect(markdown).toContain("not calibrated probabilities");
  expect(markdown).toContain("Measured trends");
 });
 it("rejects invalid analysis time",()=>expect(()=>analysePredictiveMaintenance([],Number.NaN)).toThrow("Invalid maintenance analysis timestamp"));
});
