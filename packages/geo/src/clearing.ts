import buffer from "@turf/buffer";
import { feature as turfFeature, featureCollection as turfFeatureCollection } from "@turf/helpers";
import simplify from "@turf/simplify";
import union from "@turf/union";
import { cellsToMultiPolygon, gridPathCells } from "h3-js";
import { cellFor } from "./h3";
import type { JsonFeature, JsonFeatureCollection } from "./geojson";
import type { TrailSegment } from "./trail";
import type { CoverageCell } from "./types";

/**
 * Render-only geometry for the "cloud fog" look.
 *
 * Walked H3 cells (plus the cells a path crosses between two fixes) are merged, buffered, and
 * cut out of the fog polygon. GPS trail lines are returned separately for thick round-capped
 * strokes. Nothing here changes what is stored or counted.
 */

type Ring = [number, number][];
type Polygon = Ring[];

export type Clearing = {
  /** World-sized fog polygon with every cleared area punched out as interior holes. */
  fog: JsonFeatureCollection;
  /** Merged + buffered visited ground (subtle wash under roads). */
  cleared: JsonFeatureCollection;
  /** Soft sojourn fills (no hex borders). */
  sojourn: JsonFeatureCollection;
  /** Sojourn centroids for radial glow circles. */
  sojournPoints: JsonFeatureCollection;
  /** Outline of cleared holes, for the soft feathered fog edge. */
  clearedEdge: JsonFeatureCollection;
  /** GPS path segments as LineStrings for thick corridor strokes. */
  trail: JsonFeatureCollection;
};

/** ~10 m puff makes hex clusters look like soft cloud corridors. */
const BUFFER_METERS = 10;
/** Drop detail that would look like sharp hex corners after buffering. */
const SIMPLIFY_TOLERANCE = 0.00002;

const WORLD: Ring = [
  [-180, -85],
  [-180, 85],
  [180, 85],
  [180, -85],
  [-180, -85],
];

const EMPTY: JsonFeatureCollection = { type: "FeatureCollection", features: [] };

export const EMPTY_CLEARING: Clearing = {
  fog: { type: "FeatureCollection", features: [fogFeature([])] },
  cleared: EMPTY,
  sojourn: EMPTY,
  sojournPoints: EMPTY,
  clearedEdge: EMPTY,
  trail: EMPTY,
};

export function buildClearing(cells: readonly CoverageCell[], segments: readonly TrailSegment[]): Clearing {
  if (cells.length === 0 && segments.length === 0) return EMPTY_CLEARING;

  const cleared = new Set<string>();
  const sojournCells: CoverageCell[] = [];
  for (const cell of cells) {
    cleared.add(cell.h3Index);
    if (cell.kind === "sojourn") sojournCells.push(cell);
  }
  for (const index of pathCells(segments)) cleared.add(index);

  const clearedPolygons = cloudOutline([...cleared]);
  const sojournPolygons = cloudOutline(sojournCells.map((cell) => cell.h3Index));

  return {
    fog: { type: "FeatureCollection", features: [fogFeature(clearedPolygons)] },
    cleared: polygonsToCollection(clearedPolygons),
    sojourn: polygonsToCollection(sojournPolygons),
    sojournPoints: sojournPointCollection(sojournCells),
    clearedEdge: edgesToCollection(clearedPolygons),
    trail: trailCollection(segments),
  };
}

/** Cells under each walked segment, so a fast stretch is one unbroken corridor. */
function pathCells(segments: readonly TrailSegment[]): string[] {
  const found: string[] = [];
  for (const segment of segments) {
    const [start, end] = segment.coordinates;
    try {
      const from = cellFor(start[1], start[0]);
      const to = cellFor(end[1], end[0]);
      if (from === to) {
        found.push(from);
        continue;
      }
      found.push(...gridPathCells(from, to));
    } catch {
      // gridPathCells can fail near pentagons or across icosahedron edges. The fixes still count.
    }
  }
  return found;
}

/**
 * Merge adjacent hexes → buffer into a puffy cloud → simplify → light Chaikin round.
 * Internal hex borders disappear in `cellsToMultiPolygon`.
 */
function cloudOutline(indexes: string[]): Polygon[] {
  if (indexes.length === 0) return [];
  let polygons: Polygon[];
  try {
    polygons = cellsToMultiPolygon(indexes, true) as unknown as Polygon[];
  } catch {
    return [];
  }
  if (polygons.length === 0) return [];

  const closed = polygons.map((polygon) => closePolygon(polygon));
  const puffed = puff(closed);
  return puffed.map((polygon) => polygon.map((ring) => smooth(closeRing(ring), 1)));
}

function closePolygon(polygon: Polygon): Polygon {
  return polygon.map(closeRing);
}

function closeRing(ring: Ring): Ring {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) return [...ring, [first[0], first[1]]];
  return ring;
}

