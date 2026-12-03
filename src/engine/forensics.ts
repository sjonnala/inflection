// GS-801 Forensic Bench: five classic statement-analysis tools over a filing's line items, plus the Analyst Hours
// budget that turns reading the statements into an expected-value-of-information choice. Pure and deterministic.
// Every ratio here is a quotient of two money lines (or a count), so scaling every money line by the same constant k
// leaves each tool's output unchanged; blindChair.test.ts proves that within 1e-9 for every overlay.
import type { FilingLines } from "../domain/blindChair";

export const FORENSIC_TOOL_IDS = ["dupont", "working_capital", "altman_z", "piotroski_f", "beneish_m"] as const;
export type ForensicToolId = (typeof FORENSIC_TOOL_IDS)[number];
export const isForensicToolId = (v: unknown): v is ForensicToolId => typeof v === "string" && (FORENSIC_TOOL_IDS as readonly string[]).includes(v);

export interface ForensicToolDef {
  id: ForensicToolId;
  name: string;
  hours: number;
  /** Two-period tools compare the latest filing with the one before it. */
  periods: 1 | 2;
  /** Pinned KB concept ids the tool cites (first-time review XP). */
  conceptIds: string[];
  blurb: string;
}

/** GS-803: the Wave M9 concept every distress or manipulation score on the bench is taught by (pinned KB, 106 concepts). */
export const FORENSIC_SCORES_CONCEPT_ID = "a500-16-forensic-distress-manipulation-scores";

export const FORENSIC_TOOLS: Record<ForensicToolId, ForensicToolDef> = {
  dupont: { id: "dupont", name: "DuPont ROE", hours: 1, periods: 1, conceptIds: ["a500-12-ratios-dupont"], blurb: "Margin x turnover x leverage: where the return on equity really comes from." },
  working_capital: { id: "working_capital", name: "Working Capital Pulse", hours: 1, periods: 1, conceptIds: ["a500-04-balance-sheet-working-capital"], blurb: "DSO, DIO, DPO and the cash conversion cycle." },
  altman_z: { id: "altman_z", name: "Altman Z-Score", hours: 2, periods: 1, conceptIds: [FORENSIC_SCORES_CONCEPT_ID, "a500-09-debt-leases-leverage", "a500-12-ratios-dupont"], blurb: "Five weighted ratios that sort a balance sheet into safe, grey or distressed." },
  piotroski_f: { id: "piotroski_f", name: "Piotroski F-Score", hours: 2, periods: 2, conceptIds: [FORENSIC_SCORES_CONCEPT_ID, "a500-05-cash-flow-fcf", "a500-12-ratios-dupont"], blurb: "A 9-point checklist across profitability, leverage and liquidity, and efficiency." },
  beneish_m: { id: "beneish_m", name: "Beneish M-Score", hours: 2, periods: 2, conceptIds: [FORENSIC_SCORES_CONCEPT_ID, "a500-11-earnings-quality", "a500-02-accrual-revenue-recognition"], blurb: "Eight indices that flag earnings that may be overstated." },
};

// ---------- The tools ----------

export interface DupontResult {
  netMargin: number;
  assetTurnover: number;
  leverage: number;
  roe: number;
  roa: number;
}

/** ROE = net margin x asset turnover x financial leverage (year-end balances). ROA = margin x turnover. */
export function dupont(f: FilingLines): DupontResult {
  const netMargin = f.netIncome / f.revenue;
  const assetTurnover = f.revenue / f.totalAssets;
  const leverage = f.totalAssets / f.equity;
  return { netMargin, assetTurnover, leverage, roe: netMargin * assetTurnover * leverage, roa: netMargin * assetTurnover };
}

export interface WorkingCapitalResult {
  dso: number;
  dio: number;
  dpo: number;
  ccc: number;
}

/** Days sales outstanding, days inventory outstanding, days payables outstanding and the cash conversion cycle. */
export function workingCapital(f: FilingLines): WorkingCapitalResult {
  const dso = (f.receivables / f.revenue) * 365;
  const dio = f.cogs > 0 ? (f.inventory / f.cogs) * 365 : 0;
  const dpo = f.cogs > 0 ? (f.payables / f.cogs) * 365 : 0;
  return { dso, dio, dpo, ccc: dso + dio - dpo };
}

