// GS-601: Brier calibration math (pure domain), the store's forecasting loop and the ?dev=1 snapshot summary.
// Runs are played through the real store (playDriver.playTurn), never hand-built.
import { describe, expect, it } from "vitest";
import {
  BIAS_TOLERANCE, biasLabel, brierBinary, brierExpected, calibrationScore, clampPct, COIN_FLIP_BRIER, FORECAST_PRESETS,
  makeForecastEntry, MAX_FORECASTS, meanSignedError, summarize, type ForecastEntry,
} from "../domain/calibration";
import { DIFFICULTY_BONUS } from "../domain/types";
import { getScenario } from "../data/registry";
import { REFERENCE_POLICIES } from "../engine/policies";
import { survivalPct } from "../engine/postMortem";
import { activeSlot, type KeyValueStore } from "../state/persistence";
import { bugSnapshot, playTurn, referencePolicyName } from "../state/playDriver";
import { calibrationScorecard, forecastPrompt, scorecardOf, trackRecord } from "../state/selectors";
import { createGameStore, type GameStore } from "../state/store";

const entry = (p: number, engine: number, y: 0 | 1): ForecastEntry => ({
  scenarioId: "netflix", checkpointId: "C1", turn: 1, predictedSurvivalPct: p, actualSurvivalRatePct: engine, survivedBinary: y, recordedAt: "",
});

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function playToEnd(store: GameStore, id: string): void {
  const policy = REFERENCE_POLICIES[id]?.[referencePolicyName(id)] ?? {};
  for (let g = 0; g < 64; g++) {
    const run = store.getState().run;
    if (!run || run.finished) return;
    playTurn(store, policy[run.nextTurn]);
  }
}

describe("Brier math (src/domain/calibration.ts)", () => {
  it("scores binary outcomes as mean((p - y)^2)", () => {
    expect(brierBinary([entry(100, 50, 1)])).toBe(0);
    expect(brierBinary([entry(0, 50, 1)])).toBe(1);
    expect(brierBinary([entry(50, 50, 0)])).toBe(COIN_FLIP_BRIER);
    expect(brierBinary([entry(75, 40, 1), entry(25, 40, 0)])).toBeCloseTo(0.0625, 12);
    expect(brierBinary([entry(90, 40, 0), entry(60, 40, 1)])).toBeCloseTo((0.81 + 0.16) / 2, 12);
  });
  it("scores against the engine's survival probability as mean((p - p_engine)^2)", () => {
    expect(brierExpected([entry(40, 40, 0)])).toBe(0);
    expect(brierExpected([entry(75, 25, 1)])).toBeCloseTo(0.25, 12);
    expect(brierExpected([entry(60, 50, 1), entry(30, 50, 0)])).toBeCloseTo((0.01 + 0.04) / 2, 12);
  });
  it("returns null with no forecasts", () => {
    expect(brierBinary([])).toBeNull();
    expect(brierExpected([])).toBeNull();
    expect(meanSignedError([])).toBeNull();
    expect(summarize([])).toBeNull();
  });
  it("maps a Brier score to 0-100 accuracy with Math.round((1 - brier) * 100)", () => {
    expect(calibrationScore(0)).toBe(100);
    expect(calibrationScore(1)).toBe(0);
    expect(calibrationScore(COIN_FLIP_BRIER)).toBe(75);
    expect(calibrationScore(0.125)).toBe(88);
    expect(calibrationScore(-0.2)).toBe(100);
    expect(calibrationScore(3)).toBe(0);
  });
  it("labels bias from the mean signed error with an inclusive 0.08 band", () => {
    expect(BIAS_TOLERANCE).toBe(0.08);
    expect(meanSignedError([entry(70, 50, 1), entry(30, 30, 0)])).toBeCloseTo(0.1, 12);
    expect(biasLabel(0)).toBe("Well-Calibrated");
    expect(biasLabel((50 - 42) / 100)).toBe("Well-Calibrated");
    expect(biasLabel(0.5 - 0.42)).toBe("Well-Calibrated");
    expect(biasLabel(-0.08)).toBe("Well-Calibrated");
    expect(biasLabel(0.0801)).toBe("Overconfident");
    expect(biasLabel(-0.0801)).toBe("Underconfident");
  });
  it("summarizes a history", () => {
    const sum = summarize([entry(90, 40, 0), entry(60, 40, 1), entry(50, 40, 0)]);
    expect(sum).not.toBeNull();
    if (!sum) return;
    expect(sum.count).toBe(3);
    expect(sum.survived).toBe(1);
    expect(sum.meanSignedError).toBeCloseTo(0.2667, 4);
    expect(sum.bias).toBe("Overconfident");
    expect(sum.calibrationScore).toBe(calibrationScore(sum.brierExpected));
  });
  it("clamps and validates inputs", () => {
    expect(clampPct(140)).toBe(100);
    expect(clampPct(-5)).toBe(0);
    expect(clampPct(Number.NaN)).toBeNull();
    expect(makeForecastEntry({ scenarioId: "a", checkpointId: "C1", turn: 1, predictedSurvivalPct: Number.POSITIVE_INFINITY, actualSurvivalRatePct: 10, survived: true, recordedAt: "" })).toBeNull();
    expect(makeForecastEntry({ scenarioId: "a", checkpointId: "C1", turn: 1, predictedSurvivalPct: 120, actualSurvivalRatePct: 10, survived: true, recordedAt: "t" }))
      .toEqual({ scenarioId: "a", checkpointId: "C1", turn: 1, predictedSurvivalPct: 100, actualSurvivalRatePct: 10, survivedBinary: 1, recordedAt: "t" });
    expect(FORECAST_PRESETS).toEqual([10, 25, 50, 75, 90]);
  });
  it("formats a scorecard once, in selectors", () => {
    const card = scorecardOf(entry(75, 37.8, 0));
    expect(card).toEqual({
      forecast: "75%", engine: "37.8%", outcome: "Killed", brier: "0.563", brierVsEngine: "0.138", coinFlip: "0.250",
      accuracy: 86, bias: "Overconfident", gap: "+37.2 pts",
    });
  });
});

