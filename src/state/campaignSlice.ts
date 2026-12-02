// GS-703: the store's campaign and quest steps as pure functions over one profile slot. The store calls these when a
// run finishes (quests pay, achievements unlock) and when Free Play is toggled, then persists the returned slot and
// publishes the returned events. Pure: no storage, no clock, no React.
import { emptyCampaign, getAchievement, type AchievementId, type CampaignProgress } from "../domain/campaign";
import type { QuestId, QuestResult } from "../domain/quests";
import { campaignView, newAchievements, wonScenarios, type CampaignView } from "../engine/campaignEngine";
import { grantXp, type AwardResult } from "../engine/progressionEngine";
import { settleQuests, type QuestRunView } from "../engine/questEngine";
import type { RunXpSummary } from "./progressionSlice";
import type { SlotData } from "./saveRecords";

/** A slot's campaign record, or the empty default for a slot that never touched the campaign. */
export const slotCampaign = (s: SlotData): CampaignProgress => s.campaign ?? emptyCampaign();

/** The campaign picture for a slot; dev (?dev=1) opens every Act. */
export function slotCampaignView(s: SlotData, dev: boolean): CampaignView {
  return campaignView({
    totalXp: s.progression.totalXp,
    wonScenarioIds: wonScenarios(s.progression.completedScenarios, s.recentRuns),
    forecasts: s.calibrationHistory,
    freePlayUnlocked: slotCampaign(s).freePlayUnlocked,
    dev,
  });
}

export function withFreePlay(s: SlotData, on: boolean): SlotData {
  return { ...s, campaign: { ...slotCampaign(s), freePlayUnlocked: on } };
}

export interface QuestPayout {
  slot: SlotData;
  results: QuestResult[];
  award: AwardResult;
}

/** Final quest results for a finished run; completed quests pay once per (slot, scenarioId, questId). */
export function settleRunQuests(s: SlotData, ids: readonly QuestId[], view: QuestRunView): QuestPayout {
  const c = slotCampaign(s);
  const settled = settleQuests(ids, view, c.completedQuestKeys);
  const award = grantXp(s.progression, settled.lines);
  if (settled.newKeys.length === 0) return { slot: s, results: settled.results, award };
  return {
    slot: { ...s, progression: award.progression, campaign: { ...c, completedQuestKeys: [...c.completedQuestKeys, ...settled.newKeys] } },
    results: settled.results,
    award,
  };
}

/** Records achievements the slot now meets for the first time; returns them in order (each is announced once). */
export function settleAchievements(s: SlotData): { slot: SlotData; unlocked: AchievementId[] } {
  const c = slotCampaign(s);
  const unlocked = newAchievements(slotCampaignView(s, false), c.achievements);
  if (unlocked.length === 0) return { slot: s, unlocked };
  return { slot: { ...s, campaign: { ...c, achievements: [...c.achievements, ...unlocked] } }, unlocked };
}

/** Quest XP folds into the run's single award: lines, totals and one combined rank-up (from the first, to the last). */
export function combineAwards(run: AwardResult, quests: AwardResult): AwardResult {
  const from = run.rankUp?.from ?? quests.rankUp?.from;
  const to = quests.rankUp?.to ?? run.rankUp?.to;
  return {
    progression: quests.progression,
    awarded: run.awarded + quests.awarded,
    lines: [...run.lines, ...quests.lines],
    rankUp: from && to ? { from, to } : null,
  };
}

/** The Post-Mortem XP summary with the run's quest rewards added as one "quest" line. */
export function withQuestXp(summary: RunXpSummary, run: AwardResult, quests: AwardResult): RunXpSummary {
  if (quests.awarded === 0) return summary;
  const combined = combineAwards(run, quests);
  return {
    lines: [...summary.lines, ...quests.lines],
    total: summary.total + quests.awarded,
    awarded: summary.awarded + quests.awarded,
    alreadyPaid: summary.alreadyPaid,
    rankUp: combined.rankUp,
    totalXpAfter: quests.progression.totalXp,
  };
}

export const achievementTitle = (id: AchievementId): string => getAchievement(id).title;
