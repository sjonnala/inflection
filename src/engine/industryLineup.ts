// GS-801 Identifying Industries drill rules (the rule of three). Guesses are checked only in groups of exactly three
// new columns: when all three are right they lock, otherwise the answer is "Not all three match" and nothing says which
// one is wrong. Solving all nine pays a one-time +150 XP and mastery credit. Pure and deterministic.
import { upgradeMastery, type MasteryMap } from "../domain/mastery";
import type { ProgressionState } from "../domain/progression";
import { emptyLineup, type LineupProgress } from "../domain/blindSession";
import {
  answerOf, COLUMN_IDS, isColumnId, isIndustryId, LINEUP_CONCEPT_IDS, LINEUP_GROUP_SIZE, LINEUP_XP, type ColumnId, type IndustryId,
} from "../domain/industryLineup";
import { grantXp, type AwardResult } from "./progressionEngine";

export type LineupOutcome = "locked" | "mismatch" | "invalid";

export interface LineupCheck {
  outcome: LineupOutcome;
  progress: LineupProgress;
  message: string;
  /** True only on the check that locked the ninth column. */
  justSolved: boolean;
}

/** Guesses keyed by column; a drill check takes exactly three, all for unlocked columns, all different industries. */
export type LineupGuesses = Partial<Record<ColumnId, IndustryId>>;

export function validateGroup(progress: LineupProgress, guesses: LineupGuesses): LineupCheck {
  const entries = Object.entries(guesses).filter(([c, i]) => isColumnId(c) && isIndustryId(i)) as [ColumnId, IndustryId][];
  const invalid = (message: string): LineupCheck => ({ outcome: "invalid", progress, message, justSolved: false });
  if (progress.solved) return invalid("The lineup is already solved.");
  if (entries.length !== Object.keys(guesses).length || entries.length !== LINEUP_GROUP_SIZE) return invalid("Pick exactly three new columns to check.");
  if (entries.some(([c]) => progress.locked[c] !== undefined)) return invalid("Locked columns are already confirmed; pick three open ones.");
  const lockedIndustries = new Set(Object.values(progress.locked));
  const picked = entries.map(([, i]) => i);
  if (new Set(picked).size !== picked.length || picked.some((i) => lockedIndustries.has(i))) return invalid("Each industry fits exactly one column.");
  const attempts = progress.attempts + 1;
  if (!entries.every(([c, i]) => answerOf(c) === i)) {
    return { outcome: "mismatch", progress: { ...progress, attempts }, message: "Not all three match.", justSolved: false };
  }
  const locked = { ...progress.locked, ...Object.fromEntries(entries) };
  const solved = COLUMN_IDS.every((c) => locked[c] !== undefined);
  return {
    outcome: "locked", progress: { ...progress, locked, attempts, solved }, message: solved ? "All nine locked." : "All three match. Locked.", justSolved: solved,
  };
}

export const lockedCount = (p: LineupProgress): number => COLUMN_IDS.filter((c) => p.locked[c] !== undefined).length;

export interface LineupReward {
  progress: LineupProgress;
  progression: ProgressionState;
  conceptMastery: MasteryMap;
  award: AwardResult;
}

/**
 * Pays the solved drill once per slot: +150 XP (reason forensic_drill) and mastery on the ratio and working-capital
 * concepts. A second call on a paid lineup pays nothing and returns the inputs unchanged.
 */
export function rewardLineup(progress: LineupProgress, progression: ProgressionState, mastery: MasteryMap, knownIds: ReadonlySet<string>): LineupReward {
  if (!progress.solved || progress.paid) return { progress, progression, conceptMastery: mastery, award: { progression, awarded: 0, lines: [], rankUp: null } };
  const award = grantXp(progression, [{ reason: "forensic_drill", amount: LINEUP_XP, detail: "Identifying Industries solved" }]);
  let conceptMastery = mastery;
  for (const id of LINEUP_CONCEPT_IDS) if (knownIds.has(id)) conceptMastery = upgradeMastery(conceptMastery, id, "mastered");
  return { progress: { ...progress, paid: true }, progression: award.progression, conceptMastery, award };
}

export const freshLineup = emptyLineup;
