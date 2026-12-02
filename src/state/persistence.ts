// localStorage persistence for runs and Lesson Cards. Every access is guarded: private windows,
// blocked storage and tests (no window) fall back to an in-memory copy.
// GS-501: saves carry an explicit schemaVersion and every read goes through migrateSavedState, a pure function that
// never throws. Golden saves for each version live in src/test/fixtures/ and must never be deleted (docs/TRAPS.md).
// GS-601: schema v2 adds calibrationHistory (scored survival forecasts). v0 and v1 saves migrate with an empty history.
// GS-701: v2 gains two optional fields, profile and onboardingDismissed. They are written only once the player sets
// them and are absent from every golden save, so the schema version stays 2 and old saves load unchanged.
import { MAX_FORECASTS, type ForecastEntry } from "../domain/calibration";
import { profileOf, type PlayerProfile } from "../domain/character";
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

/** Bump when SaveData changes shape, add a migration step below and check in a golden save for the old version. */
export const SAVE_SCHEMA_VERSION = 2;

export interface SaveData {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  lessons: LessonCard[];
  runs: RunSummary[];
  drillCounters: Record<string, number>;
  /** The Lobby's "60-Second Playbook" nudge stays hidden once dismissed. */
  playbookNudgeDismissed: boolean;
  /** GS-601: scored survival forecasts, newest first, capped at MAX_FORECASTS. */
  calibrationHistory: ForecastEntry[];
  /** GS-701: the executive profile (display name, avatar, role, simulation mode); absent until first set. */
  profile?: PlayerProfile;
  /** GS-701: the Lobby's first-visit onboarding panel stays hidden once dismissed; absent until dismissed. */
  onboardingDismissed?: boolean;
}

/** The key never changes with the schema; the version lives inside the payload so old saves are found and migrated. */
export const STORAGE_KEY = "inflection.save.v1";
export const MAX_RUNS = 50;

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
  return { schemaVersion: SAVE_SCHEMA_VERSION, lessons: [], runs: [], drillCounters: {}, playbookNudgeDismissed: false, calibrationHistory: [] };
}

// ---------- Migration (pure, deterministic, never throws) ----------

/** Where a migrated save came from: a known schema version, nothing stored, unreadable data, or a newer build. */
export type SaveOrigin = 0 | 1 | 2 | "empty" | "corrupt" | "future";

export interface MigrationResult {
  save: SaveData;
  from: SaveOrigin;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function lessonOf(v: unknown): LessonCard | null {
  if (!isObj(v)) return null;
  const { id, scenarioId, conceptId, lesson, triggerSignal, checkpointId, turn } = v;
  if (!isStr(id) || !isStr(scenarioId) || !isStr(conceptId) || !isStr(lesson) || !isStr(checkpointId) || !isNum(turn)) return null;
  return { id, scenarioId, conceptId, lesson, triggerSignal: isStr(triggerSignal) ? triggerSignal : "", checkpointId, turn };
}

function runOf(v: unknown): RunSummary | null {
  if (!isObj(v)) return null;
  const { id, scenarioId, checkpointId, difficulty, status, finalMeter, outcome, decisionQuality, at } = v;
  if (!isStr(id) || !isStr(scenarioId) || !isStr(checkpointId) || !isStr(status)) return null;
  if (!isNum(finalMeter) || !isNum(outcome) || !isNum(decisionQuality)) return null;
  return { id, scenarioId, checkpointId, difficulty: isStr(difficulty) ? difficulty : "standard", status, finalMeter, outcome, decisionQuality, at: isStr(at) ? at : "" };
}

const isPct = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 100;

function forecastOf(v: unknown): ForecastEntry | null {
  if (!isObj(v)) return null;
  const { scenarioId, checkpointId, turn, predictedSurvivalPct, actualSurvivalRatePct, survivedBinary, recordedAt } = v;
  if (!isStr(scenarioId) || !isStr(checkpointId) || !isNum(turn)) return null;
  if (!isPct(predictedSurvivalPct) || !isPct(actualSurvivalRatePct) || (survivedBinary !== 0 && survivedBinary !== 1)) return null;
  return { scenarioId, checkpointId, turn, predictedSurvivalPct, actualSurvivalRatePct, survivedBinary, recordedAt: isStr(recordedAt) ? recordedAt : "" };
}

function countersOf(v: unknown): Record<string, number> {
  if (!isObj(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v)) if (isNum(n) && n >= 0) out[k] = Math.floor(n);
  return out;
}

/** Field-level read shared by every version: keeps each valid record, drops only malformed ones. */
function readFields(p: Obj): SaveData {
  const calibrationHistory = Array.isArray(p.calibrationHistory)
    ? p.calibrationHistory.map(forecastOf).filter((f): f is ForecastEntry => f !== null).slice(0, MAX_FORECASTS)
    : [];
  const lessons = Array.isArray(p.lessons) ? p.lessons.map(lessonOf).filter((l): l is LessonCard => l !== null) : [];
  const runs = Array.isArray(p.runs) ? p.runs.map(runOf).filter((r): r is RunSummary => r !== null).slice(0, MAX_RUNS) : [];
  const save: SaveData = { schemaVersion: SAVE_SCHEMA_VERSION, lessons, runs, drillCounters: countersOf(p.drillCounters), playbookNudgeDismissed: p.playbookNudgeDismissed === true, calibrationHistory };
  // GS-701 optional fields: only present when stored, so a save without them round-trips with the same shape.
  if (isObj(p.profile)) save.profile = profileOf(p.profile);
  if (p.onboardingDismissed === true) save.onboardingDismissed = true;
  return save;
}

/** v0 is every save written before GS-501: no schemaVersion field (GS-301+ builds wrote a fixed `version: 1` tag, GS-201 also lacked the Playbook flag). */
function migrateV0(p: Obj): SaveData {
  return { ...readFields(p), calibrationHistory: [] };
}

/** v1 (GS-501) had no calibration history; forecasting starts empty. */
function migrateV1(p: Obj): SaveData {
  return { ...readFields(p), calibrationHistory: [] };
}

/**
 * Turns whatever is in storage (a JSON string, a parsed value, null) into a valid current-version save.
 * Unreadable or unknown data falls back to an empty save, so a bad payload can never crash boot.
 */
export function migrateSavedStateWithOrigin(raw: unknown): MigrationResult {
  let value: unknown = raw;
  if (value === null || value === undefined || value === "") return { save: emptySave(), from: "empty" };
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return { save: emptySave(), from: "corrupt" };
    }
  }
  if (!isObj(value)) return { save: emptySave(), from: "corrupt" };
  const v = value.schemaVersion;
  if (v === undefined) return { save: migrateV0(value), from: 0 };
  if (v === 1) return { save: migrateV1(value), from: 1 };
  if (v === 2) return { save: readFields(value), from: 2 };
  if (isNum(v) && v > SAVE_SCHEMA_VERSION) return { save: emptySave(), from: "future" };
  return { save: emptySave(), from: "corrupt" };
}

export function migrateSavedState(raw: unknown): SaveData {
  return migrateSavedStateWithOrigin(raw).save;
}

export function loadSave(store: KeyValueStore = defaultStore()): SaveData {
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return emptySave();
  }
  return migrateSavedState(raw);
}

export function writeSave(data: SaveData, store: KeyValueStore = defaultStore()): void {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* quota or blocked: the game keeps working without persistence */
  }
}
