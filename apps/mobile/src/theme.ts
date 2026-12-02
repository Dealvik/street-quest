export const theme = {
  /** Screen background and soft surfaces. */
  bg: "#F3F4F6",
  card: "#FFFFFF",
  border: "#E5E7EB",
  /** Primary text and sticker outlines. */
  text: "#111827",
  muted: "#6B7280",
  /** Royal blue accent. */
  primary: "#2563EB",
  primarySoft: "#DBEAFE",
  /** Soft indigo accent, used for sojourns. */
  indigo: "#6366F1",
  indigoSoft: "#E0E7FF",
  amber: "#F59E0B",
  amberSoft: "#FEF3C7",
  danger: "#DC2626",
  /** Periwinkle fog, matches the map overlay. */
  fog: "#9BA5F5",
};

export const fonts = {
  /** Chunky rounded display type for titles. */
  display: "Nunito_900Black",
  heavy: "Nunito_800ExtraBold",
  bold: "Nunito_700Bold",
  body: "Nunito_600SemiBold",
};

export const shadow = {
  shadowColor: "#111827",
  shadowOpacity: 0.15,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 5,
} as const;
