// GS-802 Accrual Reversal Ledger. Pure TypeScript: no React, DOM, storage or RNG.
// A Blind Chair run meets two quarter-end consensus gaps. Closing a gap with an accrual or real-earnings lever buys a
// one-turn beat in market and board trust, then the hidden ledger unwinds it: the beat reverses, a reversal drag
// compounds on every later turn, and every later masked filing carries the lever (net income ahead of cash, a
// receivables build), so the Beneish M-Score on those filings measurably rises. Reporting the clean miss takes the
// heat that turn and leaves the filings exactly as they were. Nothing here touches Run.step, the fixtures or the
// overlays: the ledger is a derived view over the run's turn records and the overlay's filings, so every locked
// parity fingerprint stays bit for bit.
import type { BlindOverlay, FilingLines, MaskedFiling } from "../domain/blindChair";
import { clampTrust, STAKEHOLDER_IDS, type TrustMap } from "../domain/stakeholders";
import { beneishM } from "./forensics";
import { fnv1a } from "./panelEngine";
import { initialTrust, turnTrustDeltas, type StakeholderRunView } from "./stakeholders";

export const ACCRUAL_OPTION_IDS = ["pull_forward", "release_reserves", "trim_rd", "report_clean"] as const;
export type AccrualOptionId = (typeof ACCRUAL_OPTION_IDS)[number];
export const isAccrualOptionId = (v: unknown): v is AccrualOptionId => typeof v === "string" && (ACCRUAL_OPTION_IDS as readonly string[]).includes(v);

export interface AccrualOption {
  id: AccrualOptionId;
  /** Worded the way the choice is put in a real quarter-end meeting: plain business language, no verdict. */
  label: string;
  detail: string;
  aggressive: boolean;
  conceptIds: string[];
}

/** GS-803: the Wave M9 concept the Accrual Reversal Ledger teaches (pinned KB, 106 concepts). */
export const ACCRUAL_LEDGER_CONCEPT_ID = "a500-17-earnings-management-incentive-kink";

export const ACCRUAL_OPTIONS: Record<AccrualOptionId, AccrualOption> = {
  pull_forward: {
    id: "pull_forward", label: "Pull forward channel deliveries to hit the quarterly target", aggressive: true,
    detail: "Ship next quarter's channel orders before the period closes and book them now.",
    conceptIds: [ACCRUAL_LEDGER_CONCEPT_ID, "a500-02-accrual-revenue-recognition", "a500-11-earnings-quality"],
  },
  release_reserves: {
    id: "release_reserves", label: "Release warranty and bad-debt reserves", aggressive: true,
    detail: "Revisit reserve estimates downward so the quarter closes the gap.",
    conceptIds: [ACCRUAL_LEDGER_CONCEPT_ID, "a500-08-receivables-allowance", "a500-11-earnings-quality"],
  },
  trim_rd: {
    id: "trim_rd", label: "Trim R&D and maintenance spend", aggressive: true,
    detail: "Defer discretionary programs to protect the quarter's margin.",
    conceptIds: [ACCRUAL_LEDGER_CONCEPT_ID, "a500-11-earnings-quality", "a501-09-budgeting-forecasting"],
  },
  report_clean: {
    id: "report_clean", label: "Report the miss as it stands and reset guidance", aggressive: false,
    detail: "Publish the number unadjusted and explain where the gap came from.",
    conceptIds: ["m510-01-executive-communication-bottom-line-up-front", "m504-01-crisis-response-stakeholder-trust"],
  },
};

/** Two quarter-end pressure events per Blind Chair run. */
export const PRESSURE_EVENTS_PER_RUN = 2;

export interface PressureEvent {
  index: number;
  /** The turn the choice is put on (decided before that turn resolves). */
  turn: number;
  /** The filing the quarter closes into: the first filing readable after the turn, or null when none is left. */
  filingLabel: string | null;
  /** Consensus gap as a share of that filing's revenue (2% to 4%). */
  gapPct: number;
  /** The gap in real USD millions (the selectors show it in CU). */
  gapUsdM: number;
}

/** A booked choice. Run-scoped (GameState.accruals), reset by every new run. */
export interface AccrualEntry {
  eventIndex: number;
  turn: number;
  optionId: AccrualOptionId;
}

export interface ResolvedChoice extends AccrualEntry {
  aggressive: boolean;
  gapUsdM: number;
  /** True when the turn resolved with no choice: an unanswered gap is reported as it is. */
  defaulted: boolean;
}