/** Expand by BUFFER_METERS, dissolve overlaps into one cloud, then drop sharp corners. */
function puff(polygons: Polygon[]): Polygon[] {
  if (polygons.length === 0) return [];
  const input =
    polygons.length === 1
      ? turfFeature({ type: "Polygon", coordinates: polygons[0]! })
      : turfFeature({ type: "MultiPolygon", coordinates: polygons });

  let buffered;
  try {
    buffered = buffer(input, BUFFER_METERS, { units: "meters" });
  } catch {
    return polygons;
  }
  if (!buffered?.geometry) return polygons;

  const dissolved = dissolveGeometry(buffered.geometry);
  const feature = turfFeature(
    dissolved.length === 1
      ? { type: "Polygon" as const, coordinates: dissolved[0]! }
      : { type: "MultiPolygon" as const, coordinates: dissolved },
  );

  let simplified = feature;
  try {
    simplified = simplify(feature, { tolerance: SIMPLIFY_TOLERANCE, highQuality: true, mutate: false });
  } catch {
    // Keep the buffered shape if simplify fails.
  }

  return polygonsFromGeometry(simplified.geometry) ?? polygons;
}

function dissolveGeometry(geometry: { type: string; coordinates: unknown }): Polygon[] {
  const parts = polygonsFromGeometry(geometry) ?? [];
  if (parts.length <= 1) return parts.map(closePolygon);

  let combined = turfFeature({ type: "Polygon", coordinates: parts[0]! });
  for (let index = 1; index < parts.length; index += 1) {
    const next = turfFeature({ type: "Polygon", coordinates: parts[index]! });
    try {
      const joined = union(turfFeatureCollection([combined, next]));
      if (joined?.geometry) combined = joined as typeof combined;
    } catch {
      // Keep the previous shape if a pair cannot dissolve (rare topology glitch).
    }
  }
  return polygonsFromGeometry(combined.geometry) ?? parts;
}

function polygonsFromGeometry(geometry: { type: string; coordinates: unknown } | null | undefined): Polygon[] | null {
  if (!geometry) return null;
  if (geometry.type === "Polygon") return [closePolygon(geometry.coordinates as Polygon)];
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates as Polygon[]).map((polygon) => closePolygon(polygon));
  }
  return null;
}

/** Chaikin corner cutting: one light pass after Turf so edges stay soft without exploding vertex count. */
function smooth(ring: Ring, rounds: number): Ring {
  let current = ring;
  for (let round = 0; round < rounds; round += 1) {
    if (current.length < 4) return current;
    const next: Ring = [];
    for (let index = 0; index < current.length - 1; index += 1) {
      const a = current[index] as [number, number];
      const b = current[index + 1] as [number, number];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    const first = next[0] as [number, number];
    next.push([first[0], first[1]]);
    current = next;
  }
  return current;
}

function signedArea(ring: Ring): number {
  let sum = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const a = ring[index] as [number, number];
    const b = ring[index + 1] as [number, number];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function oriented(ring: Ring, counterClockwise: boolean): Ring {
  const isCounterClockwise = signedArea(ring) > 0;
  return isCounterClockwise === counterClockwise ? ring : [...ring].reverse();
}

/**
 * Fog is the world minus every cleared outer ring. Pockets of unwalked ground enclosed by a
 * cleared loop (the inside of a block you walked around) become small fog islands again.
 */
function fogFeature(polygons: Polygon[]): JsonFeature {
  const holes: Ring[] = [];
  const islands: Polygon[] = [];
  for (const polygon of polygons) {
    const [outer, ...pockets] = polygon;
    if (outer) holes.push(oriented(outer, false));
    for (const pocket of pockets) islands.push([oriented(pocket, true)]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "MultiPolygon",
      coordinates: [[oriented(WORLD, true), ...holes], ...islands],
    },
  };
}

function polygonsToCollection(polygons: Polygon[]): JsonFeatureCollection {
  if (polygons.length === 0) return EMPTY;
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: polygons } }],
  };
}

function edgesToCollection(polygons: Polygon[]): JsonFeatureCollection {
  if (polygons.length === 0) return EMPTY;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "MultiLineString", coordinates: polygons.flat() },
      },
    ],
  };
}

function sojournPointCollection(cells: readonly CoverageCell[]): JsonFeatureCollection {
  if (cells.length === 0) return EMPTY;
  return {
    type: "FeatureCollection",
    features: cells.map((cell) => ({
      type: "Feature" as const,
      properties: {
        durationSeconds: cell.durationSeconds,
        intensity: cell.intensity,
      },
      geometry: { type: "Point" as const, coordinates: cell.centroid },
    })),
  };
}

function trailCollection(segments: readonly TrailSegment[]): JsonFeatureCollection {
  if (segments.length === 0) return EMPTY;
  return {
    type: "FeatureCollection",
    features: segments.map((segment) => ({
      type: "Feature" as const,
      properties: {
        id: segment.id,
        durationSeconds: segment.durationSeconds,
      },
      geometry: { type: "LineString" as const, coordinates: segment.coordinates },
    })),
  };
}
