import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_SCHEMES = new Set(["exp", "exps", "streetquest", "exp+street-quest"]);
const BUCKET = "oauth-handoff";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const pendingSessions = new Map<string, { url: string; ua: string; createdAt: number }>();
let bucketReady = false;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });

  const url = new URL(request.url);

  const pollId = url.searchParams.get("poll");
  if (pollId) {
    const safeId = sanitizeSessionId(pollId);
    if (!safeId) return json({ url: null }, 200);
    const localHit = pendingSessions.get(safeId);
    pendingSessions.delete(safeId);
    const stored = await takeSession(safeId);
    return json({ url: localHit?.url ?? stored?.url ?? null, ua: localHit?.ua ?? stored?.ua ?? null }, 200);
  }

  const parts = url.pathname.split("/").filter(Boolean);
  const marker = parts.lastIndexOf("oauth-return");
  const encoded = url.searchParams.get("to") ?? (marker >= 0 ? parts[marker + 1] : undefined);
  if (!encoded) return text("Missing redirect target.", 400);

  let target: string;
  try {
    target = decodeBase64Url(encoded);
  } catch {
    return text("Redirect target could not be read.", 400);
  }

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(target)?.[1]?.toLowerCase();
  if (!scheme || !ALLOWED_SCHEMES.has(scheme)) return text("Redirect scheme is not allowed.", 400);

  const destination = new URL(target);
  url.searchParams.forEach((value, key) => {
    if (key === "to" || key === "session") return;
    destination.searchParams.set(key, value);
  });

  const finalUrl = destination.toString();
  const userAgent = request.headers.get("user-agent") ?? "";
  const sessionId = sanitizeSessionId(url.searchParams.get("session"));
  if (sessionId) {
    pendingSessions.set(sessionId, { url: finalUrl, ua: userAgent, createdAt: Date.now() });
    await writeSession(sessionId, finalUrl, userAgent);
  }

  // If the browser refuses to leave for the app, the result is already saved above and the app
  // collects it when the user closes the tab.
  const location = /android/i.test(userAgent) ? androidIntentUrl(finalUrl, scheme) : finalUrl;
  return new Response(null, {
    status: 302,
    headers: { ...cors, Location: location, "cache-control": "no-store" },
  });
});

function sanitizeSessionId(value: string | null): string | null {
  if (!value || !/^[A-Za-z0-9_-]{8,64}$/.test(value)) return null;
  return value;
}

async function writeSession(sessionId: string, finalUrl: string, userAgent: string): Promise<void> {
  const supabase = serviceClient();
  if (!supabase) return;
  try {
    if (!bucketReady) {
      await supabase.storage.createBucket(BUCKET, { public: false }).catch(() => undefined);
      bucketReady = true;
    }
    const payload = new TextEncoder().encode(
      JSON.stringify({ url: finalUrl, ua: userAgent, createdAt: Date.now() }),
    );
    await supabase.storage.from(BUCKET).upload(`${sessionId}.json`, payload, {
      contentType: "application/json",
      upsert: true,
    });
  } catch {
    // Ignore storage write errors; redirect header still runs.
  }
}

async function takeSession(sessionId: string): Promise<{ url: string; ua: string | null } | null> {
  const supabase = serviceClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.storage.from(BUCKET).download(`${sessionId}.json`);
    if (error || !data) return null;
    await supabase.storage.from(BUCKET).remove([`${sessionId}.json`]).catch(() => undefined);
    const raw = await data.text();
    const parsed = JSON.parse(raw) as { url?: unknown; ua?: unknown; createdAt?: unknown };
    if (typeof parsed.createdAt === "number" && Date.now() - parsed.createdAt > 5 * 60 * 1000) {
      return null;
    }
    if (typeof parsed.url !== "string") return null;
    return { url: parsed.url, ua: typeof parsed.ua === "string" ? parsed.ua : null };
  } catch {
    return null;
  }
}

function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
}

function androidIntentUrl(targetUrl: string, scheme: string): string {
  const withoutScheme = targetUrl.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const appPackage = scheme === "exp" || scheme === "exps" ? "host.exp.exponent" : "app.streetquest.mobile";
  return `intent://${withoutScheme}#Intent;scheme=${scheme};package=${appPackage};end`;
}

function decodeBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function text(message: string, status: number): Response {
  return new Response(message, { status, headers: { ...cors, "content-type": "text/plain; charset=utf-8" } });
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json; charset=utf-8" },
  });
}
