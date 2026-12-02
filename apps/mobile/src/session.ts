import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { getSupabase, supabaseConfigured } from "./api/supabase";
import { ensureOwner } from "./db";

type SessionState = {
  ready: boolean;
  token: string | null;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  hydrate: () => Promise<void>;
  adopt: () => Promise<void>;
  signOut: () => Promise<void>;
};

function displayNameOf(session: Session): string {
  const raw = session.user.user_metadata?.display_name;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  return session.user.email?.split("@")[0] || "Roamer";
}

let listening = false;

export const useSession = create<SessionState>((set) => ({
  ready: false,
  token: null,
  userId: null,
  email: null,
  displayName: null,
  async hydrate() {
    if (!supabaseConfigured()) {
      set({ ready: true, token: null, userId: null, email: null, displayName: null });
      return;
    }
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    await applySession(data.session, set);
    if (!listening) {
      listening = true;
      supabase.auth.onAuthStateChange((_event, session) => {
        void applySession(session, set);
      });
    }
  },
  async adopt() {
    const { data, error } = await getSupabase().auth.getSession();
    if (error) throw error;
    if (!data.session) {
      throw new Error("Confirm the email, then sign in. The trail stays tied to this account.");
    }
    await applySession(data.session, set);
  },
  async signOut() {
    if (supabaseConfigured()) await getSupabase().auth.signOut();
    set({ token: null, userId: null, email: null, displayName: null });
  },
}));

async function applySession(
  session: Session | null,
  set: (partial: Partial<SessionState>) => void,
): Promise<void> {
  if (!session) {
    set({ ready: true, token: null, userId: null, email: null, displayName: null });
    return;
  }
  await ensureOwner(session.user.id);
  set({
    ready: true,
    token: session.access_token,
    userId: session.user.id,
    email: session.user.email ?? "",
    displayName: displayNameOf(session),
  });
}
