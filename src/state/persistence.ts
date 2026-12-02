// localStorage persistence for profile slots, runs and Lesson Cards. Every access is guarded: private windows,
// blocked storage and tests (no window) fall back to an in-memory copy.
// GS-501: saves carry an explicit schemaVersion and every read goes through migrateSavedState, a pure function that
// never throws. Golden saves for each version live in src/test/fixtures/ and must never be deleted (docs/TRAPS.md).
// GS-601: schema v2 adds calibrationHistory (scored survival forecasts). v0 and v1 saves migrate with an empty history.
// GS-701: v2 gains two optional fields, profile and onboardingDismissed.
// GS-702: schema v3 holds three isolated profile slots (profile, progression, mastery, runs, lessons, forecasts) plus
// an active slot id. A v0, v1 or v2 save migrates whole into slot-1; slot-2 and slot-3 start empty. One slot exports to
// and imports from validated JSON text.
import { defaultProfile, profileOf } from "../domain/character";
import { emptyProgression } from "../domain/progression";
import {
  countersOf, emptySlot, forecastsOf, isObj, isSlotId, lessonsOf, runsOf, slotOf, SLOT_IDS, type SlotData, type SlotId,
} from "./saveRecords";

export { MAX_RUNS, SLOT_IDS, emptySlot, slotIsEmpty, type RunSummary, type SlotData, type SlotId } from "./saveRecords";

/** Bump when SaveData changes shape, add a migration step below and check in a golden save for the old version. */
export const SAVE_SCHEMA_VERSION = 3;

export interface SaveData {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  activeSlotId: SlotId;
  /** All three slots are always present; an unused slot holds emptySlot(). */
  slots: Record<SlotId, SlotData>;
  /** The Lobby's "60-Second Playbook" nudge stays hidden once dismissed (device-wide, not per slot). */
  playbookNudgeDismissed: boolean;
  /** The Lobby's first-visit onboarding panel stays hidden once dismissed (device-wide). */
  onboardingDismissed: boolean;
}

/** The key never changes with the schema; the version lives inside the payload so old saves are found and migrated. */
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

const emptySlots = (): Record<SlotId, SlotData> => ({ "slot-1": emptySlot("slot-1"), "slot-2": emptySlot("slot-2"), "slot-3": emptySlot("slot-3") });

export function emptySave(): SaveData {
  return { schemaVersion: SAVE_SCHEMA_VERSION, activeSlotId: "slot-1", slots: emptySlots(), playbookNudgeDismissed: false, onboardingDismissed: false };
}

/** The slot the player is using now. */
export function activeSlot(save: SaveData): SlotData {
  return save.slots[save.activeSlotId];
}

/** Returns a save with the active slot replaced by fn's result. */
export function updateActiveSlot(save: SaveData, fn: (slot: SlotData) => SlotData): SaveData {
  const id = save.activeSlotId;
  return { ...save, slots: { ...save.slots, [id]: { ...fn(save.slots[id]), slotId: id } } };
}

// ---------- Migration (pure, deterministic, never throws) ----------

/** Where a migrated save came from: a known schema version, nothing stored, unreadable data, or a newer build. */
export type SaveOrigin = 0 | 1 | 2 | 3 | "empty" | "corrupt" | "future";

export interface MigrationResult {
  save: SaveData;
  from: SaveOrigin;
}

type Obj = Record<string, unknown>;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * v0, v1 and v2 were single-profile saves. Their records move into slot-1 unchanged; progression and mastery start
 * empty (earlier play is not retro-paid XP). v0 and v1 never had forecasts, so their history starts empty.
 */
function migrateLegacy(p: Obj, withForecasts: boolean): SaveData {
  const slot1: SlotData = {
    ...emptySlot("slot-1"),
    profile: isObj(p.profile) ? profileOf(p.profile) : defaultProfile(),
    progression: emptyProgression(),
    recentRuns: runsOf(p.runs),
    lessonCards: lessonsOf(p.lessons),
    calibrationHistory: withForecasts ? forecastsOf(p.calibrationHistory) : [],
    drillCounters: countersOf(p.drillCounters),
  };
  return { ...emptySave(), slots: { ...emptySlots(), "slot-1": slot1 }, playbookNudgeDismissed: p.playbookNudgeDismissed === true, onboardingDismissed: p.onboardingDismissed === true };
}

function readV3(p: Obj): SaveData {
  const raw = isObj(p.slots) ? p.slots : {};
  const slots = emptySlots();
  for (const id of SLOT_IDS) slots[id] = slotOf(raw[id], id);
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    activeSlotId: isSlotId(p.activeSlotId) ? p.activeSlotId : "slot-1",
    slots,
    playbookNudgeDismissed: p.playbookNudgeDismissed === true,
    onboardingDismissed: p.onboardingDismissed === true,
  };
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
  if (v === undefined) return { save: migrateLegacy(value, false), from: 0 };
  if (v === 1) return { save: migrateLegacy(value, false), from: 1 };
  if (v === 2) return { save: migrateLegacy(value, true), from: 2 };
  if (v === 3) return { save: readV3(value), from: 3 };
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

// ---------- Export / Import of one slot (GS-702) ----------

export const PROFILE_EXPORT_FORMAT = "inflection.profile";
/** Imports larger than this are refused before parsing. */
export const MAX_IMPORT_CHARS = 512 * 1024;

export interface SlotExport {
  format: typeof PROFILE_EXPORT_FORMAT;
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  exportedAt: string;
  slot: SlotData;
}

/** The active slot as portable JSON text. */
export function exportActiveSlotJson(save: SaveData, exportedAt = ""): string {
  const doc: SlotExport = { format: PROFILE_EXPORT_FORMAT, schemaVersion: SAVE_SCHEMA_VERSION, exportedAt, slot: activeSlot(save) };
  return JSON.stringify(doc, null, 2);
}

export type ImportResult = { ok: true; save: SaveData } | { ok: false; error: string };

/**
 * Strict import into the active slot: the document must be a v3 Inflection profile export of sane size, with an
 * object slot that carries a profile and a progression. Records inside it are then sanitized field by field (unknown
 * concept ids, out-of-range XP and locked perks are dropped), so a hand-edited file can never corrupt the save.
 */
export function importSlotJson(save: SaveData, jsonText: string): ImportResult {
  if (typeof jsonText !== "string" || jsonText.trim() === "") return { ok: false, error: "The file is empty." };
  if (jsonText.length > MAX_IMPORT_CHARS) return { ok: false, error: "The file is too large to be an Inflection profile." };
  let doc: unknown;
  try {
    doc = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  if (!isObj(doc) || doc.format !== PROFILE_EXPORT_FORMAT) return { ok: false, error: "The file is not an Inflection profile export." };
  if (doc.schemaVersion !== SAVE_SCHEMA_VERSION) return { ok: false, error: "The profile was exported by a different version of Inflection." };
  const slot = doc.slot;
  if (!isObj(slot) || !isObj(slot.profile) || !isObj(slot.progression)) return { ok: false, error: "The profile export is missing its profile or progression." };
  const parsed = slotOf(slot, save.activeSlotId);
  return { ok: true, save: { ...save, slots: { ...save.slots, [save.activeSlotId]: parsed } } };
}
