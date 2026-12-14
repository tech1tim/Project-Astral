import { describe, expect, it } from "vitest";
import {
  bearingDegrees,
  bearingLabel,
  nearestPlace,
  rankPlacesByDistance,
  reverseSearch,
  type BearingLabel
} from "../src/reverse-geocoder";
import type { GeoPlace } from "../src/local-geocoder";

function makePlace(name: string, lat: number, lon: number): GeoPlace {
  return { id: name.toLowerCase(), name, latitude: lat, longitude: lon, category: "", details: "" };
}

describe("bearingDegrees", () => {
  it("returns 0° for a due-north movement", () => {
    expect(bearingDegrees([0, 0], [0.001, 0])).toBeCloseTo(0, 5);
  });

  it("returns 90° for a due-east movement", () => {
    expect(bearingDegrees([0, 0], [0, 0.001])).toBeCloseTo(90, 5);
  });

  it("returns 180° for a due-south movement", () => {
    expect(bearingDegrees([0, 0], [-0.001, 0])).toBeCloseTo(180, 5);
  });

  it("returns 270° for a due-west movement", () => {
    expect(bearingDegrees([0, 0], [0, -0.001])).toBeCloseTo(270, 5);
  });

  it("returns 45° for a north-east movement", () => {
    expect(bearingDegrees([0, 0], [0.001, 0.001])).toBeCloseTo(45, 1);
  });

  it("returns a value in [0, 360) for any input", () => {
    const b = bearingDegrees([45, -73], [35, 139]);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(360);
  });
});

describe("bearingLabel", () => {
  const cases: Array<[number, BearingLabel]> = [
    [0, "N"],
    [45, "NE"],
    [90, "E"],
    [135, "SE"],
    [180, "S"],
    [225, "SW"],
    [270, "W"],
    [315, "NW"],
    [360, "N"],
    [-90, "W"],
    [-180, "S"],
    [720, "N"]
  ];
  for (const [input, expected] of cases) {
    it(`maps ${input}° to ${expected}`, () => {
      expect(bearingLabel(input)).toBe(expected);
    });
  }

  it("maps boundary 22.5° to NE (lower octant)", () => {
    expect(bearingLabel(22.5)).toBe("NE");
    expect(bearingLabel(22.4999)).toBe("N");
  });

  it("maps boundary 337.5° to N (wrap)", () => {
    expect(bearingLabel(337.5)).toBe("N");
    expect(bearingLabel(337.4999)).toBe("NW");
  });

  it("maps all eight 45°-step boundaries correctly", () => {
    expect(bearingLabel(67.5)).toBe("E");
    expect(bearingLabel(112.5)).toBe("SE");
    expect(bearingLabel(157.5)).toBe("S");
    expect(bearingLabel(202.5)).toBe("SW");
    expect(bearingLabel(247.5)).toBe("W");
    expect(bearingLabel(292.5)).toBe("NW");
  });
});

