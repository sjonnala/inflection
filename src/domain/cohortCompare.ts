// GS-805 Static Cohort Brier Compare: a pure parser for pasted spoiler-free share cards (Blind Chair and Daily Tape)
// and a calibration aggregator that ranks a classroom cohort by REAL Brier. Zero backend: the cohort is whatever text
// the players paste. Deterministic, total and React-free: malformed lines are reported and ignored, never thrown.
import { type Bracket } from "./blindChair";

export type CohortCardKind = "blind_chair" | "daily_tape";

/** One parsed share card with the participant it belongs to. */
export interface CohortEntry {
  /** Order the card appeared in the paste (0-based); the final tie-breaker. */
  index: number;
  /** The label line above the card ("Name: Ana" or a bare short line), or "Participant N" when there is none. */
  participant: string;
  kind: CohortCardKind;
  /** Blind Chair: "Summit Study Systems (Y0-Y3)". Daily Tape: "Daily Tape #<date>". */
  caseLabel: string;
  /** Blind Chair only. Daily Tape cards carry no bracket. */
  bracket: Bracket | null;
  /** REAL outcome Brier, 0 (perfect) to 1 (worst). */
  realBrier: number;
  /** Blind Chair only: true / false when the card states an identity bet, null when it states none or is older. */
  identityBet: boolean | null;
  /** Blind Chair only: forensic tools run (0-5), when the card states it. */
  toolsRun: number | null;
  /** Daily Tape only: the streak on the card. */
  streak: number | null;
}

export interface CohortRejection {
  /** 1-based line number in the paste where the rejected card starts. */
  line: number;
  reason: string;
}

export interface CohortParse {
  entries: CohortEntry[];
  rejected: CohortRejection[];
}

export interface RankedEntry extends CohortEntry {
  /** Competition ranking by REAL Brier ascending: ties share a rank (1, 2, 2, 4). */
  rank: number;
  /** REAL Brier minus the cohort mean: negative is better calibrated than the room. */
  vsMean: number;
}

export interface CohortSummary {
  ranked: RankedEntry[];
  rejected: CohortRejection[];
  count: number;
  /** A comparison needs at least two valid cards. */
  enough: boolean;
  meanBrier: number | null;
  /** Calibration spread: worst minus best REAL Brier. */
  spread: number | null;
  /** Population standard deviation of REAL Brier. */
  stdDev: number | null;
  best: RankedEntry | null;
  /** Mean REAL Brier per Blind Chair bracket and for Daily Tape cards (null where the cohort has none). */
  groupMeans: { blind: number | null; suspect: number | null; historian: number | null; daily_tape: number | null };
}

export const MIN_COHORT = 2;
export const MAX_LABEL_LENGTH = 40;

