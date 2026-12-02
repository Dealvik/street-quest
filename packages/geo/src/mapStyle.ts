/**
 * Layer ids in OpenFreeMap's `positron` style that our overlays slot around.
 * Cleared ground sits under the roads so streets stay crisp inside it. Fog sits over the roads
 * but under every label, so names stay readable through the cloud.
 */
export const BELOW_ROADS_LAYER = "tunnel_motorway_casing";
export const BELOW_LABELS_LAYER = "waterway_line_label";

export const MAP_COLORS = {
  land: "#F8F9FA",
  water: "#8AB4F8",
  park: "#E4F1E2",
  wood: "#D9EAD6",
  residential: "#F1F3F6",
  building: "#EDEFF3",
  buildingOutline: "#DFE3E9",
  roadMinor: "#D8DCE4",
  roadCasing: "#C5CBD6",
  labelPlace: "#111827",
  labelRoad: "#4B5563",
  labelWater: "#3B6FC9",
  halo: "#FFFFFF",
} as const;

type Paint = Record<string, unknown>;
type StyleLayer = { id: string; type: string; paint?: Paint; layout?: Record<string, unknown> };
export type StyleDocument = { layers: StyleLayer[]; [key: string]: unknown };

const FILL_COLORS: Record<string, string> = {
  background: MAP_COLORS.land,
  park: MAP_COLORS.park,
  water: MAP_COLORS.water,
  landcover_wood: MAP_COLORS.wood,
  landuse_residential: MAP_COLORS.residential,
  building: MAP_COLORS.building,
};

const LINE_COLORS: Record<string, string> = {
  waterway: MAP_COLORS.water,
  highway_path: MAP_COLORS.roadMinor,
  highway_minor: MAP_COLORS.roadMinor,
  highway_major_casing: MAP_COLORS.roadCasing,
  highway_motorway_casing: MAP_COLORS.roadCasing,
  highway_motorway_bridge_casing: MAP_COLORS.roadCasing,
  tunnel_motorway_casing: MAP_COLORS.roadCasing,
};

/** Returns a copy of an OpenFreeMap positron style with the playful light palette applied. */
export function lightMapStyle<T extends StyleDocument>(base: T): T {
  const layers = base.layers.map((layer): StyleLayer => {
    const paint: Paint = { ...(layer.paint ?? {}) };

    if (layer.type === "background") paint["background-color"] = FILL_COLORS[layer.id] ?? MAP_COLORS.land;
    if (layer.type === "fill" && FILL_COLORS[layer.id]) {
      paint["fill-color"] = FILL_COLORS[layer.id];
      if (layer.id === "building") paint["fill-outline-color"] = MAP_COLORS.buildingOutline;
    }
    if (layer.type === "line" && LINE_COLORS[layer.id]) paint["line-color"] = LINE_COLORS[layer.id];

    if (layer.type === "symbol") {
      const color = labelColor(layer.id);
      if (color) paint["text-color"] = color;
      paint["text-halo-color"] = MAP_COLORS.halo;
      paint["text-halo-width"] = layer.id.startsWith("label_") ? 2 : 1.6;
      paint["text-halo-blur"] = 0.4;
    }
    return { ...layer, paint };
  });
  return { ...base, layers };
}

function labelColor(id: string): string | null {
  if (id.startsWith("label_")) return MAP_COLORS.labelPlace;
  if (id.startsWith("water_name") || id.startsWith("waterway")) return MAP_COLORS.labelWater;
  if (id.startsWith("highway-name") || id === "airport") return MAP_COLORS.labelRoad;
  return null;
}
