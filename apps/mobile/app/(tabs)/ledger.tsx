import { mergeCells, type CoverageCell, type NeighborhoodExploration } from "@street-quest/geo";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { fetchCoverage } from "../../src/api";
import { formatDuration } from "../../src/format";
import { useNeighborhood } from "../../src/neighborhood/store";
import { useSession } from "../../src/session";
import { StickerText } from "../../src/components/StickerText";
import { fonts, theme } from "../../src/theme";
import { useTrail } from "../../src/trail";

const WORLD = { west: -180, south: -85, east: 180, north: 85 };

export default function LedgerScreen() {
  const localCells = useTrail((state) => state.cells);
  const token = useSession((state) => state.token);
  const [remoteCells, setRemoteCells] = useState<CoverageCell[]>([]);
  const cells = useMemo(() => mergeCells([localCells, remoteCells]), [localCells, remoteCells]);
  const durationSeconds = cells.reduce((sum, cell) => sum + cell.durationSeconds, 0);
  const hangs = cells.filter((cell) => cell.kind === "sojourn").length;
  const strides = cells.length - hangs;

  const summaries = useNeighborhood((state) => state.summaries);
  const discovered = useNeighborhood((state) => state.discovered);
  const hydrate = useNeighborhood((state) => state.hydrate);
  const recompute = useNeighborhood((state) => state.recompute);
  const focus = useNeighborhood((state) => state.focus);
  const router = useRouter();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!token) return;
    void fetchCoverage(WORLD).then(setRemoteCells).catch(() => undefined);
  }, [token]);

  useEffect(() => {
    recompute(cells);
  }, [cells, discovered.length, recompute]);

  return (
    <View style={styles.screen}>
      <StickerText size={34}>Log</StickerText>
      <Text style={styles.lead}>
        {cells.length === 0
          ? "Nothing logged yet. A stride is a street you cruised through. A hang is a spot you stuck around."
          : `${formatDuration(durationSeconds)} out there · ${cells.length} tiles cleared · ${hangs} hang${hangs === 1 ? "" : "s"} · ${strides} stride${strides === 1 ? "" : "s"}`}
      </Text>

      <Text style={styles.section}>Neighborhoods</Text>
      {summaries.length === 0 ? (
        <Text style={styles.empty}>
          Walk a bit and the map will pin the hood you are in. Each one gets its own cleared %.
        </Text>
      ) : (
        <View style={styles.hoodList}>
          {summaries.map((summary) => (
            <NeighborhoodRow
              key={summary.neighborhoodId}
              summary={summary}
              onPress={() => {
                const neighborhood = discovered.find((item) => item.id === summary.neighborhoodId);
                if (!neighborhood) return;
                focus(neighborhood);
                router.push("/(tabs)/map");
              }}
            />
          ))}
        </View>
      )}

      <Text style={styles.section}>Tiles</Text>
      <FlatList
        data={cells}
        keyExtractor={(cell) => cell.h3Index}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>The haze is still thick. Go hit the block.</Text>}
        renderItem={({ item }) => <TileRow cell={item} />}
      />
    </View>
  );
}

function NeighborhoodRow({
  summary,
  onPress,
}: {
  summary: NeighborhoodExploration;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.hoodRow} onPress={onPress}>
      <View style={styles.hoodCopy}>
        <Text style={styles.hoodName} numberOfLines={1}>
          {summary.name}
        </Text>
        <Text style={styles.hoodMeta}>
          {summary.litCells} tiles · {summary.hangs} hang{summary.hangs === 1 ? "" : "s"} ·{" "}
          {summary.strides} stride{summary.strides === 1 ? "" : "s"} · {formatDuration(summary.durationSeconds)}
        </Text>
        {summary.area ? <Text style={styles.hoodArea}>{summary.area}</Text> : null}
      </View>
      <View style={styles.percentPill}>
        <Text style={styles.percentText}>{summary.percentage}%</Text>
      </View>
    </Pressable>
  );
}

function TileRow({ cell }: { cell: CoverageCell }) {
  const hang = cell.kind === "sojourn";
  return (
    <View style={styles.row}>
      <View style={[styles.swatch, { backgroundColor: hang ? theme.indigo : "#93C5FD" }]} />
      <View style={styles.copy}>
        <View style={[styles.badge, hang ? styles.badgeHang : styles.badgeStride]}>
          <Text style={[styles.badgeText, hang ? styles.badgeTextHang : styles.badgeTextStride]}>
            {hang ? "Hang" : "Stride"}
          </Text>
        </View>
        <Text style={styles.meta}>
          {formatDuration(cell.durationSeconds)} · {cell.visitCount} visit{cell.visitCount === 1 ? "" : "s"} ·{" "}
          {cell.pointCount} pings
        </Text>
      </View>
      <Text style={styles.index}>{cell.h3Index.slice(0, 8)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg, paddingTop: 52, paddingHorizontal: 16 },
  lead: { color: theme.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginTop: 6, marginHorizontal: 4 },
  section: {
    color: theme.text,
    fontFamily: fonts.heavy,
    fontSize: 16,
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 4,
  },
  hoodList: { gap: 10, marginBottom: 4 },
  hoodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    backgroundColor: theme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.border,
  },
  hoodCopy: { flex: 1, gap: 4 },
  hoodName: { color: theme.text, fontFamily: fonts.display, fontSize: 22, lineHeight: 26 },
  hoodMeta: { color: theme.muted, fontFamily: fonts.bold, fontSize: 12 },
  hoodArea: { color: theme.primary, fontFamily: fonts.heavy, fontSize: 11 },
  percentPill: {
    backgroundColor: theme.primarySoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  percentText: { color: theme.primary, fontFamily: fonts.heavy, fontSize: 16 },
  list: { paddingBottom: 24, gap: 10 },
  empty: { color: theme.muted, fontFamily: fonts.bold, fontSize: 15, marginHorizontal: 4, lineHeight: 22 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: theme.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.border,
  },
  swatch: { width: 10, height: 40, borderRadius: 5 },
  copy: { flex: 1, gap: 6, alignItems: "flex-start" },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeStride: { backgroundColor: theme.primarySoft },
  badgeHang: { backgroundColor: theme.indigo },
  badgeText: { fontFamily: fonts.heavy, fontSize: 12 },
  badgeTextStride: { color: theme.primary },
  badgeTextHang: { color: "#FFFFFF" },
  meta: { color: theme.muted, fontFamily: fonts.bold, fontSize: 12 },
  index: { color: "#9CA3AF", fontFamily: fonts.bold, fontSize: 11 },
});