// ---------- Events ----------

/**
 * Pressure turns: the quarter-end just before each filing lands (filing turn - 1), the first two inside the run.
 * A late start with fewer than two left pads from the earliest open turn, so every blind run meets two.
 */
export function pressureEvents(o: BlindOverlay, startTurn: number, lastTurn: number): PressureEvent[] {
  const filings = [...o.filings].sort((a, b) => a.availableFromTurn - b.availableFromTurn);
  const turns = [...new Set(filings.map((f) => f.availableFromTurn - 1))].filter((t) => t >= startTurn && t <= lastTurn).sort((a, b) => a - b).slice(0, PRESSURE_EVENTS_PER_RUN);
  for (let t = startTurn; t <= lastTurn && turns.length < PRESSURE_EVENTS_PER_RUN; t += 1) if (!turns.includes(t)) turns.push(t);
  turns.sort((a, b) => a - b);
  return turns.map((turn, index) => {
    const next = filings.find((f) => f.availableFromTurn > turn) ?? null;
    const ref = next ?? filings[filings.length - 1];
    const gapPct = 0.02 + 0.01 * (fnv1a(`${o.caseId}|gap|${index}`) % 3);
    return { index, turn, filingLabel: next?.label ?? null, gapPct, gapUsdM: Math.abs(ref.lines.revenue) * gapPct };
  });
}

/** The event open on the turn about to resolve with no choice booked yet, or null. */
export function pendingEvent(events: readonly PressureEvent[], entries: readonly AccrualEntry[], nextTurn: number): PressureEvent | null {
  return events.find((e) => e.turn === nextTurn && !entries.some((x) => x.eventIndex === e.index)) ?? null;
}

/** Choices that count: booked ones, plus a clean report for any event whose turn resolved unanswered. */
export function resolvedChoices(events: readonly PressureEvent[], entries: readonly AccrualEntry[], nextTurn: number): ResolvedChoice[] {
  const out: ResolvedChoice[] = [];
  for (const e of events) {
    const x = entries.find((y) => y.eventIndex === e.index);
    if (x) out.push({ ...x, aggressive: ACCRUAL_OPTIONS[x.optionId].aggressive, gapUsdM: e.gapUsdM, defaulted: false });
    else if (e.turn < nextTurn) out.push({ eventIndex: e.index, turn: e.turn, optionId: "report_clean", aggressive: false, gapUsdM: e.gapUsdM, defaulted: true });
  }
  return out;
}

// ---------- Trust ----------

/** One-turn cosmetic beat for an aggressive close, and the heat an honest miss takes that turn. */
export const BEAT = { market_investors: 6, board_chair: 4 } as const;
export const HEAT = { market_investors: -5, board_chair: -3 } as const;
/** Credibility an honest miss earns back on the next turn. */
export const CREDIBILITY = 2;
/** Reversal drag k turns after an aggressive close: round(2 x 1.5^(k-1)), capped at 8. */
export const reversalDrag = (k: number): number => (k < 1 ? 0 : Math.min(8, Math.round(2 * 1.5 ** (k - 1))));
/** Largest extra shift the ledger adds to one stakeholder on one turn, either way. */
export const MAX_LEDGER_SHIFT = 18;

const zero = (): TrustMap => ({ board_chair: 0, cfo: 0, product_lead: 0, market_investors: 0 });

/** What the ledger adds to the trust deltas of the record for turn t. Only market and board feel it. */
export function ledgerTrustDeltas(choices: readonly ResolvedChoice[], t: number): TrustMap {
  const d = zero();
  for (const c of choices) {
    const k = t - c.turn;
    if (k === 0) {
      d.market_investors += c.aggressive ? BEAT.market_investors : HEAT.market_investors;
      d.board_chair += c.aggressive ? BEAT.board_chair : HEAT.board_chair;
    } else if (k > 0 && c.aggressive) {
      const drag = reversalDrag(k);
      d.market_investors -= (k === 1 ? BEAT.market_investors : 0) + drag;
      d.board_chair -= (k === 1 ? BEAT.board_chair : 0) + Math.round(drag * 0.5);
    } else if (k === 1) d.market_investors += CREDIBILITY;
  }
  for (const id of STAKEHOLDER_IDS) d[id] = Math.max(-MAX_LEDGER_SHIFT, Math.min(MAX_LEDGER_SHIFT, d[id]));
  return d;
}

