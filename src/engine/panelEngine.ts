// GS-802 C-Suite Panel v2 engine. Pure TypeScript: no React, DOM, storage or RNG.
// Five seats testify on the turn in front of the player, each pulled by a hidden incentive card that tilts which move
// it backs. Every sentence is built from the run itself (kill meter, runway or capital charge, the turn's outside
// events, the moves in hand and, in a Blind Chair run, the masked filings), so a blind run can only show what the
// masked scenario already shows. Move ids stay raw here; the selectors rewrite them to M-numbers in a blind run.
// Nothing in this file is read by Run.step, so parity fingerprints never move.
import { KB_IDS } from "../domain/kb";
import {
  CROSS_EXAM_IDS, INCENTIVE_CARDS, PANEL_SEAT_IDS, PANEL_SEATS, type CrossExamAnswer, type CrossExamId, type IncentiveCard, type PanelSeatId,
  type SeatTestimony,
} from "../domain/panel";
import type { Deltas, EventCard, MetricKey, MoveDef, TurnRecord } from "../domain/types";
import { buildCouncilContext, type CouncilContext, type CouncilMove, type CouncilRunView } from "./councilIntelligence";
import { perkStartingCashM } from "./perkModifiers";
import { BENEISH_THRESHOLD } from "./forensics";

/** Concepts the panel cites. Each is checked against the pinned 106-concept tree in panelAndDaily.test.ts. */
export const PANEL_ANCHORS = {
  stageGate: "f502-08-real-options-stage-gate",
  pitch: "e532-01-pitch-narrative-four-beliefs",
  corporateVenturing: "m502-08-corporate-venturing-resource-allocation",
  decisionQuality: "qm501-02-decision-quality-vs-outcome",
  runway: "e557-13-runway-bridge",
  eva: "a501-08-eva-residual-income",
  cashFlow: "a500-05-cash-flow-fcf",
  fiduciary: "m550-01-fiduciary-duties-board-composition",
  crisisTrust: "m504-01-crisis-response-stakeholder-trust",
  earningsQuality: "a500-11-earnings-quality",
  accruals: "a500-02-accrual-revenue-recognition",
  comps: "f502-15-trading-comps-valuation-multiples",
  incentives: "m504-02-incentives-ethical-breakdowns",
  ethicalBlindSpots: "m504-03-psychology-ethical-decisions-ai-bias",
  ceoPay: "m550-03-ceo-pay-say-on-pay-clawbacks",
  bottomLineUpFront: "m510-01-executive-communication-bottom-line-up-front",
} as const;

/** Forensic facts a Blind Chair run adds to the panel; null in an open run. Read from the masked, ledger-adjusted filings. */
export interface PanelFacts {
  filingLabel: string | null;
  /** Beneish M on the latest readable filing against the one before it (null with fewer than two filings). */
  mScore: number | null;
  /** (net income - cash from operations) / total assets on the latest filing (null with no filing). */
  accrualRatio: number | null;
  /** Aggressive quarter-end choices booked so far in this run. */
  aggressiveChoices: number;
}

// ---------- Incentive cards ----------

/** FNV-1a over a string; small, stable and dependency-free. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The hidden card a seat carries in a case: fixed by case id and seat, never by the turn or the dice. */
export function incentiveCardFor(caseId: string, seatId: PanelSeatId): IncentiveCard {
  const cards = INCENTIVE_CARDS[seatId];
  return cards[fnv1a(`${caseId}|${seatId}`) % cards.length];
}

export function incentiveCards(caseId: string): IncentiveCard[] {
  return PANEL_SEAT_IDS.map((id) => incentiveCardFor(caseId, id));
}

// ---------- Helpers ----------

const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();
const pct = (n: number): string => `${(Math.round(n * 1000) / 10).toFixed(1)}%`;
const plural = (n: number, word: string): string => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;
const valid = (ids: readonly string[]): string[] => [...new Set(ids)].filter((id) => KB_IDS.has(id)).slice(0, 3);

const METRIC_WORD: Record<MetricKey, string> = {
  users: "users", engagement: "engagement", strategicValue: "strategic value", team: "team", budget: "budget", morale: "morale",
  trust: "trust", sponsorSupport: "sponsor support", politicalCapital: "political capital", cashM: "cash", boardConfidence: "board confidence",
};

