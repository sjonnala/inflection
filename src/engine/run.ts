// Run aggregate root + deterministic resolver + pluggable kill meters (corporate_gm, startup_ceo).
// Numerics and RNG consumption order are identical to the Director-approved GS-102/GS-202 engine,
// so survival numbers and fingerprints reproduce exactly (see src/test/parity.test.ts).
import type {
  Checkpoint, Deltas, KillReview, MacroPeriod, MetricKey, Metrics, MoveDef, Policy, Resolution,
  RunStatus, Scenario, TurnRecord,
} from "../domain/types";
import { rolePitchBreakdown, roleMoveBreakdown, type RoleContext } from "./characterModifiers";
import { perkMoveBreakdown, perkPitchBreakdown, perkStartingCashM } from "./perkModifiers";
import type { Rng } from "./prng";

export interface ResolveContext {
  turn: number;
  state: Readonly<Metrics>;
  macro: MacroPeriod;
  difficultyBonus: number;
  /** GS-701 role modifier plus GS-702 perk modifier on the target (0 or absent outside RPG Mode). */
  roleBonus?: number;
}

export interface Resolver {
  resolveMove(move: MoveDef, ctx: ResolveContext, rng: Rng): Resolution;
}

/** Swappable LLM resolver port (not shipped in the MVP): same Resolution shape, must log assumptions. */
export interface LlmFreeformResolver {
  resolveFreeform(text: string, ctx: ResolveContext, rng: Rng): Promise<Resolution & { assumptions: string[]; comparables: string[] }>;
}

export class InvariantViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvariantViolation";
  }
}

export const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));

/**
 * d100 success target before the roll: base + difficulty - 15 if hindsight + macro tailwind (+ GS-701 role modifier),
 * clamped 5..95. With roleBonus 0 (Pure Benchmark, no role, every engine test) the arithmetic is unchanged.
 */
export function moveTarget(move: MoveDef, macro: MacroPeriod, difficultyBonus: number, roleBonus = 0): number {
  let target = move.baseOdds + difficultyBonus;
  if (move.hindsight) target -= 15;
  target += Math.round((macro.marketIndex - 50) / 10);
  if (roleBonus !== 0) target += roleBonus;
  return Math.max(5, Math.min(95, target));
}

export const DeterministicResolver: Resolver = {
  resolveMove(move, ctx, rng) {
    const target = moveTarget(move, ctx.macro, ctx.difficultyBonus, ctx.roleBonus ?? 0);
    const roll = rng.d100();
    const success = roll <= target;
    return { moveId: move.id, target, roll, success, deltas: success ? move.onSuccess : move.onFailure, hindsight: move.hindsight };
  },
};

const BOUNDED: readonly MetricKey[] = ["users", "engagement", "strategicValue", "morale", "trust", "sponsorSupport", "boardConfidence"];

export function meterOf(scenario: Scenario, s: Metrics): number {
  if (scenario.mode === "corporate_gm") return s.sponsorSupport;
  const rw = scenario.killMeter.runway;
  if (!rw) throw new InvariantViolation("startup_ceo scenario without runway config");
  return Math.min(s.boardConfidence, clamp((s.cashM / rw.burnPerTurnM) * 20));
}

export function runwayTurns(scenario: Scenario, s: Metrics): number | null {
  const rw = scenario.killMeter.runway;
  return rw ? s.cashM / rw.burnPerTurnM : null;
}

export function isMoveAvailable(move: MoveDef, turn: number): boolean {
  return turn >= move.earliestTurn && (move.latestTurn === undefined || turn <= move.latestTurn);
}

export function canAfford(move: MoveDef, s: Readonly<Metrics>): boolean {
  const c = move.cost;
  return c.politicalCapital <= s.politicalCapital && c.budget <= s.budget && c.team <= s.team && (c.cashM ?? 0) <= s.cashM;
}