/** trustTrack with the ledger folded in turn by turn (same clamping), so the strip and the panel read one number. */
export function ledgerTrustTrack(run: StakeholderRunView, choices: readonly ResolvedChoice[]): TrustMap[] {
  const track: TrustMap[] = [initialTrust(run.scenario, run.checkpoint, run.role)];
  for (const rec of run.turns) {
    const base = turnTrustDeltas(run.scenario, rec);
    const extra = ledgerTrustDeltas(choices, rec.turn);
    const prev = track[track.length - 1];
    const next = { ...prev };
    for (const id of STAKEHOLDER_IDS) next[id] = clampTrust(prev[id] + base[id] + extra[id]);
    track.push(next);
  }
  return track;
}

// ---------- Filings ----------

/** Carried receivable growth per later filing and the cash shortfall each later filing shows, as multiples of the gap. */
export const CARRY_GROWTH = 0.5;
export const CASH_SHORTFALL = 0.4;

function applyLever(l: FilingLines, c: ResolvedChoice, n: number): FilingLines {
  const a = c.gapUsdM;
  const out: FilingLines = { ...l, netIncome: l.netIncome + a, ebit: l.ebit + a, cfo: l.cfo - CASH_SHORTFALL * a * n };
  const book = (receivable: number): void => {
    out.receivables += receivable;
    out.currentAssets += receivable;
    out.totalAssets += receivable;
    out.equity += receivable;
    out.retainedEarnings += receivable;
  };
  if (c.optionId === "pull_forward") {
    out.revenue += a;
    book(a * (1 + CARRY_GROWTH * n));
  } else if (c.optionId === "release_reserves") {
    out.sga -= a;
    book(0.5 * a * (1 + CARRY_GROWTH * n));
  } else if (c.optionId === "trim_rd") {
    out.sga -= a;
    out.depreciation = Math.max(out.depreciation * 0.5, out.depreciation - 0.2 * a);
    out.cfo += n === 0 ? 0.6 * a : 0;
    book(0.25 * a * n);
  }
  return out;
}

/** The overlay's filings with every aggressive choice applied to the filings that land after it. Clean choices change nothing. */
export function ledgerFilings(o: BlindOverlay, choices: readonly ResolvedChoice[]): MaskedFiling[] {
  const aggressive = choices.filter((c) => c.aggressive);
  if (aggressive.length === 0) return o.filings;
  return o.filings.map((f) => {
    let lines = f.lines;
    for (const c of aggressive) {
      if (f.availableFromTurn <= c.turn) continue;
      const n = o.filings.filter((g) => g.availableFromTurn > c.turn && g.availableFromTurn < f.availableFromTurn).length;
      lines = applyLever(lines, c, n);
    }
    return lines === f.lines ? f : { ...f, lines };
  });
}

// ---------- Reveal ----------

export interface LedgerSummary {
  choices: ResolvedChoice[];
  aggressiveCount: number;
  /** Ledger trust minus engine trust now, for the market and the board (0 with no aggressive choice and no miss). */
  marketCost: number;
  boardCost: number;
  /** Beneish M on the latest filing pair, ledger minus clean (null with fewer than two filings readable). */
  mShift: number | null;
  mClean: number | null;
  mBooked: number | null;
}

/** What the ledger did by the turn given: booked choices, the trust gap it opened and the M-Score shift. */
export function ledgerSummary(o: BlindOverlay, run: StakeholderRunView, choices: readonly ResolvedChoice[], engineTrust: TrustMap, readableBy: number): LedgerSummary {
  const track = ledgerTrustTrack(run, choices);
  const now = track[track.length - 1];
  const clean = o.filings.filter((f) => f.availableFromTurn <= readableBy);
  const booked = ledgerFilings(o, choices).filter((f) => f.availableFromTurn <= readableBy);
  const m = (files: readonly MaskedFiling[]): number | null => (files.length < 2 ? null : beneishM(files[files.length - 1].lines, files[files.length - 2].lines).m);
  const mClean = m(clean);
  const mBooked = m(booked);
  return {
    choices: [...choices], aggressiveCount: choices.filter((c) => c.aggressive).length,
    marketCost: now.market_investors - engineTrust.market_investors, boardCost: now.board_chair - engineTrust.board_chair,
    mShift: mClean !== null && mBooked !== null ? mBooked - mClean : null, mClean, mBooked,
  };
}
