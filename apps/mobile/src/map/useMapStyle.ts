import { LIGHT_MAP_STYLE, lightMapStyle, type StyleDocument } from "@street-quest/geo";
import { useEffect, useState } from "react";

export type MapStyle = string | StyleDocument;

let cached: StyleDocument | null = null;

/**
 * OpenFreeMap positron, repainted with the light palette. If the style cannot be fetched, the
 * plain positron URL is used so the map still draws.
 */
export async function loadMapStyle(): Promise<MapStyle> {
  if (cached) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(LIGHT_MAP_STYLE, { signal: controller.signal });
    if (!response.ok) throw new Error(`Style request failed: ${response.status}`);
    cached = lightMapStyle((await response.json()) as StyleDocument);
    return cached;
  } catch {
    return LIGHT_MAP_STYLE;
  } finally {
    clearTimeout(timer);
  }
}

export function useMapStyle(): MapStyle | null {
  const [style, setStyle] = useState<MapStyle | null>(cached);
  useEffect(() => {
    if (style) return;
    let active = true;
    void loadMapStyle().then((next) => {
      if (active) setStyle(next);
    });
    return () => {
      active = false;
    };
  }, [style]);
  return style;
}
