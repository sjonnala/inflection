// GS-801 Blind Chair: the data model for a disguised case. An overlay sits beside a real scenario fixture (which it
// never edits) and carries everything needed to play that case with the company name stripped: a codename, a relative
// calendar, masked copy for every string the player sees, a ledger mapping each disguise to the real fact, the
// forbidden "tell" nouns, and 3-4 annual filings. Pure types plus a strict parser: no React, DOM or storage.

/** The cases that ship with a Blind Chair overlay: five crowded-era cases (GS-801) plus Pack #2 (GS-805). */
export const BLIND_CASE_IDS = ["blockbuster", "nokia", "fedex", "amazon", "apple", "chegg", "duolingo", "netflix", "tesla", "airbnb", "reader", "glass", "stadia", "quibi", "uber"] as const;
export type BlindCaseId = (typeof BLIND_CASE_IDS)[number];
export const isBlindCaseId = (id: string | null | undefined): id is BlindCaseId => !!id && (BLIND_CASE_IDS as readonly string[]).includes(id);

/** Fictional currency unit: every money figure the player sees is real USD millions x scaleK, shown as CU millions. */
export const CURRENCY_UNIT = "CU";

/** Raw line items of one annual filing, in a single currency unit (real overlays store USD millions). */
export interface FilingLines {
  revenue: number;
  cogs: number;
  sga: number;
  depreciation: number;
  ebit: number;
  netIncome: number;
  /** Cash from operations. */
  cfo: number;
  receivables: number;
  inventory: number;
  currentAssets: number;
  /** Net property, plant and equipment (rental library included where the business carries one). */
  ppe: number;
  /** Marketable securities held outside current assets (Beneish asset-quality index). */
  securities: number;
  totalAssets: number;
  payables: number;
  currentLiabilities: number;
  longTermDebt: number;
  totalLiabilities: number;
  equity: number;
  retainedEarnings: number;
  /** Market value of equity at fiscal year end. */
  marketValueEquity: number;
  /** Shares outstanding in millions. A count, never scaled by scaleK. */
  shares: number;
}

/** Line items scaled by scaleK; shares is a count and stays as it is. */
export const MONEY_LINES: readonly (keyof FilingLines)[] = [
  "revenue", "cogs", "sga", "depreciation", "ebit", "netIncome", "cfo", "receivables", "inventory", "currentAssets", "ppe", "securities",
  "totalAssets", "payables", "currentLiabilities", "longTermDebt", "totalLiabilities", "equity", "retainedEarnings", "marketValueEquity",
];

/** One annual filing in an overlay: unscaled lines and the turn from which a player in the chair could read it. */
export interface MaskedFiling {
  /** Relative label the player sees, e.g. "FY Y-1". */
  label: string;
  /** The real fiscal year, shown only in the Translation Table after the reveal. */
  realLabel: string;
  availableFromTurn: number;
  lines: FilingLines;
}

export type LedgerKind = "fact" | "disguised";

/** One row of the Translation Table: what the player saw and what it stood for. */
export interface LedgerEntry {
  masked: string;
  real: string;
  /** fact: the real counterpart is a sourced historical fact; disguised: an invented stand-in. */
  kind: LedgerKind;
  note?: string;
}

export interface CalendarEntry {
  turn: number;
  /** The real period label from the fixture's macro row. */
  real: string;
  /** The relative label shown in a blind run, e.g. "Y0 H2". */
  masked: string;
}

export interface MaskedInbox {
  from: string;
  subject: string;
  prompt: string;
}

export interface MaskedTurn {
  turn: number;
  title: string;
  briefing: string;
  weakSignals: string[];
  inbox: MaskedInbox[];
}

export interface MaskedMoveNote {
  assumptions: string[];
  /** A pattern comparable with no company named. */
  pattern: string;
}

/** Where a turn presents a governance or accounting pressure the Ethics Radar can flag. */
export interface EthicsPressure {
  turn: number;
  /** One neutral line describing the pressure, never a verdict. */
  prompt: string;
}

