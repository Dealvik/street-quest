import { createClient } from "npm:@supabase/supabase-js@2";
import { H3_RESOLUTION, cellFor, coverageFromPoints, filterTrack, plausible, type TrackPoint } from "../_shared/track.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Incoming = {
  clientId?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  altitude?: unknown;
  accuracyMeters?: unknown;
  speedMps?: unknown;
  recordedAt?: unknown;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") {
    return json({ error: "Use POST." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization) {
    return json({ error: "Missing Supabase auth." }, 401);
  }

  const supabase = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "Not signed in." }, 401);
  const userId = userData.user.id;

  let body: { points?: Incoming[] };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Expected a JSON body." }, 400);
  }
  const incoming = (body.points ?? []).flatMap(parsePoint);
  if (incoming.length === 0) {
    return json({ accepted: 0, rejected: body.points?.length ?? 0, duplicates: 0, cellCount: 0, durationSeconds: 0 });
  }

  const { data: anchorRows, error: anchorError } = await admin
    .from("location_points")
    .select("client_id, latitude, longitude, altitude, accuracy_m, speed_mps, recorded_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: false })
    .limit(1);
  if (anchorError) return json({ error: anchorError.message }, 500);

  const anchor = anchorRows?.[0] ? rowToPoint(anchorRows[0]) : undefined;
  const candidates = incoming.filter(plausible);
  const filtered = filterTrack(anchor ? [anchor, ...candidates] : candidates);
  const fresh = filtered.filter((point) => point.clientId !== anchor?.clientId);
  const unique: TrackPoint[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  for (const point of fresh) {
    if (seen.has(point.clientId)) {
      repeated += 1;
      continue;
    }
    seen.add(point.clientId);
    unique.push(point);
  }

  let inserted = 0;
  for (let offset = 0; offset < unique.length; offset += 200) {
    const chunk = unique.slice(offset, offset + 200).map((point) => ({
      user_id: userId,
      client_id: point.clientId,
      recorded_at: point.recordedAt,
      latitude: point.latitude,
      longitude: point.longitude,
      altitude: point.altitude,
      accuracy_m: point.accuracyMeters,
      speed_mps: point.speedMps,
      h3_index: cellFor(point.latitude, point.longitude),
      resolution: H3_RESOLUTION,
    }));
    const { data, error } = await admin
      .from("location_points")
      .upsert(chunk, { onConflict: "user_id,client_id", ignoreDuplicates: true })
      .select("client_id");
    if (error) return json({ error: error.message }, 500);
    inserted += data?.length ?? 0;
  }

  const stored = await loadPoints(admin, userId);
  if (stored instanceof Response) return stored;
  const model = coverageFromPoints(stored);
  const { error: coverageError } = await supabase.rpc("replace_coverage", {
    cells: model.cells,
    distance_meters: model.distanceMeters,
    duration_seconds: model.durationSeconds,
    sojourn_count: model.sojournCount,
  });
  if (coverageError) return json({ error: coverageError.message }, 500);

  const anchorResent = anchor != null && incoming.some((point) => point.clientId === anchor.clientId);
  return json({
    accepted: inserted,
    rejected: incoming.length - fresh.length - (anchorResent ? 1 : 0),
    duplicates: repeated + (unique.length - inserted) + (anchorResent ? 1 : 0),
    cellCount: model.cells.length,
    durationSeconds: model.durationSeconds,
  });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parsePoint(raw: Incoming): TrackPoint[] {
  if (typeof raw.clientId !== "string" || typeof raw.recordedAt !== "string") return [];
  if (typeof raw.latitude !== "number" || typeof raw.longitude !== "number") return [];
  return [{
    clientId: raw.clientId,
    latitude: raw.latitude,
    longitude: raw.longitude,
    altitude: numberOrNull(raw.altitude),
    accuracyMeters: numberOrNull(raw.accuracyMeters),
    speedMps: numberOrNull(raw.speedMps),
    recordedAt: raw.recordedAt,
  }];
}

type PointRow = {
  client_id: string;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy_m: number | null;
  speed_mps: number | null;
  recorded_at: string;
};

function rowToPoint(row: PointRow): TrackPoint {
  return {
    clientId: row.client_id,
    latitude: row.latitude,
    longitude: row.longitude,
    altitude: row.altitude,
    accuracyMeters: row.accuracy_m,
    speedMps: row.speed_mps,
    recordedAt: new Date(row.recorded_at).toISOString(),
  };
}

async function loadPoints(
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<TrackPoint[] | Response> {
  const pageSize = 1000;
  const points: TrackPoint[] = [];
  for (let from = 0; from < 50_000; from += pageSize) {
    const { data, error } = await supabase
      .from("location_points")
      .select("client_id, latitude, longitude, altitude, accuracy_m, speed_mps, recorded_at")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return json({ error: error.message }, 500);
    const rows = (data ?? []) as PointRow[];
    points.push(...rows.map(rowToPoint));
    if (rows.length < pageSize) break;
  }
  return points;
}
