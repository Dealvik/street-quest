import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { fonts, theme } from "../theme";

type Props = {
  children: string;
  size?: number;
  color?: string;
  outline?: string;
  numberOfLines?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Heavy rounded type with a thick dark outline and a hard drop shadow, like a sticker.
 * React Native only supports one text shadow, so the outline is eight offset copies underneath.
 */
export function StickerText({
  children,
  size = 28,
  color = "#FFFFFF",
  outline = theme.text,
  numberOfLines,
  style,
}: Props) {
  const stroke = Math.max(2, Math.round(size / 11));
  const base: TextStyle = {
    fontFamily: fonts.display,
    fontSize: size,
    lineHeight: Math.round(size * 1.12),
  };
  const offsets: [number, number][] = [
    [-stroke, 0],
    [stroke, 0],
    [0, -stroke],
    [0, stroke],
    [-stroke, -stroke],
    [stroke, -stroke],
    [-stroke, stroke],
    [stroke, stroke],
  ];
  return (
    <View style={[{ padding: stroke }, style]} accessibilityRole="header" accessibilityLabel={children}>
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {offsets.map(([x, y]) => (
          <Text
            key={`${x}:${y}`}
            numberOfLines={numberOfLines}
            style={[
              base,
              styles.layer,
              { left: stroke + x, right: stroke - x, top: stroke + y, color: outline },
            ]}
          >
            {children}
          </Text>
        ))}
      </View>
      <Text
        numberOfLines={numberOfLines}
        style={[
          base,
          {
            color,
            textShadowColor: outline,
            textShadowOffset: { width: 0, height: stroke + 2 },
            textShadowRadius: 0,
          },
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
});
