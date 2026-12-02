import { useRouter } from "expo-router";
import { signInWithGoogle, signInWithPassword } from "../src/api/auth";
import { AuthScreen } from "../src/components/AuthScreen";
import { useSession } from "../src/session";
import { useTrail } from "../src/trail";

export default function LoginScreen() {
  const router = useRouter();
  const adopt = useSession((state) => state.adopt);
  const refresh = useTrail((state) => state.refresh);

  async function finish() {
    await adopt();
    await refresh();
    router.replace("/map");
  }

  return (
    <AuthScreen
      title={"Street\nQuest"}
      lead="Clear the blocks and parks you actually hit. Leave the rest in the haze."
      action="Jump in"
      footer="First time out? Start your log"
      onFooter={() => router.push("/register")}
      onGoogle={async () => {
        const ready = await signInWithGoogle();
        if (ready) await finish();
      }}
      onSubmit={async ({ email, password }) => {
        await signInWithPassword(email, password);
        await finish();
      }}
    />
  );
}
