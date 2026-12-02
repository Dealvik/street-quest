import {
  BELOW_LABELS_LAYER,
  BELOW_ROADS_LAYER,
  buildClearing,
  EMPTY_CLEARING,
  FOG_COLOR,
  FOG_OPACITY,
  neighborhoodBoundaryCollection,
  puckToFeatures,
  type BBox,
  type Clearing,
  type CoverageCell,
  type Neighborhood,
  type TrailSegment,
} from "@street-quest/geo";
import { Map as MlMap, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ExplorationPill } from "../neighborhood/ExplorationPill";
import { theme } from "../theme";
import { LocateButton } from "./LocateButton";
import {
  clearedFeatherPaint,
  clearedFillPaint,
  clearedShadowPaint,
  fogPaint,
  lineLayout,
  neighborhoodFillPaint,
  neighborhoodLinePaint,
  puckBorderPaint,
  puckDotPaint,
  puckHaloPaint,
  sojournAuraPaint,
  sojournCorePaint,
  sojournFillPaint,
  trailCorridorPaint,
  trailGlowPaint,
} from "./paint";
import { loadMapStyle } from "./useMapStyle";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl("https://cdn.jsdelivr.net/npm/maplibre-gl@6.15.0/dist/maplibre-gl-worker.mjs");

type LngLat = { longitude: number; latitude: number };

type Props = {
  segments: TrailSegment[];
  cells: CoverageCell[];
  user: LngLat | null;
  onViewport: (bbox: BBox) => void;
  /** Space under the map taken by the floating stats sheet. */
  bottomInset?: number;
  neighborhood?: Neighborhood | null;
  percentageLabel?: string | null;
  focusToken?: number;
  onPillPress?: () => void;
  onSelectCoordinate?: (longitude: number, latitude: number) => void;
};

type ClearingSource = "cleared" | "sojourn" | "sojourn-points" | "fog" | "cleared-edge" | "trail";

function applyClearing(map: MlMap, clearing: Clearing) {
  const data: Record<ClearingSource, unknown> = {
    cleared: clearing.cleared,
    sojourn: clearing.sojourn,
    "sojourn-points": clearing.sojournPoints,
    fog: clearing.fog,
    "cleared-edge": clearing.clearedEdge,
    trail: clearing.trail,
  };
  for (const [name, value] of Object.entries(data)) {
    (map.getSource(name) as GeoJSONSource | undefined)?.setData(value as never);
  }
}

