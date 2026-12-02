import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StickerText } from "../../src/components/StickerText";
import { fonts, theme } from "../../src/theme";
import { syncPending } from "../../src/tracking/pipeline";
import { useSession } from "../../src/session";
import { useTrail } from "../../src/trail";

export default function AccountScreen() {
  const email = useSession((state) => state.email);
  const displayName = useSession((state) => state.displayName);
  const signOut = useSession((state) => state.signOut);
  const pending = useTrail((state) => state.pending);
  const setStatus = useTrail((state) => state.setStatus);
  const router = useRouter();
  const [message, setMessage] = useState("");

  return (
    <View style={styles.screen}>
      <StickerText size={34}>You</StickerText>
      <View style={styles.card}>
        <Text style={styles.name}>{displayName || "Roamer"}</Text>
        <Text style={styles.email}>{email}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.copy}>
          Pings land on this phone first, in SQLite, so a dead zone does not drop the roam. About
          every 30 seconds, or when you tap Sync, they upload to Supabase. The cloud rebuilds your
          tiles in PostGIS, and any phone signed into this account reads the same cleared streets.
        </Text>
        <Text style={styles.copy}>
          While you move, GPS samples about every 12 meters. While you are still, sampling slows to
          about once a minute so a hang on a park bench still counts, without a constant lock. Jumps
          faster than a train and pings worse than 20 meters are thrown out.
        </Text>
      </View>
      <View style={styles.pendingRow}>
        <View style={styles.pendingBadge}>
          <Text style={styles.pendingBadgeText}>{pending}</Text>
        </View>
        <Text style={styles.pending}>pings still on this device</Text>
      </View>
      <Pressable
        style={styles.button}
        onPress={() => {
          void syncPending(true)
            .then((result) => {
              const next = result.deferred
                ? "Holding the upload for Wi-Fi or power."
                : `Uploaded ${result.uploaded} pings.`;
              setMessage(next);
              setStatus(next);
            })
            .catch((error: unknown) => {
              setMessage(error instanceof Error ? error.message : "Sync failed.");
            });
        }}
      >
        <Text style={styles.buttonText}>Sync now</Text>
      </Pressable>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <Pressable
        onPress={() => {
          void signOut().then(() => router.replace("/login"));
        }}
      >
        <Text style={styles.signOut}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg, paddingHorizontal: 16, paddingTop: 52, gap: 12 },
  card: {
    backgroundColor: theme.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 16,
    gap: 10,
  },
  name: { color: theme.text, fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  email: { color: theme.muted, fontFamily: fonts.bold, fontSize: 14 },
  copy: { color: theme.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 4 },
  pendingBadge: {
    minWidth: 28,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
  },
  pendingBadgeText: { color: theme.primary, fontFamily: fonts.heavy, fontSize: 13 },
  pending: { color: theme.text, fontFamily: fonts.bold, fontSize: 14 },
  button: {
    backgroundColor: theme.primary,
    minHeight: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: "#FFFFFF", fontFamily: fonts.heavy, fontSize: 16 },
  message: { color: theme.muted, fontFamily: fonts.bold, fontSize: 14, marginLeft: 4 },
  signOut: { color: theme.danger, fontFamily: fonts.heavy, fontSize: 15, marginTop: 4, textAlign: "center", padding: 8 },
});
