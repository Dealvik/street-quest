import {
  exploreNeighborhood,
  summarizeNeighborhoods,
  type CoverageCell,
  type Neighborhood,
  type NeighborhoodExploration,
} from "@street-quest/geo";
import { create } from "zustand";
import { hydrateNeighborhoodCache, listCachedNeighborhoods, lookupNeighborhood } from "./lookup";

type NeighborhoodState = {
  active: Neighborhood | null;
  exploration: NeighborhoodExploration | null;
  /** Boundaries discovered on this device (newest first). */
  discovered: Neighborhood[];
  /** Exploration for each discovered neighborhood, ranked by %. */
  summaries: NeighborhoodExploration[];
  loading: boolean;
  hydrated: boolean;
  sheetOpen: boolean;
  error: string;
  /** Bumps when Log (or sheet) asks the map to frame a neighborhood. */
  focusToken: number;
  /** Last coordinate used for a successful (or attempted) lookup. */
  anchor: { longitude: number; latitude: number } | null;
  openSheet: () => void;
  closeSheet: () => void;
  /** Load cached neighborhoods once at app start. */
  hydrate: () => Promise<void>;
  /** Reverse-geocode a point and load its boundary. Debounced by the caller. */
  activateAt: (longitude: number, latitude: number) => Promise<void>;
  /** Focus a previously discovered neighborhood on the map. */
  focus: (neighborhood: Neighborhood) => void;
  /** Recompute lit % when coverage cells change. Uses the cached H3 cell set. */
  recompute: (cells: readonly CoverageCell[]) => void;
};

let requestSerial = 0;
let latestCells: readonly CoverageCell[] = [];

function withDiscovery(list: Neighborhood[], neighborhood: Neighborhood): Neighborhood[] {
  const rest = list.filter((item) => item.id !== neighborhood.id);
  return [neighborhood, ...rest];
}

export const useNeighborhood = create<NeighborhoodState>((set, get) => ({
  active: null,
  exploration: null,
  discovered: [],
  summaries: [],
  loading: false,
  hydrated: false,
  sheetOpen: false,
  error: "",
  focusToken: 0,
  anchor: null,
  openSheet() {
    set({ sheetOpen: true });
  },
  closeSheet() {
    set({ sheetOpen: false });
  },
  async hydrate() {
    if (get().hydrated) return;
    await hydrateNeighborhoodCache();
    const discovered = await listCachedNeighborhoods();
    const summaries = summarizeNeighborhoods(discovered, latestCells);
    set({
      hydrated: true,
      discovered,
      summaries,
    });
  },
  async activateAt(longitude, latitude) {
    const serial = ++requestSerial;
    set({ loading: true, error: "", anchor: { longitude, latitude } });
    try {
      const neighborhood = await lookupNeighborhood(longitude, latitude);
      if (serial !== requestSerial) return;
      if (!neighborhood) {
        set({ loading: false, error: "No neighborhood found here." });
        return;
      }
      const discovered = withDiscovery(get().discovered, neighborhood);
      const exploration = exploreNeighborhood(neighborhood, latestCells);
      const summaries = summarizeNeighborhoods(discovered, latestCells);
      set({
        loading: false,
        active: neighborhood,
        exploration,
        discovered,
        summaries,
      });
    } catch (error) {
      if (serial !== requestSerial) return;
      set({
        loading: false,
        error: error instanceof Error ? error.message : "Neighborhood lookup failed.",
      });
    }
  },
  focus(neighborhood) {
    const discovered = withDiscovery(get().discovered, neighborhood);
    const exploration = exploreNeighborhood(neighborhood, latestCells);
    const summaries = summarizeNeighborhoods(discovered, latestCells);
    set({
      active: neighborhood,
      exploration,
      discovered,
      summaries,
      sheetOpen: true,
      focusToken: get().focusToken + 1,
      error: "",
    });
  },
  recompute(cells) {
    latestCells = cells;
    const active = get().active;
    const discovered = get().discovered;
    const exploration = active ? exploreNeighborhood(active, cells) : null;
    const summaries = summarizeNeighborhoods(discovered, cells);
    set({ exploration, summaries });
  },
}));
