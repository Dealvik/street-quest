import { H3_RESOLUTION, decorateCell, type BBox, type CoverageCell, type TrackPoint } from "@street-quest/geo";
import { getSupabase } from "./supabase";

export type SyncResult = {
  accepted: number;
  rejected: number;
  duplicates: number;
  cellCount: number;
  durationSeconds: number;
};

export async function syncLocations(points: TrackPoint[]): Promise<SyncResult> {
  const { data, error } = await getSupabase().functions.invoke<SyncResult>("sync-locations", {
    body: { points },
  });
  if (error) throw new Error(error.message || "Sync failed.");
  if (!data) throw new Error("Sync returned an empty response.");
  if ("error" in data && typeof data.error === "string") throw new Error(data.error);
  return data;
}

export async function fetchTrail(bbox: BBox): Promise<TrackPoint[]> {
  const { data, error } = await getSupabase().rpc("trail_in_bbox", {
    west: bbox.west,
    south: bbox.south,
    east: bbox.east,
    north: bbox.north,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
    client_id: string;
    latitude: number;
    longitude: number;
    recorded_at: string;
  }>;
  return rows.map((row) => ({
    clientId: row.client_id,
    latitude: row.latitude,
    longitude: row.longitude,
    altitude: null,
    accuracyMeters: null,
    speedMps: null,
    recordedAt: new Date(row.recorded_at).toISOString(),
  }));
}

export async function fetchCoverage(bbox: BBox): Promise<CoverageCell[]> {
  const { data, error } = await getSupabase().rpc("coverage_in_bbox", {
    west: bbox.west,
    south: bbox.south,
    east: bbox.east,
    north: bbox.north,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
    h3_index: string;
    resolution: number;
    duration_seconds: number;
    visit_count: number;
    point_count: number;
    first_seen: string;
    last_seen: string;
    lng: number;
    lat: number;
    geom: string;
  }>;
  // Cells stored at an older resolution are replaced on the next upload; drawing them now
  // would overlap the current grid.
  return rows.filter((row) => row.resolution === H3_RESOLUTION).map((row) => {
    const geometry = JSON.parse(row.geom) as { coordinates: [number, number][][] };
    return decorateCell({
      h3Index: row.h3_index,
      resolution: row.resolution,
      durationSeconds: row.duration_seconds,
      visitCount: row.visit_count,
      pointCount: row.point_count,
      firstSeen: new Date(row.first_seen).toISOString(),
      lastSeen: new Date(row.last_seen).toISOString(),
      centroid: [row.lng, row.lat],
      polygon: geometry.coordinates[0] ?? [],
    });
  });
}

export async function fetchCloudDistance(): Promise<number> {
  const { data, error } = await getSupabase()
    .from("user_stats")
    .select("distance_meters")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.distance_meters ?? 0;
}
