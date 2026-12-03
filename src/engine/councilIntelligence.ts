// GS-704 Pillar 4: state-aware Council intelligence. Pure TypeScript, no UI, no RNG.
// "Ask the council" returns three conflicting executive memos (Board / Sponsor, CFO / Finance, Product / Strategy Lead)
// grounded in the live kill meter, runway or capital charge, turns left, stakeholder trust, the player's role and the
// moves in hand. Every cited concept ID is validated against the pinned 104-concept tree before it leaves this file.
// The rules provider is the default; any other AdvisorProvider (an LLM port, a scripted tutor) plugs in behind the
// same interface and is validated the same way, so a provider can never put an unknown concept ID in front of a player.
import { getRole, type RoleId, type SimulationMode } from "../domain/character";
import { getConcept, KB_IDS, type PillarId } from "../domain/kb";
import {
  getStakeholder, KILL_RISK_TRUST, STANCE_FLOOR, STANCE_LABEL, standingsOf, type StakeholderId, type StakeholderStanding, type StanceId,
  type TrustMap,
} from "../domain/stakeholders";
import type { Archetype, Checkpoint, KillMeterKind, Metrics, Scenario, TurnRecord } from "../domain/types";
import { movePillars, roleMoveBreakdown, type RoleContext } from "./characterModifiers";
import { perkMoveBreakdown } from "./perkModifiers";
import { canAfford, isMoveAvailable, meterOf, moveTarget, runwayTurns } from "./run";
import { runStandings } from "./stakeholders";

/** Concepts the council anchors on. Every one is checked against KB_IDS in stakeholders.test.ts and on every brief. */
export const COUNCIL_ANCHORS = {
  managingUp: "m510-03-managing-up-executive-sponsorship",
  decisionQuality: "qm501-02-decision-quality-vs-outcome",
  corporateVenturing: "m502-08-corporate-venturing-resource-allocation",
  bottomLineUpFront: "m510-01-executive-communication-bottom-line-up-front",
  runway: "e557-13-runway-bridge",
  eva: "a501-08-eva-residual-income",
  stageGate: "f502-08-real-options-stage-gate",
  killCriteria: "mk554-06-product-portfolio-kill-criteria",
  coldStart: "e510-05-platform-cold-start-developer-ecosystems",
  evidenceLadder: "mk554-03-experiment-design-evidence-ladder",
} as const;

export type CouncilSeatId = "board" | "finance" | "strategy";
export const COUNCIL_SEATS: readonly CouncilSeatId[] = ["board", "finance", "strategy"];
/** The stakeholder whose trust each seat speaks with. */
export const SEAT_STAKEHOLDER: Record<CouncilSeatId, StakeholderId> = { board: "board_chair", finance: "cfo", strategy: "product_lead" };
export type CouncilPosition = "press" | "hold" | "cut";

/** One move the player can declare this turn, with its live odds. */
export interface CouncilMove {
  id: string;
  title: string;
  radical: boolean;
  hindsight: boolean;
  affordable: boolean;
  /** d100 success target with difficulty, macro, role and perk terms (5..95). */
  target: number;
  /** Role plus perk term on the target; 0 in Pure Benchmark or with no role. */
  roleBonus: number;
  roleReason: string;
  pillars: PillarId[];
  conceptIds: string[];
  cashCostM: number;
  /** Sum of the positive on-success deltas to users, engagement and strategic value. */
  upside: number;
}

/** Everything a provider may read. Plain data: no Run, no store, safe to serialise to a remote provider. */
export interface CouncilContext {
  scenarioId: string;
  scenarioTitle: string;
  archetype: Archetype;
  mode: KillMeterKind;
  turn: number;
  turnsLeft: number;
  period: string;
  meter: number;
  threshold: number;
  /** meter - threshold; negative means a kill review is coming. */
  meterGap: number;
  runwayTurns: number | null;
  cashM: number;
  /** EVA residual (strategic value - capital charge on the team) on corporate cases, else null. */
  residual: number | null;
  politicalCapital: number;
  killPitchUsed: boolean;
  stakeholders: StakeholderStanding[];
  roleId: RoleId | null;
  simulationMode: SimulationMode;
  hand: CouncilMove[];
  selectedMoveIds: string[];
}

