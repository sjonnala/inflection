// GS-802 selectors for the C-Suite Panel v2, the quarter-end pressure choice and the ledger reveal. Pure reads of
// GameState; no React or DOM. In a Blind Chair run every line passes through maskIds, so testimony shows M-numbered
// moves, and incentive cards stay sealed until the reveal reaches step 4 (translation).
import { getOverlay } from "../data/blindChair";
import { MAX_CROSS_EXAM_PER_TURN, PANEL_SEATS, type CrossExamAnswer, type IncentiveCard, type PanelSeatId } from "../domain/panel";
import { ACCRUAL_OPTION_IDS, ACCRUAL_OPTIONS, ledgerSummary, pendingEvent, type AccrualOption, type LedgerSummary } from "../engine/accrualLedger";
import { beneishM } from "../engine/forensics";
import { incentiveCardFor, incentiveCards, panelScorecard, panelTestimony, type PanelFacts, type ScorecardRow } from "../engine/panelEngine";
import { currentTrust } from "../engine/stakeholders";
import { blindGate } from "./blindChairSlice";
import { maskIds, moneyLabel, moveLabel, stepNo } from "./blindSelectors";
import { ledgerChoices, ledgerEvents, ledgerFilingsOf } from "./ledgerSelectors";
import type { GameState } from "./store";

/** Answers given on the turn in front of the player (a resolved turn empties the list). */
export function askedThisTurn(s: GameState): CrossExamAnswer[] {
  return s.run && s.panel.turn === s.run.nextTurn ? s.panel.asked : [];
}

export const questionsLeft = (s: GameState): number => Math.max(0, MAX_CROSS_EXAM_PER_TURN - askedThisTurn(s).length);

const caseIdOf = (s: GameState): string => s.scenarioId ?? s.run?.scenario.id ?? "";

/** Forensic facts for the Audit Chair and the Short Seller: Blind Chair only, read from the ledger-adjusted filings. */
export function panelFacts(s: GameState): PanelFacts | null {
  const run = s.run;
  if (!s.blind || !run) return null;
  const files = ledgerFilingsOf(s).filter((f) => f.availableFromTurn <= run.nextTurn);
  const cur = files[files.length - 1];
  const prev = files.length > 1 ? files[files.length - 2] : null;
  return {
    filingLabel: cur?.label ?? null,
    mScore: cur && prev ? beneishM(cur.lines, prev.lines).m : null,
    accrualRatio: cur ? (cur.lines.netIncome - cur.lines.cfo) / cur.lines.totalAssets : null,
    aggressiveChoices: ledgerChoices(s).filter((c) => c.aggressive).length,
  };
}

/** Blind run: from reveal step 4. Open run: once the run is over. Never while a run is live. */
export function incentivesVisible(s: GameState): boolean {
  if (s.blind) return s.blind.revealStep >= stepNo("translation");
  return !!s.run?.finished;
}

export interface SeatView {
  seatId: PanelSeatId;
  title: string;
  remit: string;
  position: "press" | "hold" | "cut";
  recommendation: string | null;
  sentences: string[];
  conceptIds: string[];
  answers: CrossExamAnswer[];
  /** The hidden card, or null while sealed. */
  card: IncentiveCard | null;
}

export interface PanelView {
  seats: SeatView[];
  questionsLeft: number;
  /** Why the panel cannot speak yet (Blind Chair gate or stance), or null. */
  blocked: string | null;
}

const maskAnswer = (s: GameState, a: CrossExamAnswer): CrossExamAnswer => ({ ...a, sentences: a.sentences.map((t) => maskIds(s, t)) });

/** The five seats for the turn in front of the player (null with no live run). */
export function panelView(s: GameState): PanelView | null {
  const run = s.run;
  if (!run || run.finished) return null;
  const blocked = blindGate(s);
  const caseId = caseIdOf(s);
  const asked = askedThisTurn(s);
  const visible = incentivesVisible(s);
  const seats = blocked ? [] : panelTestimony(run, caseId, panelFacts(s), s.selected).map((t): SeatView => ({
    seatId: t.seatId, title: t.title, remit: PANEL_SEATS[t.seatId].remit, position: t.position,
    recommendation: t.recommendedMoveId ? moveLabel(s, t.recommendedMoveId) : null,
    sentences: t.sentences.map((x) => maskIds(s, x)), conceptIds: t.conceptIds,
    answers: asked.filter((a) => a.seatId === t.seatId).map((a) => maskAnswer(s, a)),
    card: visible ? incentiveCardFor(caseId, t.seatId) : null,
  }));
  return { seats, questionsLeft: questionsLeft(s), blocked };
}

export interface ScorecardViewRow extends Omit<ScorecardRow, "card"> {
  /** The seat's incentive card, or null while it is sealed. */
  card: IncentiveCard | null;
}

export interface ScorecardView {
  rows: ScorecardViewRow[];
  cardsVisible: boolean;
}

/** The Post-Mortem Panel Scorecard: how each seat's calls fared (finished runs only). */
export function scorecardView(s: GameState): ScorecardView | null {
  const run = s.run;
  if (!run || !run.finished || run.turns.length === 0) return null;
  const visible = incentivesVisible(s);
  return { rows: panelScorecard(run, caseIdOf(s)).map((r) => ({ ...r, card: visible ? r.card : null })), cardsVisible: visible };
}

export interface PressureView {
  turn: number;
  prompt: string;
  options: AccrualOption[];
  /** The option booked for this turn's event, or null while it is open. */
  booked: AccrualOption | null;
}

/** The quarter-end consensus gap on the turn about to resolve, open or already booked (Blind Chair only). */
export function pressureView(s: GameState): PressureView | null {
  const run = s.run;
  if (!s.blind || !run || run.finished) return null;
  const ev = ledgerEvents(s).find((e) => e.turn === run.nextTurn);
  if (!ev) return null;
  const entry = s.accruals.find((x) => x.eventIndex === ev.index) ?? null;
  const open = pendingEvent([ev], s.accruals, run.nextTurn) !== null;
  const into = ev.filingLabel ? `the quarter closing into ${ev.filingLabel}` : "the closing quarter";
  const prompt = `Quarter-end: the Street's consensus for ${into} sits ${moneyLabel(s, ev.gapUsdM)} (${(ev.gapPct * 100).toFixed(0)}% of revenue) above the internal forecast. How does the quarter close?`;
  return { turn: ev.turn, prompt, options: ACCRUAL_OPTION_IDS.map((id) => ACCRUAL_OPTIONS[id]), booked: !open && entry ? ACCRUAL_OPTIONS[entry.optionId] : null };
}

export interface LedgerRevealView {
  summary: LedgerSummary;
  lines: string[];
  cards: IncentiveCard[];
}

/** Reveal step 4: the incentive cards and what the ledger did. */
export function ledgerRevealView(s: GameState): LedgerRevealView | null {
  const run = s.run;
  const b = s.blind;
  if (!run || !b || b.revealStep < stepNo("translation")) return null;
  const choices = ledgerChoices(s);
  const summary = ledgerSummary(getOverlay(b.caseId), run, choices, currentTrust(run), run.nextTurn);
  const lines = choices.map((c) => `Turn ${c.turn}: ${ACCRUAL_OPTIONS[c.optionId].label}${c.defaulted ? " (no call made, reported as it was)" : ""}.`);
  return { summary, lines, cards: incentiveCards(b.caseId) };
}
