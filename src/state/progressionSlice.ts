// GS-702: the store's progression steps as pure functions over one profile slot. The store calls these at three
// moments (a turn resolves, a run finishes, a concept popover opens), persists the returned slot and publishes the
// returned award on the event bus. Pure: no storage, no clock, no React.
import type { ForecastEntry } from "../domain/calibration";
import { KB_IDS } from "../domain/kb";
import type { Scenario, TurnRecord } from "../domain/types";
import { runFingerprint } from "../engine/commandLog";
import {
  awardConceptReview, awardRunXp, masteryFromReview, masteryFromTurn, runAwardKey, runXpBreakdown, type AwardResult, type RankUp, type XpLine,
} from "../engine/progressionEngine";
import type { Run } from "../engine/run";
import type { SlotData } from "./saveRecords";

/** What the Post-Mortem shows about the XP of the run that just finished. */
export interface RunXpSummary {
  /** The itemized breakdown the run is worth. */
  lines: XpLine[];
  total: number;
  /** XP actually paid: equal to total, or 0 when this identical run had already been paid. */
  awarded: number;
  alreadyPaid: boolean;
  rankUp: RankUp | null;
  totalXpAfter: number;
}

export interface RunSettlement {
  slot: SlotData;
  award: AwardResult;
  summary: RunXpSummary;
}

export interface SettleRunInput {
  scenario: Scenario;
  run: Run;
  decisionQuality: number;
  forecast: ForecastEntry | null;
  seed: number;
  difficulty: string;
}

/** Pays a finished run's XP into the slot (once per identical run) and records a first completion. */
export function settleRun(slot: SlotData, a: SettleRunInput): RunSettlement {
  const p = slot.progression;
  const breakdown = runXpBreakdown({
    scenario: a.scenario, turns: a.run.turns, status: a.run.status, decisionQuality: a.decisionQuality, forecast: a.forecast,
    firstCompletion: !p.completedScenarios.includes(a.scenario.id), role: a.run.role,
  });
  const key = runAwardKey(a.scenario.id, a.run.checkpoint.id, a.seed, a.difficulty, runFingerprint(a.run));
  const award = awardRunXp(p, key, breakdown, a.scenario.id, a.run.status === "won");
  const alreadyPaid = award.awarded === 0 && breakdown.total > 0;
  return {
    slot: { ...slot, progression: award.progression },
    award,
    summary: { lines: breakdown.lines, total: breakdown.total, awarded: award.awarded, alreadyPaid, rankUp: award.rankUp, totalXpAfter: award.progression.totalXp },
  };
}

/** Concepts cited by a resolved turn's moves become applied, or mastered when the move landed. */
export function settleTurnMastery(slot: SlotData, scenario: Scenario, rec: TurnRecord): SlotData {
  const conceptMastery = masteryFromTurn(slot.conceptMastery, scenario, rec, KB_IDS);
  return conceptMastery === slot.conceptMastery ? slot : { ...slot, conceptMastery };
}

/** A concept popover opened: mastery reaches reviewed, and the first review of a known concept pays +15 XP. */
export function settleReview(slot: SlotData, conceptId: string): { slot: SlotData; award: AwardResult } {
  const award = awardConceptReview(slot.progression, conceptId, KB_IDS);
  const conceptMastery = masteryFromReview(slot.conceptMastery, conceptId, KB_IDS);
  return { slot: { ...slot, progression: award.progression, conceptMastery }, award };
}
