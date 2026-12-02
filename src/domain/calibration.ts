// GS-601: Brier calibration math for the Executive Forecasting Loop. Pure TypeScript: no React, DOM or engine imports.
// A player locks a survival forecast (0-100%) before playing from a checkpoint. When the run ends, the forecast is
// scored two ways: against the run's binary outcome (the true Brier score) and against the deterministic 1,000-trial
// survival rate of the plan they actually played (calibration against the engine).

/** One scored forecast. Percentages are 0-100; survivedBinary is 1 when the run ended "won", else 0. */
export interface ForecastEntry {
  scenarioId: string;
  checkpointId: string;
  /** The checkpoint turn the forecast was locked at. */
  turn: number;
  predictedSurvivalPct: number;
  /** Survival rate of the played plan from the same checkpoint, seed and difficulty over 1,000 deterministic trials. */
  actualSurvivalRatePct: number;
  survivedBinary: 0 | 1;
  recordedAt: string;
}

/** Preset forecast pills shown before a run (percent). */
export const FORECAST_PRESETS: readonly number[] = [10, 25, 50, 75, 90];
/** The Brier score of always forecasting 50% on a fair coin. */
export const COIN_FLIP_BRIER = 0.25;
/** Mean signed error (probability units) beyond which a forecaster reads as over- or underconfident. */
export const BIAS_TOLERANCE = 0.08;
/** Keep the most recent forecasts only; older ones roll off the save. */
export const MAX_FORECASTS = 100;

export type BiasLabel = "Well-Calibrated" | "Overconfident" | "Underconfident";

// Guards against float noise at the tolerance edge (e.g. 0.5 - 0.42 = 0.08000000000000002).
const EPS = 1e-9;

/** Clamps a percentage to 0-100 and rejects non-numbers. */
export function clampPct(v: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.min(100, Math.max(0, v));
}

function mean(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** True Brier score against the binary run outcome: mean((p - y)^2), 0 (perfect) to 1. Null for no forecasts. */
export function brierBinary(entries: readonly ForecastEntry[]): number | null {
  return mean(entries.map((e) => (e.predictedSurvivalPct / 100 - e.survivedBinary) ** 2));
}

/** Brier-style distance from the engine's survival probability: mean((p - p_engine)^2), 0 to 1. Null for none. */
export function brierExpected(entries: readonly ForecastEntry[]): number | null {
  return mean(entries.map((e) => ((e.predictedSurvivalPct - e.actualSurvivalRatePct) / 100) ** 2));
}

/** 0-100 accuracy from a Brier score: Math.round((1 - brier) * 100). A coin-flip 0.25 scores 75. */
export function calibrationScore(brier: number): number {
  const b = Math.min(1, Math.max(0, brier));
  return Math.round((1 - b) * 100);
}

/** Mean of (p - p_engine) in probability units: positive means forecasts ran above the engine's survival rate. */
export function meanSignedError(entries: readonly ForecastEntry[]): number | null {
  return mean(entries.map((e) => (e.predictedSurvivalPct - e.actualSurvivalRatePct) / 100));
}

export function biasLabel(error: number): BiasLabel {
  if (Math.abs(error) <= BIAS_TOLERANCE + EPS) return "Well-Calibrated";
  return error > 0 ? "Overconfident" : "Underconfident";
}

export interface CalibrationSummary {
  count: number;
  brierBinary: number;
  brierExpected: number;
  /** calibrationScore of brierExpected: how close forecasts land to the engine's survival rate. */
  calibrationScore: number;
  meanSignedError: number;
  bias: BiasLabel;
  /** How many of the forecast runs survived. */
  survived: number;
}

/** Everything the scorecard, track record and bug snapshot need, or null when there is nothing to score. */
export function summarize(entries: readonly ForecastEntry[]): CalibrationSummary | null {
  const bb = brierBinary(entries);
  const be = brierExpected(entries);
  const mse = meanSignedError(entries);
  if (bb === null || be === null || mse === null) return null;
  return {
    count: entries.length, brierBinary: bb, brierExpected: be, calibrationScore: calibrationScore(be), meanSignedError: mse,
    bias: biasLabel(mse), survived: entries.reduce((n, e) => n + e.survivedBinary, 0),
  };
}

/** Builds a scored entry, clamping inputs. Returns null when either percentage is not a number. */
export function makeForecastEntry(input: {
  scenarioId: string; checkpointId: string; turn: number; predictedSurvivalPct: number; actualSurvivalRatePct: number; survived: boolean; recordedAt: string;
}): ForecastEntry | null {
  const p = clampPct(input.predictedSurvivalPct);
  const a = clampPct(input.actualSurvivalRatePct);
  if (p === null || a === null) return null;
  return {
    scenarioId: input.scenarioId, checkpointId: input.checkpointId, turn: input.turn, predictedSurvivalPct: p,
    actualSurvivalRatePct: a, survivedBinary: input.survived ? 1 : 0, recordedAt: input.recordedAt,
  };
}
