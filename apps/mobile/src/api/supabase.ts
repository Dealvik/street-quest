import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const CHUNK = 1800;

function chunkKey(key: string, index: number): string {
  return `${key}.${index}`;
}

const authStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return typeof window === "undefined" ? null : window.localStorage.getItem(key);
    }
    const countRaw = await SecureStore.getItemAsync(`${key}.n`);
    if (!countRaw) return SecureStore.getItemAsync(key);
    const count = Number(countRaw);
    if (!Number.isFinite(count) || count <= 0) return null;
    let value = "";
    for (let index = 0; index < count; index += 1) {
      const part = await SecureStore.getItemAsync(chunkKey(key, index));
      if (part == null) return null;
      value += part;
    }
    return value;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      window.localStorage.setItem(key, value);
      return;
    }
    const previousCount = Number((await SecureStore.getItemAsync(`${key}.n`)) ?? 0);
    if (value.length <= CHUNK) {
      await SecureStore.setItemAsync(key, value);
      for (let index = 0; index < previousCount; index += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, index)).catch(() => undefined);
      }
      await SecureStore.deleteItemAsync(`${key}.n`).catch(() => undefined);
      return;
    }
    const count = Math.ceil(value.length / CHUNK);
    for (let index = 0; index < count; index += 1) {
      await SecureStore.setItemAsync(chunkKey(key, index), value.slice(index * CHUNK, (index + 1) * CHUNK));
    }
    for (let index = count; index < previousCount; index += 1) {
      await SecureStore.deleteItemAsync(chunkKey(key, index)).catch(() => undefined);
    }
    await SecureStore.setItemAsync(`${key}.n`, String(count));
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      window.localStorage.removeItem(key);
      return;
    }
    const countRaw = await SecureStore.getItemAsync(`${key}.n`);
    const count = Number(countRaw ?? 0);
    for (let index = 0; index < count; index += 1) {
      await SecureStore.deleteItemAsync(chunkKey(key, index)).catch(() => undefined);
    }
    await SecureStore.deleteItemAsync(`${key}.n`).catch(() => undefined);
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  },
};

export function supabaseConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
}

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.");
  }
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        storage: authStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === "web",
        flowType: "pkce",
      },
    });
  }
  return client;
}
