// GS-801: the Blind Chair session a run carries, and the per-slot record it leaves behind. Pure data and strict
// parsers: no React, DOM, storage or clock. The engine (src/engine/blindScoring.ts) scores it and the store slice
// (src/state/blindChairSlice.ts) moves it; this file only says what it is.
import {
  BRACKET_OF, ETHICS_REASONS, isBlindCaseId, POSTURES, type BlindCaseId, type Bracket, type EthicsReason, type Posture, type Recognition,
} from "./blindChair";

/** The private stance: a posture and a survival probability, sealed by a commitment hash before the Council speaks. */
export interface StanceLock {
  posture: Posture;
  /** Survival probability in percent, 0..100. */
  pct: number;
  /** FNV-1a over caseId|posture|pct|seed|checkpointId, shown so the player can see the stance was sealed. */
  hash: string;
  checkpointId: string;
  turn: number;
}

/** A re-forecast at a later checkpoint (C2 to C4); together with the stance it forms the belief trajectory. */
export interface Reforecast {
  checkpointId: string;
  turn: number;
  pct: number;
}

/** One Forensic Bench run, as the player saw it. */
export interface ToolRun {
  toolId: string;
  turn: number;
  filingLabel: string;
  priorLabel: string | null;
  headline: string;
  hours: number;
}

/** Ethics Radar: a risk the player chose to flag. Recorded and summarized, never scored up or down. */
export interface EthicsFlag {
  turn: number;
  reason: EthicsReason;
}

/** The 7 reveal steps, in order. Step numbers are 1-based in BlindSession.revealStep (0 while the run is live). */
export const REVEAL_STEPS = ["receipt", "real_outcome", "company", "translation", "percentile", "share", "debrief"] as const;
export type RevealStep = (typeof REVEAL_STEPS)[number];
export const REVEAL_LABEL: Record<RevealStep, string> = {
  receipt: "Receipt",
  real_outcome: "Real outcome and Brier",
  company: "The company",
  translation: "Translation table",
  percentile: "History percentile",
  share: "Share card",
  debrief: "8-lens debrief",
};

/** Run-scoped Blind Chair state. Lives in GameState.blind while a blind run is open; never in the save. */
export interface BlindSession {
  caseId: BlindCaseId;
  /** Recognition Gate answer; null until the player answers it (play waits for it). */
  recognition: Recognition | null;
  stance: StanceLock | null;
  trajectory: Reforecast[];
  hoursSpent: number;
  toolRuns: ToolRun[];
  ethicsFlags: EthicsFlag[];
  /** Optional identity bet: the scenario id the player thinks this is. Scored only in Historian/Detective stats. */
  identityGuess: string | null;
  revealStep: number;
}

export function newBlindSession(caseId: BlindCaseId): BlindSession {
  return { caseId, recognition: null, stance: null, trajectory: [], hoursSpent: 0, toolRuns: [], ethicsFlags: [], identityGuess: null, revealStep: 0 };
}

export const bracketOf = (s: BlindSession): Bracket | null => (s.recognition ? BRACKET_OF[s.recognition] : null);

/** What a finished blind run leaves in the slot. Only bracket "blind" rows feed Blind Bracket calibration. */
export interface BlindRunRecord {
  caseId: BlindCaseId;
  bracket: Bracket;
  stancePct: number;
  finalPct: number;
  realOutcome: 0 | 1;
  /** (stance p - real outcome)^2. */
  realBrier: number;
  /** (stance p - the plan's 1,000-trial survival rate)^2: the model score, kept apart from the real one. */
  modelBrier: number;
  beliefDelta: number;
  toolsRun: number;
  ethicsFlags: number;
  identityCorrect: boolean | null;
  historyPercentile: number;
  at: string;
}

export const MAX_BLIND_RUNS = 50;

/** Identifying Industries drill progress: locked columns, and whether the one-time reward was paid. */
export interface LineupProgress {
  locked: Record<string, string>;
  attempts: number;
  solved: boolean;
  paid: boolean;
}

export const emptyLineup = (): LineupProgress => ({ locked: {}, attempts: 0, solved: false, paid: false });

/**
 * Per-slot Blind Chair record. Optional on SlotData and absent until first used, so every existing v3 save (golden
 * saves included) loads and round-trips byte for byte with no schema bump.
 */
export interface BlindChairProgress {
  runs: BlindRunRecord[];
  lineup: LineupProgress;
}

export const emptyBlindChair = (): BlindChairProgress => ({ runs: [], lineup: emptyLineup() });

// ---------- Parsers (never throw; a malformed row is dropped) ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const BRACKETS: readonly Bracket[] = ["blind", "suspect", "historian"];

export function blindRunOf(v: unknown): BlindRunRecord | null {
  if (!isObj(v) || typeof v.caseId !== "string" || !isBlindCaseId(v.caseId) || !BRACKETS.includes(v.bracket as Bracket)) return null;
  const nums = ["stancePct", "finalPct", "realBrier", "modelBrier", "beliefDelta", "toolsRun", "ethicsFlags", "historyPercentile"] as const;
  if (!nums.every((k) => isNum(v[k]))) return null;
  if (v.realOutcome !== 0 && v.realOutcome !== 1) return null;
  const idc = v.identityCorrect;
  return {
    caseId: v.caseId, bracket: v.bracket as Bracket, stancePct: v.stancePct as number, finalPct: v.finalPct as number, realOutcome: v.realOutcome,
    realBrier: v.realBrier as number, modelBrier: v.modelBrier as number, beliefDelta: v.beliefDelta as number, toolsRun: v.toolsRun as number,
    ethicsFlags: v.ethicsFlags as number, identityCorrect: typeof idc === "boolean" ? idc : null, historyPercentile: v.historyPercentile as number,
    at: isStr(v.at) ? v.at : "",
  };
}

export function lineupOf(v: unknown): LineupProgress {
  if (!isObj(v)) return emptyLineup();
  const locked: Record<string, string> = {};
  if (isObj(v.locked)) for (const [k, x] of Object.entries(v.locked)) if (isStr(x)) locked[k] = x;
  return { locked, attempts: isNum(v.attempts) && v.attempts >= 0 ? Math.floor(v.attempts) : 0, solved: v.solved === true, paid: v.paid === true };
}

export function blindChairOf(v: unknown): BlindChairProgress {
  if (!isObj(v)) return emptyBlindChair();
  const runs = Array.isArray(v.runs) ? v.runs.map(blindRunOf).filter((r): r is BlindRunRecord => r !== null).slice(0, MAX_BLIND_RUNS) : [];
  return { runs, lineup: lineupOf(v.lineup) };
}

export const isPosture = (v: unknown): v is Posture => typeof v === "string" && (POSTURES as readonly string[]).includes(v);
export const isEthicsReason = (v: unknown): v is EthicsReason => typeof v === "string" && (ETHICS_REASONS as readonly string[]).includes(v);
export const isRecognition = (v: unknown): v is Recognition => v === "no" || v === "suspect" || v === "yes";
