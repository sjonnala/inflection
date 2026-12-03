// GS-802 Daily Tape engine. Pure TypeScript: no React, DOM, storage or clock of its own (the caller passes the date).
// The day's challenge is seeded from the YYYY-MM-DD string alone and drawn from the checkpoints of the playable
// scenarios. Every line the player sees before answering is generated from fixture numbers (meter, review line,
// competitor and capital climate, an outside event's deltas, runway or EVA residual): no company name, title, period
// label, event title or currency figure ever appears, so the challenge cannot spoil itself or a Blind Chair case.
import { emptyDailyTape, MAX_DAILY_PLAYS, type DailyTapePlay, type DailyTapeProgress } from "../domain/dailyTape";
import type { Archetype, Checkpoint, EventCard, Scenario } from "../domain/types";
import { describeDeltas, fnv1a } from "./panelEngine";
import { meterOf, runwayTurns } from "./run";

/** One playable case as the Daily Tape reads it (built from the registry by the caller). */
export interface TapeSource {
  id: string;
  name: string;
  years: string;
  lesson: string;
  conceptId: string;
  scenario: Scenario;
}

export interface TapePeriod {
  caseId: string;
  checkpointId: string;
  turn: number;
}

/** Every checkpoint of every source, in a stable order (case id, then turn). */
export function tapePeriods(sources: readonly TapeSource[]): TapePeriod[] {
  return [...sources].sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((s) => s.scenario.checkpoints.map((c) => ({ caseId: s.id, checkpointId: c.id, turn: c.turn })));
}

/** The day's period: a hash of the date string into the period list. */
export function periodFor(date: string, periods: readonly TapePeriod[]): TapePeriod {
  if (periods.length === 0) throw new Error("Daily Tape has no periods");
  return periods[fnv1a(`daily-tape|${date}`) % periods.length];
}

export const QUESTION: Record<Archetype, string> = {
  graveyard_reversal: "Did the core product survive the cycle?",
  contrarian_gauntlet: "Did this firm remain an independent going concern through the next 3 years?",
};

/**
 * The REAL answer per track: the original six Turnaround Cases' products were shut, sold or wound down; every Contrarian
 * Gauntlet firm came through independent. panelAndDaily.test.ts checks this against each Blind Chair overlay's realOutcome.
 */
export const REAL_OUTCOME: Record<Archetype, 0 | 1> = { graveyard_reversal: 0, contrarian_gauntlet: 1 };

/**
 * GS-803: per-case exceptions to the track rule. Chegg is a Turnaround Case whose core study product was still sold at
 * the end of the case window (H1 2025, during its strategic review), so its REAL answer to the track question is yes.
 */
export const REAL_OUTCOME_OVERRIDE: Readonly<Record<string, 0 | 1>> = { chegg: 1 };

/** The REAL answer for one case: its override if it has one, else its track's. */
export const realOutcomeOf = (caseId: string, archetype: Archetype): 0 | 1 => REAL_OUTCOME_OVERRIDE[caseId] ?? REAL_OUTCOME[archetype];

export interface DailyChallenge {
  date: string;
  /** "Period 3 of 10". */
  header: string;
  briefing: string;
  weakSignal: string;
  clues: [string, string];
  question: string;
}

export interface DailyReveal {
  outcome: 0 | 1;
  /** Two sentences: who it was and what happened, then the lesson. */
  sentences: [string, string];
  conceptId: string;
  caseId: string;
  checkpointId: string;
}

const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();
const level = (v: number): string => (v >= 70 ? "high" : v >= 40 ? "moderate" : "low");
const climate = (v: number): string => (v >= 70 ? "open" : v >= 40 ? "neutral" : "tight");
const weight = (e: EventCard): number => Object.values(e.deltas).reduce((a, v) => a + Math.abs(v ?? 0), 0);

const MODE_NOUN: Record<Scenario["mode"], string> = {
  corporate_gm: "A product unit inside a larger company, answering to an internal sponsor",
  startup_ceo: "A company answering to its own board and living on its own cash",
};

function signalOf(sc: Scenario, turn: number): string {
  const top = (es: EventCard[]): EventCard | undefined => [...es].sort((a, b) => weight(b) - weight(a) || a.id.localeCompare(b.id))[0];
  const now = top(sc.events.filter((e) => e.turn === turn));
  if (now) return `An outside event this period is expected to move ${describeDeltas(now.deltas)}${now.tier === "influenceable" ? ", though spent political capital could soften it" : ""}.`;
  const later = sc.events.filter((e) => e.turn > turn);
  if (later.length > 0) {
    const t = Math.min(...later.map((e) => e.turn));
    const next = top(later.filter((e) => e.turn === t));
    if (next) return `${t - turn === 1 ? "One period" : `${t - turn} periods`} out, an outside event is expected to move ${describeDeltas(next.deltas)}.`;
  }
  return "No outside event is scheduled; the signal is in the trend of the meters themselves.";
}

