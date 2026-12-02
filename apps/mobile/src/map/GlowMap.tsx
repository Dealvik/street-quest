import {
  BELOW_LABELS_LAYER,
  BELOW_ROADS_LAYER,
  buildClearing,
  neighborhoodBoundaryCollection,
  puckToFeatures,
  type BBox,
  type CoverageCell,
  type Neighborhood,
  type TrailSegment,
} from "@street-quest/geo";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  useCurrentPosition,
  type CameraRef,
  type MapRef,
} from "@maplibre/maplibre-react-native";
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
  puckAccuracyPaint,
  puckBorderPaint,
  puckConePaint,
  puckDotPaint,
  puckHaloPaint,
  sojournAuraPaint,
  sojournCorePaint,
  sojournFillPaint,
  trailCorridorPaint,
  trailGlowPaint,
} from "./paint";
import { useMapStyle } from "./useMapStyle";

type Props = {
  segments: TrailSegment[];
  cells: CoverageCell[];
  user: { longitude: number; latitude: number } | null;
  onViewport: (bbox: BBox) => void;
  /** Space under the map taken by the floating stats sheet. */
  bottomInset?: number;
  neighborhood?: Neighborhood | null;
  percentageLabel?: string | null;
  /** When this changes, frame the active neighborhood center. */
  focusToken?: number;
  onPillPress?: () => void;
  onSelectCoordinate?: (longitude: number, latitude: number) => void;
};

export function GlowMap({
  segments,
  cells,
  onViewport,
  bottomInset = 0,
  neighborhood = null,
  percentageLabel = null,
  focusToken = 0,
  onPillPress,
  onSelectCoordinate,
}: Props) {
  const [following, setFollowing] = useState(true);
  const mapStyle = useMapStyle();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const lastFocus = useRef(0);
  const clearing = useMemo(() => buildClearing(cells, segments), [cells, segments]);
  const boundary = useMemo(() => neighborhoodBoundaryCollection(neighborhood), [neighborhood]);

  useEffect(() => {
    if (!neighborhood || focusToken === 0 || focusToken === lastFocus.current) return;
    lastFocus.current = focusToken;
    setFollowing(false);
    const [longitude, latitude] = neighborhood.center;
    cameraRef.current?.easeTo({
      center: [longitude, latitude],
      zoom: 14,
      duration: 600,
    });
  }, [focusToken, neighborhood]);

  async function zoomBy(delta: number) {
    const current = await mapRef.current?.getZoom();
    if (typeof current !== "number") return;
    cameraRef.current?.zoomTo(Math.min(20, Math.max(3, current + delta)), { duration: 250 });
  }

  if (!mapStyle) return <View style={styles.frame} />;

  return (
    <View style={styles.frame}>
      <Map
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyle as never}
        onPress={(event) => {
          const [longitude, latitude] = event.nativeEvent.lngLat;
          onSelectCoordinate?.(longitude, latitude);
        }}
        onRegionWillChange={(event) => {
          if (event.nativeEvent.userInteraction) setFollowing(false);
        }}
        onRegionDidChange={(event) => {
          const [west, south, east, north] = event.nativeEvent.bounds;
          onViewport({ west, south, east, north });
        }}
      >
        <Camera ref={cameraRef} initialViewState={{ zoom: 16 }} trackUserLocation={following ? "default" : undefined} />

        {/* Trail corridors + cleared wash sit under roads so streets stay crisp. */}
        <GeoJSONSource id="trail" data={clearing.trail as never}>
          <Layer
            id="trail-glow"
            type="line"
            source="trail"
            beforeId={BELOW_ROADS_LAYER}
            layout={lineLayout as never}
            paint={trailGlowPaint as never}
          />
          <Layer
            id="trail-corridor"
            type="line"
            source="trail"
            beforeId={BELOW_ROADS_LAYER}
            layout={lineLayout as never}
            paint={trailCorridorPaint as never}
          />
        </GeoJSONSource>
        <GeoJSONSource id="cleared" data={clearing.cleared as never}>
          <Layer id="cleared-fill" type="fill" source="cleared" beforeId={BELOW_ROADS_LAYER} paint={clearedFillPaint as never} />
        </GeoJSONSource>
        <GeoJSONSource id="sojourn" data={clearing.sojourn as never}>
          <Layer id="sojourn-fill" type="fill" source="sojourn" beforeId={BELOW_ROADS_LAYER} paint={sojournFillPaint as never} />
        </GeoJSONSource>

        {/* Neighborhood highlight sits above fog so the boundary reads clearly. */}
        <GeoJSONSource id="fog" data={clearing.fog as never}>
          <Layer id="fog-fill" type="fill" source="fog" beforeId={BELOW_LABELS_LAYER} paint={fogPaint as never} />
        </GeoJSONSource>
        <GeoJSONSource id="neighborhood" data={boundary as never}>
          <Layer
            id="neighborhood-fill"
            type="fill"
            source="neighborhood"
            beforeId={BELOW_LABELS_LAYER}
            paint={neighborhoodFillPaint as never}
          />
          <Layer
            id="neighborhood-line"
            type="line"
            source="neighborhood"
            beforeId={BELOW_LABELS_LAYER}
            layout={lineLayout as never}
            paint={neighborhoodLinePaint as never}
          />
        </GeoJSONSource>
        <GeoJSONSource id="cleared-edge" data={clearing.clearedEdge as never}>
          <Layer
            id="cleared-shadow"
            type="line"
            source="cleared-edge"
            beforeId={BELOW_LABELS_LAYER}
            layout={lineLayout as never}
            paint={clearedShadowPaint as never}
          />
          <Layer
            id="cleared-feather"
            type="line"
            source="cleared-edge"
            beforeId={BELOW_LABELS_LAYER}
            layout={lineLayout as never}
            paint={clearedFeatherPaint as never}
          />
        </GeoJSONSource>
        <GeoJSONSource id="sojourn-points" data={clearing.sojournPoints as never}>
          <SojournGlow />
        </GeoJSONSource>

        <UserPuck />

        {neighborhood && percentageLabel ? (
          <Marker
            id="exploration-pill"
            lngLat={neighborhood.center}
            anchor="bottom"
            offset={[0, -6]}
            onPress={() => onPillPress?.()}
          >
            <ExplorationPill percentage={percentageLabel} onPress={() => onPillPress?.()} />
          </Marker>
        ) : null}
      </Map>
      <LocateButton
        following={following}
        bottom={bottomInset + 14}
        onPress={() => setFollowing(true)}
        onZoomIn={() => void zoomBy(1)}
        onZoomOut={() => void zoomBy(-1)}
      />
    </View>
  );
}

