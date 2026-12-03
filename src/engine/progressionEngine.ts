// GS-702: the headless progression engine. Pure, deterministic functions over ProgressionState and MasteryMap:
// no React, DOM, storage or clock. Every award is idempotent: a run pays once per idempotency key (its scenario,
// checkpoint, seed, difficulty and final-state fingerprint), and a concept review pays once per concept per slot,
// so refreshing, re-opening a screen or replaying the identical run never grants XP twice.
import { biasLabel, type ForecastEntry } from "../domain/calibration";
import { upgradeMastery, type MasteryMap } from "../domain/mastery";
import {
  BRIER_BONUS_MAX, CALIBRATED_FORECASTER_MULTIPLIER, MAX_AWARD_KEYS, MAX_TOTAL_XP, rankForXp, validPerkSelection, XP,
  type PerkId, type ProgressionState, type RankDef,
} from "../domain/progression";
import type { MoveDef, RunStatus, Scenario, TurnRecord } from "../domain/types";
import type { RoleContext } from "./characterModifiers";
import type { EventBus } from "./eventBus";
import { calibratedForecasterActive } from "./perkModifiers";

export type XpReason =
  | "turns" | "decision_quality" | "survival" | "first_completion" | "calibration" | "calibrated_forecaster" | "concept_review" | "quest" | "forensic_drill" | "daily_tape";

export const XP_REASON_LABEL: Record<XpReason, string> = {
  turns: "Turn execution",
  decision_quality: "Decision quality",
  survival: "Survival bonus",
  first_completion: "First completion",
  calibration: "Calibration bonus",
  calibrated_forecaster: "Calibrated Forecaster perk",
  concept_review: "Framework review",
  quest: "Quest rewards",
  forensic_drill: "Forensic drill",
  daily_tape: "Daily Tape",
};

export interface XpLine {
  reason: XpReason;
  amount: number;
  /** Short detail, e.g. "6 turns · 1 radical hit". */
  detail: string;
}

export interface RunXpInput {
  scenario: Scenario;
  turns: readonly TurnRecord[];
  status: RunStatus;
  decisionQuality: number;
  /** The scored forecast of this run, or null when the player skipped it. */
  forecast: ForecastEntry | null;
  /** True when this scenario has never ended "won" in this slot before. */
  firstCompletion: boolean;
  /** The role context the run started under (perks included). */
  role: RoleContext | null;
}

export interface RunXpBreakdown {
  lines: XpLine[];
  total: number;
}

const isRadical = (m: MoveDef | undefined): boolean => m?.riskTier === "radical";

/** XP for one resolved turn: 40 if a radical move landed, 15 if every declared move missed, else 25. */
export function turnXp(scenario: Scenario, rec: TurnRecord): number {
  const res = rec.resolutions;
  if (res.some((r) => r.success && isRadical(scenario.moves.find((m) => m.id === r.moveId)))) return XP.radicalSuccessTurn;
  if (res.length > 0 && res.every((r) => !r.success)) return XP.failedTurn;
  return XP.turn;
}

/** Brier score of one forecast against the binary outcome. */
export const singleBrier = (f: ForecastEntry): number => (f.predictedSurvivalPct / 100 - f.survivedBinary) ** 2;

/** Non-stacking calibration bonus: the higher of Well-Calibrated (+120) and Brier <= 0.15 (+50), else 0. */
export function calibrationXp(f: ForecastEntry | null): number {
  if (!f) return 0;
  if (biasLabel((f.predictedSurvivalPct - f.actualSurvivalRatePct) / 100) === "Well-Calibrated") return XP.wellCalibrated;
  return singleBrier(f) <= BRIER_BONUS_MAX + 1e-9 ? XP.brierBonus : 0;
}

/** The full, itemized XP a finished run is worth. Pure; awarding (and idempotency) is awardRunXp's job. */
export function runXpBreakdown(input: RunXpInput): RunXpBreakdown {
  const lines: XpLine[] = [];
  const radicalHits = input.turns.filter((t) => turnXp(input.scenario, t) === XP.radicalSuccessTurn).length;
  const turnTotal = input.turns.reduce((n, t) => n + turnXp(input.scenario, t), 0);
  if (turnTotal > 0) lines.push({ reason: "turns", amount: turnTotal, detail: `${input.turns.length} turns${radicalHits > 0 ? ` · ${radicalHits} radical hit${radicalHits === 1 ? "" : "s"}` : ""}` });
  const dq = Math.round(Math.max(0, Math.min(100, input.decisionQuality)) * XP.decisionQualityMultiplier);
  if (dq > 0) lines.push({ reason: "decision_quality", amount: dq, detail: `quality ${Math.round(input.decisionQuality)} x ${XP.decisionQualityMultiplier}` });
  const won = input.status === "won";
  if (won) lines.push({ reason: "survival", amount: XP.survival, detail: "survived the period" });
  if (won && input.firstCompletion) lines.push({ reason: "first_completion", amount: XP.firstCompletion, detail: "first time through this case" });
  const cal = calibrationXp(input.forecast);
  if (cal > 0) lines.push({ reason: "calibration", amount: cal, detail: cal === XP.wellCalibrated ? "well-calibrated forecast" : "Brier 0.15 or better" });
  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  if (input.forecast && calibratedForecasterActive(input.role) && singleBrier(input.forecast) <= BRIER_BONUS_MAX + 1e-9) {
    const bonus = Math.round(subtotal * CALIBRATED_FORECASTER_MULTIPLIER);
    if (bonus > 0) lines.push({ reason: "calibrated_forecaster", amount: bonus, detail: "+25% for a sharp forecast" });
  }
  return { lines, total: lines.reduce((n, l) => n + l.amount, 0) };
}

