import {
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
} from "@expo-google-fonts/nunito";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import { resumeGoogleSignIn } from "../src/api/auth";
import { useSession } from "../src/session";
import { theme } from "../src/theme";
import { useTrail } from "../src/trail";
import { ensureTracking, stopTracking } from "../src/tracking/controls";
import { syncPending } from "../src/tracking/pipeline";
import "../src/tracking/tasks";

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });
  const ready = useSession((state) => state.ready);
  const token = useSession((state) => state.token);
  const hydrate = useSession((state) => state.hydrate);
  const refresh = useTrail((state) => state.refresh);
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    void hydrate().then(() => refresh());
  }, [hydrate, refresh]);

  useEffect(() => {
    if (!ready) return;
    const inTabs = segments[0] === "(tabs)";
    if (!token && inTabs) router.replace("/login");
    if (token && (segments[0] === "login" || segments[0] === "register")) {
      router.replace("/map");
    }
  }, [ready, token, segments, router]);

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      void stopTracking();
      void resumeGoogleSignIn().catch(() => undefined);
      const resumeOnForeground = AppState.addEventListener("change", (next) => {
        if (next === "active") void resumeGoogleSignIn().catch(() => undefined);
      });
      return () => resumeOnForeground.remove();
    }
    void ensureTracking();
    void syncPending().catch(() => undefined);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void ensureTracking();
        void syncPending().catch(() => undefined);
      }
    });
    const interval = setInterval(() => {
      void syncPending().catch(() => undefined);
    }, 30_000);
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [ready, token]);

  if ((!fontsLoaded && !fontError) || !ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={styles.shell}>
      <StatusBar style="dark" />
      <View style={styles.phone}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: "fade",
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, width: "100%", backgroundColor: "#E5E7EB", alignItems: "center" },
  phone: { flex: 1, width: "100%", maxWidth: 440, backgroundColor: theme.bg },
});
