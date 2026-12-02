import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { fonts, theme } from "../../src/theme";

type IconName = keyof typeof Ionicons.glyphMap;

function icon(active: IconName, inactive: IconName) {
  return ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => (
    <Ionicons name={focused ? active : inactive} size={size} color={String(color)} />
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.bg },
        tabBarStyle: {
          backgroundColor: theme.card,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 68,
          paddingTop: 6,
        },
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: "#9CA3AF",
        tabBarLabelStyle: {
          fontFamily: fonts.heavy,
          fontSize: 12,
          marginBottom: 8,
        },
      }}
    >
      <Tabs.Screen name="map" options={{ title: "Map", tabBarIcon: icon("map", "map-outline") }} />
      <Tabs.Screen name="ledger" options={{ title: "Log", tabBarIcon: icon("list", "list-outline") }} />
      <Tabs.Screen name="account" options={{ title: "You", tabBarIcon: icon("person", "person-outline") }} />
    </Tabs>
  );
}
