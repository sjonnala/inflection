// GS-702 RPG Engine Pillar 2: the anti-grind XP economy, the executive rank ladder and unlockable perks.
// Pure TypeScript, no UI. XP is earned only from demonstrated skill (turn execution, decision quality, survival,
// calibrated forecasts and first-time concept reviews); every award is keyed so repeating the same state never pays
// twice. The award math lives in src/engine/progressionEngine.ts; perk modifier math in src/engine/perkModifiers.ts.

// ---------- XP economy (TASK-BOARD v3.1, GS-702 section 1) ----------

export const XP = {
  /** Every resolved turn of a finished run. */
  turn: 25,
  /** A turn on which a riskTier "radical" move succeeded. */
  radicalSuccessTurn: 40,
  /** A turn on which every declared move missed (learning floor). */
  failedTurn: 15,
  /** Decision quality (0-100) times this, rounded: 0-200 XP. */
  decisionQualityMultiplier: 2,
  /** The run ended "won". */
  survival: 150,
  /** First time this scenario ends "won" in this profile slot. */
  firstCompletion: 75,
  /** Locked forecast within the Well-Calibrated band (|error| <= 0.08 against the 1,000-trial survival rate). */
  wellCalibrated: 120,
  /** Locked forecast with a Brier score (against the binary outcome) at or under BRIER_BONUS_MAX. Non-stacking. */
  brierBonus: 50,
  /** First review of each of the 104 concepts. */
  conceptReview: 15,
} as const;

export const BRIER_BONUS_MAX = 0.15;
/** Calibrated Forecaster perk: +25% of the run's XP when its Brier score is at or under BRIER_BONUS_MAX. */
export const CALIBRATED_FORECASTER_MULTIPLIER = 0.25;
/** Bridge Architect perk: starting runway buffer, in turns of burn, on startup_ceo cases. */
export const BRIDGE_ARCHITECT_RUNWAY_TURNS = 0.3;
/** Idempotency keys kept per slot; the oldest roll off. */
export const MAX_AWARD_KEYS = 500;
/** Guard against forged imports: XP never exceeds this. */
export const MAX_TOTAL_XP = 1_000_000;

// ---------- Rank ladder ----------

export type RankId = "associate" | "director" | "vp" | "gm" | "chief_executive" | "board_legend";

export interface RankDef {
  rankId: RankId;
  title: string;
  /** 1-based level shown in LEVEL_UP events. */
  level: number;
  minXp: number;
  /** How many perks can be equipped at this rank. */
  perkSlots: number;
}

export const RANKS: readonly RankDef[] = [
  { rankId: "associate", title: "Associate", level: 1, minXp: 0, perkSlots: 0 },
  { rankId: "director", title: "Director", level: 2, minXp: 400, perkSlots: 1 },
  { rankId: "vp", title: "Vice President", level: 3, minXp: 1000, perkSlots: 1 },
  { rankId: "gm", title: "General Manager", level: 4, minXp: 2000, perkSlots: 2 },
  { rankId: "chief_executive", title: "Chief Executive", level: 5, minXp: 3500, perkSlots: 2 },
  { rankId: "board_legend", title: "Board Legend", level: 6, minXp: 5500, perkSlots: 2 },
];
export const MAX_ACTIVE_PERKS = 2;

export function rankForXp(totalXp: number): RankDef {
  let r = RANKS[0];
  for (const rank of RANKS) if (totalXp >= rank.minXp) r = rank;
  return r;
}

export function getRank(id: RankId): RankDef {
  const r = RANKS.find((x) => x.rankId === id);
  if (!r) throw new Error(`unknown rank ${id}`);
  return r;
}

/** The next rank up, or null at Board Legend. */
export function nextRank(totalXp: number): RankDef | null {
  return RANKS.find((r) => r.minXp > totalXp) ?? null;
}

// ---------- Perks ----------

export type PerkId = "stage_gate_discipline" | "board_whisperer" | "bridge_architect" | "calibrated_forecaster" | "ecosystem_builder";
export const PERK_IDS: readonly PerkId[] = ["stage_gate_discipline", "board_whisperer", "bridge_architect", "calibrated_forecaster", "ecosystem_builder"];

