// Post-mortem (GM rulebook section 8): decision timeline, Point of No Return, 8-lens accordion,
// Outcome vs. Decision Quality scorecards and Lesson Cards. Pure; built only from the run's own record.
import { getConcept } from "../domain/kb";
import type { Archetype, Checkpoint, LessonCard, Policy, RunStatus, Scenario, TurnRecord } from "../domain/types";
import { backtest } from "./backtest";
import { roleKey, type RoleContext } from "./characterModifiers";

export const LENSES = [
  "history", "economics", "behavioral science", "marketing and narrative",
  "sociology", "first principles / contrarian", "personal connection", "anti-pattern",
] as const;
export type Lens = (typeof LENSES)[number];

export interface LensEntry {
  lens: Lens;
  text: string;
  skipped: boolean;
}

export interface TimelineEntry {
  turn: number;
  period: string;
  moves: string[];
  meterDelta: number;
}

export interface PointOfNoReturn {
  turn: number;
  period: string;
  rewindCheckpointId: string;
  reason: string;
}

export interface Scorecard {
  outcome: number;
  decisionQuality: number;
  policySurvivalPct: number;
  baselineSurvivalPct: number;
  hindsightFlags: number;
  outcomeLabel: string;
  decisionLabel: string;
}

export interface PostMortem {
  terminated: boolean;
  stamp: "PRODUCT TERMINATED" | "SURVIVED KILL REVIEW";
  timeline: TimelineEntry[];
  pointOfNoReturn: PointOfNoReturn | null;
  lenses: LensEntry[];
  antiPattern: string;
  betterPath: string[];
  rewindOptions: string[];
  lessons: LessonCard[];
  scores: Scorecard;
}

export interface PostMortemInput {
  scenario: Scenario;
  checkpoint: Checkpoint;
  status: RunStatus;
  turns: readonly TurnRecord[];
  policy: Policy;
  difficultyBonus: number;
  /** GS-701: the run's role context; absent or null scores against the historical benchmark rules. */
  role?: RoleContext | null;
  seed: number;
}

const periodOf = (sc: Scenario, turn: number): string => sc.macro.find((m) => m.turn === turn)?.period ?? `T${turn}`;
const clamp = (v: number): number => Math.max(0, Math.min(100, v));

export function checkpointAtOrBefore(sc: Scenario, turn: number): Checkpoint {
  const eligible = sc.checkpoints.filter((c) => c.turn <= turn);
  return eligible[eligible.length - 1] ?? sc.checkpoints[0];
}

const ANTI_PATTERN: Record<Archetype, string> = {
  graveyard_reversal: "Defending the product with love and usage instead of value leadership can count.",
  contrarian_gauntlet: "Timid defense in a downturn: freezing the moves that build the moat to look safe this quarter.",
};

export function findPointOfNoReturn(sc: Scenario, turns: readonly TurnRecord[], status: RunStatus): PointOfNoReturn | null {
  if (status !== "killed" || turns.length === 0) return null;
  const thr = sc.killMeter.threshold;
  let idx = -1;
  for (let i = turns.length - 2; i >= 0; i--) {
    if (turns[i].meter >= thr) {
      idx = i;
      break;
    }
  }
  const rec = idx >= 0 ? turns[idx] : turns[0];
  const cp = checkpointAtOrBefore(sc, rec.turn);
  const reason = idx >= 0
    ? `The meter last held above the review line of ${thr} here (${rec.meter.toFixed(0)}); after this turn no single move could rebuild enough cushion.`
    : `The run never held above the review line of ${thr}; the plan needed to change at the very first checkpoint.`;
  return { turn: rec.turn, period: periodOf(sc, rec.turn), rewindCheckpointId: cp.id, reason };
}

function lessonFrom(sc: Scenario, rec: TurnRecord, conceptId: string, n: number, trigger: string): LessonCard | null {
  const c = getConcept(conceptId);
  if (!c) return null;
  return {
    id: `${sc.id}-t${rec.turn}-${n}`,
    scenarioId: sc.id,
    conceptId,
    lesson: c.ruleOfThumb,
    triggerSignal: trigger,
    checkpointId: checkpointAtOrBefore(sc, rec.turn).id,
    turn: rec.turn,
  };
}

