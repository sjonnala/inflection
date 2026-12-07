// GS-801: pure selectors for Blind Chair, the Forensic Bench and the Identifying Industries drill. Views and the SDK
// read through these, so a blind run shows the codename, CU money, M-numbered moves and masked filings everywhere,
// and the real company appears only once the reveal reaches the company step. No React.
import { BLIND_OVERLAYS, getOverlay } from "../data/blindChair";
import { getEntry, getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, isBlindCaseId, type BlindCaseId, type BlindOverlay } from "../domain/blindChair";
import { blindAlias } from "../domain/blindLink";
import { REVEAL_LABEL, REVEAL_STEPS, type RevealStep, type ToolRun } from "../domain/blindSession";
import { getRole } from "../domain/character";
import {
  BALANCE_ROWS, COLUMN_IDS, INCOME_ROWS, INDUSTRY_IDS, INDUSTRY_LABEL, LINEUP, LINEUP_SOURCE, type ColumnId, type IndustryId,
} from "../domain/industryLineup";
import type { Checkpoint } from "../domain/types";
import type { TornadoBar } from "../engine/tornado";
import { beliefTrajectory, blindStats, ethicsLine, openReforecast, shareCard, translationTable, type BlindStats, type TranslationRow } from "../engine/blindScoring";
import { FORENSIC_TOOL_IDS, FORENSIC_TOOLS, hoursEarned, isForensicToolId, hoursLeft, runTool, type ForensicOutput, type ForensicToolDef } from "../engine/forensics";
import { lockedCount } from "../engine/industryLineup";
import { displayMoveIds, filingView, formatCu, revealText, scaleLines, type FilingView } from "../engine/masking";
import { activeSlot } from "./persistence";
import { slotBlindChair } from "./blindChairSlice";
import { ledgerFilingsOf } from "./ledgerSelectors";
import { formatMoney } from "./selectors";
import type { GameState } from "./store";

export const blindOverlay = (s: GameState): BlindOverlay | null => (s.blind ? getOverlay(s.blind.caseId) : null);

/** Step index (1-based) of a named reveal step. */
export const stepNo = (step: RevealStep): number => REVEAL_STEPS.indexOf(step) + 1;

/** True while the real company must stay hidden: a live blind run, or a reveal not yet at the company step. */
export function identityHidden(s: GameState): boolean {
  return !!s.blind && s.blind.revealStep < stepNo("company");
}

/** Name and years for headers: the codename and relative span while hidden, the registry's otherwise. */
export function caseTitle(s: GameState): { name: string; years: string } {
  const o = blindOverlay(s);
  if (o && identityHidden(s)) return { name: o.codename, years: o.relativeSpan };
  if (!s.scenarioId) return { name: "", years: "" };
  const meta = getEntry(s.scenarioId).meta;
  return { name: meta.name, years: meta.years };
}

/** Money in a blind run is CU (real USD millions x scaleK); otherwise dollars. */
export function moneyLabel(s: GameState, usdM: number): string {
  const o = blindOverlay(s);
  return o ? formatCu(usdM, o.scaleK) : formatMoney(usdM);
}

/** Display id for a move: M1, M2... in a blind run so a letter prefix never hints at the company. */
export function moveLabel(s: GameState, id: string): string {
  return s.blind && s.run ? (displayMoveIds(s.run.scenario)[id] ?? id) : id;
}

/** Rewrites move ids inside generated text (Council memos, lenses) to display ids while the company is hidden. */
export function maskIds(s: GameState, text: string): string {
  if (!s.blind || !s.run || !identityHidden(s)) return text;
  const map = displayMoveIds(s.run.scenario);
  return text.replace(/\b[A-Z]\d{1,2}\b/g, (id) => map[id] ?? id);
}

/** Text written against the masked scenario, read with real titles once the company is revealed. */
export function revealedText(s: GameState, text: string): string {
  const o = blindOverlay(s);
  if (!o || identityHidden(s) || !s.scenarioId) return maskIds(s, text);
  const sc = getScenario(s.scenarioId);
  return sc ? revealText(text, sc, o) : text;
}

/** Tornado bars with display ids while the company is hidden: M-numbered moves and E-numbered events. */
export function tornadoView(s: GameState, bars: readonly TornadoBar[]): TornadoBar[] {
  if (!s.blind || !s.run || !identityHidden(s)) return [...bars];
  const sc = s.run.scenario;
  const ids = displayMoveIds(sc);
  return bars.map((b) => (b.kind === "move"
    ? { ...b, id: ids[b.id] ?? b.id, label: maskIds(s, b.label) }
    : { ...b, id: `E${sc.events.findIndex((e) => e.id === b.id) + 1}` }));
}

