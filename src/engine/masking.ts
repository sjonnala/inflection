// GS-801 masking engine: turns a real scenario fixture plus its Blind Chair overlay into the disguised copy a blind
// run plays. Only presentation strings change (title, periods, event and move titles); every id and number stays, so a
// masked Run produces the identical fingerprint, backtest and real-history line as the unmasked one. Pure: no React,
// DOM or storage, and the fixtures themselves are never touched.
import { CURRENCY_UNIT, MONEY_LINES, type BlindOverlay, type FilingLines, type MaskedFiling } from "../domain/blindChair";
import type { ScenarioNarrative } from "../domain/narrative";
import type { Scenario } from "../domain/types";

// ---------- Money ----------

/** Real USD millions to CU millions. */
export const toCu = (usdM: number, scaleK: number): number => usdM * scaleK;

/** "CU 18.6M" style display: one decimal under 100, whole numbers above. */
export function formatCu(usdM: number, scaleK: number): string {
  const v = toCu(usdM, scaleK);
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs > 0 && abs < 1) return `${sign}${CURRENCY_UNIT} ${Math.round(abs * 1000).toLocaleString("en-US")}K`;
  const body = abs >= 100 ? Math.round(abs).toLocaleString("en-US") : abs.toFixed(1);
  return `${sign}${CURRENCY_UNIT} ${body}M`;
}

/** Placeholder for a money figure inside masked copy: {{usd:50}} renders as the CU amount of USD 50M. */
const MONEY_TOKEN = /\{\{usd:(-?\d+(?:\.\d+)?)\}\}/g;

/** Renders the money placeholders in one masked string. */
export const renderMasked = (text: string, scaleK: number): string => text.replace(MONEY_TOKEN, (_, v: string) => formatCu(Number(v), scaleK));

// ---------- Scenario and narrative ----------

const periodOf = (o: BlindOverlay, turn: number, fallback: string): string => o.relativeCalendar.find((c) => c.turn === turn)?.masked ?? fallback;

/** Display-only move ids: M1, M2, ... in fixture order, so a letter prefix never hints at the company. */
export function displayMoveIds(sc: Scenario): Record<string, string> {
  return Object.fromEntries(sc.moves.map((m, i) => [m.id, `M${i + 1}`]));
}

/**
 * The disguised scenario: same ids, numbers, odds and deltas; masked title, relative periods and masked event and move
 * titles. Missing overlay copy throws, so an incomplete overlay can never silently show a real string.
 */
export function maskScenario(sc: Scenario, o: BlindOverlay): Scenario {
  if (sc.id !== o.caseId) throw new Error(`overlay ${o.caseId} does not match scenario ${sc.id}`);
  const k = o.scaleK;
  return {
    ...sc,
    title: `${o.codename} (${o.relativeSpan})`,
    macro: sc.macro.map((m) => ({ ...m, period: periodOf(o, m.turn, `T${m.turn}`) })),
    events: sc.events.map((e) => {
      const copy = o.events[e.id];
      if (!copy) throw new Error(`overlay ${o.caseId} has no masked copy for event ${e.id}`);
      return { ...e, title: renderMasked(copy.title, k), source: renderMasked(copy.source, k) };
    }),
    moves: sc.moves.map((m) => {
      const title = o.moves[m.id];
      if (!title) throw new Error(`overlay ${o.caseId} has no masked label for move ${m.id}`);
      return { ...m, title: renderMasked(title, k) };
    }),
  };
}

/** The disguised narrative in the shape the War Room already reads; comparables become unnamed patterns. */
export function maskNarrative(o: BlindOverlay): ScenarioNarrative {
  const k = o.scaleK;
  const r = (t: string) => renderMasked(t, k);
  return {
    turns: o.turns.map((t) => ({
      turn: t.turn, title: `${periodOf(o, t.turn, `T${t.turn}`)}: ${r(t.title)}`, briefing: r(t.briefing), weakSignals: t.weakSignals.map(r),
      inbox: t.inbox.map((m) => ({ from: r(m.from), subject: r(m.subject), prompt: r(m.prompt) })),
    })),
    moves: Object.fromEntries(Object.entries(o.moveNotes).map(([id, n]) => [id, { assumptions: n.assumptions.map(r), comparable: { case: "Comparable pattern", note: r(n.pattern) } }])),
  };
}

// ---------- Filings ----------

/** Every money line multiplied by k; shares is a count and stays as it is. */
export function scaleLines(f: FilingLines, k: number): FilingLines {
  const out: FilingLines = { ...f };
  for (const key of MONEY_LINES) out[key] = f[key] * k;
  return out;
}

export interface CommonSize {
  /** Balance sheet lines as a share of total assets. */
  balance: { label: string; pct: number }[];
  /** Income statement lines as a share of revenue. */
  income: { label: string; pct: number }[];
  assetTurnover: number;
}