export interface CouncilMemo {
  seat: CouncilSeatId;
  stakeholderId: StakeholderId;
  title: string;
  trust: number;
  stance: StanceId;
  position: CouncilPosition;
  recommendedMoveId: string | null;
  sentences: string[];
  conceptIds: string[];
}

export interface CouncilBrief {
  providerId: string;
  turn: number;
  period: string;
  memos: CouncilMemo[];
  /** One line naming where the seats disagree. */
  conflict: string;
}

/** Extensible port: the rules engine below, or a model-backed provider. Output is always validated. */
export interface AdvisorProvider {
  readonly id: string;
  brief(ctx: CouncilContext): CouncilBrief | Promise<CouncilBrief>;
}

/** The parts of a Run the council reads. */
export interface CouncilRunView {
  readonly scenario: Scenario;
  readonly checkpoint: Checkpoint;
  readonly role: RoleContext | null;
  readonly turns: readonly TurnRecord[];
  readonly state: Metrics;
  readonly difficultyBonus: number;
  readonly killPitchUsed: boolean;
  readonly nextTurn: number;
}

const DELTA_UPSIDE: readonly (keyof Metrics)[] = ["users", "engagement", "strategicValue"];

/** trust overrides the run's derived trust (GS-802: a Blind Chair run passes the ledger-adjusted map). */
export function buildCouncilContext(run: CouncilRunView, selectedMoveIds: readonly string[] = [], trust?: TrustMap): CouncilContext {
  const sc = run.scenario;
  const turn = Math.min(run.nextTurn, sc.turns);
  const macro = sc.macro.find((m) => m.turn === turn) ?? sc.macro[sc.macro.length - 1];
  const meter = meterOf(sc, run.state);
  const eva = sc.killMeter.eva;
  const hand: CouncilMove[] = sc.moves.filter((m) => isMoveAvailable(m, turn)).map((m) => {
    const role = roleMoveBreakdown(run.role, m);
    const perk = perkMoveBreakdown(run.role, m);
    const roleBonus = role.value + perk.value;
    return {
      id: m.id, title: m.title, radical: m.riskTier === "radical", hindsight: m.hindsight, affordable: canAfford(m, run.state),
      target: moveTarget(m, macro, run.difficultyBonus, roleBonus), roleBonus, roleReason: [role.reason, perk.reason].filter(Boolean).join(", "),
      pillars: [...movePillars(m)].sort(), conceptIds: [...m.conceptIds], cashCostM: m.cost.cashM ?? 0,
      upside: DELTA_UPSIDE.reduce((a, k) => a + Math.max(0, m.onSuccess[k] ?? 0), 0),
    };
  });
  return {
    scenarioId: sc.id, scenarioTitle: sc.title, archetype: sc.archetype, mode: sc.mode, turn, turnsLeft: Math.max(0, sc.turns - turn + 1),
    period: macro?.period ?? `T${turn}`, meter, threshold: sc.killMeter.threshold, meterGap: meter - sc.killMeter.threshold,
    runwayTurns: runwayTurns(sc, run.state), cashM: run.state.cashM,
    residual: eva ? run.state.strategicValue - eva.capitalChargePerHead * run.state.team : null,
    politicalCapital: run.state.politicalCapital, killPitchUsed: run.killPitchUsed, stakeholders: trust ? standingsOf(trust, sc.mode) : runStandings(run),
    roleId: run.role?.roleId ?? null, simulationMode: run.role?.mode ?? "rpg", hand, selectedMoveIds: [...selectedMoveIds],
  };
}

const standingOf = (ctx: CouncilContext, id: StakeholderId): StakeholderStanding =>
  ctx.stakeholders.find((s) => s.id === id) ?? { id, title: getStakeholder(id).title[ctx.mode], trust: 60, stance: "supportive" };

const hasPillar = (m: CouncilMove, ...p: PillarId[]): boolean => m.pillars.some((x) => p.includes(x));
const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();

function pick(hand: readonly CouncilMove[], score: (m: CouncilMove) => number, exclude: string | null = null): CouncilMove | null {
  const open = hand.filter((m) => m.affordable && m.id !== exclude);
  if (open.length === 0) return null;
  return [...open].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
}