/** Reference plans the Lab offers: a blind run hides "historical", which would replay what the company really did. */
export function labPolicyNames(s: GameState, names: readonly string[]): string[] {
  return identityHidden(s) ? names.filter((n) => n !== "historical") : [...names];
}

// ---------- Lobby ----------

export interface BlindDossier {
  caseId: BlindCaseId;
  codename: string;
  industry: string;
  subtitle: string;
  span: string;
}

/** The five disguised dossiers, ordered by codename so the order never hints at the real case. */
export function blindDossiers(): BlindDossier[] {
  return BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id])
    .map((o) => ({ caseId: o.caseId, codename: o.codename, industry: o.disguisedIndustry, subtitle: o.disguisedSubtitle, span: o.relativeSpan }))
    .sort((a, b) => a.codename.localeCompare(b.codename));
}

/** GS-805: the URL alias of a blind-ready case, the slug of its codename (never its real id). */
export const blindAliasOfCase = (id: BlindCaseId): string => blindAlias(getOverlay(id).codename);

/** GS-805: the dossier slug for the case being played (blind runs only), so Reveal can offer the same invite. */
export function currentBlindAlias(s: GameState): string | null {
  const id = s.blind?.caseId ?? null;
  return id && isBlindCaseId(id) ? blindAliasOfCase(id) : null;
}

// ---------- War Room ----------

export interface HoursView {
  earned: number;
  spent: number;
  left: number;
}

export function hoursView(s: GameState): HoursView | null {
  const run = s.run;
  const b = s.blind;
  if (!run || !b) return null;
  const earned = hoursEarned(run.scenario.checkpoints.map((c) => c.turn), run.checkpoint.turn, run.nextTurn);
  return { earned, spent: b.hoursSpent, left: hoursLeft(earned, b.hoursSpent) };
}

/** Filings readable before the next turn resolves, in CU with common-size statements. */
export function filingsView(s: GameState): FilingView[] {
  const o = blindOverlay(s);
  if (!o || !s.run) return [];
  const next = s.run.nextTurn;
  // GS-802: the bench reads the ledger-adjusted filings, so an aggressive quarter-end close shows up in later years.
  return ledgerFilingsOf(s).filter((f) => f.availableFromTurn <= next).map((f) => filingView(f, o.scaleK));
}

export interface ToolCard {
  def: ForensicToolDef;
  /** Why it cannot run now, or null when it can. */
  blocked: string | null;
}

export function toolCards(s: GameState): ToolCard[] {
  const files = filingsView(s);
  const h = hoursView(s);
  const b = s.blind;
  return FORENSIC_TOOL_IDS.map((id) => {
    const def = FORENSIC_TOOLS[id];
    const latest = files[files.length - 1];
    let blocked: string | null = null;
    if (!h || !b || !s.run || s.run.finished) blocked = "Bench closed";
    else if (!latest) blocked = "No filing yet";
    else if (def.periods === 2 && files.length < 2) blocked = "Needs two filings";
    else if (b.toolRuns.some((t) => t.toolId === id && t.filingLabel === latest.label)) blocked = `Ran on ${latest.label}`;
    else if (h.left < def.hours) blocked = "Not enough hours";
    return { def, blocked };
  });
}

/** A past bench run with its full output recomputed from the filing it read. */
export function toolRunOutput(s: GameState, t: ToolRun): ForensicOutput | null {
  const o = blindOverlay(s);
  if (!o) return null;
  const files = ledgerFilingsOf(s);
  const cur = files.find((f) => f.label === t.filingLabel);
  const prev = t.priorLabel ? files.find((f) => f.label === t.priorLabel) ?? null : null;
  if (!cur || !isForensicToolId(t.toolId)) return null;
  return runTool(t.toolId, scaleLines(cur.lines, o.scaleK), prev ? scaleLines(prev.lines, o.scaleK) : null);
}

/** The re-forecast checkpoint open right now (C2 to C4), or null. */
export function reforecastOpen(s: GameState): Checkpoint | null {
  const run = s.run;
  if (!run || !s.blind || run.finished) return null;
  return openReforecast(run.scenario, run.checkpoint.turn, run.nextTurn, s.blind);
}

export const trajectoryOf = (s: GameState): { label: string; pct: number }[] => (s.blind ? beliefTrajectory(s.blind) : []);