export function commonSize(f: FilingLines): CommonSize {
  const ta = f.totalAssets;
  const rev = f.revenue;
  const otherCurrent = f.currentAssets - f.receivables - f.inventory;
  const otherAssets = ta - f.currentAssets - f.ppe - f.securities;
  const otherLiab = f.totalLiabilities - f.currentLiabilities - f.longTermDebt;
  return {
    balance: [
      { label: "Receivables", pct: f.receivables / ta },
      { label: "Inventory", pct: f.inventory / ta },
      { label: "Cash and other current", pct: otherCurrent / ta },
      { label: "Property, plant and equipment", pct: f.ppe / ta },
      { label: "Long-term securities", pct: f.securities / ta },
      { label: "Intangibles and other", pct: otherAssets / ta },
      { label: "Payables", pct: f.payables / ta },
      { label: "Other current liabilities", pct: (f.currentLiabilities - f.payables) / ta },
      { label: "Long-term debt", pct: f.longTermDebt / ta },
      { label: "Other liabilities", pct: otherLiab / ta },
      { label: "Shareholders' equity", pct: f.equity / ta },
    ],
    income: [
      { label: "Revenue", pct: 1 },
      { label: "Cost of revenue", pct: f.cogs / rev },
      { label: "Gross profit", pct: (rev - f.cogs) / rev },
      { label: "Selling, general and admin", pct: f.sga / rev },
      { label: "Depreciation", pct: f.depreciation / rev },
      { label: "Operating income (EBIT)", pct: f.ebit / rev },
      { label: "Net income", pct: f.netIncome / rev },
    ],
    assetTurnover: rev / ta,
  };
}

/** What the player reads: the relative label, CU-scaled line items and the common-size statements. */
export interface FilingView {
  label: string;
  availableFromTurn: number;
  lines: FilingLines;
  commonSize: CommonSize;
}

export function filingView(f: MaskedFiling, k: number): FilingView {
  const lines = scaleLines(f.lines, k);
  return { label: f.label, availableFromTurn: f.availableFromTurn, lines, commonSize: commonSize(lines) };
}

/** Filings a player could read before the given turn resolves, oldest first. */
export const availableFilings = (o: BlindOverlay, nextTurn: number): MaskedFiling[] => o.filings.filter((f) => f.availableFromTurn <= nextTurn);

// ---------- Leak gate ----------

/** Every string a blind player can see before the reveal, from the overlay, the masked scenario and the narrative. */
export function maskedStrings(sc: Scenario, o: BlindOverlay): string[] {
  const m = maskScenario(sc, o);
  const n = maskNarrative(o);
  return [
    o.codename, o.disguisedIndustry, o.disguisedSubtitle, o.relativeSpan, m.title,
    ...m.macro.map((x) => x.period),
    ...m.events.flatMap((e) => [e.title, e.source]),
    ...m.moves.map((x) => x.title),
    ...n.turns.flatMap((t) => [t.title, t.briefing, ...t.weakSignals, ...t.inbox.flatMap((i) => [i.from, i.subject, i.prompt])]),
    ...Object.values(n.moves).flatMap((x) => [...x.assumptions, x.comparable.case, x.comparable.note]),
    ...o.ethicsPressures.map((p) => p.prompt),
    ...o.filings.map((f) => f.label),
  ];
}

/** Four-digit calendar years a relative calendar must never show. */
const YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;

export interface Leak {
  text: string;
  term: string;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Tells found in the given strings: every tellInventory term as a whole word (case-insensitive, so "Mac" catches "mac"
 * but not "machine") or a real calendar year.
 */
export function findLeaks(strings: readonly string[], tells: readonly string[]): Leak[] {
  const patterns = tells.map((t) => new RegExp(`(^|[^A-Za-z0-9])${escapeRe(t)}($|[^A-Za-z0-9])`, "i"));
  const out: Leak[] = [];
  for (const text of strings) {
    patterns.forEach((re, i) => {
      if (re.test(text)) out.push({ text, term: tells[i] });
    });
    const y = YEAR.exec(text);
    if (y) out.push({ text, term: y[1] });
  }
  return out;
}

// ---------- Reveal ----------

/**
 * After the reveal, text written against the masked scenario (post-mortem lenses) reads with the real titles. Longest
 * masked titles first, so a title that contains another is replaced whole.
 */
export function revealText(text: string, sc: Scenario, o: BlindOverlay): string {
  const masked = maskScenario(sc, o);
  const pairs: [string, string][] = [
    ...masked.events.map((e, i): [string, string] => [e.title, sc.events[i].title]),
    ...masked.moves.map((m, i): [string, string] => [m.title, sc.moves[i].title]),
  ].filter(([a, b]) => a !== b);
  pairs.sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [a, b] of pairs) out = out.split(a).join(b);
  return out;
}
