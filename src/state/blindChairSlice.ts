// GS-801: the store's Blind Chair and Identifying Industries actions, kept apart from store.ts so it stays small.
// The store hands in a narrow context (read state, patch it, save the slot, emit, record); everything here plays
// through that context, so the same rules run for the UI, the SDK and the tests. No React, DOM or clock.
import { getOverlay } from "../data/blindChair";
import { getEntry } from "../data/registry";
import { BRACKET_OF, isBlindCaseId, type EthicsReason, type Posture, type Recognition } from "../domain/blindChair";
import { emptyBlindChair, MAX_BLIND_RUNS, newBlindSession, REVEAL_STEPS, type BlindChairProgress, type BlindSession } from "../domain/blindSession";
import { clampPct } from "../domain/calibration";
import { isColumnId, isIndustryId, type ColumnId, type IndustryId } from "../domain/industryLineup";
import { KB_IDS } from "../domain/kb";
import type { Scenario } from "../domain/types";
import { backtest } from "../engine/backtest";
import { buildBlindReport, commitHash, openReforecast, recordOf, type BlindReport } from "../engine/blindScoring";
import type { GameCommand } from "../engine/commandLog";
import type { GameEventPayloads, GameEventType } from "../engine/eventBus";
import { FORENSIC_TOOLS, headline, hoursEarned, hoursLeft, runTool, type ForensicOutput, type ForensicToolId } from "../engine/forensics";
import { lockedCount, rewardLineup, validateGroup, type LineupCheck } from "../engine/industryLineup";
import { maskScenario, scaleLines } from "../engine/masking";
import type { AwardResult } from "../engine/progressionEngine";
import type { PostMortem } from "../engine/postMortem";
import type { Run } from "../engine/run";
import { ledgerFilingsOf } from "./ledgerSelectors";
import { settleReview } from "./progressionSlice";
import type { SlotData } from "./saveRecords";
import type { BaseScreen, GameState } from "./store";

export const slotBlindChair = (s: SlotData): BlindChairProgress => s.blindChair ?? emptyBlindChair();

/** The scenario a run actually plays: the masked copy for a blind-ready case in Blind Chair mode, else the fixture. */
export function playScenarioFor(sc: Scenario, blindMode: boolean): { scenario: Scenario; caseId: BlindSession["caseId"] | null } {
  if (!blindMode || !isBlindCaseId(sc.id)) return { scenario: sc, caseId: null };
  return { scenario: maskScenario(sc, getOverlay(sc.id)), caseId: sc.id };
}

/**
 * The session a (re)started run carries. A rewind inside the same blind case keeps what the player already
 * committed (gate answer, sealed stance, identity bet) and resets the bench, flags and re-forecasts.
 */
export function sessionFor(caseId: BlindSession["caseId"] | null, prev: BlindSession | null, rewind: boolean): BlindSession | null {
  if (!caseId) return null;
  const fresh = newBlindSession(caseId);
  if (!rewind || !prev || prev.caseId !== caseId) return fresh;
  return { ...fresh, recognition: prev.recognition, stance: prev.stance, identityGuess: prev.identityGuess };
}

/** Why play is waiting in a blind run (gate, then stance), or null when it may go on. */
export function blindGate(s: GameState): string | null {
  const b = s.blind;
  if (!b || !s.run || s.run.finished) return null;
  if (!b.recognition) return "Answer the Recognition Gate first.";
  if (!b.stance) return "Lock your private stance before the Council speaks.";
  return null;
}

export interface BlindSettlement {
  slot: SlotData;
  report: BlindReport;
}

/** Scores a finished blind run and records it in the slot; the reveal starts at step 1. */
export function settleBlindRun(slot: SlotData, session: BlindSession, run: Run, pm: PostMortem, policy: GameState["policy"], seed: number, at: string): BlindSettlement {
  const bt = backtest(run.scenario, run.checkpoint.id, policy, undefined, seed, run.difficultyBonus, run.role);
  const report = buildBlindReport({ session, overlay: getOverlay(session.caseId), policySurvivalPct: pm.scores.policySurvivalPct, finals: bt.finals, finalMeter: run.meter() });
  const bc = slotBlindChair(slot);
  const runs = [recordOf(report, session.caseId, session.toolRuns.length, at), ...bc.runs].slice(0, MAX_BLIND_RUNS);
  return { slot: { ...slot, blindChair: { ...bc, runs } }, report };
}

export interface BlindContext {
  get(): GameState;
  set(patch: Partial<GameState>): void;
  saveSlot(fn: (s: SlotData) => SlotData, patch?: Partial<GameState>): void;
  slot(): SlotData;
  emit<K extends GameEventType>(type: K, payload: GameEventPayloads[K]): void;
  record(cmd: GameCommand): void;
  emitAward(before: number, award: AwardResult): void;
  lockForecast(pct: number): void;
}

