// Field-level parsers for persisted records, and the GS-702 profile slot. Pure: no storage, no clock, never throws.
// Each parser keeps a valid record and drops a malformed one, so one bad entry never costs the rest of a save.
import { dailyTapeOf, type DailyTapeProgress } from "../domain/dailyTape";
import { MAX_FORECASTS, type ForecastEntry } from "../domain/calibration";
import { blindChairOf, type BlindChairProgress } from "../domain/blindSession";
import { campaignOf, type CampaignProgress } from "../domain/campaign";
import { defaultProfile, profileOf, type PlayerProfile } from "../domain/character";
import { KB_IDS } from "../domain/kb";
import { masteryOf, type MasteryMap } from "../domain/mastery";
import { emptyProgression, progressionOf, type ProgressionState } from "../domain/progression";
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

export const MAX_RUNS = 50;

export type SlotId = "slot-1" | "slot-2" | "slot-3";
export const SLOT_IDS: readonly SlotId[] = ["slot-1", "slot-2", "slot-3"];
export function isSlotId(v: unknown): v is SlotId {
  return typeof v === "string" && (SLOT_IDS as readonly string[]).includes(v);
}

/** One isolated player profile: who they are, what they earned and what they played. */
export interface SlotData {
  slotId: SlotId;
  profile: PlayerProfile;
  progression: ProgressionState;
  /** 106-concept mastery map (sparse: absent means unseen). */
  conceptMastery: MasteryMap;
  /** Newest first, capped at MAX_RUNS. */
  recentRuns: RunSummary[];
  lessonCards: LessonCard[];
  /** Scored survival forecasts, newest first, capped at MAX_FORECASTS. */
  calibrationHistory: ForecastEntry[];
  /** Case Gym drill numbering per scenario. */
  drillCounters: Record<string, number>;
  /**
   * GS-703 campaign progress (Free Play flag, paid quest keys, achievements). Optional and absent until first used, so
   * every v3 save, golden saves included, loads and round-trips byte-for-byte with no schema bump.
   */
  campaign?: CampaignProgress;
  /**
   * GS-801 Blind Chair runs (bracketed calibration records) and Identifying Industries progress. Optional and absent
   * until first used, exactly like campaign, so SAVE_SCHEMA_VERSION stays 3 and every golden save round-trips unchanged.
   */
  blindChair?: BlindChairProgress;
  /** GS-802 Daily Tape plays and streak. Optional and absent until the first play, exactly like campaign and blindChair. */
  dailyTape?: DailyTapeProgress;
}

export function emptySlot(slotId: SlotId): SlotData {
  return {
    slotId, profile: defaultProfile(), progression: emptyProgression(), conceptMastery: {}, recentRuns: [], lessonCards: [],
    calibrationHistory: [], drillCounters: {},
  };
}

/** A slot nobody has played or set up yet (the switcher labels it Empty). */
export function slotIsEmpty(s: SlotData): boolean {
  const d = defaultProfile();
  const p = s.profile;
  return s.progression.totalXp === 0 && s.recentRuns.length === 0 && s.lessonCards.length === 0 && Object.keys(s.conceptMastery).length === 0
    && p.displayName === d.displayName && p.avatarId === null && p.roleId === null;
}

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPct = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 100;

export function lessonOf(v: unknown): LessonCard | null {
  if (!isObj(v)) return null;
  const { id, scenarioId, conceptId, lesson, triggerSignal, checkpointId, turn } = v;
  if (!isStr(id) || !isStr(scenarioId) || !isStr(conceptId) || !isStr(lesson) || !isStr(checkpointId) || !isNum(turn)) return null;
  return { id, scenarioId, conceptId, lesson, triggerSignal: isStr(triggerSignal) ? triggerSignal : "", checkpointId, turn };
}

export function runOf(v: unknown): RunSummary | null {
  if (!isObj(v)) return null;
  const { id, scenarioId, checkpointId, difficulty, status, finalMeter, outcome, decisionQuality, at } = v;
  if (!isStr(id) || !isStr(scenarioId) || !isStr(checkpointId) || !isStr(status)) return null;
  if (!isNum(finalMeter) || !isNum(outcome) || !isNum(decisionQuality)) return null;
  return { id, scenarioId, checkpointId, difficulty: isStr(difficulty) ? difficulty : "standard", status, finalMeter, outcome, decisionQuality, at: isStr(at) ? at : "" };
}

export function forecastOf(v: unknown): ForecastEntry | null {
  if (!isObj(v)) return null;
  const { scenarioId, checkpointId, turn, predictedSurvivalPct, actualSurvivalRatePct, survivedBinary, recordedAt } = v;
  if (!isStr(scenarioId) || !isStr(checkpointId) || !isNum(turn)) return null;
  if (!isPct(predictedSurvivalPct) || !isPct(actualSurvivalRatePct) || (survivedBinary !== 0 && survivedBinary !== 1)) return null;
  return { scenarioId, checkpointId, turn, predictedSurvivalPct, actualSurvivalRatePct, survivedBinary, recordedAt: isStr(recordedAt) ? recordedAt : "" };
}

export function countersOf(v: unknown): Record<string, number> {
  if (!isObj(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v)) if (isNum(n) && n >= 0) out[k] = Math.floor(n);
  return out;
}

const listOf = <T>(v: unknown, parse: (x: unknown) => T | null, max: number): T[] =>
  Array.isArray(v) ? v.map(parse).filter((x): x is T => x !== null).slice(0, max) : [];

export const lessonsOf = (v: unknown): LessonCard[] => listOf(v, lessonOf, Number.MAX_SAFE_INTEGER);
export const runsOf = (v: unknown): RunSummary[] => listOf(v, runOf, MAX_RUNS);
export const forecastsOf = (v: unknown): ForecastEntry[] => listOf(v, forecastOf, MAX_FORECASTS);

/** Parses a v3 slot record field by field into the given slot id. */
export function slotOf(v: unknown, slotId: SlotId): SlotData {
  if (!isObj(v)) return emptySlot(slotId);
  return {
    slotId,
    profile: isObj(v.profile) ? profileOf(v.profile) : defaultProfile(),
    progression: progressionOf(v.progression),
    conceptMastery: masteryOf(v.conceptMastery, KB_IDS),
    recentRuns: runsOf(v.recentRuns),
    lessonCards: lessonsOf(v.lessonCards),
    calibrationHistory: forecastsOf(v.calibrationHistory),
    drillCounters: countersOf(v.drillCounters),
    ...(isObj(v.campaign) ? { campaign: campaignOf(v.campaign) } : {}),
    ...(isObj(v.blindChair) ? { blindChair: blindChairOf(v.blindChair) } : {}),
    ...(isObj(v.dailyTape) ? { dailyTape: dailyTapeOf(v.dailyTape) } : {}),
  };
}
