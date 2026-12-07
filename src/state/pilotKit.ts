// GS-806 Professor Pilot Kit: the two print sheets a seminar needs, as pure view models. The Student Handout is the
// spoiler-free case brief and masked CU financial table for a live Blind Chair run; the Faculty Debrief is the answer
// key once the reveal has opened the sealed incentive cards (step 4). Views render these inside @media print layouts
// (src/styles/print.css); the SDK exposes them so a Node host can print or export them too. No React, DOM or CSS.
import { getOverlay } from "../data/blindChair";
import { getScenario } from "../data/registry";
import { BRACKET_LABEL } from "../domain/blindChair";
import { PANEL_SEATS } from "../domain/panel";
import { MODE_LABEL } from "../domain/types";
import { postureLabel, translationTable, type TranslationRow } from "../engine/blindScoring";
import { altmanZ, beneishM, FORENSIC_SCORES_CONCEPT_ID, piotroskiF, type AltmanZone } from "../engine/forensics";
import { displayMoveIds, filingView, formatCu, type FilingView } from "../engine/masking";
import { incentiveCards } from "../engine/panelEngine";
import { maskedNarrative } from "./blindNarrative";
import { blindOverlay, filingsView, identityHidden, stepNo } from "./blindSelectors";
import { ledgerFilingsOf } from "./ledgerSelectors";
import { conceptTitle } from "./selectors";
import type { GameState } from "./store";

/** One line of the masked financial table: a label and one formatted cell per filing, oldest first. */
export interface SheetRow {
  label: string;
  cells: string[];
}

export interface StudentHandout {
  codename: string;
  industry: string;
  subtitle: string;
  span: string;
  /** The kill meter the class plays against (corporate sponsor or startup board). */
  modeLabel: string;
  /** The masked period and title of the turn in front of the class. */
  period: string;
  briefing: string;
  weakSignals: string[];
  /** Every relative period in the case, in order (Y0 H1 ...). */
  calendar: string[];
  /** The move hand with display ids (M1 ...) and masked titles. */
  moves: { id: string; title: string }[];
  filingLabels: string[];
  /** CU money lines and the ratios a seminar argues about, one cell per filing. */
  table: SheetRow[];
  questions: string[];
  footnote: string;
}

const cu = (v: number): string => formatCu(v, 1);
const pct = (v: number): string => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "n/a");
const ratio = (v: number): string => (Number.isFinite(v) ? v.toFixed(2) : "n/a");

const TABLE_LINES: [string, (f: FilingView) => string][] = [
  ["Revenue", (f) => cu(f.lines.revenue)],
  ["Gross margin", (f) => pct((f.lines.revenue - f.lines.cogs) / f.lines.revenue)],
  ["Selling, general and admin", (f) => cu(f.lines.sga)],
  ["Operating income (EBIT)", (f) => cu(f.lines.ebit)],
  ["Net income", (f) => cu(f.lines.netIncome)],
  ["Cash from operations", (f) => cu(f.lines.cfo)],
  ["Current assets", (f) => cu(f.lines.currentAssets)],
  ["Current liabilities", (f) => cu(f.lines.currentLiabilities)],
  ["Current ratio", (f) => ratio(f.lines.currentAssets / f.lines.currentLiabilities)],
  ["Total assets", (f) => cu(f.lines.totalAssets)],
  ["Long-term debt", (f) => cu(f.lines.longTermDebt)],
  ["Shareholders' equity", (f) => cu(f.lines.equity)],
  ["Retained earnings", (f) => cu(f.lines.retainedEarnings)],
  ["Asset turnover", (f) => ratio(f.commonSize.assetTurnover)],
];

export const HANDOUT_QUESTIONS = [
  "What would have to be true for this business to come through the period as a going concern?",
  "Which line in the financial table worries you most, and which weak signal explains it?",
  "Which two moves would you commit to first, and what evidence would make you reverse them?",
  "Seal a survival probability before the discussion. What would move it by 20 points?",
] as const;

export const HANDOUT_FOOTNOTE =
  "Names, money (CU), dates (Y0, Y1 ...) and some details are a deliberate disguise. Ratios are unchanged. Do not search for the company: the class reveal comes after the debrief.";

/** The spoiler-free student sheet. Null outside a live Blind Chair run or once the company has been named. */
export function studentHandout(s: GameState): StudentHandout | null {
  const o = blindOverlay(s);
  const run = s.run;
  if (!o || !run || !s.blind || !identityHidden(s)) return null;
  const narrative = maskedNarrative(s.blind.caseId);
  const turnNo = Math.min(run.nextTurn, run.scenario.turns);
  const t = narrative.turns.find((x) => x.turn === turnNo) ?? narrative.turns[0];
  const ids = displayMoveIds(run.scenario);
  const files = filingsView(s);
  return {
    codename: o.codename,
    industry: o.disguisedIndustry,
    subtitle: o.disguisedSubtitle,
    span: o.relativeSpan,
    modeLabel: MODE_LABEL[run.scenario.mode],
    period: t?.title ?? "",
    briefing: t?.briefing ?? "",
    weakSignals: t?.weakSignals ?? [],
    calendar: o.relativeCalendar.map((c) => c.masked),
    moves: run.scenario.moves.map((m) => ({ id: ids[m.id] ?? m.id, title: m.title })),
    filingLabels: files.map((f) => f.label),
    table: TABLE_LINES.map(([label, cell]) => ({ label, cells: files.map(cell) })),
    questions: [...HANDOUT_QUESTIONS],
    footnote: HANDOUT_FOOTNOTE,
  };
}

