import { describe, expect, it } from "vitest";
import { distanceMeters, formatMapArea, formatMapDistance, pathLengthMeters, polygonAreaSquareMeters } from "../src/map-tools";
describe("map measurement helpers", () => {
  it("calculates a realistic short distance", () => {
    expect(distanceMeters([0, 0], [0.001, 0])).toBeGreaterThan(110);
    expect(distanceMeters([0, 0], [0.001, 0])).toBeLessThan(112);
  });
  it("sums path segments", () => expect(pathLengthMeters([[0, 0], [0.001, 0], [0.002, 0]])).toBeCloseTo(222.39, 0));
  it("calculates a non-zero polygon area", () => expect(polygonAreaSquareMeters([[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]])).toBeGreaterThan(12000));
  it("formats distances and areas", () => {
    expect(formatMapDistance(1234)).toBe("1.23 km");
    expect(formatMapArea(1500000)).toBe("1.500 km²");
  });
  it("handles short polygon inputs", () => expect(polygonAreaSquareMeters([[0, 0], [1, 1]])).toBe(0));
});
