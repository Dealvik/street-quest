// Same thresholds as packages/geo. The edge runtime cannot import the workspace package.
import { cellToBoundary, cellToLatLng, latLngToCell } from "npm:h3-js@4.5.0";

export const H3_RESOLUTION = 12;
const MAX_ACCURACY_METERS = 20;
const MIN_SAMPLE_DISTANCE_METERS = 12;
const STATIONARY_SAMPLE_SECONDS = 60;
const MAX_IMPLIED_SPEED_MPS = 70;
const TELEPORT_WINDOW_SECONDS = 30;
const MAX_DWELL_GAP_SECONDS = 10 * 60;
const SOJOURN_SECONDS = 120;
const FUTURE_SKEW_MS = 5 * 60 * 1000;

export type TrackPoint = {
  clientId: string;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracyMeters: number | null;
  speedMps: number | null;
  recordedAt: string;
};

export type StoredCell = {
  h3Index: string;
  resolution: number;
  durationSeconds: number;
  visitCount: number;
  pointCount: number;
  firstSeen: string;
  lastSeen: string;
  kind: "passage" | "sojourn";
  lng: number;
  lat: number;
  polygon: [number, number][];
};

type Draft = {
  h3Index: string;
  durationSeconds: number;
  visitCount: number;
  pointCount: number;
  firstSeenMs: number;
  lastSeenMs: number;
};

export function cellFor(latitude: number, longitude: number): string {
  return latLngToCell(latitude, longitude, H3_RESOLUTION);
}

export function plausible(point: TrackPoint): boolean {
  const recorded = Date.parse(point.recordedAt);
  return Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180 &&
    Number.isFinite(recorded) &&
    recorded <= Date.now() + FUTURE_SKEW_MS;
}

function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const φ1 = toRad(a.latitude);
  const φ2 = toRad(b.latitude);
  const dφ = toRad(b.latitude - a.latitude);
  const dλ = toRad(b.longitude - a.longitude);
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function rejectionReason(point: TrackPoint, previous: TrackPoint | undefined): string | null {
  if (!plausible(point)) return "invalid";
  if (point.accuracyMeters != null && point.accuracyMeters > MAX_ACCURACY_METERS) return "accuracy";
  if (!previous) return null;
  const dt = (Date.parse(point.recordedAt) - Date.parse(previous.recordedAt)) / 1000;
  if (dt <= 0) return "duplicate-time";
  const distance = haversineMeters(previous, point);
  if (distance / dt > MAX_IMPLIED_SPEED_MPS && dt <= TELEPORT_WINDOW_SECONDS) return "teleport";
  if (distance < MIN_SAMPLE_DISTANCE_METERS && dt < STATIONARY_SAMPLE_SECONDS) return "stationary";
  return null;
}

export function filterTrack(points: readonly TrackPoint[]): TrackPoint[] {
  const sorted = [...points].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  const kept: TrackPoint[] = [];
  for (const point of sorted) {
    if (!rejectionReason(point, kept[kept.length - 1])) kept.push(point);
  }
  return kept;
}

function cellRing(h3Index: string): [number, number][] {
  const boundary = cellToBoundary(h3Index, true) as [number, number][];
  const ring = boundary.map((pair) => [pair[0], pair[1]] as [number, number]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && (!last || first[0] !== last[0] || first[1] !== last[1])) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

export function coverageFromPoints(points: readonly TrackPoint[]): {
  cells: StoredCell[];
  distanceMeters: number;
  durationSeconds: number;
  sojournCount: number;
} {
  const sorted = [...points].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  const drafts = new Map<string, Draft>();
  let distanceMeters = 0;
  let previous: TrackPoint | undefined;

  for (const point of sorted) {
    const recordedMs = Date.parse(point.recordedAt);
    const h3Index = latLngToCell(point.latitude, point.longitude, H3_RESOLUTION);
    const draft = drafts.get(h3Index) ?? {
      h3Index,
      durationSeconds: 0,
      visitCount: 0,
      pointCount: 0,
      firstSeenMs: recordedMs,
      lastSeenMs: recordedMs,
    };
    draft.pointCount += 1;
    draft.firstSeenMs = Math.min(draft.firstSeenMs, recordedMs);
    draft.lastSeenMs = Math.max(draft.lastSeenMs, recordedMs);
    if (previous) {
      distanceMeters += haversineMeters(previous, point);
      const dt = (recordedMs - Date.parse(previous.recordedAt)) / 1000;
      const previousCell = latLngToCell(previous.latitude, previous.longitude, H3_RESOLUTION);
      const sameCell = previousCell === h3Index;
      if (sameCell && dt > 0 && dt <= MAX_DWELL_GAP_SECONDS) draft.durationSeconds += dt;
      if (!sameCell || dt > MAX_DWELL_GAP_SECONDS) draft.visitCount += 1;
    } else {
      draft.visitCount = 1;
    }
    drafts.set(h3Index, draft);
    previous = point;
  }

  const cells = [...drafts.values()].map((draft) => {
    const [latitude, longitude] = cellToLatLng(draft.h3Index);
    return {
      h3Index: draft.h3Index,
      resolution: H3_RESOLUTION,
      durationSeconds: draft.durationSeconds,
      visitCount: draft.visitCount,
      pointCount: draft.pointCount,
      firstSeen: new Date(draft.firstSeenMs).toISOString(),
      lastSeen: new Date(draft.lastSeenMs).toISOString(),
      kind: draft.durationSeconds >= SOJOURN_SECONDS ? "sojourn" as const : "passage" as const,
      lng: longitude,
      lat: latitude,
      polygon: cellRing(draft.h3Index),
    };
  });

  return {
    cells,
    distanceMeters,
    durationSeconds: cells.reduce((sum, cell) => sum + cell.durationSeconds, 0),
    sojournCount: cells.filter((cell) => cell.kind === "sojourn").length,
  };
}