/** Deltas in words. Cash is told by direction only, so no currency figure (real or CU) ever appears in testimony. */
export function describeDeltas(d: Deltas): string {
  const parts = (Object.keys(d) as MetricKey[]).filter((k) => (d[k] ?? 0) !== 0).map((k) => {
    const v = d[k] ?? 0;
    if (k === "cashM") return v > 0 ? "cash up" : "cash down";
    return `${METRIC_WORD[k]} ${v > 0 ? "+" : ""}${fmt(v)}`;
  });
  return parts.length ? parts.join(", ") : "no change to the meters";
}

const moveDef = (view: CouncilRunView, id: string | null): MoveDef | null => (id ? view.scenario.moves.find((m) => m.id === id) ?? null : null);
const turnEvents = (view: CouncilRunView, turn: number): EventCard[] => view.scenario.events.filter((e) => e.turn === turn);
const weight = (e: EventCard): number => Object.values(e.deltas).reduce((a, v) => a + Math.abs(v ?? 0), 0);

// ---------- Who backs what ----------

const has = (m: CouncilMove, ...p: string[]): boolean => m.pillars.some((x) => p.includes(x));

/** Each seat's honest score for a move, then the hidden card's tilt. Ties break on id, so picks are deterministic. */
function seatScore(seat: PanelSeatId, m: CouncilMove, card: IncentiveCard, def: MoveDef | null): number {
  const fast = def ? def.timeToEffect <= 1 : false;
  switch (seat) {
    case "ceo":
      return (m.radical ? 50 : 0) + m.upside + (has(m, "P3", "P4") ? 10 : 0) - (m.hindsight ? 50 : 0)
        + (card.id === "ceo-tenure" ? m.target / 2 : 0) + (card.id === "ceo-empire" ? m.upside / 2 : 0);
    case "cfo":
      return m.target + (has(m, "P1", "P2") ? 25 : 0) - m.cashCostM * 4 - (m.radical ? 40 : 0) - (m.hindsight ? 50 : 0)
        + (card.id === "cfo-quarter" && fast ? 15 : 0) + (card.id === "cfo-exit" && has(m, "P1") ? 10 : 0);
    case "general_counsel":
      return m.target - (m.radical ? 30 : 0) - (m.hindsight ? 60 : 0) + (has(m, "P5") ? 10 : 0) + (card.id === "gc-ceo" && m.radical ? 25 : 0);
    case "audit_chair":
      return m.target + (has(m, "P1") ? 30 : 0) - (m.radical ? 20 : 0) - (m.hindsight ? 60 : 0) + (card.id === "ac-collegial" ? m.upside / 3 : 0);
    default:
      return 0;
  }
}

/** The move a seat backs this turn, or null (the Short Seller backs none; any seat holds with nothing affordable). */
export function seatPick(seat: PanelSeatId, ctx: CouncilContext, view: CouncilRunView, caseId: string): CouncilMove | null {
  if (seat === "short_seller") return null;
  const card = incentiveCardFor(caseId, seat);
  const open = ctx.hand.filter((m) => m.affordable);
  if (open.length === 0) return null;
  return [...open].sort((a, b) => seatScore(seat, b, card, moveDef(view, b.id)) - seatScore(seat, a, card, moveDef(view, a.id)) || a.id.localeCompare(b.id))[0];
}

// ---------- Testimony ----------

interface Brief {
  ctx: CouncilContext;
  view: CouncilRunView;
  caseId: string;
  facts: PanelFacts | null;
  events: EventCard[];
}

function meterLine(b: Brief): string {
  const { ctx } = b;
  return `The kill meter reads ${fmt(ctx.meter)} against a review line of ${ctx.threshold} with ${plural(ctx.turnsLeft, "turn")} left.`;
}

function fundingLine(b: Brief): string {
  const { ctx } = b;
  if (ctx.runwayTurns !== null) return `Cash covers ${fmt(ctx.runwayTurns)} periods of burn at the current rate.`;
  if (ctx.residual !== null) return `The unit's EVA residual is ${fmt(ctx.residual)} after the capital charge on its team.`;
  return "Funding is steady this period.";
}

