import { useRouter } from "expo-router";
import { signInWithGoogle, signUpWithPassword } from "../src/api/auth";
import { AuthScreen } from "../src/components/AuthScreen";
import { useSession } from "../src/session";
import { useTrail } from "../src/trail";

export default function RegisterScreen() {
  const router = useRouter();
  const adopt = useSession((state) => state.adopt);
  const refresh = useTrail((state) => state.refresh);

  return (
    <AuthScreen
      title={"Start your\nlog"}
      lead="One account keeps the trail. A second phone picks up the same cleared streets from the cloud."
      action="Create account"
      kicker="NEW HERE?"
      showName
      onGoogle={async () => {
        const ready = await signInWithGoogle();
        if (ready) {
          await adopt();
          await refresh();
          router.replace("/map");
        }
      }}
      footer="Already roaming? Jump in"
      onFooter={() => router.push("/login")}
      onSubmit={async ({ email, password, displayName }) => {
        await signUpWithPassword(email, password, displayName);
        await adopt();
        await refresh();
        router.replace("/map");
      }}
    />
  );
}
