// GS-704 Pillar 4: deterministic stakeholder trust. Pure TypeScript, no UI, no RNG.
// Trust is derived from the run itself (scenario, checkpoint, role context and the resolved turn records), folded turn
// by turn, so a replayed command log yields the same trust bit for bit and nothing here can feed back into Run.step.
// Pure Benchmark Mode (or no role context) starts every stakeholder at the neutral 60 with no role or meter tilt.
import type { RoleId } from "../domain/character";
import {
  clampTrust, neutralTrust, standingsOf, STAKEHOLDER_IDS, stanceOf, type StakeholderId, type StakeholderStanding, type StanceId,
  type TrustMap,
} from "../domain/stakeholders";
import type { Checkpoint, Scenario, TurnRecord } from "../domain/types";
import { movePillars, type RoleContext } from "./characterModifiers";
import { meterOf } from "./run";

/** The parts of a Run that trust is derived from (a live Run, a replayed Run or a test double built by Run.step). */
export interface StakeholderRunView {
  readonly scenario: Scenario;
  readonly checkpoint: Checkpoint;
  readonly role: RoleContext | null;
  readonly turns: readonly TurnRecord[];
}

/** Largest change one turn can make to one stakeholder, either way. */
export const MAX_TURN_SHIFT = 10;
/** Largest starting tilt from the meter's distance to the kill line, and from the role's alignment. */
export const MAX_METER_TILT = 8;
export const MAX_ROLE_TILT = 10;

/** Who each role starts aligned with (RPG Mode only). Every role wins one camp and costs itself another. */
export const ROLE_TILT: Record<RoleId, Partial<TrustMap>> = {
  turnaround_cfo: { cfo: 10, board_chair: 4, product_lead: -6 },
  product_founder: { product_lead: 10, market_investors: 4, cfo: -6 },
  corporate_gm: { board_chair: 10, cfo: 4, market_investors: -6 },
  contrarian_operator: { market_investors: 8, product_lead: 4, board_chair: -8 },
  growth_strategist: { market_investors: 8, product_lead: 4, cfo: -6 },
};

const zero = (): TrustMap => ({ board_chair: 0, cfo: 0, product_lead: 0, market_investors: 0 });
const bound = (v: number, lim: number): number => Math.max(-lim, Math.min(lim, Math.round(v)));

/** True when trust should carry the role and meter tilt: RPG Mode with a role context. */
export function tiltActive(role: RoleContext | null | undefined): boolean {
  return !!role && role.mode === "rpg";
}

/** Starting trust for a run. Pure Benchmark or no context: all four at 60. RPG: 60 + meter tilt + role tilt. */
export function initialTrust(scenario: Scenario, checkpoint: Checkpoint, role: RoleContext | null): TrustMap {
  const t = neutralTrust();
  if (!tiltActive(role)) return t;
  const meter = meterOf(scenario, checkpoint.state);
  const tilt = bound((meter - scenario.killMeter.threshold) / 5, MAX_METER_TILT);
  t.board_chair += tilt;
  t.market_investors += bound(tilt / 2, MAX_METER_TILT);
  const rw = scenario.killMeter.runway;
  if (rw) t.cfo += bound((checkpoint.state.cashM / rw.burnPerTurnM - 4) * 2, 6);
  const eva = scenario.killMeter.eva;
  if (eva) t.cfo += checkpoint.state.strategicValue - eva.capitalChargePerHead * checkpoint.state.team >= 0 ? 4 : -4;
  const roleTilt = role?.roleId ? ROLE_TILT[role.roleId] : {};
  for (const id of STAKEHOLDER_IDS) t[id] = clampTrust(t[id] + bound(roleTilt[id] ?? 0, MAX_ROLE_TILT));
  return t;
}

/**
 * Trust deltas one resolved turn earns, before clamping to 0..100. Finance moves (P1/P2) speak to the CFO and the
 * board, product moves (P4) to the product lead and the market, strategy (P3) to the market, leadership (P5) to the
 * board. A radical bet pleases the product lead even on a miss but costs the CFO; a hindsight move costs the board.
 * The meter's movement and the kill review land on the board and the market.
 */
export function turnTrustDeltas(scenario: Scenario, rec: TurnRecord): TrustMap {
  const d = zero();
  for (const res of rec.resolutions) {
    const mv = scenario.moves.find((m) => m.id === res.moveId);
    if (!mv) continue;
    const p = movePillars(mv);
    const s = res.success ? 1 : -1;
    if (p.has("P1") || p.has("P2")) { d.cfo += 3 * s; d.board_chair += s; }
    if (p.has("P4")) { d.product_lead += 3 * s; d.market_investors += s; }
    if (p.has("P3")) { d.market_investors += 2 * s; d.board_chair += s; }
    if (p.has("P5")) d.board_chair += 2 * s;
    if (mv.riskTier === "radical") {
      d.product_lead += res.success ? 3 : 1;
      d.market_investors += res.success ? 3 : -2;
      if (!res.success) d.cfo -= 3;
    }
    if ((mv.cost.cashM ?? 0) > 0) d.cfo -= 1;
    if (res.hindsight) d.board_chair -= 1;
  }
  if (rec.declared.length === 0) { d.product_lead -= 2; d.market_investors -= 1; }
  d.board_chair += bound(rec.meterDelta / 2, 5);
  d.market_investors += bound(rec.meterDelta / 4, 3);
  const rw = scenario.killMeter.runway;
  if (rw && rec.stateAfter.cashM / rw.burnPerTurnM < 2) d.cfo -= 2;
  if (rec.review) {
    if (rec.review.passed) d.board_chair += 3;
    else { d.board_chair -= 8; d.market_investors -= 4; }
  }
  for (const id of STAKEHOLDER_IDS) d[id] = bound(d[id], MAX_TURN_SHIFT);
  return d;
}

export function applyTrust(trust: TrustMap, deltas: TrustMap): TrustMap {
  const out = { ...trust };
  for (const id of STAKEHOLDER_IDS) out[id] = clampTrust(trust[id] + deltas[id]);
  return out;
}

/** Trust after each step of the run: index 0 is the start, index n is after the n-th resolved turn. */
export function trustTrack(run: StakeholderRunView): TrustMap[] {
  const track: TrustMap[] = [initialTrust(run.scenario, run.checkpoint, run.role)];
  for (const rec of run.turns) track.push(applyTrust(track[track.length - 1], turnTrustDeltas(run.scenario, rec)));
  return track;
}

export function currentTrust(run: StakeholderRunView): TrustMap {
  const track = trustTrack(run);
  return track[track.length - 1];
}

export function runStandings(run: StakeholderRunView): StakeholderStanding[] {
  return standingsOf(currentTrust(run), run.scenario.mode);
}

export interface StakeholderShift {
  stakeholderId: StakeholderId;
  /** Applied change after clamping to 0..100; never 0. */
  delta: number;
  trust: number;
  stance: StanceId;
}

/** Nonzero changes between two trust maps, in catalog order. */
export function diffTrust(before: TrustMap, after: TrustMap): StakeholderShift[] {
  return STAKEHOLDER_IDS.filter((id) => after[id] !== before[id]).map((id) => ({
    stakeholderId: id, delta: after[id] - before[id], trust: after[id], stance: stanceOf(after[id]),
  }));
}

/** The shifts the run's most recent turn caused (empty before the first turn). */
export function lastTurnShifts(run: StakeholderRunView): StakeholderShift[] {
  const track = trustTrack(run);
  return track.length < 2 ? [] : diffTrust(track[track.length - 2], track[track.length - 1]);
}
