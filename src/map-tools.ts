export interface MapFeature {
  type: "Feature";
  properties: { name: string; source: string };
  geometry:
    | { type: "Point"; coordinates: [number, number] }
    | { type: "LineString"; coordinates: [number, number][] }
    | { type: "Polygon"; coordinates: [number, number][][] };
}
export interface MapFeatureCollection { type: "FeatureCollection"; features: MapFeature[]; }
function validCoordinate(lon: number, lat: number): boolean {
  return Number.isFinite(lon) && Number.isFinite(lat) && lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
}
function parseCoordinatePairs(value: string): [number, number][] {
  return value.trim().split(/\s+/).map((pair) => {
    const values = pair.split(",").map(Number);
    if (values.length < 2 || !validCoordinate(values[0], values[1])) throw new Error("The file contains invalid longitude/latitude coordinates.");
    return [values[0], values[1]];
  });
}
function xmlDocument(content: string): Document {
  if (content.length > 25 * 1024 * 1024) throw new Error("GPX/KML files larger than 25 MB are not supported.");
  const document = new DOMParser().parseFromString(content, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("The GPX/KML file contains invalid XML.");
  return document;
}
export function parseGpx(content: string): MapFeatureCollection {
  const doc = xmlDocument(content);
  if (doc.documentElement.localName.toLowerCase() !== "gpx") throw new Error("This is not a GPX document.");
  const features: MapFeature[] = [];
  const addPoint = (element: Element, name: string) => {
    const lon = Number(element.getAttribute("lon")), lat = Number(element.getAttribute("lat"));
    if (!validCoordinate(lon, lat)) throw new Error("A GPX point has invalid coordinates.");
    features.push({ type: "Feature", properties: { name, source: "GPX" }, geometry: { type: "Point", coordinates: [lon, lat] } });
  };
  for (const point of Array.from(doc.getElementsByTagNameNS("*", "wpt"))) addPoint(point, point.getElementsByTagNameNS("*", "name")[0]?.textContent?.trim() || "Waypoint");
  for (const route of Array.from(doc.getElementsByTagNameNS("*", "rte"))) {
    const points = Array.from(route.getElementsByTagNameNS("*", "rtept")).map((point) => [Number(point.getAttribute("lon")), Number(point.getAttribute("lat"))] as [number, number]);
    if (points.some(([lon, lat]) => !validCoordinate(lon, lat))) throw new Error("A GPX route has invalid coordinates.");
    if (points.length >= 2) features.push({ type: "Feature", properties: { name: route.getElementsByTagNameNS("*", "name")[0]?.textContent?.trim() || "Route", source: "GPX" }, geometry: { type: "LineString", coordinates: points } });
  }
  for (const track of Array.from(doc.getElementsByTagNameNS("*", "trk"))) {
    const segments = Array.from(track.getElementsByTagNameNS("*", "trkseg"));
    segments.forEach((segment, index) => {
      const points = Array.from(segment.getElementsByTagNameNS("*", "trkpt")).map((point) => [Number(point.getAttribute("lon")), Number(point.getAttribute("lat"))] as [number, number]);
      if (points.some(([lon, lat]) => !validCoordinate(lon, lat))) throw new Error("A GPX track has invalid coordinates.");
      if (points.length >= 2) features.push({ type: "Feature", properties: { name: (track.getElementsByTagNameNS("*", "name")[0]?.textContent?.trim() || "Track") + (segments.length > 1 ? " · " + (index + 1) : ""), source: "GPX" }, geometry: { type: "LineString", coordinates: points } });
    });
  }
  if (!features.length) throw new Error("No supported waypoints, routes or tracks were found in this GPX file.");
  return { type: "FeatureCollection", features };
}
export function parseKml(content: string): MapFeatureCollection {
  const doc = xmlDocument(content);
  if (doc.documentElement.localName.toLowerCase() !== "kml") throw new Error("This is not a KML document.");
  const features: MapFeature[] = [];
  for (const placemark of Array.from(doc.getElementsByTagNameNS("*", "Placemark"))) {
    const name = placemark.getElementsByTagNameNS("*", "name")[0]?.textContent?.trim() || "KML feature";
    for (const point of Array.from(placemark.getElementsByTagNameNS("*", "Point"))) {
      const coords = point.getElementsByTagNameNS("*", "coordinates")[0]?.textContent || "";
      const pairs = parseCoordinatePairs(coords);
      if (pairs.length) features.push({ type: "Feature", properties: { name, source: "KML" }, geometry: { type: "Point", coordinates: pairs[0] } });
    }
    for (const line of Array.from(placemark.getElementsByTagNameNS("*", "LineString"))) {
      const coords = parseCoordinatePairs(line.getElementsByTagNameNS("*", "coordinates")[0]?.textContent || "");
      if (coords.length >= 2) features.push({ type: "Feature", properties: { name, source: "KML" }, geometry: { type: "LineString", coordinates: coords } });
    }
    for (const polygon of Array.from(placemark.getElementsByTagNameNS("*", "Polygon"))) {
      const ring = polygon.getElementsByTagNameNS("*", "LinearRing")[0]?.getElementsByTagNameNS("*", "coordinates")[0]?.textContent || "";
      const coords = parseCoordinatePairs(ring);
      if (coords.length >= 4) features.push({ type: "Feature", properties: { name, source: "KML" }, geometry: { type: "Polygon", coordinates: [coords] } });
    }
  }
  if (!features.length) throw new Error("No supported Point, LineString or Polygon placemarks were found in this KML file.");
  return { type: "FeatureCollection", features };
}
const EARTH_RADIUS = 6371008.8;
function radians(degrees: number): number { return degrees * Math.PI / 180; }
export function distanceMeters(a: [number, number], b: [number, number]): number {
  const [lon1, lat1] = a, [lon2, lat2] = b;
  if (!validCoordinate(lon1, lat1) || !validCoordinate(lon2, lat2)) throw new Error("Coordinates are outside valid geographic bounds.");
  const dLat = radians(lat2 - lat1), dLon = radians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function pathLengthMeters(points: [number, number][]): number {
  return points.slice(1).reduce((sum, point, index) => sum + distanceMeters(points[index], point), 0);
}
export function polygonAreaSquareMeters(points: [number, number][]): number {
  if (points.length < 3) return 0;
  const ring = [...points];
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
  const meanLat = radians(ring.reduce((sum, point) => sum + point[1], 0) / (ring.length - 1));
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) area += radians(ring[i + 1][0] - ring[i][0]) * (2 + Math.sin(radians(ring[i][1])) + Math.sin(radians(ring[i + 1][1])));
  return Math.abs(area * EARTH_RADIUS * EARTH_RADIUS * Math.cos(meanLat) / 2);
}
export function formatMapDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "—";
  return meters >= 1000 ? (meters / 1000).toFixed(2) + " km" : Math.round(meters) + " m";
}
export function formatMapArea(squareMeters: number): string {
  if (!Number.isFinite(squareMeters) || squareMeters < 0) return "—";
  return squareMeters >= 1000000 ? (squareMeters / 1000000).toFixed(3) + " km²" : Math.round(squareMeters) + " m²";
}
