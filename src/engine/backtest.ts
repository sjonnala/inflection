// 1,000-trial Monte Carlo backtest: P10/P50/P90 survival fan + FNV-1a fingerprint. Pure, no UI.
import type { Policy, Scenario } from "../domain/types";
import { FNV_OFFSET, fnv1a, mulberry32, trialSeed } from "./prng";
import type { RoleContext } from "./characterModifiers";
import { DeterministicResolver, InvariantViolation, Run } from "./run";

export const DEFAULT_SEED = 20051007;
export const DEFAULT_TRIALS = 1000;

export interface FanPoint {
  turn: number;
  p10: number;
  p50: number;
  p90: number;
}

export interface BacktestResult {
  trials: number;
  seed: number;
  checkpointId: string;
  survivalPct: number;
  violations: number;
  fan: FanPoint[];
  /** Final meter value of every trial (killed trials = 0), for the outcome histogram. */
  finals: number[];
  elapsedMs: number;
  fingerprint: string;
}

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

function pct(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

export function backtest(
  sc: Scenario,
  cpId: string,
  policy: Policy,
  trials = DEFAULT_TRIALS,
  seed = DEFAULT_SEED,
  difficultyBonus = 0,
  /** GS-701: the player's role context; null (the default) is the historical benchmark. */
  role: RoleContext | null = null,
): BacktestResult {
  const t0 = now();
  const cp = sc.checkpoints.find((c) => c.id === cpId);
  if (!cp) throw new Error(`unknown checkpoint ${cpId} in ${sc.id}`);
  const nT = sc.turns - cp.turn + 1;
  const paths: Float64Array[] = Array.from({ length: nT }, () => new Float64Array(trials));
  const finals: number[] = new Array<number>(trials);
  let survived = 0;
  let violations = 0;
  let h = FNV_OFFSET;
  for (let i = 0; i < trials; i++) {
    const rng = mulberry32(trialSeed(seed, i));
    const run = new Run(sc, cp, DeterministicResolver, difficultyBonus, role);
    try {
      run.play(policy, rng);
    } catch (e) {
      if (e instanceof InvariantViolation) violations++;
      else throw e;
    }
    if (run.status === "won") survived++;
    let last = run.meter();
    for (let k = 0; k < nT; k++) {
      const rec = run.turns[k];
      if (rec) last = rec.meter;
      else if (run.status === "killed") last = 0;
      paths[k][i] = last;
      h = fnv1a(h, Math.round(last * 1000));
    }
    finals[i] = run.status === "killed" ? 0 : last;
  }
  const fan = paths.map((col, k) => {
    const s = Array.from(col).sort((a, b) => a - b);
    return { turn: cp.turn + k, p10: pct(s, 0.1), p50: pct(s, 0.5), p90: pct(s, 0.9) };
  });
  return {
    trials, seed, checkpointId: cpId, survivalPct: (100 * survived) / trials, violations, fan, finals,
    elapsedMs: now() - t0, fingerprint: h.toString(16),
  };
}

/** Histogram of final meter values in fixed-width bins (0..100). */
export function histogram(values: readonly number[], bins = 10): number[] {
  const out = new Array<number>(bins).fill(0);
  for (const v of values) out[Math.min(bins - 1, Math.max(0, Math.floor((v / 100) * bins)))]++;
  return out;
}