export interface BlindOverlay {
  caseId: BlindCaseId;
  codename: string;
  disguisedIndustry: string;
  disguisedSubtitle: string;
  /** Relative span shown in place of the real years, e.g. "Y0-Y10". */
  relativeSpan: string;
  /** Non-round multiplier from real USD millions to CU millions. */
  scaleK: number;
  currencyUnit: typeof CURRENCY_UNIT;
  relativeCalendar: CalendarEntry[];
  tellInventory: string[];
  disguiseLedger: LedgerEntry[];
  /** Masked locked-world and pressure event copy, by event id. */
  events: Record<string, { title: string; source: string }>;
  /** Masked move labels, by move id. */
  moves: Record<string, string>;
  turns: MaskedTurn[];
  moveNotes: Record<string, MaskedMoveNote>;
  ethicsPressures: EthicsPressure[];
  filings: MaskedFiling[];
  reveal: {
    realName: string;
    realYears: string;
    /** 1 when the real company came through the period as an independent going concern, else 0. */
    realOutcome: 0 | 1;
    outcomeNote: string;
    sources: string[];
  };
}

// ---------- Parsing (strict; a malformed overlay throws at import time, never at play time) ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (where: string, what: string): never => {
  throw new Error(`blind overlay ${where}: ${what}`);
};
const str = (v: unknown, where: string): string => (typeof v === "string" && v.trim().length > 0 ? v : fail(where, "expected a non-empty string"));
const num = (v: unknown, where: string): number => (typeof v === "number" && Number.isFinite(v) ? v : fail(where, "expected a finite number"));
const strs = (v: unknown, where: string): string[] => (Array.isArray(v) ? v.map((x, i) => str(x, `${where}[${i}]`)) : fail(where, "expected an array"));
const arr = (v: unknown, where: string): unknown[] => (Array.isArray(v) ? v : fail(where, "expected an array"));
const obj = (v: unknown, where: string): Obj => (isObj(v) ? v : fail(where, "expected an object"));

const LINE_KEYS: readonly (keyof FilingLines)[] = [...MONEY_LINES, "shares"];

function linesOf(v: unknown, where: string): FilingLines {
  const o = obj(v, where);
  const out = {} as FilingLines;
  for (const k of LINE_KEYS) out[k] = num(o[k], `${where}.${k}`);
  if (out.totalAssets <= 0 || out.revenue <= 0) fail(where, "revenue and totalAssets must be positive");
  return out;
}