/** Soft radial sojourn glow that breathes slowly — no hex borders. */
function SojournGlow() {
  const [bright, setBright] = useState(true);
  useEffect(() => {
    const timer = setInterval(() => setBright((value) => !value), 1400);
    return () => clearInterval(timer);
  }, []);
  const aura = useMemo(() => sojournAuraPaint(bright), [bright]);
  const core = useMemo(() => sojournCorePaint(bright), [bright]);
  return (
    <>
      <Layer id="sojourn-aura" type="circle" source="sojourn-points" beforeId={BELOW_LABELS_LAYER} paint={aura as never} />
      <Layer id="sojourn-core" type="circle" source="sojourn-points" beforeId={BELOW_LABELS_LAYER} paint={core as never} />
    </>
  );
}

/** Royal-blue dot with a white border, a soft accuracy disc, and a view cone while heading is known. */
function UserPuck() {
  const position = useCurrentPosition();
  const coords = position?.coords;
  const features = useMemo(
    () =>
      puckToFeatures(
        coords ? { longitude: coords.longitude, latitude: coords.latitude, heading: coords.heading } : null,
      ),
    [coords],
  );
  const accuracy = useMemo(
    () => (coords ? puckAccuracyPaint(Math.max(coords.accuracy ?? 0, 0), coords.latitude) : null),
    [coords],
  );
  if (!coords || !accuracy) return null;
  return (
    <>
      <GeoJSONSource id="puck-cone" data={features.cone as never}>
        <Layer id="puck-cone-fill" type="fill" source="puck-cone" paint={puckConePaint as never} />
      </GeoJSONSource>
      <GeoJSONSource id="puck" data={features.point as never}>
        <Layer id="puck-accuracy" type="circle" source="puck" paint={accuracy as never} />
        <Layer id="puck-halo" type="circle" source="puck" paint={puckHaloPaint as never} />
        <Layer id="puck-border" type="circle" source="puck" paint={puckBorderPaint as never} />
        <Layer id="puck-dot" type="circle" source="puck" paint={puckDotPaint as never} />
      </GeoJSONSource>
    </>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, position: "relative", backgroundColor: theme.bg },
  map: { flex: 1 },
});
