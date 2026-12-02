import {
  haversineMeters,
  mergeCells,
  trailFromPoints,
  type BBox,
  type CoverageCell,
  type Neighborhood,
  type TrackPoint,
  type TrailSegment,
} from "@street-quest/geo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform, Pressable, StyleSheet, Text, TurboModuleRegistry, View } from "react-native";
import { fetchCloudDistance, fetchCoverage, fetchTrail } from "../../src/api";
import { formatDistance, formatDuration } from "../../src/format";
import { StickerText } from "../../src/components/StickerText";
import { NeighborhoodSheet } from "../../src/neighborhood/NeighborhoodSheet";
import { useNeighborhood } from "../../src/neighborhood/store";
import { useSession } from "../../src/session";
import { fonts, shadow, theme } from "../../src/theme";
import { syncPending } from "../../src/tracking/pipeline";
import { useTrail } from "../../src/trail";

/** Ignore tiny GPS jitter when deciding the walker entered a new neighborhood. */
const MOVE_THRESHOLD_METERS = 120;

function mapLibreReady(): boolean {
  if (Platform.OS === "web") return true;
  return TurboModuleRegistry.get("MLRNMapViewModule") != null;
}

export default function MapScreen() {
  const localCells = useTrail((state) => state.cells);
  const points = useTrail((state) => state.points);
  const distanceMeters = useTrail((state) => state.distanceMeters);
  const pending = useTrail((state) => state.pending);
  const status = useTrail((state) => state.status);
  const user = useTrail((state) => state.user);
  const setStatus = useTrail((state) => state.setStatus);
  const token = useSession((state) => state.token);
  const [remote, setRemote] = useState<TrackPoint[]>([]);
  const [remoteCells, setRemoteCells] = useState<CoverageCell[]>([]);
  const [cloudDistance, setCloudDistance] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(190);
  const insets = useSafeAreaInsets();

  const neighborhood = useNeighborhood((state) => state.active);
  const exploration = useNeighborhood((state) => state.exploration);
  const sheetOpen = useNeighborhood((state) => state.sheetOpen);
  const focusToken = useNeighborhood((state) => state.focusToken);
  const activateAt = useNeighborhood((state) => state.activateAt);
  const recompute = useNeighborhood((state) => state.recompute);
  const hydrate = useNeighborhood((state) => state.hydrate);
  const openSheet = useNeighborhood((state) => state.openSheet);
  const closeSheet = useNeighborhood((state) => state.closeSheet);
  const lastLookup = useRef<{ longitude: number; latitude: number } | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const loadViewport = useCallback(
    async (bbox: BBox) => {
      if (!token) return;
      try {
        const [trail, coverage, distance] = await Promise.all([
          fetchTrail(bbox),
          fetchCoverage(bbox),
          fetchCloudDistance(),
        ]);
        setRemote(trail);
        setRemoteCells(coverage);
        setCloudDistance(distance);
      } catch {
        // Keep the trail already on screen if this viewport cannot load.
      }
    },
    [token],
  );

  const cells = useMemo(() => mergeCells([localCells, remoteCells]), [localCells, remoteCells]);
  const segments = useMemo(() => mergeTrail(points, remote), [points, remote]);
  const sojourns = cells.filter((cell) => cell.kind === "sojourn").length;
  const shownDuration = cells.reduce((sum, cell) => sum + cell.durationSeconds, 0);
  const shownDistance = Math.max(distanceMeters, cloudDistance);
  const sojournShare = cells.length === 0 ? 0 : sojourns / cells.length;

  const scheduleLookup = useCallback(
    (longitude: number, latitude: number, immediate = false) => {
      const previous = lastLookup.current;
      if (
        previous &&
        !immediate &&
        haversineMeters(
          { latitude: previous.latitude, longitude: previous.longitude },
          { latitude, longitude },
        ) < MOVE_THRESHOLD_METERS
      ) {
        return;
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
      const run = () => {
        lastLookup.current = { longitude, latitude };
        void activateAt(longitude, latitude);
      };
      if (immediate) run();
      else debounceRef.current = setTimeout(run, 700);
    },
    [activateAt],
  );

  useEffect(() => {
    if (!user) return;
    scheduleLookup(user.longitude, user.latitude);
  }, [user, scheduleLookup]);

  useEffect(() => {
    recompute(cells);
  }, [cells, neighborhood?.id, recompute]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const title = neighborhood?.name || "Street Quest";
  const percentageLabel = exploration?.percentage ?? (neighborhood ? "0.0" : null);

  return (
    <View style={styles.screen}>
      <StreetMap
        segments={segments}
        cells={cells}
        user={user}
        bottomInset={sheetHeight}
        neighborhood={neighborhood}
        percentageLabel={percentageLabel}
        focusToken={focusToken}
        onPillPress={openSheet}
        onSelectCoordinate={(longitude, latitude) => scheduleLookup(longitude, latitude, true)}
        onViewport={(bbox) => void loadViewport(bbox)}
      />
      <View pointerEvents="none" style={[styles.top, { top: insets.top + 6 }]}>
        <StickerText size={neighborhood ? 26 : 30} numberOfLines={2}>
          {title}
        </StickerText>
      </View>
      <View style={styles.sheet} onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height + 12)}>
        <View style={styles.stats}>
          <Stat value={String(cells.length)} label="tiles cleared" />
          <View style={styles.statDivider} />
          <Stat value={formatDuration(shownDuration)} label="out there" />
          <View style={styles.statDivider} />
          <Stat value={formatDistance(shownDistance)} label="logged" />
        </View>
        <View style={styles.progress}>
          <View style={styles.progressHead}>
            <Text style={styles.progressLabel}>
              {sojourns === 1 ? "1 hang" : `${sojourns} hangs`}
            </Text>
            <Text style={styles.progressHint}>spots you hung out, 2+ min</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(sojourns > 0 ? 6 : 0, Math.round(sojournShare * 100))}%` }]} />
          </View>
        </View>
        <View style={styles.footer}>
          <Text style={styles.status} numberOfLines={2}>
            {status ||
              (pending > 0
                ? `${pending} pings waiting to sync.`
                : sojourns > 0
                  ? `${sojourns} hang${sojourns === 1 ? "" : "s"} shine brighter than streets you just cruised through.`
                  : "Clear the blocks and parks you actually hit. Leave the rest in the haze.")}
          </Text>
          {pending > 0 ? (
            <Pressable
              style={styles.sync}
              onPress={() => {
                void syncPending(true)
                  .then((result) => {
                    setStatus(
                      result.deferred
                        ? "Holding the upload for Wi-Fi or a charger."
                        : `Sent ${result.uploaded} pings.`,
                    );
                  })
                  .catch((error: unknown) => {
                    setStatus(error instanceof Error ? error.message : "Sync failed.");
                  });
              }}
            >
              <Text style={styles.syncText}>Sync now</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <NeighborhoodSheet
        open={sheetOpen}
        neighborhood={neighborhood}
        exploration={exploration}
        onClose={closeSheet}
      />
    </View>
  );
}

function StreetMap({
  segments,
  cells,
  user,
  bottomInset,
  neighborhood,
  percentageLabel,
  focusToken,
  onPillPress,
  onSelectCoordinate,
  onViewport,
}: {
  segments: TrailSegment[];
  cells: CoverageCell[];
  user: { longitude: number; latitude: number } | null;
  bottomInset: number;
  neighborhood: Neighborhood | null;
  percentageLabel: string | null;
  focusToken: number;
  onPillPress: () => void;
  onSelectCoordinate: (longitude: number, latitude: number) => void;
  onViewport: (bbox: BBox) => void;
}) {
  if (!mapLibreReady()) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>
          Expo Go does not include the street map. Sign-in still works. A development build is required to draw the map on a phone.
        </Text>
      </View>
    );
  }
  const { GlowMap } = require("../../src/map/GlowMap") as typeof import("../../src/map/GlowMap");
  return (
    <GlowMap
      segments={segments}
      cells={cells}
      user={user}
      onViewport={onViewport}
      bottomInset={bottomInset}
      neighborhood={neighborhood}
      percentageLabel={percentageLabel}
      focusToken={focusToken}
      onPillPress={onPillPress}
      onSelectCoordinate={onSelectCoordinate}
    />
  );
}

function mergeTrail(local: TrackPoint[], remote: TrackPoint[]): TrailSegment[] {
  const byId = new Map<string, TrackPoint>();
  for (const point of remote) byId.set(point.clientId, point);
  for (const point of local) byId.set(point.clientId, point);
  return trailFromPoints([...byId.values()]);
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: theme.bg },
  fallbackText: { color: theme.muted, fontFamily: fonts.bold, fontSize: 16, lineHeight: 24, textAlign: "center" },
  top: { position: "absolute", left: 12, right: 72 },
  sheet: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: theme.card,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 12,
    ...shadow,
  },
  stats: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statValue: { color: theme.text, fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  statLabel: { color: theme.muted, fontFamily: fonts.bold, fontSize: 12 },
  statDivider: { width: 1, height: 30, backgroundColor: theme.border },
  progress: { gap: 6 },
  progressHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  progressLabel: { color: theme.indigo, fontFamily: fonts.heavy, fontSize: 14 },
  progressHint: { color: theme.muted, fontFamily: fonts.body, fontSize: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: theme.indigoSoft, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: theme.indigo },
  footer: { flexDirection: "row", alignItems: "center", gap: 10 },
  status: { flex: 1, color: theme.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  sync: { backgroundColor: theme.primary, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 },
  syncText: { color: "#FFFFFF", fontFamily: fonts.heavy, fontSize: 13 },
});