export function parseBlindOverlay(raw: unknown): BlindOverlay {
  const o = obj(raw, "root");
  const caseId = str(o.caseId, "caseId");
  if (!isBlindCaseId(caseId)) return fail("caseId", `${caseId} is not a blind-ready case`);
  const scaleK = num(o.scaleK, "scaleK");
  if (scaleK <= 0 || Math.abs(scaleK - Math.round(scaleK)) < 1e-6) fail("scaleK", "must be positive and non-round");
  if (o.currencyUnit !== CURRENCY_UNIT) fail("currencyUnit", `must be ${CURRENCY_UNIT}`);
  const rec = <T>(v: unknown, where: string, f: (x: unknown, w: string) => T): Record<string, T> =>
    Object.fromEntries(Object.entries(obj(v, where)).map(([k, x]) => [k, f(x, `${where}.${k}`)]));
  const filings = arr(o.filings, "filings").map((f, i) => {
    const fo = obj(f, `filings[${i}]`);
    return { label: str(fo.label, `filings[${i}].label`), realLabel: str(fo.realLabel, `filings[${i}].realLabel`), availableFromTurn: num(fo.availableFromTurn, `filings[${i}].availableFromTurn`), lines: linesOf(fo.lines, `filings[${i}].lines`) };
  });
  if (filings.length < 3 || filings.length > 4) fail("filings", "expected 3 or 4 periods");
  const reveal = obj(o.reveal, "reveal");
  const outcome = num(reveal.realOutcome, "reveal.realOutcome");
  if (outcome !== 0 && outcome !== 1) fail("reveal.realOutcome", "must be 0 or 1");
  return {
    caseId, codename: str(o.codename, "codename"), disguisedIndustry: str(o.disguisedIndustry, "disguisedIndustry"),
    disguisedSubtitle: str(o.disguisedSubtitle, "disguisedSubtitle"), relativeSpan: str(o.relativeSpan, "relativeSpan"), scaleK, currencyUnit: CURRENCY_UNIT,
    relativeCalendar: arr(o.relativeCalendar, "relativeCalendar").map((c, i) => {
      const co = obj(c, `relativeCalendar[${i}]`);
      return { turn: num(co.turn, `relativeCalendar[${i}].turn`), real: str(co.real, `relativeCalendar[${i}].real`), masked: str(co.masked, `relativeCalendar[${i}].masked`) };
    }),
    tellInventory: strs(o.tellInventory, "tellInventory"),
    disguiseLedger: arr(o.disguiseLedger, "disguiseLedger").map((e, i) => {
      const eo = obj(e, `disguiseLedger[${i}]`);
      const kind = str(eo.kind, `disguiseLedger[${i}].kind`);
      if (kind !== "fact" && kind !== "disguised") fail(`disguiseLedger[${i}].kind`, "must be fact or disguised");
      const note = typeof eo.note === "string" ? eo.note : undefined;
      return { masked: str(eo.masked, `disguiseLedger[${i}].masked`), real: str(eo.real, `disguiseLedger[${i}].real`), kind: kind as LedgerKind, ...(note ? { note } : {}) };
    }),
    events: rec(o.events, "events", (x, w) => {
      const xo = obj(x, w);
      return { title: str(xo.title, `${w}.title`), source: str(xo.source, `${w}.source`) };
    }),
    moves: rec(o.moves, "moves", str),
    turns: arr(o.turns, "turns").map((t, i) => {
      const to = obj(t, `turns[${i}]`);
      return {
        turn: num(to.turn, `turns[${i}].turn`), title: str(to.title, `turns[${i}].title`), briefing: str(to.briefing, `turns[${i}].briefing`),
        weakSignals: strs(to.weakSignals, `turns[${i}].weakSignals`),
        inbox: arr(to.inbox, `turns[${i}].inbox`).map((m, j) => {
          const mo = obj(m, `turns[${i}].inbox[${j}]`);
          return { from: str(mo.from, `turns[${i}].inbox[${j}].from`), subject: str(mo.subject, `turns[${i}].inbox[${j}].subject`), prompt: str(mo.prompt, `turns[${i}].inbox[${j}].prompt`) };
        }),
      };
    }),
    moveNotes: rec(o.moveNotes, "moveNotes", (x, w) => {
      const xo = obj(x, w);
      return { assumptions: strs(xo.assumptions, `${w}.assumptions`), pattern: str(xo.pattern, `${w}.pattern`) };
    }),
    ethicsPressures: arr(o.ethicsPressures, "ethicsPressures").map((p, i) => {
      const po = obj(p, `ethicsPressures[${i}]`);
      return { turn: num(po.turn, `ethicsPressures[${i}].turn`), prompt: str(po.prompt, `ethicsPressures[${i}].prompt`) };
    }),
    filings,
    reveal: {
      realName: str(reveal.realName, "reveal.realName"), realYears: str(reveal.realYears, "reveal.realYears"), realOutcome: outcome as 0 | 1,
      outcomeNote: str(reveal.outcomeNote, "reveal.outcomeNote"), sources: strs(reveal.sources, "reveal.sources"),
    },
  };
}

// ---------- Session vocabulary ----------

/** Recognition Gate answer. Only "blind" runs feed Blind Bracket calibration; "suspect" is kept apart from both. */
export type Recognition = "no" | "suspect" | "yes";
export type Bracket = "blind" | "suspect" | "historian";
export const BRACKET_OF: Record<Recognition, Bracket> = { no: "blind", suspect: "suspect", yes: "historian" };
export const BRACKET_LABEL: Record<Bracket, string> = { blind: "Blind Bracket", suspect: "Suspect Bracket", historian: "Historian Bracket" };

/** Private posture locked with the stance, before the Council speaks. */
export const POSTURES = ["defend_core", "pivot", "harvest", "bet_big"] as const;
export type Posture = (typeof POSTURES)[number];
export const POSTURE_LABEL: Record<Posture, string> = { defend_core: "Defend the core", pivot: "Pivot the model", harvest: "Harvest for cash", bet_big: "Bet big on the new thing" };

/** Ethics Radar reason tags. Neutral labels: a flag records a risk the player saw, never a judgment of the player. */
export const ETHICS_REASONS = ["revenue_quality", "hidden_leverage", "stakeholder_disclosure", "customer_fees", "governance"] as const;
export type EthicsReason = (typeof ETHICS_REASONS)[number];
export const ETHICS_REASON_LABEL: Record<EthicsReason, string> = {
  revenue_quality: "Revenue or fee quality",
  hidden_leverage: "Debt or burn kept out of view",
  stakeholder_disclosure: "What stakeholders are told",
  customer_fees: "Fees customers resent",
  governance: "Board or incentive governance",
};