export function deriveLessons(sc: Scenario, turns: readonly TurnRecord[], max = 3): LessonCard[] {
  const out: LessonCard[] = [];
  const seen = new Set<string>();
  const ordered = [...turns].sort((a, b) => a.meterDelta - b.meterDelta);
  for (const rec of ordered) {
    if (out.length >= max) break;
    const trigger = rec.firedEvents.map((id) => sc.events.find((e) => e.id === id)?.title).find(Boolean)
      ?? `${periodOf(sc, rec.turn)}: the kill meter moved ${rec.meterDelta.toFixed(0)} points in one turn`;
    const failed = rec.resolutions.find((r) => !r.success);
    const move = sc.moves.find((m) => m.id === (failed ?? rec.resolutions[0])?.moveId);
    const fallback = sc.mode === "corporate_gm" ? "a501-08-eva-residual-income" : "e557-13-runway-bridge";
    const conceptId = move?.conceptIds.find((id) => !seen.has(id)) ?? (seen.has(fallback) ? undefined : fallback);
    if (!conceptId) continue;
    const card = lessonFrom(sc, rec, conceptId, out.length + 1, trigger);
    if (card) {
      seen.add(conceptId);
      out.push(card);
    }
  }
  return out;
}

// GS-501: survival backtests are deterministic in (scenario, checkpoint, policy, seed, difficulty), so finished runs
// reuse them instead of re-running 1,000 trials. Results are identical; the cache is bounded per scenario.
const SURVIVAL_CACHE = new WeakMap<Scenario, Map<string, number>>();
const SURVIVAL_CACHE_MAX = 64;

/**
 * Canonical policy key: turns in numeric order, moves in declared order (it sets the dice order), tokens by event.
 * Turns with no moves and no tokens, and zero-token entries, play exactly like missing ones, so they are left out.
 */
function policyKey(policy: Policy): string {
  const parts: string[] = [];
  for (const t of Object.keys(policy).map(Number).sort((a, b) => a - b)) {
    const plan = policy[t];
    const tokens = Object.entries(plan.tokensAgainst ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, n]) => `${k}=${n}`);
    if (plan.moves.length === 0 && tokens.length === 0) continue;
    parts.push(`${t}:${plan.moves.join(",")}|${tokens.join(",")}`);
  }
  return parts.join(";");
}

export function survivalPct(sc: Scenario, cpId: string, policy: Policy, seed: number, difficultyBonus: number, role: RoleContext | null = null): number {
  let cache = SURVIVAL_CACHE.get(sc);
  if (!cache) {
    cache = new Map();
    SURVIVAL_CACHE.set(sc, cache);
  }
  const rk = roleKey(role);
  const key = `${cpId}#${seed}#${difficultyBonus}#${policyKey(policy)}${rk ? `#${rk}` : ""}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const pct = backtest(sc, cpId, policy, 1000, seed, difficultyBonus, rk ? role : null).survivalPct;
  if (cache.size >= SURVIVAL_CACHE_MAX) cache.clear();
  cache.set(key, pct);
  return pct;
}

export function scoreRun(input: PostMortemInput): Scorecard {
  const { scenario: sc, checkpoint: cp, turns, policy, status, difficultyBonus, seed } = input;
  const role = input.role ?? null;
  const last = turns[turns.length - 1];
  const outcome = status === "killed" ? clamp((last?.meter ?? 0) / 4) : clamp(50 + (last?.meter ?? 0) / 2);
  const policySurvivalPct = survivalPct(sc, cp.id, policy, seed, difficultyBonus, role);
  const baselineSurvivalPct = survivalPct(sc, cp.id, {}, seed, difficultyBonus, role);
  const hindsightFlags = turns.reduce((n, t) => n + t.resolutions.filter((r) => r.hindsight).length, 0);
  const decisionQuality = Math.round(clamp(50 + (policySurvivalPct - baselineSurvivalPct) * 1.2 - hindsightFlags * 10));
  const label = (v: number): string => (v >= 70 ? "Strong" : v >= 45 ? "Mixed" : "Weak");
  return { outcome: Math.round(outcome), decisionQuality, policySurvivalPct, baselineSurvivalPct, hindsightFlags, outcomeLabel: label(outcome), decisionLabel: label(decisionQuality) };
}

