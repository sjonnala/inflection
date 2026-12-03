// GS-801 Blind Chair scoring: the commitment hash, the honest REAL-vs-MODEL Brier split, the history percentile, the
// translation table, bracket stats and the spoiler-free share card. Pure and deterministic: no React, DOM or storage.
// The real company name lives only in overlay.reveal; nothing here that a share card prints ever reads it.
import { BRACKET_LABEL, ETHICS_REASON_LABEL, POSTURE_LABEL, type BlindOverlay, type Bracket, type Posture } from "../domain/blindChair";
import { bracketOf, type BlindRunRecord, type BlindSession } from "../domain/blindSession";
import type { Checkpoint, Scenario } from "../domain/types";
import { FORENSIC_TOOLS, isForensicToolId } from "./forensics";
import { maskScenario } from "./masking";
import { fnv1a, FNV_OFFSET } from "./prng";

/** FNV-1a over caseId|posture|pct|seed|checkpointId: an 8-hex seal shown when the stance locks. */
export function commitHash(caseId: string, posture: Posture, pct: number, seed: number, checkpointId: string): string {
  const text = `${caseId}|${posture}|${pct}|${seed}|${checkpointId}`;
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) h = fnv1a(h, text.charCodeAt(i));
  return h.toString(16).padStart(8, "0");
}

/** Brier score of a percent forecast against an outcome in 0..1 (binary for REAL, a rate for MODEL). */
export const brier = (pct: number, outcome: number): number => (pct / 100 - outcome) ** 2;

/** Where the player's final meter sits among the 1,000 simulated finals of their own plan (mid-rank, 0..100). */
export function historyPercentile(finals: readonly number[], finalMeter: number): number {
  if (finals.length === 0) return 0;
  let below = 0;
  let equal = 0;
  for (const f of finals) {
    if (f < finalMeter) below += 1;
    else if (f === finalMeter) equal += 1;
  }
  return Math.round(((below + equal / 2) / finals.length) * 1000) / 10;
}

/**
 * The later checkpoint (C2 onward, after the run's own start) whose turn is the next turn to play and that has no
 * re-forecast yet; null when none is open. A re-forecast needs a locked stance.
 */
export function openReforecast(sc: Scenario, startTurn: number, nextTurn: number, session: BlindSession): Checkpoint | null {
  if (!session.stance) return null;
  const later = sc.checkpoints.slice(1).filter((c) => c.turn > startTurn);
  const cp = later.find((c) => c.turn === nextTurn) ?? null;
  return cp && !session.trajectory.some((t) => t.checkpointId === cp.id) ? cp : null;
}

/** The stance plus every re-forecast, oldest first. */
export function beliefTrajectory(session: BlindSession): { label: string; pct: number }[] {
  if (!session.stance) return [];
  return [{ label: session.stance.checkpointId, pct: session.stance.pct }, ...session.trajectory.map((t) => ({ label: t.checkpointId, pct: t.pct }))];
}

export interface BlindReport {
  codename: string;
  relativeSpan: string;
  bracket: Bracket;
  posture: Posture | null;
  stancePct: number;
  finalPct: number;
  beliefDelta: number;
  realOutcome: 0 | 1;
  realBrier: number;
  /** The plan's 1,000-trial survival rate in percent, from the model. */
  modelSurvivalPct: number;
  modelBrier: number;
  historyPercentile: number;
  toolNames: string[];
  ethics: { count: number; reasons: string[]; pressureTurns: number[] };
  identity: { guess: string | null; correct: boolean | null };
}

export interface BlindReportInput {
  session: BlindSession;
  overlay: BlindOverlay;
  policySurvivalPct: number;
  finals: readonly number[];
  finalMeter: number;
}

/** Scores a finished blind run. A run with no stance (should not happen: play waits for it) scores a 50% stance. */
export function buildBlindReport(a: BlindReportInput): BlindReport {
  const s = a.session;
  const o = a.overlay;
  const stancePct = s.stance?.pct ?? 50;
  const finalPct = s.trajectory.length > 0 ? s.trajectory[s.trajectory.length - 1].pct : stancePct;
  const toolNames = [...new Set(s.toolRuns.map((t) => (isForensicToolId(t.toolId) ? FORENSIC_TOOLS[t.toolId].name : t.toolId)))];
  return {
    codename: o.codename, relativeSpan: o.relativeSpan, bracket: bracketOf(s) ?? "suspect", posture: s.stance?.posture ?? null,
    stancePct, finalPct, beliefDelta: finalPct - stancePct, realOutcome: o.reveal.realOutcome, realBrier: brier(stancePct, o.reveal.realOutcome),
    modelSurvivalPct: a.policySurvivalPct, modelBrier: brier(stancePct, a.policySurvivalPct / 100),
    historyPercentile: historyPercentile(a.finals, a.finalMeter), toolNames,
    ethics: { count: s.ethicsFlags.length, reasons: [...new Set(s.ethicsFlags.map((f) => ETHICS_REASON_LABEL[f.reason]))], pressureTurns: o.ethicsPressures.map((p) => p.turn) },
    identity: { guess: s.identityGuess, correct: s.identityGuess === null ? null : s.identityGuess === o.caseId },
  };
}