function cluesOf(sc: Scenario, cp: Checkpoint): [string, string] {
  const s = cp.state;
  const rw = runwayTurns(sc, s);
  const eva = sc.killMeter.eva;
  if (rw !== null) return [`Cash covers ${fmt(rw)} periods of burn at the current rate.`, `Board confidence sits at ${fmt(s.boardConfidence)} of 100.`];
  const residual = eva ? s.strategicValue - eva.capitalChargePerHead * s.team : s.strategicValue;
  return [`The EVA residual is ${fmt(residual)} after the capital charge on a team of ${fmt(s.team)}.`, `Sponsor support sits at ${fmt(s.sponsorSupport)} of 100.`];
}

/** The day's challenge and its answer. Pure: the same date and sources always give the same words. */
export function buildDaily(date: string, sources: readonly TapeSource[]): { challenge: DailyChallenge; reveal: DailyReveal } {
  const p = periodFor(date, tapePeriods(sources));
  const src = sources.find((s) => s.id === p.caseId);
  if (!src) throw new Error(`Daily Tape source ${p.caseId} missing`);
  const sc = src.scenario;
  const cp = sc.checkpoints.find((c) => c.id === p.checkpointId) ?? sc.checkpoints[0];
  const macro = sc.macro.find((m) => m.turn === cp.turn) ?? sc.macro[0];
  const meter = meterOf(sc, cp.state);
  const briefing = `${MODE_NOUN[sc.mode]} is at period ${cp.turn} of ${sc.turns}. Its kill meter reads ${fmt(meter)} against a review line of ${sc.killMeter.threshold}. `
    + `Competitor pressure is ${level(macro.competitorPulse)} (${macro.competitorPulse} of 100) and the capital climate is ${climate(macro.adVcClimate)} (${macro.adVcClimate} of 100).`;
  const outcome = realOutcomeOf(src.id, sc.archetype);
  const what = sc.archetype === "graveyard_reversal"
    ? (outcome ? "the core product came through the cycle." : "the core product did not survive the cycle.")
    : (outcome ? "the firm stayed independent and came through." : "the firm did not stay independent.");
  return {
    challenge: { date, header: `Period ${cp.turn} of ${sc.turns}`, briefing, weakSignal: signalOf(sc, cp.turn), clues: cluesOf(sc, cp), question: QUESTION[sc.archetype] },
    reveal: { outcome, sentences: [`This was ${src.name} (${src.years}), and ${what}`, src.lesson], conceptId: src.conceptId, caseId: src.id, checkpointId: cp.id },
  };
}

/** Every string the player sees before answering (for the zero-name leak test). */
export const challengeStrings = (c: DailyChallenge): string[] => [c.header, c.briefing, c.weakSignal, ...c.clues, c.question];

export const dailyBrier = (pct: number, outcome: 0 | 1): number => (pct / 100 - outcome) ** 2;

// ---------- Dates ----------

const pad = (n: number): string => n.toString().padStart(2, "0");

/** The local calendar date of a clock reading, YYYY-MM-DD. */
export const localDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The calendar day before an ISO date. */
export function previousDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// ---------- Streak and share card ----------

export const playOn = (p: DailyTapeProgress, date: string): DailyTapePlay | null => p.plays.find((x) => x.date === date) ?? null;

/**
 * Records the day's play. A date already played returns the progress unchanged with isNew false (no second XP).
 * The streak grows when the last play was the day before and restarts at 1 otherwise.
 */
export function recordPlay(p: DailyTapeProgress | undefined, play: Omit<DailyTapePlay, "streak">): { progress: DailyTapeProgress; play: DailyTapePlay; isNew: boolean } {
  const cur = p ?? emptyDailyTape();
  const existing = playOn(cur, play.date);
  if (existing) return { progress: cur, play: existing, isNew: false };
  const streak = cur.lastDate !== null && cur.lastDate === previousDate(play.date) ? cur.streak + 1 : 1;
  const full: DailyTapePlay = { ...play, streak };
  const lastDate = cur.lastDate !== null && cur.lastDate > play.date ? cur.lastDate : play.date;
  return {
    progress: { lastDate, streak: lastDate === play.date ? streak : cur.streak, bestStreak: Math.max(cur.bestStreak, streak), plays: [full, ...cur.plays].slice(0, MAX_DAILY_PLAYS) },
    play: full,
    isNew: true,
  };
}

/** Streak to show today: the saved streak if the last play was today or yesterday, else 0 (it has lapsed). */
export function liveStreak(p: DailyTapeProgress, today: string): number {
  return p.lastDate === today || p.lastDate === previousDate(today) ? p.streak : 0;
}

/** Spoiler-free share text: date, Brier, streak and a ten-cell skill bar. No company, period or outcome. */
export function dailyShareCard(date: string, brier: number, streak: number): string {
  const filled = Math.max(0, Math.min(10, Math.round((1 - brier) * 10)));
  return [`Inflection · Daily Tape #${date} · Brier ${brier.toFixed(2)} · Streak ${streak}`, `Skill [${"#".repeat(filled)}${"-".repeat(10 - filled)}]`].join("\n");
}