/** The ethics prompt the case raises on the turn about to resolve, if any. */
export function ethicsPrompt(s: GameState): string | null {
  const o = blindOverlay(s);
  const run = s.run;
  if (!o || !run) return null;
  return o.ethicsPressures.find((p) => p.turn === run.nextTurn)?.prompt ?? null;
}

// ---------- Reveal ----------

export interface RevealView {
  step: number;
  key: RevealStep;
  label: string;
  steps: { key: RevealStep; label: string; done: boolean }[];
  /** Only from the company step on. */
  realName: string | null;
  realYears: string | null;
  outcomeNote: string | null;
  sources: string[];
  translation: TranslationRow[] | null;
  shareText: string;
  ethics: string;
}

export function revealView(s: GameState): RevealView | null {
  const b = s.blind;
  const r = s.blindReport;
  const o = blindOverlay(s);
  if (!b || !r || !o || b.revealStep < 1) return null;
  const key = REVEAL_STEPS[Math.min(b.revealStep, REVEAL_STEPS.length) - 1];
  const named = b.revealStep >= stepNo("company");
  const sc = s.scenarioId ? getScenario(s.scenarioId) : null;
  const roleId = s.run?.role?.roleId ?? null;
  return {
    step: b.revealStep, key, label: REVEAL_LABEL[key],
    steps: REVEAL_STEPS.map((k, i) => ({ key: k, label: REVEAL_LABEL[k], done: i + 1 <= b.revealStep })),
    realName: named ? o.reveal.realName : null, realYears: named ? o.reveal.realYears : null,
    outcomeNote: b.revealStep >= stepNo("real_outcome") ? o.reveal.outcomeNote : null,
    sources: named ? o.reveal.sources : [],
    translation: b.revealStep >= stepNo("translation") && sc ? translationTable(sc, o) : null,
    shareText: shareCard(r, roleId ? getRole(roleId).title : null),
    ethics: ethicsLine(r),
  };
}

/** Choices for the optional identity bet: every playable case by name, alphabetical so order hints at nothing. */
export const identityOptions = (): { id: string; name: string }[] =>
  SCENARIO_REGISTRY.filter((e) => e.meta.playable && e.scenario).map((e) => ({ id: e.meta.id, name: e.meta.name })).sort((a, b) => a.name.localeCompare(b.name));

export const blindStatsOf = (s: GameState): BlindStats => blindStats(slotBlindChair(activeSlot(s.save)).runs);

// ---------- Identifying Industries ----------

export interface LineupColumnView {
  id: ColumnId;
  balance: { label: string; pct: number }[];
  income: { label: string; pct: number }[];
  assetTurnover: number;
  /** The confirmed industry once locked; never the answer before. */
  locked: IndustryId | null;
  guess: IndustryId | null;
}

export interface LineupView {
  columns: LineupColumnView[];
  industries: { id: IndustryId; label: string; taken: boolean }[];
  lockedCount: number;
  attempts: number;
  solved: boolean;
  paid: boolean;
  pendingCount: number;
  message: string | null;
  source: string;
  /** The Financial Signature Key, shown only once all nine are locked. */
  key: { column: ColumnId; industry: string; signature: string }[] | null;
}

export function lineupView(s: GameState): LineupView {
  const p = slotBlindChair(activeSlot(s.save)).lineup;
  const taken = new Set<string>([...Object.values(p.locked), ...Object.values(s.lineupGuesses)]);
  return {
    columns: LINEUP.map((c) => ({
      id: c.id,
      balance: BALANCE_ROWS.map((label, i) => ({ label, pct: c.balance[i] })),
      income: INCOME_ROWS.map((label, i) => ({ label, pct: c.income[i] })),
      assetTurnover: c.assetTurnover,
      locked: (p.locked[c.id] as IndustryId | undefined) ?? null,
      guess: s.lineupGuesses[c.id] ?? null,
    })),
    industries: INDUSTRY_IDS.map((id) => ({ id, label: INDUSTRY_LABEL[id], taken: taken.has(id) })),
    lockedCount: lockedCount(p), attempts: p.attempts, solved: p.solved, paid: p.paid,
    pendingCount: COLUMN_IDS.filter((c) => s.lineupGuesses[c] !== undefined).length,
    message: s.lineupMessage, source: LINEUP_SOURCE,
    key: p.solved ? LINEUP.map((c) => ({ column: c.id, industry: INDUSTRY_LABEL[c.industryId], signature: c.signature })) : null,
  };
}