export function recordOf(r: BlindReport, caseId: BlindOverlay["caseId"], toolsRun: number, at: string): BlindRunRecord {
  return {
    caseId, bracket: r.bracket, stancePct: r.stancePct, finalPct: r.finalPct, realOutcome: r.realOutcome, realBrier: r.realBrier, modelBrier: r.modelBrier,
    beliefDelta: r.beliefDelta, toolsRun, ethicsFlags: r.ethics.count, identityCorrect: r.identity.correct, historyPercentile: r.historyPercentile, at,
  };
}

const signed = (v: number): string => `${v > 0 ? "+" : ""}${Math.round(v)}`;

/**
 * The spoiler-free share card: codename, bracket, REAL Brier, belief delta, tools run, role and identity bet result. It reads only report
 * fields (never overlay.reveal), so the real company name cannot reach it.
 */
export function shareCard(r: BlindReport, roleTitle: string | null): string {
  const tools = r.toolNames.length;
  const grid = Array.from({ length: 5 }, (_, i) => (i < tools ? "[x]" : "[ ]")).join("");
  return [
    "Inflection · Blind Chair",
    `${r.codename} (${r.relativeSpan})`,
    `${BRACKET_LABEL[r.bracket]} · ${roleTitle ? `role ${roleTitle}` : "no role"}`,
    `REAL Brier ${r.realBrier.toFixed(3)} · belief ${Math.round(r.stancePct)}% to ${Math.round(r.finalPct)}% (${signed(r.beliefDelta)})`,
    `Forensic tools ${grid} ${tools} of 5`,
    `Ethics flags ${r.ethics.count}`,
    // GS-805: right or wrong only, never the guess itself, so the card stays spoiler-free for the Cohort Compare drawer.
    `Identity bet ${r.identity.correct === null ? "none" : r.identity.correct ? "correct" : "missed"}`,
  ].join("\n");
}

export interface TranslationRow {
  section: "Company" | "Calendar" | "Event" | "Move" | "Filing";
  masked: string;
  real: string;
  kind: "fact" | "disguised";
  note: string;
}

/** Everything the player saw, beside what it stood for: the ledger, the calendar, events, moves and filings. */
export function translationTable(sc: Scenario, o: BlindOverlay): TranslationRow[] {
  const m = maskScenario(sc, o);
  return [
    { section: "Company", masked: o.codename, real: `${o.reveal.realName} (${o.reveal.realYears})`, kind: "fact", note: o.disguisedIndustry },
    ...o.disguiseLedger.map((l): TranslationRow => ({ section: "Company", masked: l.masked, real: l.real, kind: l.kind, note: l.note ?? "" })),
    ...o.relativeCalendar.map((c): TranslationRow => ({ section: "Calendar", masked: c.masked, real: c.real, kind: "fact", note: `turn ${c.turn}` })),
    ...m.events.map((e, i): TranslationRow => ({ section: "Event", masked: e.title, real: sc.events[i].title, kind: "fact", note: sc.events[i].source })),
    ...m.moves.map((x, i): TranslationRow => ({ section: "Move", masked: x.title, real: sc.moves[i].title, kind: "disguised", note: sc.moves[i].id })),
    ...o.filings.map((f): TranslationRow => ({ section: "Filing", masked: f.label, real: f.realLabel, kind: "fact", note: `readable from turn ${f.availableFromTurn}` })),
  ];
}

export interface BracketStat {
  runs: number;
  meanRealBrier: number | null;
  meanModelBrier: number | null;
}

export interface BlindStats {
  blind: BracketStat;
  suspect: BracketStat;
  historian: BracketStat;
  /** Identity bets, scored apart from every bracket. */
  detective: { bets: number; correct: number };
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Per-bracket calibration. A recognized run lands in Historian (or Suspect) and never touches Blind Bracket numbers. */
export function blindStats(records: readonly BlindRunRecord[]): BlindStats {
  const of = (b: Bracket): BracketStat => {
    const rows = records.filter((r) => r.bracket === b);
    return { runs: rows.length, meanRealBrier: mean(rows.map((r) => r.realBrier)), meanModelBrier: mean(rows.map((r) => r.modelBrier)) };
  };
  const bets = records.filter((r) => r.identityCorrect !== null);
  return { blind: of("blind"), suspect: of("suspect"), historian: of("historian"), detective: { bets: bets.length, correct: bets.filter((r) => r.identityCorrect).length } };
}

/** One neutral line about the Ethics Radar for the reveal; it names what was flagged and when pressure appeared. */
export function ethicsLine(r: BlindReport): string {
  const when = r.ethics.pressureTurns.length ? `The case put governance or accounting pressure on turns ${r.ethics.pressureTurns.join(", ")}.` : "";
  const what = r.ethics.count ? `You flagged ${r.ethics.count} risk${r.ethics.count === 1 ? "" : "s"}: ${r.ethics.reasons.join(", ")}.` : "You raised no flags.";
  return `${what} ${when} Flags are recorded, not scored.`.replace(/\s+/g, " ").trim();
}

export const postureLabel = (p: Posture | null): string => (p ? POSTURE_LABEL[p] : "No posture");