export type AltmanZone = "safe" | "grey" | "distressed";
export const ALTMAN_SAFE = 2.99;
export const ALTMAN_DISTRESS = 1.8;

export interface AltmanResult {
  x1: number;
  x2: number;
  x3: number;
  x4: number;
  x5: number;
  z: number;
  zone: AltmanZone;
}

export const altmanZone = (z: number): AltmanZone => (z > ALTMAN_SAFE ? "safe" : z >= ALTMAN_DISTRESS ? "grey" : "distressed");

/** Z = 1.2 WC/TA + 1.4 RE/TA + 3.3 EBIT/TA + 0.6 MVE/TL + 0.999 Sales/TA. Safe above 2.99, distressed below 1.80. */
export function altmanZ(f: FilingLines): AltmanResult {
  const ta = f.totalAssets;
  const x1 = (f.currentAssets - f.currentLiabilities) / ta;
  const x2 = f.retainedEarnings / ta;
  const x3 = f.ebit / ta;
  const x4 = f.marketValueEquity / f.totalLiabilities;
  const x5 = f.revenue / ta;
  const z = 1.2 * x1 + 1.4 * x2 + 3.3 * x3 + 0.6 * x4 + 0.999 * x5;
  return { x1, x2, x3, x4, x5, z, zone: altmanZone(z) };
}

export interface PiotroskiSignal {
  id: string;
  label: string;
  pass: boolean;
}

export interface PiotroskiResult {
  score: number;
  signals: PiotroskiSignal[];
}

/** The nine binary signals, current year against prior year. Each pass scores 1. */
export function piotroskiF(cur: FilingLines, prev: FilingLines): PiotroskiResult {
  const roa = (f: FilingLines) => f.netIncome / f.totalAssets;
  const lev = (f: FilingLines) => f.longTermDebt / f.totalAssets;
  const cr = (f: FilingLines) => f.currentAssets / f.currentLiabilities;
  const gm = (f: FilingLines) => (f.revenue - f.cogs) / f.revenue;
  const at = (f: FilingLines) => f.revenue / f.totalAssets;
  const signals: PiotroskiSignal[] = [
    { id: "roa_positive", label: "Return on assets is positive", pass: roa(cur) > 0 },
    { id: "cfo_positive", label: "Cash from operations is positive", pass: cur.cfo > 0 },
    { id: "roa_rising", label: "Return on assets rose", pass: roa(cur) > roa(prev) },
    { id: "accruals", label: "Cash from operations exceeds net income", pass: cur.cfo > cur.netIncome },
    { id: "leverage_falling", label: "Long-term debt to assets fell", pass: lev(cur) < lev(prev) },
    { id: "liquidity_rising", label: "Current ratio rose", pass: cr(cur) > cr(prev) },
    { id: "no_dilution", label: "No new shares issued", pass: cur.shares <= prev.shares },
    { id: "margin_rising", label: "Gross margin rose", pass: gm(cur) > gm(prev) },
    { id: "turnover_rising", label: "Asset turnover rose", pass: at(cur) > at(prev) },
  ];
  return { score: signals.filter((s) => s.pass).length, signals };
}

export const BENEISH_THRESHOLD = -1.78;

export interface BeneishResult {
  dsri: number;
  gmi: number;
  aqi: number;
  sgi: number;
  depi: number;
  sgai: number;
  lvgi: number;
  tata: number;
  m: number;
  elevated: boolean;
}

