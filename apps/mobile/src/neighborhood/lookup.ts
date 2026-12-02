import {
  isNeighborhoodBoundary,
  neighborhoodCenter,
  type Neighborhood,
  type NeighborhoodBoundary,
} from "@street-quest/geo";
import { loadNeighborhoodCache, saveNeighborhoodCache, stripSavedAt } from "./cache";

/**
 * Lightweight Nominatim lookup with an in-memory + device cache.
 * One request per neighborhood move, throttled by the store that calls this.
 * Cache is local to this device (not shared via Supabase).
 */

const USER_AGENT = "StreetQuest/0.1 (neighborhood discovery; local development)";
const NOMINATIM = "https://nominatim.openstreetmap.org";

type CacheEntry = Neighborhood & { savedAt: number };
type CacheFile = Record<string, CacheEntry>;

const memory = new Map<string, Neighborhood>();
let hydratePromise: Promise<void> | null = null;
let fileSnapshot: CacheFile = {};

export async function hydrateNeighborhoodCache(): Promise<void> {
  if (!hydratePromise) {
    hydratePromise = (async () => {
      fileSnapshot = await loadNeighborhoodCache();
      for (const entry of Object.values(fileSnapshot)) {
        if (entry?.id && entry.boundary) memory.set(entry.id, stripSavedAt(entry));
      }
    })().catch(() => undefined);
  }
  await hydratePromise;
}

/** Neighborhoods previously resolved on this device, newest first. */
export async function listCachedNeighborhoods(): Promise<Neighborhood[]> {
  await hydrateNeighborhoodCache();
  return Object.values(fileSnapshot)
    .filter((entry): entry is CacheEntry => Boolean(entry?.id && entry.boundary))
    .sort((a, b) => b.savedAt - a.savedAt)
    .map(stripSavedAt);
}

export async function lookupNeighborhood(longitude: number, latitude: number): Promise<Neighborhood | null> {
  await hydrateNeighborhoodCache();
  const reverse = await reverseGeocode(latitude, longitude);
  if (!reverse) return null;

  const name = neighborhoodName(reverse);
  if (!name) return null;

  const id = placeId(reverse);
  const cached = readCache(id);
  if (cached) {
    memory.set(id, cached);
    return cached;
  }

  const boundary = await resolveBoundary(reverse, name);
  if (!boundary) return null;

  const neighborhood: Neighborhood = {
    id,
    name,
    area: areaLabel(reverse),
    boundary,
    center: neighborhoodCenter(boundary),
  };
  await writeCache(neighborhood);
  memory.set(id, neighborhood);
  return neighborhood;
}

type NominatimPlace = {
  place_id?: number | string;
  osm_type?: string;
  osm_id?: number | string;
  display_name?: string;
  name?: string;
  geojson?: unknown;
  address?: Record<string, string>;
  class?: string;
  type?: string;
};

async function reverseGeocode(latitude: number, longitude: number): Promise<NominatimPlace | null> {
  const url =
    `${NOMINATIM}/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}` +
    `&lon=${encodeURIComponent(longitude)}&zoom=16&addressdetails=1&polygon_geojson=1`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!response.ok) return null;
  return (await response.json()) as NominatimPlace;
}

async function resolveBoundary(place: NominatimPlace, name: string): Promise<NeighborhoodBoundary | null> {
  if (isNeighborhoodBoundary(place.geojson)) return place.geojson;

  const osm = osmRef(place);
  if (osm) {
    const looked = await lookupByOsm(osm);
    if (looked) return looked;
  }

  const city = place.address?.city || place.address?.town || place.address?.municipality || "";
  const query = city ? `${name}, ${city}` : name;
  const searchUrl =
    `${NOMINATIM}/search?format=jsonv2&limit=1&polygon_geojson=1` +
    `&q=${encodeURIComponent(query)}`;
  const response = await fetch(searchUrl, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!response.ok) return null;
  const results = (await response.json()) as NominatimPlace[];
  const first = results[0];
  return first && isNeighborhoodBoundary(first.geojson) ? first.geojson : null;
}

async function lookupByOsm(osm: string): Promise<NeighborhoodBoundary | null> {
  const url = `${NOMINATIM}/lookup?format=jsonv2&polygon_geojson=1&osm_ids=${encodeURIComponent(osm)}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!response.ok) return null;
  const results = (await response.json()) as NominatimPlace[];
  const first = results[0];
  return first && isNeighborhoodBoundary(first.geojson) ? first.geojson : null;
}

function neighborhoodName(place: NominatimPlace): string | null {
  const address = place.address ?? {};
  const candidates = [
    address.neighbourhood,
    address.neighborhood,
    address.quarter,
    address.suburb,
    address.city_district,
    address.borough,
    address.village,
    address.hamlet,
    place.name,
  ];
  for (const candidate of candidates) {
    if (candidate && candidate.trim()) return candidate.trim();
  }
  if (place.display_name) return place.display_name.split(",")[0]?.trim() || null;
  return null;
}

function areaLabel(place: NominatimPlace): string | undefined {
  const address = place.address ?? {};
  return address.city || address.town || address.county || address.state || undefined;
}

function placeId(place: NominatimPlace): string {
  if (place.osm_type && place.osm_id != null) return `${place.osm_type[0]?.toUpperCase()}${place.osm_id}`;
  if (place.place_id != null) return `P${place.place_id}`;
  return `N${place.name ?? "unknown"}`;
}

function osmRef(place: NominatimPlace): string | null {
  if (!place.osm_type || place.osm_id == null) return null;
  const prefix = place.osm_type[0]?.toUpperCase();
  if (!prefix || !"RNW".includes(prefix)) return null;
  return `${prefix}${place.osm_id}`;
}

function readCache(id: string): Neighborhood | null {
  const hit = memory.get(id);
  if (hit) return hit;
  const entry = fileSnapshot[id];
  if (!entry) return null;
  const neighborhood = stripSavedAt(entry);
  memory.set(id, neighborhood);
  return neighborhood;
}

async function writeCache(neighborhood: Neighborhood): Promise<void> {
  memory.set(neighborhood.id, neighborhood);
  fileSnapshot = {
    ...fileSnapshot,
    [neighborhood.id]: { ...neighborhood, savedAt: Date.now() },
  };
  await saveNeighborhoodCache(fileSnapshot);
}
