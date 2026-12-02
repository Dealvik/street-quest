import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts, shadow, theme } from "../theme";

type Props = {
  percentage: string;
  onPress: () => void;
};

/** White speech-bubble pill: `7.9% >`. Used inside a MapLibre Marker. */
export function ExplorationPill({ percentage, onPress }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${percentage} percent cleared`} onPress={onPress}>
      <View style={styles.wrap}>
        <View style={styles.pill}>
          <Text style={styles.text}>{percentage}%</Text>
          <Text style={styles.chevron}>›</Text>
        </View>
        <View style={styles.tail} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: theme.card,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: theme.border,
    ...shadow,
  },
  text: {
    color: theme.text,
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 18,
  },
  chevron: {
    color: theme.primary,
    fontFamily: fonts.heavy,
    fontSize: 18,
    lineHeight: 18,
    marginTop: -1,
  },
  tail: {
    width: 12,
    height: 12,
    backgroundColor: theme.card,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.border,
    transform: [{ rotate: "45deg" }],
    marginTop: -7,
  },
});
