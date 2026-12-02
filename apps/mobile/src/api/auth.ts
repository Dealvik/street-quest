import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { getSupabase } from "./supabase";

WebBrowser.maybeCompleteAuthSession();

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUpWithPassword(email: string, password: string, displayName: string): Promise<void> {
  const { error } = await getSupabase().auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } },
  });
  if (error) throw error;
}

/** Where the app itself receives the sign-in result. */
export function googleRedirectTo(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") return window.location.origin;
  return Linking.createURL("google-auth").replace(/^exps:\/\//i, "exp://");
}

function authRedirectTo(appReturn: string, sessionId: string): string {
  if (Platform.OS === "web") return appReturn;
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return appReturn;
  return `${base}/functions/v1/oauth-return?session=${encodeURIComponent(sessionId)}&to=${base64UrlEncode(appReturn)}`;
}

/** Returns true when a session is ready. On the web, Google navigates away and the app finishes after the redirect. */
export async function signInWithGoogle(): Promise<boolean> {
  const appReturn = googleRedirectTo();
  const sessionId = createSessionId();
  const redirectTo = authRedirectTo(appReturn, sessionId);
  const { data, error } = await getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: Platform.OS !== "web",
    },
  });
  if (error) throw new Error(googleError(error.message));
  if (Platform.OS === "web") return false;
  if (!data.url) throw new Error("Google did not return a sign-in URL.");

  let stopped = false;
  let completedFromPoll = false;

  await rememberPending(sessionId);
  const browserPromise = WebBrowser.openAuthSessionAsync(data.url, appReturn);
  const pollPromise = (async (): Promise<WebBrowser.WebBrowserAuthSessionResult> => {
    const polledUrl = await pollForOAuthUrl(sessionId, () => stopped);
    if (!polledUrl) return { type: WebBrowser.WebBrowserResultType.CANCEL };
    await completeGoogleRedirect(polledUrl);
    completedFromPoll = true;
    WebBrowser.dismissBrowser().catch(() => undefined);
    return { type: "success", url: polledUrl };
  })();

  debug("browser opened", { appReturn, redirectTo });
  let result: WebBrowser.WebBrowserAuthSessionResult;
  try {
    result = await Promise.race([browserPromise, pollPromise]);
  } finally {
    stopped = true;
  }
  debug("browser returned", { type: result.type, completedFromPoll });

  if (completedFromPoll) {
    await forgetPending();
    return true;
  }

  if (result.type === "success") {
    await forgetPending();
    await completeGoogleRedirect(result.url);
    return true;
  }

  const lateUrl = await fetchPolledOAuthUrl(sessionId);
  await forgetPending();
  if (lateUrl) {
    await completeGoogleRedirect(lateUrl);
    return true;
  }

  // The foreground resume in the root layout may have taken the same handoff.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const existing = await getSupabase().auth.getSession();
  if (existing.data.session) return true;

  throw new Error("Sign-in was cancelled.");
}

/**
 * Android can restart the app while Google is open in the browser, which drops the
 * in-flight sign-in. Finish it from the saved handoff the next time the app starts or
 * comes back to the foreground.
 */
export async function resumeGoogleSignIn(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const raw = await SecureStore.getItemAsync(PENDING_KEY).catch(() => null);
  if (!raw) return false;
  let pending: { id?: unknown; at?: unknown };
  try {
    pending = JSON.parse(raw) as { id?: unknown; at?: unknown };
  } catch {
    await forgetPending();
    return false;
  }
  if (typeof pending.id !== "string" || typeof pending.at !== "number" || Date.now() - pending.at > PENDING_TTL_MS) {
    await forgetPending();
    return false;
  }
  const url = await fetchPolledOAuthUrl(pending.id);
  if (!url) return false;
  await forgetPending();
  await completeGoogleRedirect(url);
  return true;
}

