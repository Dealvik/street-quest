import { FOG_COLOR, FOG_OPACITY } from "@street-quest/geo";

/** Royal blue, shared by the puck and the floating controls. */
export const PUCK_BLUE = "#2563EB";

const edgeWidth = (near: number, far: number) =>
  ["interpolate", ["exponential", 1.6], ["zoom"], 12, near, 16, far, 19, far * 2.2];

/** Active neighborhood highlight — translucent royal blue over the basemap. */
export const neighborhoodFillPaint = {
  "fill-color": "rgba(59, 130, 246, 0.28)",
  "fill-opacity": 1,
  "fill-antialias": true,
};

export const neighborhoodLinePaint = {
  "line-color": "#2563EB",
  "line-width": 2,
  "line-opacity": 0.95,
};

/**
 * Soft cream wash under roads inside a clearing. Kept translucent so streets and parks stay
 * readable; the real reveal is the fog cut-out, not an opaque white sheet.
 */
export const clearedFillPaint = {
  "fill-color": "#FFFFFF",
  "fill-opacity": 0.55,
  "fill-antialias": true,
};

/** Warm sojourn wash — no outline, just a brighter core inside the cleared zone. */
export const sojournFillPaint = {
  "fill-color": "#FFFBEB",
  "fill-opacity": 0.7,
  "fill-antialias": true,
};

/** Periwinkle fog. Holes are cut out of the polygon itself, so walked ground is truly uncovered. */
export const fogPaint = {
  "fill-color": FOG_COLOR,
  "fill-opacity": FOG_OPACITY,
  "fill-antialias": true,
};

/** Soft periwinkle shadow on the outer fog edge. */
export const clearedShadowPaint = {
  "line-color": "rgba(155, 165, 245, 0.55)",
  "line-opacity": 1,
  "line-width": edgeWidth(4, 10),
  "line-blur": 6,
};

/** White feather on the inner edge of each fog hole — soft, puffy cloud rim. */
export const clearedFeatherPaint = {
  "line-color": "rgba(255, 255, 255, 0.85)",
  "line-opacity": 1,
  "line-width": edgeWidth(4, 8),
  "line-blur": 6,
};

/**
 * Thick GPS corridor under the cleared wash. Round caps join sparse fixes into one continuous path.
 * Width scales with zoom so it stays a soft street-width ribbon.
 */
export const trailCorridorPaint = {
  "line-color": "#FFFFFF",
  "line-opacity": 0.9,
  "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 12, 6, 15, 14, 17, 22, 19, 34],
  "line-blur": 1.5,
};

export const trailGlowPaint = {
  "line-color": "rgba(191, 219, 254, 0.85)",
  "line-opacity": 0.7,
  "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 12, 10, 15, 22, 17, 32, 19, 48],
  "line-blur": 4,
};

export const lineLayout = {
  "line-cap": "round",
  "line-join": "round",
};

/** Soft radial sojourn glow at the cell centroid — no hex border. */
export const sojournAuraPaint = (bright: boolean) => ({
  "circle-radius": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 10, 15, 22, 17, 34, 19, 48],
  "circle-color": "#FBBF24",
  "circle-opacity": bright ? 0.45 : 0.22,
  "circle-blur": 0.85,
  "circle-pitch-alignment": "map",
  "circle-opacity-transition": { duration: 1400, delay: 0 },
});

export const sojournCorePaint = (bright: boolean) => ({
  "circle-radius": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 4, 15, 9, 17, 14, 19, 20],
  "circle-color": "#67E8F9",
  "circle-opacity": bright ? 0.55 : 0.3,
  "circle-blur": 0.6,
  "circle-pitch-alignment": "map",
  "circle-opacity-transition": { duration: 1400, delay: 0 },
});

/** Translucent view cone in front of the walker. */
export const puckConePaint = {
  "fill-color": PUCK_BLUE,
  "fill-opacity": 0.22,
};

export const puckHaloPaint = {
  "circle-radius": 17,
  "circle-color": PUCK_BLUE,
  "circle-opacity": 0.18,
  "circle-pitch-alignment": "map",
};

export const puckBorderPaint = {
  "circle-radius": 10,
  "circle-color": "#FFFFFF",
  "circle-pitch-alignment": "map",
};

export const puckDotPaint = {
  "circle-radius": 7,
  "circle-color": PUCK_BLUE,
  "circle-pitch-alignment": "map",
};

/** Accuracy circle: radius in meters, turned into pixels by zoom. */
export function puckAccuracyPaint(accuracyMeters: number, latitude: number) {
  const metersPerPixelAtZoom22 = 0.0373 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
  const radiusAtZoom22 = Math.max(10, accuracyMeters / metersPerPixelAtZoom22);
  return {
    "circle-color": PUCK_BLUE,
    "circle-opacity": 0.12,
    "circle-stroke-color": PUCK_BLUE,
    "circle-stroke-opacity": 0.3,
    "circle-stroke-width": 1,
    "circle-pitch-alignment": "map",
    "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 0, 0, 22, radiusAtZoom22],
  };
}
