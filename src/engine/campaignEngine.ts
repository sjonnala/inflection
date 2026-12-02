// GS-703 RPG Engine Pillar 3: campaign unlock math. Pure and deterministic: no React, DOM, storage or clock.
// Everything is derived from what a slot already records (wins, total XP, scored forecasts), so a legacy save gets its
// campaign credit the first time it loads, with no migration and no new XP.
import { brierBinary, type ForecastEntry } from "../domain/calibration";
import {
  ACHIEVEMENT_IDS, ACTS, CAPSTONE, getAct, type AchievementId, type ActDef, type ActId,
} from "../domain/campaign";

export interface CampaignInput {
  totalXp: number;
  /** Scenario ids this slot has won at least once (completed scenarios plus run history). */
  wonScenarioIds: readonly string[];
  /** The slot's scored survival forecasts. */
  forecasts: readonly ForecastEntry[];
  freePlayUnlocked: boolean;
  /** ?dev=1 always bypasses every lock. */
  dev: boolean;
}

export interface ActProgress {
  act: ActDef;
  /** Open by the gate itself (wins or XP), regardless of Free Play or dev. */
  earned: boolean;
  /** Playable in the Campaign Journey: earned, or opened by Free Play or ?dev=1. */
  unlocked: boolean;
  /** How the Act opened: "start" (Act I), "wins", "xp", "free_play", "dev", or null while locked. */
  openedBy: "start" | "wins" | "xp" | "free_play" | "dev" | null;
  /** Cases of this Act won in this slot. */
  wins: number;
  total: number;
  /** 0-1 progress toward this Act's gate (1 once earned). */
  gateProgress: number;
  /** One line on what opens it, e.g. "Win 2 Act I cases or reach 400 XP". Empty for Act I. */
  requirement: string;
  /** Won case ids in journey order. */
  wonIds: string[];
}

export interface CapstoneProgress {
  met: boolean;
  actWins: number;
  forecasts: number;
  /** Mean binary Brier over every scored forecast, or null with none. */
  avgBrier: number | null;
}

export interface CampaignView {
  acts: ActProgress[];
  unlockedActs: ActId[];
  capstone: CapstoneProgress;
  /** Achievements whose conditions hold right now (stored ones may already be among them). */
  achievementsMet: AchievementId[];
}

const winsIn = (act: ActDef, won: ReadonlySet<string>): string[] => act.scenarioIds.filter((id) => won.has(id));

/** Scenario ids won in a slot: recorded completions plus any "won" run in its history. */
export function wonScenarios(completed: readonly string[], runs: readonly { scenarioId: string; status: string }[]): string[] {
  const out = new Set(completed);
  for (const r of runs) if (r.status === "won") out.add(r.scenarioId);
  return [...out];
}

/** The full campaign picture for one slot. */
export function campaignView(input: CampaignInput): CampaignView {
  const won = new Set(input.wonScenarioIds);
  const acts: ActProgress[] = ACTS.map((act) => {
    const wonIds = winsIn(act, won);
    const base = { act, wins: wonIds.length, total: act.scenarioIds.length, wonIds };
    const gate = act.gate;
    if (!gate) return { ...base, earned: true, unlocked: true, openedBy: "start", gateProgress: 1, requirement: "" };
    const prev = getAct(gate.previousAct);
    const prevWins = winsIn(prev, won).length;
    const byWins = prevWins >= gate.winsNeeded;
    const byXp = input.totalXp >= gate.xpNeeded;
    const earned = byWins || byXp;
    const openedBy: ActProgress["openedBy"] = byWins ? "wins" : byXp ? "xp" : input.dev ? "dev" : input.freePlayUnlocked ? "free_play" : null;
    const gateProgress = earned ? 1 : Math.min(1, Math.max(prevWins / gate.winsNeeded, input.totalXp / gate.xpNeeded));
    const requirement = `Win ${gate.winsNeeded} Act ${prev.numeral} cases or reach ${gate.xpNeeded.toLocaleString("en-US")} XP`;
    return { ...base, earned, unlocked: openedBy !== null, openedBy, gateProgress, requirement };
  });
  const capstone = capstoneProgress(won, input.forecasts);
  return {
    acts,
    unlockedActs: acts.filter((a) => a.unlocked).map((a) => a.act.actId),
    capstone,
    achievementsMet: achievementsMet(acts, capstone),
  };
}

export function capstoneProgress(won: ReadonlySet<string>, forecasts: readonly ForecastEntry[]): CapstoneProgress {
  const actWins = winsIn(getAct(CAPSTONE.act), won).length;
  const avgBrier = brierBinary(forecasts);
  const met = actWins >= CAPSTONE.winsNeeded && forecasts.length >= CAPSTONE.minForecasts && avgBrier !== null && avgBrier <= CAPSTONE.maxAvgBrier + 1e-9;
  return { met, actWins, forecasts: forecasts.length, avgBrier };
}

/** Act clears: Act I and II at 2 wins, Act III at 3; the capstone on its own rule. Order follows ACHIEVEMENT_IDS. */
function achievementsMet(acts: readonly ActProgress[], capstone: CapstoneProgress): AchievementId[] {
  const need: Record<ActId, number> = { "act-1": 2, "act-2": 2, "act-3": CAPSTONE.winsNeeded };
  const met = new Set<AchievementId>();
  for (const a of acts) if (a.wins >= need[a.act.actId]) met.add(`${a.act.actId}-cleared` as AchievementId);
  if (capstone.met) met.add("board-legend-capstone");
  return ACHIEVEMENT_IDS.filter((id) => met.has(id));
}

/** Achievements newly met that the slot has not stored yet, in order. */
export function newAchievements(view: CampaignView, stored: readonly AchievementId[]): AchievementId[] {
  return view.achievementsMet.filter((id) => !stored.includes(id));
}

/** True when a scenario can be started from the Campaign Journey (its Act is unlocked). Ids outside the campaign are open. */
export function scenarioUnlocked(view: CampaignView, scenarioId: string): boolean {
  const a = view.acts.find((x) => x.act.scenarioIds.includes(scenarioId));
  return a ? a.unlocked : true;
}
