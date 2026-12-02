import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { completeGoogleRedirect } from "../src/api/auth";
import { getSupabase } from "../src/api/supabase";
import { useSession } from "../src/session";
import { theme } from "../src/theme";
import { useTrail } from "../src/trail";

export default function GoogleAuthScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const adopt = useSession((state) => state.adopt);
  const refresh = useTrail((state) => state.refresh);
  const code = typeof params.code === "string" ? params.code : "";

  useEffect(() => {
    void (async () => {
      const existing = await getSupabase().auth.getSession();
      if (existing.data.session) {
        await adopt();
        await refresh();
        router.replace("/map");
        return;
      }
      if (!code) {
        router.replace("/login");
        return;
      }
      try {
        await completeGoogleRedirect(`streetquest://google-auth?code=${encodeURIComponent(code)}`);
        await adopt();
        await refresh();
        router.replace("/map");
      } catch {
        const after = await getSupabase().auth.getSession();
        if (after.data.session) {
          await adopt();
          await refresh();
          router.replace("/map");
          return;
        }
        router.replace("/login");
      }
    })();
  }, [adopt, code, refresh, router]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color={theme.primary} />
    </View>
  );
}