/** CFO: odds, low cash, finance pillars; a radical or hindsight move is the last thing it funds. */
const financeScore = (m: CouncilMove): number =>
  m.target + (hasPillar(m, "P1", "P2") ? 25 : 0) - m.cashCostM * 4 - (m.radical ? 40 : 0) - (m.hindsight ? 50 : 0);
/** Product / Strategy: convexity and upside; a radical bet first, then product or strategy moves. */
const strategyScore = (m: CouncilMove): number =>
  (m.radical ? 60 : 0) + (hasPillar(m, "P4", "P3") ? 20 : 0) + m.upside + m.roleBonus * 2 - (m.hindsight ? 50 : 0) - m.target / 10;

/** How sharp a seat's odds read is: Allied seats give the number, the rest only its direction. */
function oddsLine(m: CouncilMove, s: StakeholderStanding): string {
  const role = m.roleBonus !== 0 ? ` Your role moves it ${m.roleBonus > 0 ? "+" : ""}${m.roleBonus} (${m.roleReason}).` : "";
  if (s.trust >= STANCE_FLOOR.allied) return `I'd put ${m.id} at a ${m.target} in 100 target this period.${role}`;
  const read = m.target >= 60 ? "better than even" : m.target >= 45 ? "close to a coin flip" : "worse than even";
  return `I read ${m.id} as ${read}.${role}`;
}

const stanceLead = (s: StakeholderStanding): string => `${STANCE_LABEL[s.stance]} (trust ${s.trust}).`;

function boardMemo(ctx: CouncilContext, fin: CouncilMove | null, strat: CouncilMove | null): CouncilMemo {
  const s = standingOf(ctx, "board_chair");
  const atRisk = ctx.meterGap < 10 || s.trust < KILL_RISK_TRUST;
  const sideWithFinance = atRisk || ctx.turnsLeft <= 1;
  const rec = sideWithFinance ? fin ?? strat : strat ?? fin;
  const sentences = [`${stanceLead(s)} Bottom line: ${rec ? `back ${rec.title} (${rec.id})` : "hold this turn and protect what you have"}, and tell me why before I hear it elsewhere.`];
  const ids: string[] = [COUNCIL_ANCHORS.managingUp];
  if (ctx.meterGap < 0) {
    sentences.push(`Your kill meter is ${fmt(ctx.meter)} against a review line of ${ctx.threshold}; a review is coming${ctx.killPitchUsed ? " and your one pitch is already spent" : ""}, so lead with the miss and the plan.`);
    ids.push(COUNCIL_ANCHORS.bottomLineUpFront);
  } else {
    sentences.push(`Your kill meter is ${fmt(ctx.meter)}, ${fmt(ctx.meterGap)} above the review line with ${ctx.turnsLeft} turn${ctx.turnsLeft === 1 ? "" : "s"} left; I judge the call you make, not the dice.`);
    ids.push(COUNCIL_ANCHORS.decisionQuality);
  }
  if (ctx.mode === "corporate_gm") {
    sentences.push("Every head you hold competes with the core business for the same budget line, so show me the gate where you would hand it back.");
    ids.push(COUNCIL_ANCHORS.corporateVenturing);
  }
  const hind = ctx.hand.find((m) => m.hindsight && ctx.selectedMoveIds.includes(m.id));
  if (hind) sentences.push(`Drop ${hind.id} unless you can name a signal available in ${ctx.period}; hindsight costs you odds and my confidence.`);
  if (s.trust < KILL_RISK_TRUST) sentences.push("My confidence is thin: one more miss and I call the review myself.");
  else if (rec) sentences.push(oddsLine(rec, s));
  else sentences.push("Holding is a decision too; tell me what evidence would make you move next turn.");
  if (rec) ids.push(...rec.conceptIds.filter((id) => getConcept(id)?.pillarId === "P5"));
  return memo(ctx, "board", s, sideWithFinance ? "hold" : "press", rec, sentences, ids);
}

