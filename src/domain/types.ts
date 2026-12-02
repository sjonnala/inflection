// Inflection domain model (pure TypeScript, no UI). Ubiquitous language from the GS-102 engine spec:
// Scenario (reference data) -> Checkpoint / MacroPeriod / EventCard / MoveDef / KillMeterConfig;
// Run (aggregate root, see src/engine/run.ts) -> TurnRecord / Resolution / LessonCard.

export type KillMeterKind = "corporate_gm" | "startup_ceo";
export type Tier = "locked" | "influenceable";
/** V verified, V2 verified second-hand, D design calibration, U unverified. */
export type Tag = "V" | "V2" | "D" | "U";
/** Two-track library. UI labels: graveyard_reversal -> "Turnaround Case", contrarian_gauntlet -> "Contrarian Gauntlet". */
export type Archetype = "graveyard_reversal" | "contrarian_gauntlet";
export type RiskTier = "standard" | "radical";
export type Difficulty = "tutorial" | "standard" | "historian";

export interface MacroPeriod {
  turn: number;
  period: string;
  fedFundsPct: number;
  marketIndex: number;
  competitorPulse: number;
  adVcClimate: number;
  sourceTag: Tag;
}

export interface Metrics {
  users: number;
  engagement: number;
  strategicValue: number;
  team: number;
  budget: number;
  morale: number;
  trust: number;
  sponsorSupport: number;
  politicalCapital: number;
  cashM: number;
  boardConfidence: number;
}
export type MetricKey = keyof Metrics;
export type Deltas = Partial<Record<MetricKey, number>>;

export const METRIC_KEYS: readonly MetricKey[] = [
  "users", "engagement", "strategicValue", "team", "budget", "morale", "trust",
  "sponsorSupport", "politicalCapital", "cashM", "boardConfidence",
];

export interface EventCard {
  id: string;
  turn: number;
  tier: Tier;
  title: string;
  deltas: Deltas;
  baseOdds?: number;
  mitigationPerToken?: number;
  sourceTag: Tag;
  source: string;
}

export interface MoveCost {
  team: number;
  budget: number;
  politicalCapital: number;
  cashM?: number;
}

export interface MoveDef {
  id: string;
  title: string;
  earliestTurn: number;
  latestTurn?: number;
  cost: MoveCost;
  timeToEffect: number;
  baseOdds: number;
  onSuccess: Deltas;
  onFailure: Deltas;
  conceptIds: string[];
  hindsight: boolean;
  /** Defaults to "standard". "radical" renders the RADICAL BET badge; odds and deltas carry the cost and convexity. */
  riskTier?: RiskTier;
}

export interface KillMeterConfig {
  kind: KillMeterKind;
  threshold: number;
  consecutiveTurns: number;
  historicalKillTurn?: number;
  eva?: { a: number; capitalChargePerHead: number; fit: number; macroDrag: number };
  runway?: { burnPerTurnM: number; boardSensitivity: number; vcClimateWeight: number };
}

export interface Checkpoint {
  id: string;
  turn: number;
  state: Metrics;
}

export interface Scenario {
  id: string;
  title: string;
  archetype: Archetype;
  mode: KillMeterKind;
  turns: number;
  turnLength: string;
  checkpoints: Checkpoint[];
  macro: MacroPeriod[];
  events: EventCard[];
  moves: MoveDef[];
  killMeter: KillMeterConfig;
  executionNoise: number;
}

export interface TurnPlan {
  moves: string[];
  tokensAgainst?: Record<string, number>;
}
export interface Policy {
  [turn: number]: TurnPlan;
}

export interface Resolution {
  moveId: string;
  target: number;
  roll: number;
  success: boolean;
  deltas: Deltas;
  hindsight: boolean;
}

export interface KillReview {
  meter: number;
  pitchOdds: number;
  /** d100 pitch roll; null when the meter hit 0 (no pitch possible). */
  roll: number | null;
  passed: boolean;
  /** True when the run's single pitch was already used: the product is terminated with no new roll. */
  pitchSpent: boolean;
}

export interface TurnRecord {
  turn: number;
  declared: string[];
  skipped: string[];
  firedEvents: string[];
  resolutions: Resolution[];
  meter: number;
  meterDelta: number;
  stateAfter: Metrics;
  review?: KillReview;
}

export type RunStatus = "running" | "killed" | "survived" | "won";

export interface LessonCard {
  id: string;
  scenarioId: string;
  conceptId: string;
  lesson: string;
  triggerSignal: string;
  checkpointId: string;
  turn: number;
}

export const ARCHETYPE_LABEL: Record<Archetype, string> = {
  graveyard_reversal: "Turnaround Case",
  contrarian_gauntlet: "Contrarian Gauntlet",
};
export const MODE_LABEL: Record<KillMeterKind, string> = {
  corporate_gm: "Corporate GM",
  startup_ceo: "Startup CEO",
};
export const DIFFICULTY_BONUS: Record<Difficulty, number> = { tutorial: 10, standard: 0, historian: -10 };
