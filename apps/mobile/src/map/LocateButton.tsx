import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts, shadow, theme } from "../theme";

type Props = {
  following: boolean;
  onPress: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  /** Distance from the bottom edge, so the buttons clear the stats sheet. */
  bottom?: number;
};

/** Floating white controls: zoom pill on top, re-center circle below. */
export function LocateButton({ following, onPress, onZoomIn, onZoomOut, bottom = 14 }: Props) {
  return (
    <View pointerEvents="box-none" style={[styles.column, { bottom }]}>
      {onZoomIn && onZoomOut ? (
        <View style={styles.pill}>
          <Pressable accessibilityLabel="Zoom in" onPress={onZoomIn} style={styles.zoom}>
            <Text style={styles.zoomText}>+</Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable accessibilityLabel="Zoom out" onPress={onZoomOut} style={styles.zoom}>
            <Text style={styles.zoomText}>−</Text>
          </Pressable>
        </View>
      ) : null}
      <Pressable
        accessibilityLabel="Center on me"
        onPress={onPress}
        style={[styles.circle, following ? styles.following : null]}
      >
        <Ionicons name={following ? "navigate" : "navigate-outline"} size={22} color={following ? "#FFFFFF" : theme.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    position: "absolute",
    right: 14,
    zIndex: 5,
    alignItems: "center",
    gap: 12,
  },
  pill: {
    width: 46,
    borderRadius: 23,
    backgroundColor: theme.card,
    ...shadow,
  },
  zoom: { height: 44, alignItems: "center", justifyContent: "center" },
  zoomText: { color: theme.primary, fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  divider: { height: 1, marginHorizontal: 10, backgroundColor: theme.border },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.card,
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  following: { backgroundColor: theme.primary },
});