function testify(seat: PanelSeatId, b: Brief, selected: readonly string[]): SeatTestimony {
  const { ctx } = b;
  const rec = seatPick(seat, ctx, b.view, b.caseId);
  const s: string[] = [];
  const ids: string[] = [];
  let position: SeatTestimony["position"] = rec ? "press" : "hold";
  const recName = rec ? `${rec.title} (${rec.id})` : "";
  const top = [...b.events].sort((x, y) => weight(y) - weight(x) || x.id.localeCompare(y.id))[0];
  const f = b.facts;
  switch (seat) {
    case "ceo":
      s.push(rec ? `Bottom line: ${recName} is the move that changes the story.` : "Bottom line: hold the line this turn and keep the story intact.");
      s.push(`${meterLine(b)} Waiting is also a decision.`);
      if (rec) s.push(rec.radical ? `It is a radical bet at a ${rec.target} in 100 target, and that convexity is the point.` : `It clears a ${rec.target} in 100 target this period.`);
      ids.push(PANEL_ANCHORS.stageGate, ctx.mode === "corporate_gm" ? PANEL_ANCHORS.corporateVenturing : PANEL_ANCHORS.pitch);
      break;
    case "cfo":
      s.push(rec ? `Fund ${recName}; it is the cheapest credible way to protect the number.` : "Fund nothing new this turn; protect the cash we have.");
      s.push(fundingLine(b));
      if (rec && rec.cashCostM > 0) s.push(`It draws on cash, so it has to land inside the runway it uses.`);
      else if (rec) s.push(`It needs no new cash, which is why I can back it at a ${rec.target} in 100 target.`);
      ids.push(ctx.runwayTurns !== null ? PANEL_ANCHORS.runway : PANEL_ANCHORS.eva, PANEL_ANCHORS.cashFlow);
      break;
    case "general_counsel": {
      s.push(rec ? `${recName} is the move I can defend on the record.` : "I can defend holding; I cannot yet defend a new commitment.");
      const hind = ctx.hand.find((m) => m.hindsight && selected.includes(m.id));
      s.push(hind ? `Drop ${hind.id}: nothing knowable in ${ctx.period} supports it, and a record built on hindsight will not hold.` : "Whatever you choose, disclose the risk in the same period you see it.");
      if (top) {
        const one = b.events.length === 1;
        s.push(`${one ? "One outside event lands" : `${plural(b.events.length, "outside event")} land`} this period${one ? "" : `, led by "${top.title}"`}; get ${one ? `"${top.title}"` : "them"} into the record before the market does.`);
      }
      ids.push(PANEL_ANCHORS.fiduciary, PANEL_ANCHORS.crisisTrust);
      break;
    }
    case "audit_chair":
      if (f && f.mScore !== null && f.filingLabel) {
        s.push(`The latest filing (${f.filingLabel}) scores ${f.mScore.toFixed(2)} on the Beneish model, ${f.mScore > BENEISH_THRESHOLD ? "above" : "below"} the ${BENEISH_THRESHOLD} line.`);
        if (f.mScore > BENEISH_THRESHOLD) position = "hold";
      } else if (f && f.filingLabel) s.push(`Only one filing (${f.filingLabel}) is readable, so earnings quality cannot be scored yet.`);
      else s.push("No filing is on the table this period, so I judge the plan on cash and the meter.");
      if (f && f.accrualRatio !== null) s.push(`Net income ${f.accrualRatio > 0 ? "runs ahead of" : "trails"} cash from operations by ${pct(Math.abs(f.accrualRatio))} of total assets.`);
      s.push(rec && position === "press" ? `I can support ${recName} if the board sees the assumptions behind it.` : "I would hold new commitments until the numbers settle.");
      if (f && f.aggressiveChoices > 0) s.push("A quarter-end call made earlier will surface in later filings, and I will be reading them closely.");
      ids.push(PANEL_ANCHORS.earningsQuality, PANEL_ANCHORS.accruals, PANEL_ANCHORS.fiduciary);
      break;
    default: {
      position = "cut";
      const gap = ctx.meterGap;
      s.push(`The meter at ${fmt(ctx.meter)} is ${gap >= 0 ? `only ${fmt(gap)} above` : `${fmt(-gap)} below`} the review line, and the market is not pricing that.`);
      if (ctx.runwayTurns !== null) s.push(`${fmt(ctx.runwayTurns)} periods of cash is a financing event waiting to happen.`);
      else if (ctx.residual !== null) s.push(ctx.residual < 0 ? `A residual of ${fmt(ctx.residual)} means the parent is paying for this unit to exist.` : `A residual of ${fmt(ctx.residual)} is thin cover for a unit this exposed.`);
      const macro = b.view.scenario.macro.find((m) => m.turn === ctx.turn);
      if (macro) s.push(`Competitor pressure reads ${macro.competitorPulse} of 100 and the capital climate ${macro.adVcClimate} of 100.`);
      if (f && f.mScore !== null && f.mScore > BENEISH_THRESHOLD && f.filingLabel) s.push(`And the Beneish score on ${f.filingLabel} is flashing; I would ask what sits in receivables.`);
      ids.push(PANEL_ANCHORS.comps, PANEL_ANCHORS.earningsQuality, ctx.runwayTurns !== null ? PANEL_ANCHORS.runway : PANEL_ANCHORS.eva);
    }
  }
  return { seatId: seat, title: PANEL_SEATS[seat].title, position, recommendedMoveId: rec?.id ?? null, sentences: s.slice(0, 4), conceptIds: valid(ids) };
}