export function GlowMap({
  segments,
  cells,
  user,
  onViewport,
  bottomInset = 0,
  neighborhood = null,
  percentageLabel = null,
  focusToken = 0,
  onPillPress,
  onSelectCoordinate,
}: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const userRef = useRef(user);
  const followingRef = useRef(true);
  const centered = useRef(false);
  const lastFocus = useRef(0);
  const [following, setFollowing] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pillOffset, setPillOffset] = useState<{ left: number; top: number } | null>(null);
  const clearing = useMemo(() => buildClearing(cells, segments), [cells, segments]);
  const boundary = useMemo(() => neighborhoodBoundaryCollection(neighborhood), [neighborhood]);
  const clearingRef = useRef<Clearing>(EMPTY_CLEARING);
  clearingRef.current = clearing;
  const neighborhoodRef = useRef(neighborhood);
  neighborhoodRef.current = neighborhood;

  useEffect(() => {
    if (!neighborhood || focusToken === 0 || focusToken === lastFocus.current) return;
    lastFocus.current = focusToken;
    followingRef.current = false;
    setFollowing(false);
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center: neighborhood.center, zoom: 14, duration: 600 });
    projectPill(map, neighborhood);
  }, [focusToken, neighborhood]);
  const selectRef = useRef(onSelectCoordinate);
  selectRef.current = onSelectCoordinate;
  userRef.current = user;
  const viewportRef = useRef(onViewport);
  viewportRef.current = onViewport;

  function projectPill(map: MlMap, place: Neighborhood | null) {
    if (!place) {
      setPillOffset(null);
      return;
    }
    const point = map.project(place.center);
    setPillOffset({ left: point.x, top: point.y });
  }

  function releaseFollow() {
    if (!followingRef.current) return;
    followingRef.current = false;
    setFollowing(false);
  }
  const releaseRef = useRef(releaseFollow);
  releaseRef.current = releaseFollow;

  function recenter() {
    followingRef.current = true;
    setFollowing(true);
    const map = mapRef.current;
    const current = userRef.current;
    if (!map || !current) return;
    map.jumpTo({
      center: [current.longitude, current.latitude],
      zoom: Math.max(map.getZoom(), 16),
    });
    centered.current = true;
  }

  useEffect(() => {
    const node = host.current;
    if (!node || mapRef.current) return;
    let cancelled = false;
    let pulse: ReturnType<typeof setInterval> | undefined;

    void loadMapStyle().then((style) => {
      if (cancelled || !host.current || mapRef.current) return;
      const map = new MlMap({
        container: node,
        style: style as never,
        center: [0, 20],
        zoom: 2,
        pitch: 0,
        maxPitch: 0,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: { compact: true },
      });
      map.on("error", (event) => {
        const message = event.error?.message ?? "";
        if (/worker|webgl|failed to load/i.test(message)) setFailed(true);
      });
      const onGesture = (event: { originalEvent?: unknown }) => {
        if (event.originalEvent) releaseRef.current();
      };
      map.on("dragstart", onGesture);
      map.on("zoomstart", onGesture);
      map.on("rotatestart", onGesture);
      map.on("pitchstart", onGesture);
      map.on("load", () => {
        const before = (id: string) => (map.getLayer(id) ? id : undefined);
        const belowRoads = before(BELOW_ROADS_LAYER);
        const belowLabels = before(BELOW_LABELS_LAYER);
        const current = clearingRef.current;
        const addSource = (id: string, data: unknown) =>
          map.addSource(id, { type: "geojson", data: data as never });

        addSource("trail", current.trail);
        addSource("cleared", current.cleared);
        addSource("sojourn", current.sojourn);
        addSource("sojourn-points", current.sojournPoints);
        addSource("fog", current.fog);
        addSource("cleared-edge", current.clearedEdge);
        addSource("neighborhood", neighborhoodBoundaryCollection(neighborhoodRef.current));

        map.addLayer(
          {
            id: "trail-glow",
            type: "line",
            source: "trail",
            layout: lineLayout as never,
            paint: trailGlowPaint as never,
          },
          belowRoads,
        );
        map.addLayer(
          {
            id: "trail-corridor",
            type: "line",
            source: "trail",
            layout: lineLayout as never,
            paint: trailCorridorPaint as never,
          },
          belowRoads,
        );
        map.addLayer({ id: "cleared-fill", type: "fill", source: "cleared", paint: clearedFillPaint as never }, belowRoads);
        map.addLayer({ id: "sojourn-fill", type: "fill", source: "sojourn", paint: sojournFillPaint as never }, belowRoads);
        map.addLayer({ id: "fog-fill", type: "fill", source: "fog", paint: fogPaint as never }, belowLabels);
        map.addLayer(
          {
            id: "neighborhood-fill",
            type: "fill",
            source: "neighborhood",
            paint: neighborhoodFillPaint as never,
          },
          belowLabels,
        );
        map.addLayer(
          {
            id: "neighborhood-line",
            type: "line",
            source: "neighborhood",
            layout: lineLayout as never,
            paint: neighborhoodLinePaint as never,
          },
          belowLabels,
        );
        map.addLayer(
          {
            id: "cleared-shadow",
            type: "line",
            source: "cleared-edge",
            layout: lineLayout as never,
            paint: clearedShadowPaint as never,
          },
          belowLabels,
        );
        map.addLayer(
          {
            id: "cleared-feather",
            type: "line",
            source: "cleared-edge",
            layout: lineLayout as never,
            paint: clearedFeatherPaint as never,
          },
          belowLabels,
        );
        map.addLayer(
          {
            id: "sojourn-aura",
            type: "circle",
            source: "sojourn-points",
            paint: sojournAuraPaint(true) as never,
          },
          belowLabels,
        );
        map.addLayer(
          {
            id: "sojourn-core",
            type: "circle",
            source: "sojourn-points",
            paint: sojournCorePaint(true) as never,
          },
          belowLabels,
        );

        map.addSource("user", { type: "geojson", data: userPoint(userRef.current) });
        map.addLayer({ id: "user-halo", type: "circle", source: "user", paint: puckHaloPaint as never });
        map.addLayer({ id: "user-border", type: "circle", source: "user", paint: puckBorderPaint as never });
        map.addLayer({ id: "user-dot", type: "circle", source: "user", paint: puckDotPaint as never });

        let bright = false;
        pulse = setInterval(() => {
          if (!map.getLayer("sojourn-aura")) return;
          map.setPaintProperty("sojourn-aura", "circle-opacity", sojournAuraPaint(bright)["circle-opacity"]);
          map.setPaintProperty("sojourn-core", "circle-opacity", sojournCorePaint(bright)["circle-opacity"]);
          bright = !bright;
        }, 1400);

        const start = userRef.current;
        if (start && followingRef.current) {
          map.jumpTo({ center: [start.longitude, start.latitude], zoom: 16 });
          centered.current = true;
        }
        const publish = () => {
          const bounds = map.getBounds();
          viewportRef.current({
            west: bounds.getWest(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            north: bounds.getNorth(),
          });
          projectPill(map, neighborhoodRef.current);
        };
        map.on("move", () => projectPill(map, neighborhoodRef.current));
        map.on("moveend", publish);
        map.on("click", (event) => {
          selectRef.current?.(event.lngLat.lng, event.lngLat.lat);
        });
        publish();
      });
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      if (pulse) clearInterval(pulse);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource("fog")) applyClearing(map, clearing);
  }, [clearing]);

  useEffect(() => {
    const map = mapRef.current;
    (map?.getSource("neighborhood") as GeoJSONSource | undefined)?.setData(boundary as never);
    if (map) projectPill(map, neighborhood);
  }, [boundary, neighborhood]);

  useEffect(() => {
    const map = mapRef.current;
    (map?.getSource("user") as GeoJSONSource | undefined)?.setData(userPoint(user));
    if (!map || !user || !followingRef.current) return;
    map.easeTo({
      center: [user.longitude, user.latitude],
      zoom: map.getZoom() < 14 ? 16 : map.getZoom(),
      duration: centered.current ? 450 : 0,
    });
    centered.current = true;
  }, [user]);

  if (failed) {
    return (
      <View style={styles.frame}>
        <SvgTrail segments={segments} user={user} />
        <LocateButton following={following} bottom={bottomInset + 14} onPress={recenter} />
      </View>
    );
  }

  return (
    <View style={styles.frame}>
      <div ref={host} style={{ position: "absolute", inset: 0, zIndex: 0 }} />
      {pillOffset && percentageLabel ? (
        <View pointerEvents="box-none" style={[styles.pill, { left: pillOffset.left, top: pillOffset.top }]}>
          <ExplorationPill percentage={percentageLabel} onPress={() => onPillPress?.()} />
        </View>
      ) : null}
      <LocateButton
        following={following}
        bottom={bottomInset + 14}
        onPress={recenter}
        onZoomIn={() => {
          releaseFollow();
          mapRef.current?.zoomIn({ duration: 250 });
        }}
        onZoomOut={() => {
          releaseFollow();
          mapRef.current?.zoomOut({ duration: 250 });
        }}
      />
    </View>
  );
}

function userPoint(user: LngLat | null) {
  return puckToFeatures(user ? { longitude: user.longitude, latitude: user.latitude } : null).point as never;
}

function SvgTrail({ segments, user }: { segments: TrailSegment[]; user: LngLat | null }) {
  const width = 440;
  const height = 720;
  const points = segments.flatMap((segment) => segment.coordinates);
  if (user) points.push([user.longitude, user.latitude]);
  const bounds = boundsOf(points);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "100%", background: "#F8F9FA" }}>
      <rect width={width} height={height} fill={FOG_COLOR} opacity={FOG_OPACITY} />
      {bounds
        ? segments.map((segment) => {
            const [start, end] = segment.coordinates;
            const [x1, y1] = project(start[0], start[1], bounds, width, height);
            const [x2, y2] = project(end[0], end[1], bounds, width, height);
            return (
              <line
                key={segment.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={segment.line}
                strokeWidth={segment.lineWidth}
                strokeOpacity={segment.opacity}
                strokeLinecap="round"
              />
            );
          })
        : null}
      {bounds && user ? (
        <circle
          cx={project(user.longitude, user.latitude, bounds, width, height)[0]}
          cy={project(user.longitude, user.latitude, bounds, width, height)[1]}
          r={7}
          fill="#2563EB"
          stroke="#FFFFFF"
          strokeWidth={2}
        />
      ) : null}
    </svg>
  );
}

function boundsOf(points: [number, number][]): BBox | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [longitude, latitude] of points) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  if (east - west < 0.002) {
    west -= 0.002;
    east += 0.002;
  }
  if (north - south < 0.002) {
    south -= 0.002;
    north += 0.002;
  }
  return { west, south, east, north };
}

function project(longitude: number, latitude: number, bounds: BBox, width: number, height: number): [number, number] {
  const x = ((longitude - bounds.west) / (bounds.east - bounds.west)) * width;
  const y = ((bounds.north - latitude) / (bounds.north - bounds.south)) * height;
  return [x, y];
}

const styles = StyleSheet.create({
  frame: { flex: 1, position: "relative", backgroundColor: theme.bg },
  pill: {
    position: "absolute",
    zIndex: 4,
    transform: [{ translateX: -48 }, { translateY: -52 }],
  },
});