export interface BlindActions {
  /** Lobby toggle: from the next run, a blind-ready case opens disguised. A running run keeps how it started. */
  setBlindMode(on: boolean): void;
  answerRecognition(r: Recognition): void;
  /** Seals posture and survival probability (also locks the GS-601 forecast). Only before turn 1 resolves. */
  lockStance(posture: Posture, pct: number): void;
  /** Re-forecast at a later checkpoint (C2 to C4) that is the next turn to play. */
  reforecast(pct: number): void;
  runForensicTool(toolId: ForensicToolId): ForensicOutput | null;
  flagEthics(reason: EthicsReason): void;
  /** Optional identity bet (a scenario id, or null to withdraw); open until the reveal names the company. */
  placeIdentityBet(scenarioId: string | null): void;
  advanceReveal(): void;
  openDrill(): void;
  closeDrill(): void;
  setLineupGuess(col: ColumnId, industry: IndustryId | null): void;
  clearLineupGuesses(): void;
  checkLineup(): LineupCheck | null;
}

export function createBlindActions(ctx: BlindContext): BlindActions {
  const live = (): { run: Run; b: BlindSession } | null => {
    const s = ctx.get();
    return s.run && s.blind && !s.run.finished ? { run: s.run, b: s.blind } : null;
  };
  const patchSession = (b: BlindSession): void => ctx.set({ blind: b, notice: null });
  const refuse = (notice: string): null => {
    ctx.set({ notice });
    return null;
  };

  return {
    setBlindMode(on) {
      if (ctx.get().blindMode !== on) ctx.set({ blindMode: on });
    },
    answerRecognition(recognition) {
      const l = live();
      if (!l || l.b.recognition) return;
      ctx.record({ type: "ANSWER_RECOGNITION", recognition });
      ctx.emit("BLIND_RECOGNITION", { caseId: l.b.caseId, recognition, bracket: BRACKET_OF[recognition] });
      patchSession({ ...l.b, recognition });
    },
    lockStance(posture, pct) {
      const l = live();
      const v = clampPct(pct);
      if (!l || !l.b.recognition || l.b.stance || l.run.turns.length > 0 || v === null) return;
      const p = Math.round(v);
      const s = ctx.get();
      const hash = commitHash(l.b.caseId, posture, p, s.seed, l.run.checkpoint.id);
      ctx.record({ type: "LOCK_STANCE", posture, pct: p, hash });
      ctx.emit("STANCE_LOCKED", { caseId: l.b.caseId, posture, pct: p, hash, checkpointId: l.run.checkpoint.id });
      patchSession({ ...l.b, stance: { posture, pct: p, hash, checkpointId: l.run.checkpoint.id, turn: l.run.nextTurn } });
      ctx.lockForecast(p);
    },
    reforecast(pct) {
      const l = live();
      const v = clampPct(pct);
      if (!l || v === null) return;
      const cp = openReforecast(l.run.scenario, l.run.checkpoint.turn, l.run.nextTurn, l.b);
      if (!cp) return;
      const p = Math.round(v);
      ctx.record({ type: "REFORECAST", checkpointId: cp.id, pct: p });
      ctx.emit("REFORECAST_LOCKED", { caseId: l.b.caseId, checkpointId: cp.id, pct: p });
      patchSession({ ...l.b, trajectory: [...l.b.trajectory, { checkpointId: cp.id, turn: cp.turn, pct: p }] });
    },
    runForensicTool(toolId) {
      const l = live();
      if (!l) return null;
      const o = getOverlay(l.b.caseId);
      const files = ledgerFilingsOf(ctx.get()).filter((f) => f.availableFromTurn <= l.run.nextTurn);
      const def = FORENSIC_TOOLS[toolId];
      const cur = files[files.length - 1];
      const prev = files.length > 1 ? files[files.length - 2] : null;
      if (!cur) return refuse("No annual filing is readable yet this period.");
      if (def.periods === 2 && !prev) return refuse(`${def.name} compares two years; only one filing is readable so far.`);
      if (l.b.toolRuns.some((t) => t.toolId === toolId && t.filingLabel === cur.label)) return refuse(`${def.name} already ran on ${cur.label}.`);
      const earned = hoursEarned(l.run.scenario.checkpoints.map((c) => c.turn), l.run.checkpoint.turn, l.run.nextTurn);
      const left = hoursLeft(earned, l.b.hoursSpent);
      if (left < def.hours) return refuse(`${def.name} needs ${def.hours} analyst hours; ${left} left.`);
      const out = runTool(toolId, scaleLines(cur.lines, o.scaleK), prev ? scaleLines(prev.lines, o.scaleK) : null);
      if (!out) return null;
      const turn = l.run.nextTurn;
      ctx.record({ type: "RUN_FORENSIC_TOOL", toolId, turn });
      ctx.emit("FORENSIC_TOOL_RUN", { caseId: l.b.caseId, toolId, turn, hours: def.hours, hoursLeft: left - def.hours });
      const session: BlindSession = {
        ...l.b, hoursSpent: l.b.hoursSpent + def.hours,
        toolRuns: [...l.b.toolRuns, { toolId, turn, filingLabel: cur.label, priorLabel: def.periods === 2 && prev ? prev.label : null, headline: headline(out), hours: def.hours }],
      };
      // First-time concept review XP for each concept the tool cites (settleReview is idempotent per slot).
      const before = ctx.slot();
      let next = before;
      const lines: AwardResult["lines"] = [];
      let last: AwardResult | null = null;
      for (const c of def.conceptIds) {
        const r = settleReview(next, c);
        next = r.slot;
        lines.push(...r.award.lines);
        last = r.award.rankUp ? r.award : last;
      }
      const award: AwardResult = { progression: next.progression, awarded: next.progression.totalXp - before.progression.totalXp, lines, rankUp: last?.rankUp ?? null };
      ctx.emitAward(before.progression.totalXp, award);
      if (next !== before) ctx.saveSlot(() => next, { blind: session, notice: null });
      else patchSession(session);
      return out;
    },
    flagEthics(reason) {
      const l = live();
      if (!l) return;
      const turn = l.run.nextTurn;
      if (l.b.ethicsFlags.some((f) => f.turn === turn && f.reason === reason)) return;
      ctx.record({ type: "FLAG_ETHICS", turn, reason });
      ctx.emit("ETHICS_FLAGGED", { caseId: l.b.caseId, turn, reason });
      patchSession({ ...l.b, ethicsFlags: [...l.b.ethicsFlags, { turn, reason }] });
    },
    placeIdentityBet(scenarioId) {
      const b = ctx.get().blind;
      const companyStep = REVEAL_STEPS.indexOf("company") + 1;
      if (!b || (b.revealStep >= companyStep)) return;
      if (scenarioId !== null && !getEntry(scenarioId).scenario) return;
      if (scenarioId !== null) ctx.record({ type: "PLACE_IDENTITY_BET", guess: scenarioId });
      const report = ctx.get().blindReport;
      const identity = { guess: scenarioId, correct: scenarioId === null ? null : scenarioId === b.caseId };
      ctx.set({ blind: { ...b, identityGuess: scenarioId }, blindReport: report ? { ...report, identity } : report });
    },
    advanceReveal() {
      const s = ctx.get();
      const b = s.blind;
      if (!b || !s.run?.finished || b.revealStep < 1 || b.revealStep >= REVEAL_STEPS.length) return;
      const step = b.revealStep + 1;
      if (REVEAL_STEPS[step - 1] === "company" && s.blindReport) {
        const r = s.blindReport;
        ctx.emit("IDENTITY_REVEALED", { caseId: b.caseId, bracket: r.bracket, realBrier: r.realBrier, identityCorrect: r.identity.correct });
        // The identity bet settles here: update the slot's newest record for this case.
        ctx.saveSlot((slot) => {
          const bc = slotBlindChair(slot);
          const [head, ...rest] = bc.runs;
          if (!head || head.caseId !== b.caseId) return slot;
          return { ...slot, blindChair: { ...bc, runs: [{ ...head, identityCorrect: r.identity.correct }, ...rest] } };
        }, { blind: { ...b, revealStep: step } });
        return;
      }
      ctx.set({ blind: { ...b, revealStep: step } });
    },
    openDrill() {
      const s = ctx.get();
      if (s.screen === "drill") return;
      const back: BaseScreen = s.screen === "playbook" ? s.playbookReturn : s.screen === "tape" ? s.dailyReturn : s.screen;
      ctx.set({ screen: "drill", drillReturn: back, drawerOpen: false, lineupMessage: null });
    },
    closeDrill() {
      const s = ctx.get();
      if (s.screen !== "drill") return;
      ctx.set({ screen: s.drillReturn !== "lobby" && !s.run ? "lobby" : s.drillReturn });
    },
    setLineupGuess(col, industry) {
      const s = ctx.get();
      if (!isColumnId(col) || slotBlindChair(ctx.slot()).lineup.locked[col] !== undefined) return;
      const next = { ...s.lineupGuesses };
      if (industry === null || !isIndustryId(industry)) delete next[col];
      else next[col] = industry;
      ctx.set({ lineupGuesses: next, lineupMessage: null });
    },
    clearLineupGuesses: () => ctx.set({ lineupGuesses: {}, lineupMessage: null }),
    checkLineup() {
      const s = ctx.get();
      const before = ctx.slot();
      const bc = slotBlindChair(before);
      const res = validateGroup(bc.lineup, s.lineupGuesses);
      if (res.outcome === "invalid") {
        ctx.set({ lineupMessage: res.message });
        return res;
      }
      ctx.record({ type: "CHECK_LINEUP", guesses: { ...s.lineupGuesses } as Record<string, string> });
      ctx.emit("LINEUP_CHECKED", { outcome: res.outcome, lockedCount: lockedCount(res.progress), attempts: res.progress.attempts });
      const reward = rewardLineup(res.progress, before.progression, before.conceptMastery, KB_IDS);
      ctx.emitAward(before.progression.totalXp, reward.award);
      const guesses = res.outcome === "locked" ? {} : s.lineupGuesses;
      ctx.saveSlot((slot) => ({ ...slot, progression: reward.progression, conceptMastery: reward.conceptMastery, blindChair: { ...slotBlindChair(slot), lineup: reward.progress } }), {
        lineupGuesses: guesses, lineupMessage: res.message,
      });
      return res;
    },
  };
}