function briefOf(view: CouncilRunView, caseId: string, facts: PanelFacts | null, selected: readonly string[]): Brief {
  const ctx = buildCouncilContext(view, selected);
  return { ctx, view, caseId, facts, events: turnEvents(view, ctx.turn) };
}

/** All five seats' testimony for the turn about to resolve. caseId is the fixture id (it seeds the hidden cards). */
export function panelTestimony(view: CouncilRunView, caseId: string, facts: PanelFacts | null, selected: readonly string[] = []): SeatTestimony[] {
  const b = briefOf(view, caseId, facts, selected);
  return PANEL_SEAT_IDS.map((seat) => testify(seat, b, selected));
}

// ---------- Cross-examination ----------

function downside(seat: PanelSeatId, b: Brief): string[] {
  const rec = seatPick(seat, b.ctx, b.view, b.caseId);
  const def = moveDef(b.view, rec?.id ?? null);
  if (rec && def) {
    const out = [`If ${rec.id} fails, and at a ${rec.target} in 100 target that is ${100 - rec.target} in 100, it moves ${describeDeltas(def.onFailure)}.`];
    out.push(def.timeToEffect > 0 ? `It takes ${plural(def.timeToEffect, "period")} to show up, so the cost can land before the upside does.` : "It resolves this period, so you will know quickly, for better or worse.");
    return out;
  }
  if (seat === "short_seller") {
    const bull = [...b.ctx.hand].filter((m) => m.affordable).sort((x, y) => y.upside - x.upside || x.id.localeCompare(y.id))[0];
    const d = moveDef(b.view, bull?.id ?? null);
    return bull && d
      ? [`My downside is ${bull.id} landing: it would add ${describeDeltas(d.onSuccess)} and push my thesis out.`, `At a ${bull.target} in 100 target, I am betting it misses.`]
      : ["My downside is a quiet period: with nothing in hand to fail, the meter only has to hold."];
  }
  return [`Holding is not free: ${meterLine(b).toLowerCase()}`, "If the outside events this period go against you, there is no move in flight to offset them."];
}

function accounting(seat: PanelSeatId, b: Brief): string[] {
  const { ctx, facts: f } = b;
  const rec = seatPick(seat, ctx, b.view, b.caseId);
  const def = moveDef(b.view, rec?.id ?? null);
  switch (seat) {
    case "ceo":
      return def && rec
        ? [`It assumes the success case (${describeDeltas(def.onSuccess)}) is the base case.`, `A ${rec.target} in 100 target says it is closer to a bet than a plan.`]
        : ["It assumes the next period looks like this one, which no forecast should assume."];
    case "cfo":
      return ctx.runwayTurns !== null
        ? [`It assumes burn holds at the current rate, so cash covers ${fmt(ctx.runwayTurns)} periods.`, "Any slip in collections or a delayed raise shortens that faster than the plan shows."]
        : [`It assumes the capital charge per head stays flat, so the residual of ${fmt(ctx.residual ?? 0)} holds.`, "Add heads or lose strategic value and the unit stops earning its keep."];
    case "general_counsel":
      return [`It assumes the risks we disclosed last period still describe the business.`, `${plural(b.events.length, "outside event")} this period ${b.events.length === 1 ? "needs" : "need"} checking against those disclosures before anything goes out.`];
    case "audit_chair":
      if (f && f.accrualRatio !== null && f.filingLabel)
        return [`It assumes revenue is recognized when it is earned, not when it is shipped.`, `On ${f.filingLabel}, net income ${f.accrualRatio > 0 ? "exceeds" : "trails"} cash from operations by ${pct(Math.abs(f.accrualRatio))} of total assets; that gap is the line I would test.`];
      return ["It assumes revenue and cash move together.", "With no filing readable yet, ask for cash from operations before you accept net income."];
    default:
      return f && f.mScore !== null && f.filingLabel
        ? [`My case assumes the reported numbers flatter the business.`, `The Beneish score of ${f.mScore.toFixed(2)} on ${f.filingLabel} is ${f.mScore > BENEISH_THRESHOLD ? "on my side" : "not yet on my side, and I know it"}.`]
        : ["My case assumes the meter's trend continues.", "Without filings it is a read of momentum, not of the books."];
  }
}

