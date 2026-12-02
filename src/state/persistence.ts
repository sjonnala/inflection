// localStorage persistence for runs and Lesson Cards. Every access is guarded: private windows,
// blocked storage and tests (no window) fall back to an in-memory copy.
import type { LessonCard } from "../domain/types";

export interface RunSummary {
  id: string;
  scenarioId: string;
  checkpointId: string;
  difficulty: string;
  status: string;
  finalMeter: number;
  outcome: number;
  decisionQuality: number;
  at: string;
}

export interface SaveData {
  version: 1;
  lessons: LessonCard[];
  runs: RunSummary[];
  drillCounters: Record<string, number>;
  /** The Lobby's "60-Second Playbook" nudge stays hidden once dismissed. */
  playbookNudgeDismissed: boolean;
}

export const STORAGE_KEY = "inflection.save.v1";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memory = new Map<string, string>();
const memoryStore: KeyValueStore = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
};

function defaultStore(): KeyValueStore {
  try {
    if (typeof globalThis.localStorage !== "undefined") return globalThis.localStorage;
  } catch {
    /* storage blocked */
  }
  return memoryStore;
}

export function emptySave(): SaveData {
  return { version: 1, lessons: [], runs: [], drillCounters: {}, playbookNudgeDismissed: false };
}

export function loadSave(store: KeyValueStore = defaultStore()): SaveData {
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return emptySave();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return emptySave();
    const p = parsed as Partial<SaveData>;
    return {
      version: 1,
      lessons: Array.isArray(p.lessons) ? p.lessons : [],
      runs: Array.isArray(p.runs) ? p.runs.slice(0, 50) : [],
      drillCounters: typeof p.drillCounters === "object" && p.drillCounters !== null ? p.drillCounters : {},
      playbookNudgeDismissed: p.playbookNudgeDismissed === true,
    };
  } catch {
    return emptySave();
  }
}

export function writeSave(data: SaveData, store: KeyValueStore = defaultStore()): void {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* quota or blocked: the game keeps working without persistence */
  }
}
