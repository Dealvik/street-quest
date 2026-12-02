import centerOfMass from "@turf/center-of-mass";
import { feature as turfFeature } from "@turf/helpers";
import { polygonToCells } from "h3-js";
import { H3_RESOLUTION } from "./constants";
import type { JsonFeature, JsonFeatureCollection } from "./geojson";
import type { CoverageCell } from "./types";

export type NeighborhoodBoundary =
  | { type: "Polygon"; coordinates: [number, number][][] }
  | { type: "MultiPolygon"; coordinates: [number, number][][][] };

export type Neighborhood = {
  /** Stable cache key (Nominatim place id or osm type+id). */
  id: string;
  name: string;
  /** City / borough label for the stats sheet, when known. */
  area?: string;
  boundary: NeighborhoodBoundary;
  /** Visual center for the % pill, [longitude, latitude]. */
  center: [number, number];
};

export type NeighborhoodExploration = {
  neighborhoodId: string;
  name: string;
  area?: string;
  totalCells: number;
  litCells: number;
  /** Hang (sojourn) tiles inside the boundary. */
  hangs: number;
  /** Stride (passage) tiles inside the boundary. */
  strides: number;
  /** One decimal place, e.g. "7.9". */
  percentage: string;
  durationSeconds: number;
  sojourns: CoverageCell[];
  lit: CoverageCell[];
};

const EMPTY_COLLECTION: JsonFeatureCollection = { type: "FeatureCollection", features: [] };

/** In-memory cell sets keyed by neighborhood id. Avoids re-tesselating on every sync. */
const cellCache = new Map<string, ReadonlySet<string>>();

export function clearNeighborhoodCellCache(): void {
  cellCache.clear();
}

/**
 * Every H3 cell (app resolution) that covers the neighborhood polygon.
 * MultiPolygons are unioned. Results are cached by neighborhood id.
 */
export function cellsForNeighborhood(neighborhood: Neighborhood, resolution = H3_RESOLUTION): ReadonlySet<string> {
  const cached = cellCache.get(neighborhood.id);
  if (cached) return cached;

  const indexes = new Set<string>();
  for (const polygon of polygonsOf(neighborhood.boundary)) {
    try {
      for (const index of polygonToCells(polygon, resolution, true)) indexes.add(index);
    } catch {
      // Degenerate or self-intersecting rings from Nominatim are skipped.
    }
  }
  cellCache.set(neighborhood.id, indexes);
  return indexes;
}

/** Intersect lit coverage with the neighborhood cell set. Cheap once the set is cached. */
export function exploreNeighborhood(
  neighborhood: Neighborhood,
  litCells: readonly CoverageCell[],
  resolution = H3_RESOLUTION,
): NeighborhoodExploration {
  const total = cellsForNeighborhood(neighborhood, resolution);
  const lit = litCells.filter((cell) => total.has(cell.h3Index));
  const sojourns = lit
    .filter((cell) => cell.kind === "sojourn")
    .sort((a, b) => b.durationSeconds - a.durationSeconds || a.h3Index.localeCompare(b.h3Index));
  const hangs = sojourns.length;
  const strides = lit.length - hangs;
  const durationSeconds = lit.reduce((sum, cell) => sum + cell.durationSeconds, 0);
  const ratio = total.size === 0 ? 0 : (lit.length / total.size) * 100;
  return {
    neighborhoodId: neighborhood.id,
    name: neighborhood.name,
    area: neighborhood.area,
    totalCells: total.size,
    litCells: lit.length,
    hangs,
    strides,
    percentage: ratio.toFixed(1),
    durationSeconds,
    sojourns,
    lit,
  };
}

/**
 * Per-neighborhood exploration for every known boundary, sorted by % cleared
 * then tiles cleared. Neighborhoods with zero lit tiles are kept so the Log
 * still lists places the walker has entered.
 */
export function summarizeNeighborhoods(
  neighborhoods: readonly Neighborhood[],
  litCells: readonly CoverageCell[],
  resolution = H3_RESOLUTION,
): NeighborhoodExploration[] {
  return neighborhoods
    .map((neighborhood) => exploreNeighborhood(neighborhood, litCells, resolution))
    .sort((a, b) => {
      const pct = Number(b.percentage) - Number(a.percentage);
      if (pct !== 0) return pct;
      if (b.litCells !== a.litCells) return b.litCells - a.litCells;
      return a.name.localeCompare(b.name);
    });
}

export function neighborhoodBoundaryCollection(neighborhood: Neighborhood | null): JsonFeatureCollection {
  if (!neighborhood) return EMPTY_COLLECTION;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { id: neighborhood.id, name: neighborhood.name },
        geometry: neighborhood.boundary,
      },
    ],
  };
}

export function neighborhoodCenterCollection(neighborhood: Neighborhood | null): JsonFeatureCollection {
  if (!neighborhood) return EMPTY_COLLECTION;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { id: neighborhood.id, name: neighborhood.name },
        geometry: { type: "Point", coordinates: neighborhood.center },
      },
    ],
  };
}

/** Best-effort visual center; falls back to the first ring vertex if Turf fails. */
export function neighborhoodCenter(boundary: NeighborhoodBoundary): [number, number] {
  try {
    const feature = turfFeature(boundary as never);
    const center = centerOfMass(feature);
    const [longitude, latitude] = center.geometry.coordinates;
    if (Number.isFinite(longitude) && Number.isFinite(latitude)) return [longitude, latitude];
  } catch {
    // Fall through.
  }
  const first = firstCoordinate(boundary);
  return first ?? [0, 0];
}

function polygonsOf(boundary: NeighborhoodBoundary): [number, number][][][] {
  if (boundary.type === "Polygon") return [boundary.coordinates];
  return boundary.coordinates;
}

function firstCoordinate(boundary: NeighborhoodBoundary): [number, number] | null {
  const polygons = polygonsOf(boundary);
  const ring = polygons[0]?.[0];
  const point = ring?.[0];
  if (!point || point.length < 2) return null;
  return [point[0]!, point[1]!];
}

export function isNeighborhoodBoundary(value: unknown): value is NeighborhoodBoundary {
  if (!value || typeof value !== "object") return false;
  const geometry = value as { type?: string; coordinates?: unknown };
  return (
    (geometry.type === "Polygon" || geometry.type === "MultiPolygon") && Array.isArray(geometry.coordinates)
  );
}

/** Build a Feature for layers that expect a single geometry. */
export function neighborhoodFeature(neighborhood: Neighborhood): JsonFeature {
  return {
    type: "Feature",
    properties: { id: neighborhood.id, name: neighborhood.name },
    geometry: neighborhood.boundary,
  };
}