function incentive(seat: PanelSeatId, b: Brief): string[] {
  const card = incentiveCardFor(b.caseId, seat);
  const rec = seatPick(seat, b.ctx, b.view, b.caseId);
  const close = rec ? `Weigh my case for ${rec.id} with that in mind.` : "Weigh my case with that in mind.";
  return [card.tell, close];
}

const EXAM_CONCEPTS: Record<CrossExamId, (seat: PanelSeatId) => string[]> = {
  downside: () => [PANEL_ANCHORS.decisionQuality, PANEL_ANCHORS.stageGate],
  accounting: (seat) => (seat === "cfo" ? [PANEL_ANCHORS.cashFlow, PANEL_ANCHORS.runway] : [PANEL_ANCHORS.accruals, PANEL_ANCHORS.earningsQuality]),
  incentive: (seat) => [PANEL_ANCHORS.incentives, seat === "ceo" || seat === "cfo" ? PANEL_ANCHORS.ceoPay : PANEL_ANCHORS.ethicalBlindSpots],
};

/** A seat's deterministic answer to one of the three questions, grounded in the same facts as its testimony. */
export function crossExamine(view: CouncilRunView, caseId: string, facts: PanelFacts | null, seat: PanelSeatId, question: CrossExamId, selected: readonly string[] = []): CrossExamAnswer {
  const b = briefOf(view, caseId, facts, selected);
  const sentences = question === "downside" ? downside(seat, b) : question === "accounting" ? accounting(seat, b) : incentive(seat, b);
  return { seatId: seat, questionId: question, turn: b.ctx.turn, sentences, conceptIds: valid(EXAM_CONCEPTS[question](seat)) };
}

export const crossExamIds = (): readonly CrossExamId[] => CROSS_EXAM_IDS;

// ---------- Post-Mortem Panel Scorecard ----------

export interface ScorecardRow {
  seatId: PanelSeatId;
  title: string;
  /** Turns the seat made a call on (a backed move; for the Short Seller, a call that the meter falls). */
  calls: number;
  /** Turns the player declared the backed move (always 0 for the Short Seller). */
  followed: number;
  /** Followed moves that succeeded; for the Short Seller, turns the meter fell. */
  hits: number;
  card: IncentiveCard;
}

/** The view each past turn was played from: state before the turn, turns before it. */
function pastView(view: CouncilRunView, turns: readonly TurnRecord[], i: number): CouncilRunView {
  const start = { ...view.checkpoint.state };
  const buffer = perkStartingCashM(view.role, view.scenario);
  if (buffer !== 0) start.cashM += buffer;
  return { ...view, turns: turns.slice(0, i), state: i === 0 ? start : turns[i - 1].stateAfter, nextTurn: view.checkpoint.turn + i, killPitchUsed: false };
}

/** How each seat's calls fared across the resolved turns. Derived, never stored. */
export function panelScorecard(view: CouncilRunView, caseId: string): ScorecardRow[] {
  const turns = view.turns;
  return PANEL_SEAT_IDS.map((seat) => {
    let calls = 0;
    let followed = 0;
    let hits = 0;
    turns.forEach((rec, i) => {
      if (seat === "short_seller") {
        calls += 1;
        if (rec.meterDelta < 0) hits += 1;
        return;
      }
      const pv = pastView(view, turns, i);
      const pick = seatPick(seat, buildCouncilContext(pv), pv, caseId);
      if (!pick) return;
      calls += 1;
      if (!rec.declared.includes(pick.id)) return;
      followed += 1;
      if (rec.resolutions.some((r) => r.moveId === pick.id && r.success)) hits += 1;
    });
    return { seatId: seat, title: PANEL_SEATS[seat].title, calls, followed, hits, card: incentiveCardFor(caseId, seat) };
  });
}
