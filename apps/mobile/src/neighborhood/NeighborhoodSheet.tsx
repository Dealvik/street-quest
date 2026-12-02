import type { Neighborhood, NeighborhoodExploration } from "@street-quest/geo";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatDuration } from "../format";
import { fonts, shadow, theme } from "../theme";

type Props = {
  open: boolean;
  neighborhood: Neighborhood | null;
  exploration: NeighborhoodExploration | null;
  onClose: () => void;
};

export function NeighborhoodSheet({ open, neighborhood, exploration, onClose }: Props) {
  if (!neighborhood) return null;
  const sojourns = exploration?.sojourns.slice(0, 5) ?? [];

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
          <View style={styles.handle} />
          <Text style={styles.kicker}>{neighborhood.area || "Neighborhood"}</Text>
          <Text style={styles.title}>{neighborhood.name}</Text>
          <Text style={styles.percentage}>
            {exploration ? `${exploration.percentage}% cleared` : "Calculating…"}
          </Text>

          <View style={styles.stats}>
            <Stat
              value={exploration ? String(exploration.litCells) : "—"}
              label="tiles cleared"
            />
            <View style={styles.divider} />
            <Stat
              value={exploration ? String(exploration.hangs) : "—"}
              label="hangs"
            />
            <View style={styles.divider} />
            <Stat
              value={exploration ? String(exploration.strides) : "—"}
              label="strides"
            />
          </View>

          <View style={styles.statsSecondary}>
            <Stat
              value={exploration ? String(exploration.totalCells) : "—"}
              label="in the hood"
            />
            <View style={styles.divider} />
            <Stat
              value={exploration ? formatDuration(exploration.durationSeconds) : "—"}
              label="time here"
            />
          </View>

          <Text style={styles.section}>Top hangs</Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {sojourns.length === 0 ? (
              <Text style={styles.empty}>Stick around 2+ minutes to log a hang here.</Text>
            ) : (
              sojourns.map((cell) => (
                <View key={cell.h3Index} style={styles.row}>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>Hang</Text>
                  </View>
                  <Text style={styles.meta}>
                    {formatDuration(cell.durationSeconds)} · {cell.visitCount} visit
                    {cell.visitCount === 1 ? "" : "s"}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>

          <Pressable style={styles.close} onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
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
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(17, 24, 39, 0.35)",
  },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: "72%",
    ...shadow,
  },
  handle: {
    alignSelf: "center",
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.border,
    marginBottom: 14,
  },
  kicker: { color: theme.primary, fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 0.4 },
  title: { color: theme.text, fontFamily: fonts.display, fontSize: 32, lineHeight: 36, marginTop: 4 },
  percentage: { color: theme.indigo, fontFamily: fonts.heavy, fontSize: 18, marginTop: 6 },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 18,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
  },
  statsSecondary: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
  },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statValue: { color: theme.text, fontFamily: fonts.display, fontSize: 22, lineHeight: 26 },
  statLabel: { color: theme.muted, fontFamily: fonts.bold, fontSize: 11 },
  divider: { width: 1, height: 28, backgroundColor: theme.border },
  section: { color: theme.text, fontFamily: fonts.heavy, fontSize: 15, marginTop: 18, marginBottom: 8 },
  list: { maxHeight: 180 },
  listContent: { gap: 8, paddingBottom: 8 },
  empty: { color: theme.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.card,
  },
  badge: {
    borderRadius: 999,
    backgroundColor: theme.indigo,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { color: "#FFFFFF", fontFamily: fonts.heavy, fontSize: 12 },
  meta: { color: theme.muted, fontFamily: fonts.bold, fontSize: 13, flex: 1 },
  close: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#FFFFFF", fontFamily: fonts.heavy, fontSize: 16 },
});