export interface PerkDef {
  perkId: PerkId;
  title: string;
  unlockRank: RankId;
  /** One line on what the perk changes in RPG Mode. */
  effect: string;
  /** Concepts a move must cite for a move-odds perk to apply (empty for other perks). */
  conceptIds: readonly string[];
}

export const PERK_CATALOG: readonly PerkDef[] = [
  {
    perkId: "stage_gate_discipline", title: "Stage-Gate Discipline", unlockRank: "director",
    effect: "+3 odds on moves citing real-options stage gates or portfolio kill criteria.",
    conceptIds: ["f502-08-real-options-stage-gate", "mk554-06-product-portfolio-kill-criteria"],
  },
  { perkId: "board_whisperer", title: "Board Whisperer", unlockRank: "director", effect: "+4 kill-review pitch odds.", conceptIds: [] },
  {
    perkId: "bridge_architect", title: "Bridge Architect", unlockRank: "vp",
    effect: "+0.3 turns of starting runway on Startup CEO cases.", conceptIds: [],
  },
  {
    perkId: "calibrated_forecaster", title: "Calibrated Forecaster", unlockRank: "gm",
    effect: "+25% run XP when your forecast's Brier score is 0.15 or better.", conceptIds: [],
  },
  {
    perkId: "ecosystem_builder", title: "Ecosystem Builder", unlockRank: "chief_executive",
    effect: "+3 odds on moves citing platform or network-effect concepts.",
    conceptIds: ["m502-07-disruption-platforms-network-effects", "e510-05-platform-cold-start-developer-ecosystems"],
  },
];

export const PERK_MOVE_BONUS = { stage_gate_discipline: 3, ecosystem_builder: 3 } as const;
export const PERK_PITCH_BONUS = 4;

export function getPerk(id: PerkId): PerkDef {
  const p = PERK_CATALOG.find((x) => x.perkId === id);
  if (!p) throw new Error(`unknown perk ${id}`);
  return p;
}
export function isPerkId(v: unknown): v is PerkId {
  return typeof v === "string" && (PERK_IDS as readonly string[]).includes(v);
}

export function perkUnlocked(id: PerkId, totalXp: number): boolean {
  return totalXp >= getRank(getPerk(id).unlockRank).minXp;
}

/** Keeps unique, unlocked perks in catalog order, capped at the rank's slot count. */
export function validPerkSelection(ids: readonly unknown[], totalXp: number): PerkId[] {
  const slots = rankForXp(totalXp).perkSlots;
  const out: PerkId[] = [];
  for (const id of ids) {
    if (!isPerkId(id) || !perkUnlocked(id, totalXp) || out.includes(id)) continue;
    if (out.length >= Math.min(slots, MAX_ACTIVE_PERKS)) break;
    out.push(id);
  }
  return out;
}

// ---------- Per-slot progression state ----------

export interface ProgressionState {
  totalXp: number;
  /** Scenario ids that have ended "won" at least once (first-completion bonus paid). */
  completedScenarios: string[];
  /** Concept ids whose first review already paid XP. */
  rewardedConceptIds: string[];
  /** Equipped perks; a run locks the list it started with. */
  activePerkIds: PerkId[];
  /** Idempotency keys of paid run awards, newest last, capped at MAX_AWARD_KEYS. */
  awardedRunKeys: string[];
}

export function emptyProgression(): ProgressionState {
  return { totalXp: 0, completedScenarios: [], rewardedConceptIds: [], activePerkIds: [], awardedRunKeys: [] };
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const uniqStrings = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter(isStr))].slice(-max) : []);

/** Pure, never-throwing parser; anything malformed falls back field by field. */
export function progressionOf(v: unknown): ProgressionState {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return emptyProgression();
  const o = v as Record<string, unknown>;
  const xp = typeof o.totalXp === "number" && Number.isFinite(o.totalXp) ? Math.floor(Math.min(MAX_TOTAL_XP, Math.max(0, o.totalXp))) : 0;
  return {
    totalXp: xp,
    completedScenarios: uniqStrings(o.completedScenarios, 1000),
    rewardedConceptIds: uniqStrings(o.rewardedConceptIds, 1000),
    activePerkIds: validPerkSelection(Array.isArray(o.activePerkIds) ? o.activePerkIds : [], xp),
    awardedRunKeys: uniqStrings(o.awardedRunKeys, MAX_AWARD_KEYS),
  };
}