export interface RankUp {
  from: RankDef;
  to: RankDef;
}

/** What an award did: the new state, XP actually paid (0 when already paid) and any rank crossed. */
export interface AwardResult {
  progression: ProgressionState;
  awarded: number;
  lines: XpLine[];
  rankUp: RankUp | null;
}

function addXp(p: ProgressionState, amount: number): { progression: ProgressionState; rankUp: RankUp | null } {
  const before = rankForXp(p.totalXp);
  const totalXp = Math.min(MAX_TOTAL_XP, p.totalXp + Math.max(0, Math.floor(amount)));
  const after = rankForXp(totalXp);
  return { progression: { ...p, totalXp }, rankUp: after.level > before.level ? { from: before, to: after } : null };
}

/**
 * GS-703: pays already-itemized lines with no idempotency of its own. Callers (the quest engine) key every line
 * themselves before they get here, so a line reaches this function only once per slot.
 */
export function grantXp(p: ProgressionState, lines: readonly XpLine[]): AwardResult {
  const paid = lines.filter((l) => l.amount > 0);
  const amount = paid.reduce((n, l) => n + l.amount, 0);
  if (amount === 0) return { progression: p, awarded: 0, lines: [], rankUp: null };
  const { progression, rankUp } = addXp(p, amount);
  return { progression, awarded: progression.totalXp - p.totalXp, lines: paid, rankUp };
}

/** Idempotency key for a finished run: the same played state (same fingerprint) never pays twice. */
export function runAwardKey(scenarioId: string, checkpointId: string, seed: number, difficulty: string, fingerprint: string): string {
  return `run:${scenarioId}:${checkpointId}:${seed}:${difficulty}:${fingerprint}`;
}

/** Pays a run's XP once per key. A won run also records its scenario as completed (first-completion bonus paid). */
export function awardRunXp(p: ProgressionState, key: string, breakdown: RunXpBreakdown, scenarioId: string, won: boolean): AwardResult {
  if (p.awardedRunKeys.includes(key)) return { progression: p, awarded: 0, lines: [], rankUp: null };
  const { progression, rankUp } = addXp(p, breakdown.total);
  const completedScenarios = won && !p.completedScenarios.includes(scenarioId) ? [...p.completedScenarios, scenarioId] : p.completedScenarios;
  const awardedRunKeys = [...p.awardedRunKeys, key].slice(-MAX_AWARD_KEYS);
  return { progression: { ...progression, completedScenarios, awardedRunKeys }, awarded: breakdown.total, lines: breakdown.lines, rankUp };
}

/** +15 XP the first time a concept is reviewed in this slot; 0 for repeats or unknown ids. */
export function awardConceptReview(p: ProgressionState, conceptId: string, knownIds: ReadonlySet<string>): AwardResult {
  if (!knownIds.has(conceptId) || p.rewardedConceptIds.includes(conceptId)) return { progression: p, awarded: 0, lines: [], rankUp: null };
  const { progression, rankUp } = addXp(p, XP.conceptReview);
  const line: XpLine = { reason: "concept_review", amount: XP.conceptReview, detail: conceptId };
  return { progression: { ...progression, rewardedConceptIds: [...p.rewardedConceptIds, conceptId] }, awarded: XP.conceptReview, lines: [line], rankUp };
}

/** Equips a validated perk list (unique, unlocked, within the rank's slots). */
export function equipPerks(p: ProgressionState, ids: readonly PerkId[]): ProgressionState {
  const activePerkIds = validPerkSelection(ids, p.totalXp);
  return { ...p, activePerkIds };
}

/** Adds the perk if there is a free slot, removes it if already equipped. */
export function togglePerk(p: ProgressionState, id: PerkId): ProgressionState {
  return equipPerks(p, p.activePerkIds.includes(id) ? p.activePerkIds.filter((x) => x !== id) : [...p.activePerkIds, id]);
}

// ---------- Mastery from play ----------

/** Concept upgrades from one resolved turn: declared moves' concepts become applied; successful moves' become mastered. */
export function masteryFromTurn(map: MasteryMap, scenario: Scenario, rec: TurnRecord, knownIds: ReadonlySet<string>): MasteryMap {
  let out = map;
  for (const id of rec.declared) {
    const move = scenario.moves.find((m) => m.id === id);
    if (!move) continue;
    const success = rec.resolutions.some((r) => r.moveId === id && r.success);
    for (const c of move.conceptIds) if (knownIds.has(c)) out = upgradeMastery(out, c, success ? "mastered" : "applied");
  }
  return out;
}

/** The Concept Reference Popover opened: unseen becomes reviewed (never a downgrade). */
export function masteryFromReview(map: MasteryMap, conceptId: string, knownIds: ReadonlySet<string>): MasteryMap {
  return knownIds.has(conceptId) ? upgradeMastery(map, conceptId, "reviewed") : map;
}

// ---------- Events ----------

/** Publishes an award on the bus: one XP_EARNED per line (running total), then LEVEL_UP if a rank was crossed. */
export function emitAward(bus: Pick<EventBus, "emit">, before: number, result: AwardResult, count: () => void = () => undefined): void {
  let total = before;
  for (const line of result.lines) {
    total += line.amount;
    bus.emit("XP_EARNED", { amount: line.amount, reason: line.reason, totalXp: Math.min(MAX_TOTAL_XP, total) });
    count();
  }
  if (result.rankUp) {
    const r = result.rankUp.to;
    bus.emit("LEVEL_UP", { level: r.level, rankId: r.rankId, title: r.title, totalXp: result.progression.totalXp });
    count();
  }
}