describe("rankPlacesByDistance", () => {
  it("returns an empty array for an empty place list", () => {
    expect(rankPlacesByDistance([0, 0], [])).toEqual([]);
  });

  it("returns the single nearby place with correct distance and bearing", () => {
    const place = makePlace("East Village", 0, 0.001);
    const results = rankPlacesByDistance([0, 0], [place]);
    expect(results).toHaveLength(1);
    expect(results[0].place.name).toBe("East Village");
    expect(results[0].distanceMeters).toBeGreaterThan(110);
    expect(results[0].distanceMeters).toBeLessThan(112);
    expect(results[0].bearingDegrees).toBeCloseTo(90, 5);
    expect(results[0].bearingLabel).toBe("E");
  });

  it("computes correct distance at non-equatorial latitude (lat=60°)", () => {
    // At lat=60°, 0.001° of longitude eastward is cos(60°) × 111.2 km ≈ 55.6 m,
    // NOT the full 111.2 m you'd get at the equator. This test catches the
    // [lat,lon] vs [lon,lat] coordinate-order bug: with the wrong order,
    // distanceMeters would treat the 0.001° as a latitude change and return
    // ~111 m regardless of latitude.
    const place = makePlace("East60", 60, 0.001);
    const results = rankPlacesByDistance([60, 0], [place]);
    expect(results).toHaveLength(1);
    expect(results[0].distanceMeters).toBeGreaterThan(54);
    expect(results[0].distanceMeters).toBeLessThan(58);
    // Note: at non-equatorial latitudes, the initial bearing of a great-circle
    // eastward path is NOT exactly 90° — it curves toward the pole. At lat=60°
    // the bearing is ~89.9996°. Use tolerance of 3 decimal places (0.0005°)
    // to account for this great-circle curvature. The bearingLabel is still "E".
    expect(results[0].bearingDegrees).toBeCloseTo(90, 3);
    expect(results[0].bearingLabel).toBe("E");
  });

  it("computes correct northward distance at non-equatorial latitude (lat=60°)", () => {
    // Moving 0.001° north is ~111.2 m regardless of latitude. This test
    // ensures the [lon,lat] swap doesn't break north-south distances.
    const place = makePlace("North60", 60.001, 0);
    const results = rankPlacesByDistance([60, 0], [place]);
    expect(results).toHaveLength(1);
    expect(results[0].distanceMeters).toBeGreaterThan(110);
    expect(results[0].distanceMeters).toBeLessThan(112);
    expect(results[0].bearingDegrees).toBeCloseTo(0, 5);
    expect(results[0].bearingLabel).toBe("N");
  });

  it("sorts multiple places by ascending distance", () => {
    const near = makePlace("Near", 0, 0.001); // ~111 m east
    const far = makePlace("Far", 0, 0.01);    // ~1110 m east
    const results = rankPlacesByDistance([0, 0], [far, near]);
    expect(results[0].place.name).toBe("Near");
    expect(results[1].place.name).toBe("Far");
    expect(results[0].distanceMeters).toBeLessThan(results[1].distanceMeters);
  });

  it("breaks distance ties by place name alphabetically", () => {
    const a = makePlace("Zeta", 0, 0.001);
    const b = makePlace("Alpha", 0, 0.001);
    const results = rankPlacesByDistance([0, 0], [a, b]);
    expect(results[0].place.name).toBe("Alpha");
    expect(results[1].place.name).toBe("Zeta");
  });

  it("clamps limit to [1, 25]", () => {
    const places = Array.from({ length: 30 }, (_, i) => makePlace(`P${i}`, 0, 0.001 + i * 0.001));
    expect(rankPlacesByDistance([0, 0], places, { limit: 0 })).toHaveLength(1);
    expect(rankPlacesByDistance([0, 0], places, { limit: 100 })).toHaveLength(25);
    expect(rankPlacesByDistance([0, 0], places, { limit: 5 })).toHaveLength(5);
  });

  it("respects the default limit of 5", () => {
    const places = Array.from({ length: 10 }, (_, i) => makePlace(`P${i}`, 0, 0.001 + i * 0.001));
    expect(rankPlacesByDistance([0, 0], places)).toHaveLength(5);
  });

  it("excludes places beyond maxDistanceMeters", () => {
    const near = makePlace("Near", 0, 0.001);   // ~111 m
    const far = makePlace("Far", 0, 0.01);       // ~1110 m
    const results = rankPlacesByDistance([0, 0], [near, far], { maxDistanceMeters: 200 });
    expect(results).toHaveLength(1);
    expect(results[0].place.name).toBe("Near");
  });

  it("returns an empty array when no place is within maxDistanceMeters", () => {
    const far = makePlace("Far", 0, 0.01);
    expect(rankPlacesByDistance([0, 0], [far], { maxDistanceMeters: 100 })).toEqual([]);
  });

  it("computes bearing label correctly for a place to the south-west", () => {
    const place = makePlace("SW Place", -0.001, -0.001);
    const results = rankPlacesByDistance([0, 0], [place]);
    expect(results[0].bearingLabel).toBe("SW");
    expect(results[0].bearingDegrees).toBeCloseTo(225, 1);
  });
});

describe("reverseSearch validation", () => {
  it("rejects latitude above 90", async () => {
    await expect(reverseSearch(91, 0)).rejects.toThrow(/latitude/i);
  });

  it("rejects latitude below -90", async () => {
    await expect(reverseSearch(-91, 0)).rejects.toThrow(/latitude/i);
  });

  it("rejects longitude above 180", async () => {
    await expect(reverseSearch(0, 181)).rejects.toThrow(/longitude/i);
  });

  it("rejects longitude below -180", async () => {
    await expect(reverseSearch(0, -181)).rejects.toThrow(/longitude/i);
  });

  it("rejects NaN latitude", async () => {
    await expect(reverseSearch(Number.NaN, 0)).rejects.toThrow(/latitude/i);
  });

  it("rejects NaN longitude", async () => {
    await expect(reverseSearch(0, Number.NaN)).rejects.toThrow(/longitude/i);
  });
});

describe("nearestPlace", () => {
  it("rejects invalid coordinates", async () => {
    await expect(nearestPlace(91, 0)).rejects.toThrow(/latitude/i);
  });
});