const PENDING_KEY = "streetquest.google-pending";
const PENDING_TTL_MS = 5 * 60 * 1000;

async function rememberPending(sessionId: string): Promise<void> {
  await SecureStore.setItemAsync(PENDING_KEY, JSON.stringify({ id: sessionId, at: Date.now() })).catch(
    () => undefined,
  );
}

async function forgetPending(): Promise<void> {
  await SecureStore.deleteItemAsync(PENDING_KEY).catch(() => undefined);
}

export async function completeGoogleRedirect(url: string): Promise<void> {
  const params = readParams(url);
  if (params.error) throw new Error(googleError(params.error));
  if (params.code) {
    const existingBefore = await getSupabase().auth.getSession();
    if (existingBefore.data.session) return;
    const exchanged = await getSupabase().auth.exchangeCodeForSession(params.code);
    if (!exchanged.error) return;
    const existingAfter = await getSupabase().auth.getSession();
    if (existingAfter.data.session) return;
    throw new Error(googleError(exchanged.error.message));
  }
  if (params.accessToken && params.refreshToken) {
    const session = await getSupabase().auth.setSession({
      access_token: params.accessToken,
      refresh_token: params.refreshToken,
    });
    if (session.error) throw new Error(googleError(session.error.message));
    return;
  }
  throw new Error("Google did not return a session.");
}

async function pollForOAuthUrl(sessionId: string, isStopped: () => boolean): Promise<string | null> {
  const startedAt = Date.now();
  while (!isStopped() && Date.now() - startedAt < 180_000) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (isStopped()) return null;
    const url = await fetchPolledOAuthUrl(sessionId);
    if (url) return url;
  }
  return null;
}

async function fetchPolledOAuthUrl(sessionId: string): Promise<string | null> {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return null;
  try {
    const response = await fetch(`${base}/functions/v1/oauth-return?poll=${encodeURIComponent(sessionId)}`);
    if (!response.ok) return null;
    const payload = (await response.json()) as { url?: unknown; ua?: unknown };
    const found = typeof payload.url === "string" && payload.url ? payload.url : null;
    if (found) debug("handoff found", { browser: payload.ua ?? null });
    return found;
  } catch {
    return null;
  }
}

function debug(message: string, details: Record<string, unknown>): void {
  if (__DEV__) console.log(`[google] ${message}`, JSON.stringify(details));
}

function createSessionId(): string {
  let out = "";
  for (let index = 0; index < 24; index += 1) {
    out += BASE64_URL[Math.floor(Math.random() * BASE64_URL.length)];
  }
  return out;
}

function readParams(url: string): {
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
} {
  const [beforeHash, hash = ""] = url.split("#");
  const query = beforeHash?.split("?")[1] ?? "";
  const queryParams = new URLSearchParams(query);
  const hashParams = new URLSearchParams(hash);
  const error =
    queryParams.get("error_description") ??
    hashParams.get("error_description") ??
    queryParams.get("error") ??
    hashParams.get("error");
  return {
    code: queryParams.get("code") ?? hashParams.get("code"),
    accessToken: hashParams.get("access_token") ?? queryParams.get("access_token"),
    refreshToken: hashParams.get("refresh_token") ?? queryParams.get("refresh_token"),
    error: error ? error.replace(/\+/g, " ") : null,
  };
}

const BASE64_URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function base64UrlEncode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let out = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    const packed = (first << 16) | (second << 8) | third;
    out += BASE64_URL[(packed >> 18) & 63];
    out += BASE64_URL[(packed >> 12) & 63];
    if (index + 1 < bytes.length) out += BASE64_URL[(packed >> 6) & 63];
    if (index + 2 < bytes.length) out += BASE64_URL[packed & 63];
  }
  return out;
}

function googleError(message: string): string {
  if (/provider is not enabled|unsupported provider/i.test(message)) {
    return "Google sign-in is not turned on for this Supabase project yet.";
  }
  return message;
}
