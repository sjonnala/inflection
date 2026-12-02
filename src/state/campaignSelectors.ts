// GS-703 selectors: Campaign Journey, live run quests, the Framework Codex and the dev snapshot block. Pure, no React.
// The view passes dev (from ?dev=1) because nothing under src/state reads the browser URL.
import { getEntry, SCENARIO_REGISTRY, type ScenarioMeta } from "../data/registry";
import type { ActDef, ActId, AchievementId } from "../domain/campaign";
import { CONCEPTS } from "../domain/kb";
import { getQuest, type QuestDef, type QuestId, type QuestProgress, type QuestResult, type QuestStatus } from "../domain/quests";
import type { ActProgress, CapstoneProgress } from "../engine/campaignEngine";
import { buildCodexIndex, type CodexEntry, type CodexScenario } from "../engine/codex";
import { evaluateQuests } from "../engine/questEngine";
import { slotCampaign, slotCampaignView } from "./campaignSlice";
import { currentSlot } from "./progressionSelectors";
import type { GameState, LobbyView } from "./store";

export interface JourneyCase {
  meta: ScenarioMeta;
  won: boolean;
  /** Startable from the Campaign Journey (its Act is unlocked). */
  unlocked: boolean;
}

export interface JourneyAct extends Omit<ActProgress, "act"> {
  act: ActDef;
  cases: JourneyCase[];
}

export interface CampaignJourney {
  acts: JourneyAct[];
  capstone: CapstoneProgress;
  freePlayUnlocked: boolean;
  achievements: AchievementId[];
}

export function campaignJourney(s: GameState, dev: boolean): CampaignJourney {
  const slot = currentSlot(s);
  const view = slotCampaignView(slot, dev);
  return {
    acts: view.acts.map((a) => ({
      ...a,
      cases: a.act.scenarioIds.map((id) => ({ meta: getEntry(id).meta, won: a.wonIds.includes(id), unlocked: a.unlocked })),
    })),
    capstone: view.capstone,
    freePlayUnlocked: slotCampaign(slot).freePlayUnlocked,
    achievements: slotCampaign(slot).achievements,
  };
}

export interface QuestCard extends QuestProgress {
  def: QuestDef;
  /** XP paid by this run (Post-Mortem only; 0 while the run is live). */
  xp: number;
  alreadyPaid: boolean;
}

const card = (p: QuestProgress | QuestResult): QuestCard => ({
  ...p, def: getQuest(p.questId), xp: "xp" in p ? p.xp : 0, alreadyPaid: "alreadyPaid" in p ? p.alreadyPaid : false,
});

/** The run's quests: final results once it finished, otherwise their live standing. Empty with no run. */
export function runQuestCards(s: GameState): QuestCard[] {
  if (s.questResults) return s.questResults.map(card);
  const run = s.run;
  if (!run) return [];
  return evaluateQuests(s.runQuests, {
    scenario: run.scenario, status: run.status, finished: run.finished, turns: run.turns, state: run.state, forecast: s.forecast,
    policySurvivalPct: null,
  }).map(card);
}

const CODEX_SCENARIOS: readonly CodexScenario[] = SCENARIO_REGISTRY.flatMap((e) => (e.scenario ? [{ id: e.meta.id, name: e.meta.name, moves: e.scenario.moves }] : []));

/** Every knowledge-base concept with the active slot's mastery, the cases that cite it and its deep link. */
export function codexEntries(s: GameState): CodexEntry[] {
  return buildCodexIndex(CONCEPTS, CODEX_SCENARIOS, currentSlot(s).conceptMastery);
}

export interface CampaignSnapshot {
  view: LobbyView;
  freePlayUnlocked: boolean;
  unlockedActs: ActId[];
  completedQuestsCount: number;
  activeRunQuests: { questId: QuestId; status: QuestStatus }[];
}

/** GS-703 block of the ?dev=1 Bug Snapshot. unlockedActs ignores the dev bypass so it shows what the player earned. */
export function campaignSnapshot(s: GameState): CampaignSnapshot {
  const slot = currentSlot(s);
  const c = slotCampaign(slot);
  return {
    view: s.lobbyView,
    freePlayUnlocked: c.freePlayUnlocked,
    unlockedActs: slotCampaignView(slot, false).unlockedActs,
    completedQuestsCount: c.completedQuestKeys.length,
    activeRunQuests: runQuestCards(s).map((q) => ({ questId: q.questId, status: q.status })),
  };
}