export class Run {
  state: Metrics;
  turns: TurnRecord[] = [];
  status: RunStatus = "running";
  belowCount = 0;
  killedAt = 0;
  /** GDD rule: exactly one kill-review pitch per run. A second breach terminates without a pitch. */
  killPitchUsed = false;
  private readonly fired = new Set<string>();
  readonly scenario: Scenario;
  readonly checkpoint: Checkpoint;
  readonly resolver: Resolver;
  readonly difficultyBonus: number;
  /** GS-701: the player's role context. Absent, Pure Benchmark or no role means every modifier is exactly 0. */
  readonly role: RoleContext | null;

  constructor(scenario: Scenario, checkpoint: Checkpoint, resolver: Resolver = DeterministicResolver, difficultyBonus = 0, role: RoleContext | null = null) {
    this.scenario = scenario;
    this.checkpoint = checkpoint;
    this.resolver = resolver;
    this.difficultyBonus = difficultyBonus;
    this.role = role;
    this.state = { ...checkpoint.state };
    // GS-702 Bridge Architect: a starting runway buffer on startup_ceo cases, RPG Mode only (0 leaves state untouched).
    const buffer = perkStartingCashM(role, scenario);
    if (buffer !== 0) this.state.cashM += buffer;
  }

  get nextTurn(): number {
    return this.checkpoint.turn + this.turns.length;
  }

  get finished(): boolean {
    return this.status === "killed" || this.status === "won";
  }

  meter(): number {
    return meterOf(this.scenario, this.state);
  }

  private apply(d: Deltas): void {
    for (const k of Object.keys(d) as MetricKey[]) this.state[k] += d[k] ?? 0;
  }

  private checkInvariants(movesThisTurn: number): void {
    const s = this.state;
    if (movesThisTurn > 3) throw new InvariantViolation("more than 3 moves in a turn");
    if (s.politicalCapital < 0) throw new InvariantViolation("political capital below 0");
    if (s.team < 0 || s.budget < 0) throw new InvariantViolation("resources below 0");
    for (const k of BOUNDED) if (s[k] < 0 || s[k] > 100) throw new InvariantViolation(`${k} out of range`);
  }