describe("forecasting loop in the store", () => {
  it("is open before turn 1, locks with one click and records a scored entry at the end of the run", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("netflix");
    expect(forecastPrompt(store.getState())).toMatchObject({ visible: true, status: "open", pct: null });
    store.actions.lockForecast(75);
    expect(store.getState().forecast).toEqual({ status: "locked", pct: 75 });
    playToEnd(store, "netflix");
    const s = store.getState();
    const run = s.run;
    if (!run || !s.forecastEntry || !s.postMortem) throw new Error("run did not finish with a forecast");
    const policy = s.policy;
    const engine = survivalPct(getScenario("netflix"), "C1", policy, s.seed, DIFFICULTY_BONUS[s.difficulty]);
    expect(s.forecastEntry).toMatchObject({
      scenarioId: "netflix", checkpointId: "C1", turn: run.checkpoint.turn, predictedSurvivalPct: 75,
      actualSurvivalRatePct: engine, survivedBinary: run.status === "won" ? 1 : 0,
    });
    expect(s.forecastEntry.actualSurvivalRatePct).toBe(s.postMortem.scores.policySurvivalPct);
    expect(activeSlot(s.save).calibrationHistory[0]).toEqual(s.forecastEntry);
    expect(calibrationScorecard(s)?.forecast).toBe("75%");
    expect(trackRecord(s)?.count).toBe(1);
    expect(forecastPrompt(s).visible).toBe(false);
  });
  it("locks only before the first turn resolves, and an open prompt counts as skipped", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("reader");
    store.actions.lockForecast(40);
    store.actions.reopenForecast();
    expect(store.getState().forecast).toEqual({ status: "open", pct: 40 });
    store.actions.skipForecast();
    expect(store.getState().forecast).toEqual({ status: "skipped", pct: null });
    store.actions.reopenForecast();
    playTurn(store, { moves: [] });
    expect(store.getState().forecast).toEqual({ status: "skipped", pct: null });
    store.actions.lockForecast(90);
    store.actions.reopenForecast();
    expect(store.getState().forecast).toEqual({ status: "skipped", pct: null });
    playToEnd(store, "reader");
    expect(store.getState().forecastEntry).toBeNull();
    expect(activeSlot(store.getState().save).calibrationHistory).toEqual([]);
    expect(calibrationScorecard(store.getState())).toBeNull();
    expect(trackRecord(store.getState())).toBeNull();
  });
  it("rounds and clamps a slider value, and ignores non-numbers", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("fedex");
    store.actions.lockForecast(Number.NaN);
    expect(store.getState().forecast.status).toBe("open");
    store.actions.lockForecast(63.6);
    expect(store.getState().forecast.pct).toBe(64);
    store.actions.reopenForecast();
    store.actions.lockForecast(250);
    expect(store.getState().forecast.pct).toBe(100);
  });
  it("starts every new run, rewind and scenario with a fresh open forecast", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("amazon");
    store.actions.lockForecast(25);
    store.actions.newRun();
    expect(store.getState().forecast).toEqual({ status: "open", pct: null });
    store.actions.lockForecast(25);
    store.actions.rewind("C2");
    expect(store.getState().forecast).toEqual({ status: "open", pct: null });
  });
  it("keeps the newest 100 forecasts", () => {
    expect(MAX_FORECASTS).toBe(100);
  });
  it("puts a calibration summary in the ?dev=1 bug snapshot", () => {
    const store = createGameStore(memStore());
    const env = { appVersion: "test", viewport: { width: 1440, height: 900 }, url: "http://localhost/inflection/?dev=1" };
    expect(bugSnapshot(store.getState(), env).calibration).toEqual({ forecast: { status: "open", pct: null }, lastEntry: null, history: null });
    store.actions.openScenario("netflix");
    store.actions.lockForecast(50);
    playToEnd(store, "netflix");
    const snap = bugSnapshot(store.getState(), env);
    expect(snap.calibration.forecast).toEqual({ status: "locked", pct: 50 });
    expect(snap.calibration.lastEntry?.predictedSurvivalPct).toBe(50);
    expect(snap.calibration.history?.count).toBe(1);
    expect(JSON.parse(JSON.stringify(snap)).calibration.history.bias).toBe(snap.calibration.history?.bias);
  });
});
