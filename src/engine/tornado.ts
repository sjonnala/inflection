// Sensitivity tornado with common random numbers: remove one move, or neutralise one harmful event,
// at a time and rank by |delta survival|. ~0.5 s for 20 bars, so the UI runs it in a Web Worker.
import type { Policy, Scenario, TurnPlan } from "../domain/types";
import { backtest, DEFAULT_SEED, DEFAULT_TRIALS } from "./backtest";
import type { RoleContext } from "./characterModifiers";

export interface TornadoBar {
  factor: string;
  kind: "move" | "event";
  id: string;
  label: string;
  deltaPct: number;
}
export interface TornadoResult {
  base: number;
  bars: TornadoBar[];
  elapsedMs: number;
}

export interface TornadoRequest {
  scenario: Scenario;
  checkpointId: string;
  policy: Policy;
  trials?: number;
  seed?: number;
  difficultyBonus?: number;
  /** GS-701: plain-data role context (crosses the worker boundary); absent is the historical benchmark. */
  role?: RoleContext | null;
}

export function tornado(req: TornadoRequest): TornadoResult {
  const t0 = Date.now();
  const { scenario: sc, checkpointId: cp, policy } = req;
  const trials = req.trials ?? DEFAULT_TRIALS;
  const seed = req.seed ?? DEFAULT_SEED;
  const bonus = req.difficultyBonus ?? 0;
  const role = req.role ?? null;
  const base = backtest(sc, cp, policy, trials, seed, bonus, role).survivalPct;
  const bars: TornadoBar[] = [];
  const moveIds = [...new Set(Object.values(policy).flatMap((p) => p.moves))];
  for (const id of moveIds) {
    const p2: Policy = {};
    for (const [t, p] of Object.entries(policy) as [string, TurnPlan][]) p2[Number(t)] = { ...p, moves: p.moves.filter((m) => m !== id) };
    const title = sc.moves.find((m) => m.id === id)?.title ?? id;
    bars.push({ factor: `move:${id}`, kind: "move", id, label: `Without ${id}: ${title}`, deltaPct: backtest(sc, cp, p2, trials, seed, bonus, role).survivalPct - base });
  }
  for (const ev of sc.events.filter((e) => Object.values(e.deltas).some((v) => (v ?? 0) < 0))) {
    const sc2: Scenario = { ...sc, events: sc.events.map((e) => (e.id === ev.id ? { ...e, deltas: {} } : e)) };
    bars.push({ factor: `event:${ev.id}`, kind: "event", id: ev.id, label: `Neutralise: ${ev.title}`, deltaPct: backtest(sc2, cp, policy, trials, seed, bonus, role).survivalPct - base });
  }
  bars.sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));
  return { base, bars, elapsedMs: Date.now() - t0 };
}