/** The 8-variable Beneish model. An M-Score above -1.78 flags elevated risk that earnings are overstated. */
export function beneishM(cur: FilingLines, prev: FilingLines): BeneishResult {
  const gm = (f: FilingLines) => (f.revenue - f.cogs) / f.revenue;
  const softAssets = (f: FilingLines) => 1 - (f.currentAssets + f.ppe + f.securities) / f.totalAssets;
  const depRate = (f: FilingLines) => f.depreciation / (f.depreciation + f.ppe);
  const lev = (f: FilingLines) => (f.currentLiabilities + f.longTermDebt) / f.totalAssets;
  const dsri = cur.receivables / cur.revenue / (prev.receivables / prev.revenue);
  const gmi = gm(prev) / gm(cur);
  const aqi = softAssets(cur) / softAssets(prev);
  const sgi = cur.revenue / prev.revenue;
  const depi = depRate(prev) / depRate(cur);
  const sgai = cur.sga / cur.revenue / (prev.sga / prev.revenue);
  const lvgi = lev(cur) / lev(prev);
  const tata = (cur.netIncome - cur.cfo) / cur.totalAssets;
  const m = -4.84 + 0.92 * dsri + 0.528 * gmi + 0.404 * aqi + 0.892 * sgi + 0.115 * depi - 0.172 * sgai + 4.679 * tata - 0.327 * lvgi;
  return { dsri, gmi, aqi, sgi, depi, sgai, lvgi, tata, m, elevated: m > BENEISH_THRESHOLD };
}

export type ForensicOutput =
  | { toolId: "dupont"; dupont: DupontResult }
  | { toolId: "working_capital"; workingCapital: WorkingCapitalResult }
  | { toolId: "altman_z"; altman: AltmanResult }
  | { toolId: "piotroski_f"; piotroski: PiotroskiResult }
  | { toolId: "beneish_m"; beneish: BeneishResult };

/** Runs one tool. Two-period tools need the prior filing; null when it is missing. */
export function runTool(toolId: ForensicToolId, cur: FilingLines, prev: FilingLines | null): ForensicOutput | null {
  switch (toolId) {
    case "dupont": return { toolId, dupont: dupont(cur) };
    case "working_capital": return { toolId, workingCapital: workingCapital(cur) };
    case "altman_z": return { toolId, altman: altmanZ(cur) };
    case "piotroski_f": return prev ? { toolId, piotroski: piotroskiF(cur, prev) } : null;
    case "beneish_m": return prev ? { toolId, beneish: beneishM(cur, prev) } : null;
  }
}

/** One plain-language line per tool result, for the bench panel, the reveal summary and the SDK. */
export function headline(o: ForensicOutput): string {
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  switch (o.toolId) {
    case "dupont": {
      const d = o.dupont;
      return `ROE ${pct(d.roe)} = margin ${pct(d.netMargin)} x turnover ${d.assetTurnover.toFixed(2)}x x leverage ${d.leverage.toFixed(2)}x (ROA ${pct(d.roa)})`;
    }
    case "working_capital": {
      const w = o.workingCapital;
      return `DSO ${w.dso.toFixed(0)} + DIO ${w.dio.toFixed(0)} - DPO ${w.dpo.toFixed(0)} = cash conversion cycle ${w.ccc.toFixed(0)} days`;
    }
    case "altman_z": return `Z ${o.altman.z.toFixed(2)}: ${o.altman.zone === "safe" ? "safe zone" : o.altman.zone === "grey" ? "grey zone" : "distress zone"}`;
    case "piotroski_f": return `F-Score ${o.piotroski.score} of 9`;
    case "beneish_m": return `M-Score ${o.beneish.m.toFixed(2)}: ${o.beneish.elevated ? "above -1.78, elevated risk" : "below -1.78, no flag"}`;
  }
}

// ---------- Analyst Hours ----------

export const START_HOURS = 4;
export const HOURS_PER_CHECKPOINT = 2;

/**
 * Hours earned so far: 4 at the start, plus 2 at each later checkpoint the run has reached. A checkpoint counts once
 * its turn is the next turn to play (or the run has passed it).
 */
export function hoursEarned(checkpointTurns: readonly number[], startTurn: number, nextTurn: number): number {
  const later = checkpointTurns.filter((t) => t > startTurn && t <= nextTurn).length;
  return START_HOURS + HOURS_PER_CHECKPOINT * later;
}

export const hoursLeft = (earned: number, spent: number): number => Math.max(0, earned - spent);