function financeMemo(ctx: CouncilContext, fin: CouncilMove | null, strat: CouncilMove | null): CouncilMemo {
  const s = standingOf(ctx, "cfo");
  const ids: string[] = [];
  const sentences = [`${stanceLead(s)} ${fin ? `Fund ${fin.title} (${fin.id}) and nothing that bets the cushion.` : "Nothing in hand is affordable; hold cash and political capital."}`];
  if (ctx.mode === "startup_ceo") {
    const rw = ctx.runwayTurns ?? 0;
    sentences.push(`You hold ${fmt(ctx.cashM)}M, about ${fmt(rw)} turns of runway at this burn; ${rw < 3 ? "bridge first, grow second" : "that buys one real experiment, not two"}.`);
    ids.push(COUNCIL_ANCHORS.runway);
  } else {
    const r = ctx.residual ?? 0;
    sentences.push(`Residual value after the capital charge on your team is ${fmt(r)}; ${r < 0 ? "below zero is how leadership justifies pulling heads" : "keep it positive and the sponsor has cover"}.`);
    ids.push(COUNCIL_ANCHORS.eva);
  }
  if (strat && strat.radical && strat.id !== fin?.id) {
    sentences.push(`If you must take ${strat.id}, stage it: commit the smallest tranche and buy the option to stop.`);
    ids.push(COUNCIL_ANCHORS.stageGate);
  }
  sentences.push(fin ? oddsLine(fin, s) : "Every turn you hold costs burn, so name the move you will fund the moment cash allows.");
  if (fin) ids.push(...fin.conceptIds.filter((id) => { const p = getConcept(id)?.pillarId; return p === "P1" || p === "P2"; }));
  const tight = ctx.mode === "startup_ceo" ? (ctx.runwayTurns ?? 0) < 2 : (ctx.residual ?? 0) < 0;
  return memo(ctx, "finance", s, tight ? "cut" : "hold", fin, sentences, ids);
}

function strategyMemo(ctx: CouncilContext, strat: CouncilMove | null): CouncilMemo {
  const s = standingOf(ctx, "product_lead");
  const market = standingOf(ctx, "market_investors");
  const ids: string[] = [];
  const sentences = [`${stanceLead(s)} ${strat ? `Press ${strat.title} (${strat.id}); playing safe here is how cases end up in the graveyard.` : "Nothing bold is affordable; spend this turn buying evidence for the next one."}`];
  sentences.push(`${market.title} read ${STANCE_LABEL[market.stance].toLowerCase()} (trust ${market.trust}); ${market.trust >= STANCE_FLOOR.supportive ? "they will reward a credible bet" : "they need proof before they believe a pivot"}.`);
  if (ctx.archetype === "contrarian_gauntlet" || strat?.pillars.includes("P3")) {
    sentences.push("Momentum compounds on one side of the market first; win the side that pulls the other in.");
    ids.push(COUNCIL_ANCHORS.coldStart);
  }
  if (ctx.meterGap < 10 || ctx.archetype === "graveyard_reversal") {
    sentences.push("Write the kill criteria for this bet now, before the review writes them for you.");
    ids.push(COUNCIL_ANCHORS.killCriteria);
  } else {
    ids.push(COUNCIL_ANCHORS.evidenceLadder);
  }
  if (strat) sentences.push(oddsLine(strat, s));
  if (strat) ids.push(...strat.conceptIds.filter((id) => { const p = getConcept(id)?.pillarId; return p === "P3" || p === "P4"; }));
  return memo(ctx, "strategy", s, "press", strat, sentences.slice(0, 5), ids);
}

function memo(
  ctx: CouncilContext, seat: CouncilSeatId, s: StakeholderStanding, position: CouncilPosition, rec: CouncilMove | null, sentences: string[],
  ids: string[],
): CouncilMemo {
  const conceptIds = [...new Set(ids)].filter((id) => KB_IDS.has(id)).slice(0, 4);
  return {
    seat, stakeholderId: SEAT_STAKEHOLDER[seat], title: standingOf(ctx, SEAT_STAKEHOLDER[seat]).title, trust: s.trust, stance: s.stance, position,
    recommendedMoveId: rec?.id ?? null, sentences: sentences.slice(0, 5), conceptIds,
  };
}

