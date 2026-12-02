// GS-703 RPG Engine Pillar 3: quest assignment and evaluation. Pure and deterministic: no React, DOM, storage or clock.
// Assignment depends only on the case, the starting checkpoint and the role, so the same setup always gets the same
// quests. Evaluation reads a run snapshot; payment is keyed per (slot, scenarioId, questId) so a quest pays once.
import type { RoleId } from "../domain/character";
import {
  getQuest, QUEST_RULES, questKey, questXp, type QuestId, type QuestProgress, type QuestResult, type QuestStatus,
} from "../domain/quests";
import type { Metrics, RunStatus, Scenario, TurnRecord } from "../domain/types";
import type { XpLine } from "./progressionEngine";
import { runwayTurns } from "./run";

/** Roles whose second Bonus quest is Contrarian Conviction when the case offers enough radical bets. */
export const CONTRARIAN_ROLES: readonly RoleId[] = ["contrarian_operator", "product_founder", "growth_strategist"];

/** Radical moves still playable from a starting turn. */
export function radicalMovesFrom(scenario: Scenario, fromTurn: number): number {
  return scenario.moves.filter((m) => m.riskTier === "radical" && (m.latestTurn === undefined || m.latestTurn >= fromTurn) && m.earliestTurn <= scenario.turns).length;
}

/**
 * 1 Primary + 2 Bonus quests for a run. Bonus 1 follows the case's mode (Capital Steward on startup_ceo, Sponsor Shield
 * on corporate_gm). Bonus 2 is Contrarian Conviction for a contrarian-leaning role when 2+ radical bets are still
 * reachable from the checkpoint, otherwise Calibrated Mind.
 */
export function assignQuests(scenario: Scenario, fromTurn: number, roleId: RoleId | null): QuestId[] {
  const bonus1: QuestId = scenario.mode === "startup_ceo" ? "capital_steward" : "sponsor_shield";
  const contrarian = roleId !== null && CONTRARIAN_ROLES.includes(roleId) && radicalMovesFrom(scenario, fromTurn) >= QUEST_RULES.radicalHitsNeeded;
  return ["survive_kill_review", bonus1, contrarian ? "contrarian_conviction" : "calibrated_mind"];
}

/** What a quest needs to know about a run. */
export interface QuestRunView {
  scenario: Scenario;
  status: RunStatus;
  finished: boolean;
  turns: readonly TurnRecord[];
  state: Readonly<Metrics>;
  forecast: { status: "open" | "locked" | "skipped"; pct: number | null };
  /** The plan's 1,000-trial survival rate, known once the run finished; null before. */
  policySurvivalPct: number | null;
}

export function radicalHits(scenario: Scenario, turns: readonly TurnRecord[]): number {
  let n = 0;
  for (const t of turns) for (const r of t.resolutions) if (r.success && scenario.moves.find((m) => m.id === r.moveId)?.riskTier === "radical") n += 1;
  return n;
}

const fmt1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);

/** A run-end condition: failed if killed, completed or failed at the finish, active (with live detail) before. */
function atFinish(v: QuestRunView, holds: boolean, live: string): { status: QuestStatus; detail: string } {
  if (v.status === "killed") return { status: "failed", detail: "killed before the finish" };
  if (!v.finished) return { status: "active", detail: live };
  return { status: holds ? "completed" : "failed", detail: live };
}

/** One quest's standing against a run snapshot. */
export function evaluateQuest(questId: QuestId, v: QuestRunView): QuestProgress {
  switch (questId) {
    case "survive_kill_review": {
      const r = atFinish(v, v.status === "won", v.finished ? "survived the period" : `turn ${v.turns.length} played`);
      return { questId, ...r };
    }
    case "capital_steward": {
      const rw = runwayTurns(v.scenario, v.state) ?? 0;
      return { questId, ...atFinish(v, rw >= QUEST_RULES.minRunwayTurns - 1e-9, `runway ${fmt1(rw)} turns`) };
    }
    case "sponsor_shield": {
      const ss = v.state.sponsorSupport;
      return { questId, ...atFinish(v, ss >= QUEST_RULES.minSponsorSupport, `sponsor support ${Math.round(ss)}`) };
    }
    case "calibrated_mind": {
      const f = v.forecast;
      if (f.status === "skipped") return { questId, status: "failed", detail: "forecast skipped" };
      if (f.status === "open" || f.pct === null) return { questId, status: "active", detail: "lock a forecast before turn 1 resolves" };
      if (!v.finished || v.policySurvivalPct === null) return { questId, status: "active", detail: `forecast ${f.pct}% locked` };
      const gap = Math.abs(f.pct - v.policySurvivalPct);
      const ok = gap <= QUEST_RULES.calibratedWithinPts + 1e-9;
      return { questId, status: ok ? "completed" : "failed", detail: `${Math.round(gap)} pts from the ${Math.round(v.policySurvivalPct)}% survival rate` };
    }
    case "contrarian_conviction": {
      const hits = radicalHits(v.scenario, v.turns);
      const need = QUEST_RULES.radicalHitsNeeded;
      const detail = `${Math.min(hits, need)} / ${need} radical bets`;
      if (hits >= need) return { questId, status: "completed", detail };
      return { questId, status: v.finished ? "failed" : "active", detail };
    }
  }
}

export const evaluateQuests = (ids: readonly QuestId[], v: QuestRunView): QuestProgress[] => ids.map((id) => evaluateQuest(id, v));

export interface QuestSettlement {
  results: QuestResult[];
  /** One "quest" XP line summing what was paid now, or none. */
  lines: XpLine[];
  /** Keys newly paid (to add to the slot). */
  newKeys: string[];
}

/** Final quest results for a finished run: each completed quest pays its XP once per (slot, scenarioId, questId). */
export function settleQuests(ids: readonly QuestId[], v: QuestRunView, paidKeys: readonly string[]): QuestSettlement {
  const paid = new Set(paidKeys);
  const newKeys: string[] = [];
  const results = evaluateQuests(ids, v).map((p): QuestResult => {
    if (p.status !== "completed") return { ...p, xp: 0, alreadyPaid: false };
    const key = questKey(v.scenario.id, p.questId);
    if (paid.has(key)) return { ...p, xp: 0, alreadyPaid: true };
    paid.add(key);
    newKeys.push(key);
    return { ...p, xp: questXp(p.questId), alreadyPaid: false };
  });
  const earned = results.filter((r) => r.xp > 0);
  const amount = earned.reduce((n, r) => n + r.xp, 0);
  const lines: XpLine[] = amount > 0 ? [{ reason: "quest", amount, detail: earned.map((r) => getQuest(r.questId).title).join(" + ") }] : [];
  return { results, lines, newKeys };
}
