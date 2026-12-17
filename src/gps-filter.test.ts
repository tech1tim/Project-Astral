import { describe, it, expect } from "vitest";
import { smoothGpsFix } from "./gps-filter";
describe("smoothGpsFix", () => {
 it("accepts a valid first fix", () => { expect(smoothGpsFix({latitude:25,longitude:55,accuracy:5,timestamp:1000,speed:0},null)?.fix.latitude).toBe(25); });
 it("rejects poor accuracy", () => { expect(smoothGpsFix({latitude:25,longitude:55,accuracy:150,timestamp:1000,speed:null},null)).toBeNull(); });
 it("rejects invalid coordinates", () => { expect(smoothGpsFix({latitude:95,longitude:55,accuracy:5,timestamp:1000,speed:null},null)).toBeNull(); });
 it("rejects non-increasing timestamps", () => { expect(smoothGpsFix({latitude:25,longitude:55,accuracy:5,timestamp:1000,speed:null},{latitude:25,longitude:55,timestamp:2000})).toBeNull(); });
 it("smooths small coordinate noise", () => { const result=smoothGpsFix({latitude:25.0001,longitude:55.0001,accuracy:30,timestamp:5000,speed:1},{latitude:25,longitude:55,timestamp:1000});expect(result).not.toBeNull();expect(result!.fix.latitude).toBeLessThan(25.0001); });
});