/** The deterministic, rules-based council. Finance and Strategy never recommend the same move while two are affordable. */
export const rulesAdvisorProvider: AdvisorProvider = {
  id: "rules-v1",
  brief(ctx: CouncilContext): CouncilBrief {
    const fin = pick(ctx.hand, financeScore);
    const strat = pick(ctx.hand, strategyScore, fin?.id ?? null) ?? fin;
    const memos = [boardMemo(ctx, fin, strat), financeMemo(ctx, fin, strat), strategyMemo(ctx, strat)];
    const roleNote = ctx.roleId && ctx.simulationMode === "rpg" ? ` As ${getRole(ctx.roleId).title}, your role shifts the odds you see.` : "";
    const conflict = fin && strat && fin.id !== strat.id
      ? `Finance backs ${fin.id}, Strategy presses ${strat.id}; the Board sides with ${memos[0].recommendedMoveId ?? "holding"}.${roleNote}`
      : `The council agrees on ${fin?.id ?? "holding"} this turn.${roleNote}`;
    return { providerId: rulesAdvisorProvider.id, turn: ctx.turn, period: ctx.period, memos, conflict };
  },
};

export interface BriefValidation {
  valid: boolean;
  /** Cited IDs missing from the pinned tree. */
  unknownConceptIds: string[];
  /** Recommended moves that are not in hand this turn. */
  unknownMoveIds: string[];
  problems: string[];
}

/** Checks any provider's brief: three seats, 1..5 sentences each, every concept in the tree, every move in hand. */
export function validateBrief(brief: CouncilBrief, ctx: CouncilContext): BriefValidation {
  const problems: string[] = [];
  const handIds = new Set(ctx.hand.map((m) => m.id));
  const unknownConceptIds = brief.memos.flatMap((m) => m.conceptIds).filter((id) => !KB_IDS.has(id));
  const unknownMoveIds = brief.memos.map((m) => m.recommendedMoveId).filter((id): id is string => id !== null && !handIds.has(id));
  const seats = brief.memos.map((m) => m.seat).sort().join(",");
  if (seats !== [...COUNCIL_SEATS].sort().join(",")) problems.push(`seats ${seats}`);
  for (const m of brief.memos) {
    if (m.sentences.length < 1 || m.sentences.length > 5) problems.push(`${m.seat} has ${m.sentences.length} sentences`);
    if (m.conceptIds.length === 0) problems.push(`${m.seat} cites no concept`);
  }
  if (unknownConceptIds.length) problems.push(`unknown concepts ${unknownConceptIds.join(" ")}`);
  if (unknownMoveIds.length) problems.push(`moves not in hand ${unknownMoveIds.join(" ")}`);
  return { valid: problems.length === 0, unknownConceptIds, unknownMoveIds, problems };
}

/** A provider's brief with unknown concepts and out-of-hand recommendations stripped, so nothing invalid reaches a player. */
export function sanitizeBrief(brief: CouncilBrief, ctx: CouncilContext): CouncilBrief {
  const handIds = new Set(ctx.hand.map((m) => m.id));
  return {
    ...brief,
    memos: brief.memos.map((m) => ({
      ...m,
      conceptIds: m.conceptIds.filter((id) => KB_IDS.has(id)),
      recommendedMoveId: m.recommendedMoveId !== null && handIds.has(m.recommendedMoveId) ? m.recommendedMoveId : null,
    })),
  };
}

/** Synchronous council for the store and the UI: the rules provider, validated. */
export function councilBrief(run: CouncilRunView, selectedMoveIds: readonly string[] = [], trust?: TrustMap): CouncilBrief {
  const ctx = buildCouncilContext(run, selectedMoveIds, trust);
  const brief = rulesAdvisorProvider.brief(ctx);
  if (brief instanceof Promise) throw new Error("rules provider must be synchronous");
  return sanitizeBrief(brief, ctx);
}

/** Any provider, sync or async, validated and sanitised. */
export async function askProvider(provider: AdvisorProvider, run: CouncilRunView, selectedMoveIds: readonly string[] = []): Promise<CouncilBrief> {
  const ctx = buildCouncilContext(run, selectedMoveIds);
  return sanitizeBrief(await provider.brief(ctx), ctx);
}