function buildLenses(sc: Scenario, turns: readonly TurnRecord[], cp: Checkpoint): LensEntry[] {
  const last = turns[turns.length - 1];
  const s0 = cp.state;
  const s1 = last?.stateAfter ?? s0;
  const locked = turns.flatMap((t) => t.firedEvents).map((id) => sc.events.find((e) => e.id === id)).filter((e) => e?.tier === "locked");
  const idle = turns.filter((t) => t.declared.length === 0).length;
  const reviews = turns.filter((t) => t.review);
  const radical = turns.flatMap((t) => t.resolutions).filter((r) => sc.moves.find((m) => m.id === r.moveId)?.riskTier === "radical");
  const hindsight = turns.flatMap((t) => t.resolutions).filter((r) => r.hindsight).length;
  const econ = sc.mode === "corporate_gm"
    ? `Strategic value went from ${s0.strategicValue} to ${s1.strategicValue.toFixed(0)} while the team went from ${s0.team} to ${s1.team}; the capital charge on people is what leadership weighs (a501-08-eva-residual-income).`
    : `Cash went from $${s0.cashM}M to $${s1.cashM.toFixed(0)}M; runway is the clock every board reads first (e557-13-runway-bridge).`;
  return [
    { lens: "history", text: locked.length ? `History you could not change fired ${locked.length} times, including ${locked.slice(0, 2).map((e) => e?.title).join(" and ")}.` : "No locked history fired in this stretch of the run.", skipped: false },
    { lens: "economics", text: econ, skipped: false },
    { lens: "behavioral science", text: hindsight ? `${hindsight} move(s) leaned on hindsight, which costs odds and decision-quality credit.` : idle ? `${idle} turn(s) passed with no move at all: status quo bias looks safe until the review.` : "Every turn carried a decision; low signal on bias in this run.", skipped: !hindsight && !idle },
    { lens: "marketing and narrative", text: reviews.length ? `You faced ${reviews.length} kill review(s); the pitch odds were ${reviews.map((r) => r.review?.pitchOdds.toFixed(0)).join(", ")} (e532-01-pitch-narrative-four-beliefs).` : "No kill review was triggered, so the narrative was never tested upward.", skipped: reviews.length === 0 },
    { lens: "sociology", text: `Morale moved ${s0.morale} to ${s1.morale.toFixed(0)} and trust ${s0.trust} to ${s1.trust.toFixed(0)}; teams follow what gets protected (m500-02-team-design-psych-safety-groupthink).`, skipped: false },
    { lens: "first principles / contrarian", text: radical.length ? `You placed ${radical.length} radical bet(s), ${radical.filter((r) => r.success).length} landed: convexity pays only if a miss does not end the run.` : "No radical bets were placed; the upside tail stayed closed.", skipped: false },
    { lens: "personal connection", text: "Low signal inside a simulated run. Ask which of these calls you would make differently at your own company.", skipped: true },
    { lens: "anti-pattern", text: ANTI_PATTERN[sc.archetype], skipped: false },
  ];
}

export function buildPostMortem(input: PostMortemInput): PostMortem {
  const { scenario: sc, turns, status, checkpoint } = input;
  const terminated = status === "killed";
  const timeline = [...turns]
    .filter((t) => t.declared.length > 0 || t.review)
    .sort((a, b) => Math.abs(b.meterDelta) - Math.abs(a.meterDelta))
    .slice(0, 6)
    .sort((a, b) => a.turn - b.turn)
    .map((t) => ({ turn: t.turn, period: periodOf(sc, t.turn), moves: t.declared, meterDelta: t.meterDelta }));
  const pnr = findPointOfNoReturn(sc, turns, status);
  const usedIds = new Set(turns.flatMap((t) => t.declared));
  const pivotTurn = pnr?.turn ?? checkpoint.turn;
  const betterPath = sc.moves
    .filter((m) => !usedIds.has(m.id) && !m.hindsight && m.earliestTurn <= Math.max(pivotTurn, checkpoint.turn) + 1)
    .sort((a, b) => b.baseOdds - a.baseOdds)
    .slice(0, 3)
    .map((m) => `${m.title} (${m.id}, ${m.conceptIds[0]})`);
  const rewindOptions = sc.checkpoints.filter((c) => c.turn <= (pnr?.turn ?? sc.turns)).map((c) => c.id);
  return {
    terminated,
    stamp: terminated ? "PRODUCT TERMINATED" : "SURVIVED KILL REVIEW",
    timeline,
    pointOfNoReturn: pnr,
    lenses: buildLenses(sc, turns, checkpoint),
    antiPattern: ANTI_PATTERN[sc.archetype],
    betterPath,
    rewindOptions,
    lessons: deriveLessons(sc, turns),
    scores: scoreRun(input),
  };
}