const SEP = "\\s*[·|]\\s*";
const BLIND_HEADER = new RegExp(`^Inflection${SEP}Blind Chair$`, "i");
const DAILY_HEADER = new RegExp(`^Inflection${SEP}Daily Tape\\s*#(\\d{4}-\\d{2}-\\d{2})${SEP}Brier\\s+(\\d+(?:\\.\\d+)?)${SEP}Streak\\s+(\\d+)$`, "i");
const ANY_HEADER = new RegExp(`^Inflection${SEP}`, "i");
const CODENAME = /^(.{2,80}?)\s*\((Y-?\d+(?:\s*-\s*Y-?\d+)?)\)$/;
const BRACKET = /^(Blind|Suspect|Historian) Bracket\b/i;
const REAL_BRIER = /^REAL Brier\s+(\d+(?:\.\d+)?)\b/i;
const TOOLS = /^Forensic tools\b.*?\b([0-5]) of 5$/i;
const IDENTITY = /^Identity bet\s+(correct|missed|none)$/i;
const SKILL = /^Skill \[[#-]{10}\]$/;
const BODY_LINE = /^(Forensic tools|Ethics flags|Identity bet|Skill \[)/i;
const LABEL_PREFIX = /^(name|participant|student|label)\s*[:=-]\s*/i;

const isBodyLine = (l: string): boolean => CODENAME.test(l) || BRACKET.test(l) || REAL_BRIER.test(l) || BODY_LINE.test(l);
const round = (v: number, dp = 6): number => Math.round(v * 10 ** dp) / 10 ** dp;
const validBrier = (v: number): boolean => Number.isFinite(v) && v >= 0 && v <= 1;

/** A free line that can name the next card's participant: short, not part of any card, not a header. */
function labelOf(line: string): string | null {
  const t = line.replace(LABEL_PREFIX, "").replace(/:$/, "").trim();
  if (t.length === 0 || t.length > MAX_LABEL_LENGTH) return null;
  if (ANY_HEADER.test(line) || BODY_LINE.test(line) || REAL_BRIER.test(line) || BRACKET.test(line) || CODENAME.test(line)) return null;
  return t;
}

interface Block {
  start: number;
  header: string;
  body: string[];
  label: string | null;
}

/** Splits a paste into card blocks at each "Inflection · ..." header; free lines before a header become its label. */
function blocksOf(text: string): { blocks: Block[]; stray: CohortRejection[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  const blocks: Block[] = [];
  const stray: CohortRejection[] = [];
  let current: Block | null = null;
  let pendingLabel: string | null = null;
  lines.forEach((line, i) => {
    if (line === "") {
      current = null;
      return;
    }
    if (ANY_HEADER.test(line)) {
      current = { start: i + 1, header: line, body: [], label: pendingLabel };
      blocks.push(current);
      pendingLabel = null;
      return;
    }
    if (current && isBodyLine(line)) {
      current.body.push(line);
      return;
    }
    current = null;
    const label = labelOf(line);
    if (label !== null) pendingLabel = label;
    else stray.push({ line: i + 1, reason: "Not part of a share card" });
  });
  return { blocks, stray };
}

function parseBlind(b: Block): Omit<CohortEntry, "index" | "participant"> | string {
  if (!BLIND_HEADER.test(b.header)) return "Unknown share card header";
  const code = b.body.map((l) => CODENAME.exec(l)).find((m) => m !== null);
  if (!code) return "Blind Chair card has no codename line";
  const br = b.body.map((l) => BRACKET.exec(l)).find((m) => m !== null);
  if (!br) return "Blind Chair card has no bracket line";
  const rb = b.body.map((l) => REAL_BRIER.exec(l)).find((m) => m !== null);
  if (!rb) return "Blind Chair card has no REAL Brier line";
  const realBrier = Number(rb[1]);
  if (!validBrier(realBrier)) return "REAL Brier must be between 0 and 1";
  const tools = b.body.map((l) => TOOLS.exec(l)).find((m) => m !== null);
  const id = b.body.map((l) => IDENTITY.exec(l)).find((m) => m !== null);
  const bet = id ? id[1].toLowerCase() : "none";
  return {
    kind: "blind_chair",
    caseLabel: `${code[1].trim()} (${code[2].replace(/\s+/g, "")})`,
    bracket: br[1].toLowerCase() as Bracket,
    realBrier,
    identityBet: bet === "correct" ? true : bet === "missed" ? false : null,
    toolsRun: tools ? Number(tools[1]) : null,
    streak: null,
  };
}

function parseDaily(b: Block): Omit<CohortEntry, "index" | "participant"> | string {
  const m = DAILY_HEADER.exec(b.header);
  if (!m) return "Daily Tape header is malformed";
  const realBrier = Number(m[2]);
  if (!validBrier(realBrier)) return "Brier must be between 0 and 1";
  if (b.body.length > 0 && !b.body.some((l) => SKILL.test(l))) return "Daily Tape card has an unexpected body";
  return { kind: "daily_tape", caseLabel: `Daily Tape #${m[1]}`, bracket: null, realBrier, identityBet: null, toolsRun: null, streak: Number(m[3]) };
}

/** Parses every share card in a paste. Same text in, same result out. */
export function parseShareCards(text: string): CohortParse {
  const { blocks, stray } = blocksOf(text);
  const entries: CohortEntry[] = [];
  const rejected: CohortRejection[] = [...stray];
  for (const b of blocks) {
    const parsed = /daily tape/i.test(b.header) ? parseDaily(b) : parseBlind(b);
    if (typeof parsed === "string") {
      rejected.push({ line: b.start, reason: parsed });
      continue;
    }
    const index = entries.length;
    entries.push({ index, participant: b.label ?? `Participant ${index + 1}`, ...parsed });
  }
  rejected.sort((a, b) => a.line - b.line);
  return { entries, rejected };
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, v) => a + v, 0) / xs.length);

/** Ranks a parsed cohort by REAL Brier ascending (ties by participant, then paste order) and summarises its spread. */
export function summarizeCohort(p: CohortParse): CohortSummary {
  const sorted = [...p.entries].sort((a, b) => a.realBrier - b.realBrier || a.participant.localeCompare(b.participant) || a.index - b.index);
  const briers = sorted.map((e) => e.realBrier);
  const m = mean(briers);
  const ranked: RankedEntry[] = [];
  sorted.forEach((e, i) => {
    const prev = ranked[i - 1];
    const rank = prev && prev.realBrier === e.realBrier ? prev.rank : i + 1;
    ranked.push({ ...e, rank, vsMean: m === null ? 0 : round(e.realBrier - m) });
  });
  const group = (pred: (e: CohortEntry) => boolean): number | null => {
    const g = mean(p.entries.filter(pred).map((e) => e.realBrier));
    return g === null ? null : round(g);
  };
  const sd = m === null ? null : Math.sqrt(briers.reduce((a, v) => a + (v - m) ** 2, 0) / briers.length);
  return {
    ranked,
    rejected: p.rejected,
    count: ranked.length,
    enough: ranked.length >= MIN_COHORT,
    meanBrier: m === null ? null : round(m),
    spread: briers.length === 0 ? null : round(briers[briers.length - 1] - briers[0]),
    stdDev: sd === null ? null : round(sd),
    best: ranked[0] ?? null,
    groupMeans: {
      blind: group((e) => e.bracket === "blind"),
      suspect: group((e) => e.bracket === "suspect"),
      historian: group((e) => e.bracket === "historian"),
      daily_tape: group((e) => e.kind === "daily_tape"),
    },
  };
}

/** Parse and summarise in one call. */
export const compareCohort = (text: string): CohortSummary => summarizeCohort(parseShareCards(text));

/** A fixed tape date for the sample (kept in a constant so no "#" plus digits reads as a color literal). */
const SAMPLE_TAPE_DATE = "2026-12-03";

/**
 * A fictional four-student classroom: three Blind Chair cards (two Blind, one Historian) and one Daily Tape card.
 * Codenames only, so it is as spoiler-free as a real paste.
 */
export const SAMPLE_COHORT_TEXT = [
  "Name: Ana (Section B)",
  "Inflection · Blind Chair",
  "Harborlight Media Corp. (Y0-Y3)",
  "Blind Bracket · role Contrarian Operator",
  "REAL Brier 0.090 · belief 55% to 70% (+15)",
  "Forensic tools [x][x][x][ ][ ] 3 of 5",
  "Ethics flags 1",
  "Identity bet missed",
  "",
  "Name: Ben (Section B)",
  "Inflection · Blind Chair",
  "Summit Study Systems (Y0-Y3)",
  "Blind Bracket · no role",
  "REAL Brier 0.360 · belief 40% to 35% (-5)",
  "Forensic tools [x][x][ ][ ][ ] 2 of 5",
  "Ethics flags 0",
  "",
  "Name: Chen (Section B)",
  "Inflection · Blind Chair",
  "Voltline Automotive Inc. (Y0-Y5)",
  "Historian Bracket · role Turnaround CFO",
  "REAL Brier 0.010 · belief 90% to 95% (+5)",
  "Forensic tools [x][x][x][x][x] 5 of 5",
  "Ethics flags 2",
  "Identity bet correct",
  "",
  "Name: Dara (Section B)",
  `Inflection · Daily Tape #${SAMPLE_TAPE_DATE} · Brier 0.16 · Streak 4`,
  "Skill [########--]",
].join("\n");
