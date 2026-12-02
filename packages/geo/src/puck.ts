import type { JsonFeatureCollection } from "./geojson";

const EARTH_RADIUS_METERS = 6_371_008.8;

export type PuckInput = {
  longitude: number;
  latitude: number;
  /** Degrees clockwise from north. Omit when the device does not report one. */
  heading?: number | null;
};

/** Point plus an optional view cone for the "you are here" puck. */
export function puckToFeatures(input: PuckInput | null): { point: JsonFeatureCollection; cone: JsonFeatureCollection } {
  const empty: JsonFeatureCollection = { type: "FeatureCollection", features: [] };
  if (!input) return { point: empty, cone: empty };
  const point: JsonFeatureCollection = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: [input.longitude, input.latitude] },
      },
    ],
  };
  const heading = input.heading;
  if (typeof heading !== "number" || !Number.isFinite(heading) || heading < 0) return { point, cone: empty };
  return { point, cone: { type: "FeatureCollection", features: [coneFeature(input, heading)] } };
}

/** A soft wedge fanned out in front of the walker. */
function coneFeature(input: PuckInput, heading: number): JsonFeatureCollection["features"][number] {
  const spreadDegrees = 56;
  const lengthMeters = 38;
  const ring: [number, number][] = [[input.longitude, input.latitude]];
  const steps = 8;
  for (let step = 0; step <= steps; step += 1) {
    const bearing = heading - spreadDegrees / 2 + (spreadDegrees * step) / steps;
    ring.push(destination(input.longitude, input.latitude, bearing, lengthMeters));
  }
  ring.push([input.longitude, input.latitude]);
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

function destination(longitude: number, latitude: number, bearingDegrees: number, meters: number): [number, number] {
  const angular = meters / EARTH_RADIUS_METERS;
  const bearing = (bearingDegrees * Math.PI) / 180;
  const lat1 = (latitude * Math.PI) / 180;
  const lon1 = (longitude * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
  const lon2 =
    lon1 +
    Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}
