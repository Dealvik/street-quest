import type { Neighborhood } from "@street-quest/geo";
import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

/**
 * Device-local neighborhood boundary cache. Not synced to Supabase —
 * each phone keeps only the hoods it has reverse-geocoded.
 */

const WEB_KEY = "streetquest.neighborhoods.v1";
const CACHE_LIMIT = 40;

type CacheEntry = Neighborhood & { savedAt: number };
type CacheFile = Record<string, CacheEntry>;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function database(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync("streetquest.db");
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS neighborhoods (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          saved_at INTEGER NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function loadNeighborhoodCache(): Promise<CacheFile> {
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage === "undefined") return {};
      const raw = localStorage.getItem(WEB_KEY);
      if (!raw) return {};
      return JSON.parse(raw) as CacheFile;
    }
    const db = await database();
    const rows = await db.getAllAsync<{ id: string; payload: string; saved_at: number }>(
      "SELECT id, payload, saved_at FROM neighborhoods ORDER BY saved_at DESC",
    );
    const file: CacheFile = {};
    for (const row of rows) {
      try {
        const neighborhood = JSON.parse(row.payload) as Neighborhood;
        file[row.id] = { ...neighborhood, savedAt: row.saved_at };
      } catch {
        // Skip corrupt rows.
      }
    }
    return file;
  } catch {
    return {};
  }
}

export async function saveNeighborhoodCache(file: CacheFile): Promise<void> {
  const ids = Object.keys(file).sort((a, b) => (file[b]?.savedAt ?? 0) - (file[a]?.savedAt ?? 0));
  for (const id of ids.slice(CACHE_LIMIT)) delete file[id];

  try {
    if (Platform.OS === "web") {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(WEB_KEY, JSON.stringify(file));
      return;
    }
    const db = await database();
    await db.withTransactionAsync(async () => {
      await db.runAsync("DELETE FROM neighborhoods");
      for (const entry of Object.values(file)) {
        if (!entry) continue;
        const { savedAt, ...neighborhood } = entry;
        await db.runAsync(
          "INSERT OR REPLACE INTO neighborhoods (id, payload, saved_at) VALUES (?, ?, ?)",
          neighborhood.id,
          JSON.stringify(neighborhood),
          savedAt,
        );
      }
    });
  } catch {
    // Memory cache in lookup still covers the session.
  }
}

export function stripSavedAt(entry: CacheEntry): Neighborhood {
  const { savedAt: _savedAt, ...neighborhood } = entry;
  return neighborhood;
}
