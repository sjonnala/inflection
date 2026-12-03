// GS-802 Daily Tape: the store's actions and selector for the two-minute daily habit loop, kept apart from store.ts.
// The day comes from the store's injectable clock (local calendar date), so tests and SDK hosts are deterministic.
// One play per calendar day: the first earns DAILY_TAPE_XP and moves the streak; a second play the same day returns
// the first one and pays nothing. The streak lives on the slot as an optional field (SAVE_SCHEMA_VERSION stays 3).
import { SCENARIO_REGISTRY } from "../data/registry";
import { clampPct } from "../domain/calibration";
import { DAILY_TAPE_XP, emptyDailyTape, type DailyTapePlay, type DailyTapeProgress } from "../domain/dailyTape";
import {
  buildDaily, dailyBrier, dailyShareCard, liveStreak, localDate, playOn, recordPlay, type DailyChallenge, type DailyReveal, type TapeSource,
} from "../engine/dailyTape";
import { grantXp } from "../engine/progressionEngine";
import type { BlindContext } from "./blindChairSlice";
import { activeSlot } from "./persistence";
import type { SlotData } from "./saveRecords";
import type { BaseScreen, GameState } from "./store";

/** Every playable case with a lesson concept, in registry order. */
export const TAPE_SOURCES: readonly TapeSource[] = SCENARIO_REGISTRY.flatMap((e) =>
  e.scenario && e.meta.playable && e.meta.lessonConceptId
    ? [{ id: e.meta.id, name: e.meta.name, years: e.meta.years, lesson: e.meta.lesson, conceptId: e.meta.lessonConceptId, scenario: e.scenario }]
    : []);

export const slotDailyTape = (s: SlotData): DailyTapeProgress => s.dailyTape ?? emptyDailyTape();

export interface DailyTapeActions {
  /** Opens the Daily Tape screen on today's date (from the store clock). */
  openDailyTape(): void;
  /** Moves dailyDate to the clock's date without changing screens (the SDK and the Lobby badge after midnight). */
  syncDailyDate(): void;
  closeDailyTape(): void;
  /** Submits today's 0-100% REAL outcome prediction. A repeat the same day returns the first play and pays nothing. */
  playDailyTape(pct: number): DailyTapePlay | null;
}

export function createDailyTapeActions(ctx: BlindContext, clock: () => Date): DailyTapeActions {
  const today = (): string => localDate(clock());
  return {
    openDailyTape() {
      const s = ctx.get();
      const date = today();
      if (s.screen === "tape") {
        if (s.dailyDate !== date) ctx.set({ dailyDate: date });
        return;
      }
      const back: BaseScreen = s.screen === "playbook" ? s.playbookReturn : s.screen === "drill" ? s.drillReturn : s.screen;
      ctx.set({ screen: "tape", dailyReturn: back, dailyDate: date, drawerOpen: false, notice: null });
    },
    syncDailyDate() {
      const date = today();
      if (ctx.get().dailyDate !== date) ctx.set({ dailyDate: date });
    },
    closeDailyTape() {
      const s = ctx.get();
      if (s.screen !== "tape") return;
      const back = s.dailyReturn;
      ctx.set({ screen: back !== "lobby" && !s.run ? "lobby" : back });
    },
    playDailyTape(pct) {
      const v = clampPct(pct);
      if (v === null) return null;
      const s = ctx.get();
      const date = today();
      // Past midnight the shown tape is yesterday's: roll over to today's rather than score the wrong day.
      if (s.dailyDate !== date) {
        ctx.set({ dailyDate: date, notice: "A new Daily Tape is out; this is today's." });
        return null;
      }
      const cur = slotDailyTape(ctx.slot());
      const done = playOn(cur, date);
      if (done) return done;
      const { reveal } = buildDaily(date, TAPE_SOURCES);
      const rounded = Math.round(v);
      const brier = dailyBrier(rounded, reveal.outcome);
      const res = recordPlay(cur, { date, pct: rounded, outcome: reveal.outcome, brier, caseId: reveal.caseId, checkpointId: reveal.checkpointId });
      const slot = ctx.slot();
      const before = slot.progression.totalXp;
      const award = grantXp(slot.progression, res.isNew ? [{ reason: "daily_tape", amount: DAILY_TAPE_XP, detail: `Daily Tape ${date}` }] : []);
      ctx.emit("DAILY_TAPE_PLAYED", { date, brier, streak: res.play.streak, xp: award.awarded });
      ctx.emitAward(before, award);
      ctx.saveSlot((x) => ({ ...x, progression: award.progression, dailyTape: res.progress }), { notice: null });
      return res.play;
    },
  };
}

export interface DailyView {
  date: string;
  challenge: DailyChallenge;
  /** Today's play, or null before the player answers. */
  play: DailyTapePlay | null;
  /** The answer and lesson, only once played. */
  reveal: DailyReveal | null;
  streak: number;
  bestStreak: number;
  shareCard: string | null;
  xp: number;
}

/** Today's tape as the screen shows it. Nothing past the question is exposed until the day is played. */
export function dailyView(s: GameState, sources: readonly TapeSource[] = TAPE_SOURCES): DailyView | null {
  const date = s.dailyDate;
  if (!date || sources.length === 0) return null;
  const { challenge, reveal } = buildDaily(date, sources);
  const p = slotDailyTape(activeSlot(s.save));
  const play = playOn(p, date);
  return {
    date, challenge, play, reveal: play ? reveal : null, streak: liveStreak(p, date), bestStreak: p.bestStreak,
    shareCard: play ? dailyShareCard(date, play.brier, play.streak) : null, xp: DAILY_TAPE_XP,
  };
}

/** Lobby and nav: today's streak and whether today is played (no challenge text). */
export function dailyBadge(s: GameState): { streak: number; played: boolean } {
  const p = slotDailyTape(activeSlot(s.save));
  return { streak: s.dailyDate ? liveStreak(p, s.dailyDate) : 0, played: !!s.dailyDate && playOn(p, s.dailyDate) !== null };
}
