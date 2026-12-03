// GS-802 Daily Tape: a two-minute daily habit loop. Pure types, constants and a strict parser: no React, DOM, clock
// or storage. The day's challenge is built in src/engine/dailyTape.ts from the date string alone; this file holds what
// a slot keeps (one play per calendar day, the streak) so the save stays on SAVE_SCHEMA_VERSION 3 as an optional
// slot field that is absent until the first play, exactly like campaign and blindChair.

/** XP the first play of each calendar day earns. A second play on the same day earns nothing. */
export const DAILY_TAPE_XP = 40;
/** Plays a slot keeps, newest first. */
export const MAX_DAILY_PLAYS = 60;

export interface DailyTapePlay {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** The player's REAL outcome probability, 0-100. */
  pct: number;
  outcome: 0 | 1;
  brier: number;
  /** Fixture id and checkpoint of the period played (kept for the record, never shown before the reveal). */
  caseId: string;
  checkpointId: string;
  /** Streak after this play. */
  streak: number;
}

export interface DailyTapeProgress {
  /** Date of the last play, or null before the first. */
  lastDate: string | null;
  streak: number;
  bestStreak: number;
  plays: DailyTapePlay[];
}

export const emptyDailyTape = (): DailyTapeProgress => ({ lastDate: null, streak: 0, bestStreak: 0, plays: [] });

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date in YYYY-MM-DD form. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function playOf(v: unknown): DailyTapePlay | null {
  if (!isObj(v) || !isIsoDate(v.date) || !isStr(v.caseId) || !isStr(v.checkpointId)) return null;
  if (typeof v.pct !== "number" || !Number.isFinite(v.pct) || v.pct < 0 || v.pct > 100) return null;
  if (v.outcome !== 0 && v.outcome !== 1) return null;
  if (typeof v.brier !== "number" || !Number.isFinite(v.brier) || v.brier < 0 || v.brier > 1) return null;
  if (!isCount(v.streak)) return null;
  return { date: v.date, pct: v.pct, outcome: v.outcome, brier: v.brier, caseId: v.caseId, checkpointId: v.checkpointId, streak: v.streak };
}

/** Parses a saved Daily Tape record field by field; anything malformed falls back to an empty or shorter record. */
export function dailyTapeOf(v: unknown): DailyTapeProgress {
  if (!isObj(v)) return emptyDailyTape();
  const seen = new Set<string>();
  const plays = (Array.isArray(v.plays) ? v.plays.map(playOf) : [])
    .filter((p): p is DailyTapePlay => p !== null && !seen.has(p.date) && (seen.add(p.date), true))
    .slice(0, MAX_DAILY_PLAYS);
  const streak = isCount(v.streak) ? v.streak : 0;
  return {
    lastDate: isIsoDate(v.lastDate) ? v.lastDate : null,
    streak,
    bestStreak: Math.max(streak, isCount(v.bestStreak) ? v.bestStreak : 0),
    plays,
  };
}