  step(turn: number, policy: Policy, rng: Rng): TurnRecord | undefined {
    if (this.status !== "running" && this.status !== "survived") return undefined;
    const sc = this.scenario;
    const km = sc.killMeter;
    const macro = sc.macro.find((m) => m.turn === turn);
    if (!macro) throw new InvariantViolation(`no macro period for turn ${turn}`);
    const plan = policy[turn] ?? { moves: [] };
    const before = this.meter();
    const rec: TurnRecord = { turn, declared: [], skipped: [], firedEvents: [], resolutions: [], meter: 0, meterDelta: 0, stateAfter: this.state };
    // 1. Declare up to 3 moves; skip unavailable or unaffordable ones.
    let declared = 0;
    for (const id of plan.moves.slice(0, 3)) {
      const mv = sc.moves.find((m) => m.id === id);
      if (!mv || !isMoveAvailable(mv, turn) || !canAfford(mv, this.state)) {
        rec.skipped.push(id);
        continue;
      }
      this.state.politicalCapital -= mv.cost.politicalCapital;
      this.state.cashM -= mv.cost.cashM ?? 0;
      declared++;
      rec.declared.push(id);
      const roleBonus = roleMoveBreakdown(this.role, mv).value + perkMoveBreakdown(this.role, mv).value;
      const ctx: ResolveContext = roleBonus === 0
        ? { turn, state: this.state, macro, difficultyBonus: this.difficultyBonus }
        : { turn, state: this.state, macro, difficultyBonus: this.difficultyBonus, roleBonus };
      const res = this.resolver.resolveMove(mv, ctx, rng);
      rec.resolutions.push(res);
      this.apply(res.deltas);
    }
    // 2. History fires: locked events exactly once; influenceable events roll after political-capital mitigation.
    for (const ev of sc.events.filter((e) => e.turn === turn)) {
      if (this.fired.has(ev.id)) throw new InvariantViolation(`event ${ev.id} fired twice`);
      this.fired.add(ev.id);
      if (ev.tier === "locked") {
        this.apply(ev.deltas);
        rec.firedEvents.push(ev.id);
        continue;
      }
      const tokens = Math.min(plan.tokensAgainst?.[ev.id] ?? 0, this.state.politicalCapital);
      this.state.politicalCapital -= tokens;
      const odds = clamp((ev.baseOdds ?? 50) - tokens * (ev.mitigationPerToken ?? 0));
      if (rng.d100() <= odds) {
        this.apply(ev.deltas);
        rec.firedEvents.push(ev.id);
      }
    }
    // 3. Kill meter update (pluggable).
    const noise = (rng.next() - 0.5) * 2 * sc.executionNoise;
    if (sc.mode === "corporate_gm") {
      const e = km.eva;
      if (!e) throw new InvariantViolation("corporate_gm scenario without eva config");
      const residual = this.state.strategicValue - e.capitalChargePerHead * this.state.team; // a501-08 EVA
      const fit = e.fit * (this.state.strategicValue >= 35 ? 1 : -1); // m502-01 fit
      const drag = e.macroDrag * ((macro.competitorPulse - 50) / 50);
      this.state.sponsorSupport += e.a * residual + fit - drag + noise;
    } else {
      const r = km.runway;
      if (!r) throw new InvariantViolation("startup_ceo scenario without runway config");
      this.state.cashM -= r.burnPerTurnM; // e557-13 runway
      const traction = (this.state.users + this.state.engagement) / 2 - 50;
      const vc = (macro.adVcClimate - 50) * r.vcClimateWeight;
      this.state.boardConfidence += (r.boardSensitivity * traction) / 10 + vc + noise;
    }
    if (this.state.sponsorSupport >= 60 && turn % 2 === 0) this.state.politicalCapital = Math.min(5, this.state.politicalCapital + 1);
    for (const k of BOUNDED) this.state[k] = clamp(this.state[k]);
    this.state.team = Math.max(0, this.state.team);
    this.state.budget = Math.max(0, this.state.budget);
    this.state.cashM = Math.max(0, this.state.cashM);
    this.checkInvariants(declared);
    // 4. Kill check: one pitch roll per review (e532-01, m510-01).
    const m = this.meter();
    rec.meter = m;
    rec.meterDelta = m - before;
    this.belowCount = m < km.threshold ? this.belowCount + 1 : 0;
    const reviewDue = this.belowCount >= km.consecutiveTurns || m <= 0 || turn === km.historicalKillTurn;
    if (reviewDue) {
      const pitchBonus = rolePitchBreakdown(this.role).value + perkPitchBreakdown(this.role).value;
      const rawPitch = sc.mode === "corporate_gm" ? this.state.strategicValue + m / 2 - 20 : m - 25;
      const pitchOdds = clamp(pitchBonus === 0 ? rawPitch : rawPitch + pitchBonus, 2, 90);
      const pitchSpent = this.killPitchUsed;
      const roll = m <= 0 || pitchSpent ? null : rng.d100();
      if (roll !== null) this.killPitchUsed = true;
      const passed = roll !== null && roll <= pitchOdds;
      const review: KillReview = { meter: m, pitchOdds, roll, passed, pitchSpent };
      rec.review = review;
      if (!passed) {
        this.status = "killed";
        this.killedAt = turn;
      } else {
        this.status = "survived";
        this.belowCount = 0;
      }
    }
    rec.stateAfter = { ...this.state };
    this.turns.push(rec);
    if (!this.finished && turn >= sc.turns) this.status = "won";
    return rec;
  }

  play(policy: Policy, rng: Rng): Run {
    for (let t = this.checkpoint.turn; t <= this.scenario.turns; t++) {
      this.step(t, policy, rng);
      if (this.status === "killed") break;
    }
    if (this.status !== "killed") this.status = "won";
    return this;
  }
}