/** Every string the handout prints, for the spoiler gate in tests. */
export function handoutStrings(h: StudentHandout): string[] {
  return [
    h.codename, h.industry, h.subtitle, h.span, h.modeLabel, h.period, h.briefing, ...h.weakSignals, ...h.calendar,
    ...h.moves.flatMap((m) => [m.id, m.title]), ...h.filingLabels, ...h.table.flatMap((r) => [r.label, ...r.cells]), ...h.questions, h.footnote,
  ];
}

// ---------- Faculty Debrief ----------

export interface ForensicSummaryRow {
  /** Masked filing label (FY Y1) with the real period beside it. */
  label: string;
  realLabel: string;
  altmanZ: number;
  altmanZone: AltmanZone;
  /** Null for the first filing: Piotroski F and Beneish M compare two years. */
  piotroskiF: number | null;
  beneishM: number | null;
  beneishElevated: boolean | null;
}

export interface FacultyDebrief {
  realName: string;
  realYears: string;
  codename: string;
  span: string;
  realOutcome: 0 | 1;
  outcomeLabel: string;
  outcomeNote: string;
  sources: string[];
  /** The student's own result from this run. */
  result: { bracket: string; posture: string; stancePct: number; finalPct: number; realBrier: number; modelBrier: number; modelSurvivalPct: number; identity: string; ethicsFlags: number };
  incentives: { seat: string; agenda: string; compensationBias: string; blindSpot: string }[];
  forensics: ForensicSummaryRow[];
  /** Moves the student committed, with real titles. */
  movesPlayed: { id: string; title: string }[];
  concepts: { id: string; title: string }[];
  ethicsPrompts: string[];
  translation: TranslationRow[];
}

/** The faculty sheet opens with the sealed incentive cards: reveal step 4 (translation) onward. */
export function debriefOpen(s: GameState): boolean {
  return !!s.blind && !!s.blindReport && s.blind.revealStep >= stepNo("translation");
}

/** Altman Z on every filing, Piotroski F and Beneish M on each consecutive pair, from the ledger-adjusted filings in CU. */
export function forensicSummary(s: GameState): ForensicSummaryRow[] {
  const o = blindOverlay(s);
  if (!o) return [];
  const files = ledgerFilingsOf(s);
  return files.map((f, i) => {
    const cur = filingView(f, o.scaleK).lines;
    const prev = i > 0 ? filingView(files[i - 1], o.scaleK).lines : null;
    const z = altmanZ(cur);
    const m = prev ? beneishM(cur, prev) : null;
    const real = o.filings.find((x) => x.label === f.label)?.realLabel ?? f.label;
    return {
      label: f.label, realLabel: real, altmanZ: z.z, altmanZone: z.zone,
      piotroskiF: prev ? piotroskiF(cur, prev).score : null, beneishM: m ? m.m : null, beneishElevated: m ? m.elevated : null,
    };
  });
}

/** The answer key. Null until the reveal has reached step 4, so a student cannot print it early. */
export function facultyDebrief(s: GameState): FacultyDebrief | null {
  const b = s.blind;
  const r = s.blindReport;
  if (!b || !r || !debriefOpen(s)) return null;
  const o = getOverlay(b.caseId);
  const sc = getScenario(b.caseId);
  const played = [...new Set((s.run?.turns ?? []).flatMap((t) => t.declared))];
  const moves = played.map((id) => sc.moves.find((m) => m.id === id)).filter((m) => m !== undefined);
  const conceptIds = [...new Set([...moves.flatMap((m) => m.conceptIds), ...(b.toolRuns.length > 0 ? [FORENSIC_SCORES_CONCEPT_ID] : [])])];
  return {
    realName: o.reveal.realName,
    realYears: o.reveal.realYears,
    codename: o.codename,
    span: o.relativeSpan,
    realOutcome: o.reveal.realOutcome,
    outcomeLabel: o.reveal.realOutcome ? "Came through as a going concern" : "Did not come through",
    outcomeNote: o.reveal.outcomeNote,
    sources: o.reveal.sources,
    result: {
      bracket: BRACKET_LABEL[r.bracket], posture: postureLabel(r.posture), stancePct: r.stancePct, finalPct: r.finalPct,
      realBrier: r.realBrier, modelBrier: r.modelBrier, modelSurvivalPct: r.modelSurvivalPct,
      identity: r.identity.guess === null ? "No identity bet" : r.identity.correct ? "Identity bet correct" : "Identity bet missed",
      ethicsFlags: r.ethics.count,
    },
    incentives: incentiveCards(b.caseId).map((c) => ({ seat: PANEL_SEATS[c.seatId].title, agenda: c.agenda, compensationBias: c.compensationBias, blindSpot: c.blindSpot })),
    forensics: forensicSummary(s),
    movesPlayed: moves.map((m) => ({ id: m.id, title: m.title })),
    concepts: conceptIds.map((id) => ({ id, title: conceptTitle(id) })),
    ethicsPrompts: o.ethicsPressures.map((p) => p.prompt),
    translation: translationTable(sc, o),
  };
}
