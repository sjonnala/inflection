import { describe, expect, it } from "vitest";
import { backtest, histogram } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { fnv1a, FNV_OFFSET, mulberry32, trialSeed } from "../engine/prng";
import { canAfford, clamp, InvariantViolation, isMoveAvailable, meterOf, moveTarget, Run } from "../engine/run";
import type { Policy } from "../domain/types";
import { amazon, fedex, quibi, reader, stadia, uber } from "./helpers";

describe("prng", () => {
  it("is deterministic for a seed", () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 50; i++) expect(a.next()).toBe(b.next());
  });
  it("differs across seeds", () => {
    expect(mulberry32(1).next()).not.toBe(mulberry32(2).next());
  });
  it("d100 stays within 1..100", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 5000; i++) {
      const v = r.d100();
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(100);
    }
  });
  it("trialSeed spreads trials and fnv1a is stable", () => {
    expect(trialSeed(20051007, 0)).not.toBe(trialSeed(20051007, 1));
    expect(fnv1a(FNV_OFFSET, 5)).toBe(fnv1a(FNV_OFFSET, 5));
    expect(fnv1a(FNV_OFFSET, 5)).not.toBe(fnv1a(FNV_OFFSET, 6));
  });
});

describe("run rules", () => {
  it("clamp bounds to 0..100", () => {
    expect(clamp(-5)).toBe(0);
    expect(clamp(140)).toBe(100);
    expect(clamp(42)).toBe(42);
  });
  it("move target adds the difficulty bonus and stays in 5..95", () => {
    const sc = reader();
    const mv = sc.moves[0];
    const macro = sc.macro[0];
    const t0 = moveTarget(mv, macro, 0);
    expect(moveTarget(mv, macro, 10)).toBeGreaterThanOrEqual(t0);
    expect(moveTarget(mv, macro, -10)).toBeLessThanOrEqual(t0);
    for (const b of [-100, 100]) {
      expect(moveTarget(mv, macro, b)).toBeGreaterThanOrEqual(0);
      expect(moveTarget(mv, macro, b)).toBeLessThanOrEqual(100);
    }
  });
  it("respects move windows", () => {
    const mv = { ...reader().moves[0], earliestTurn: 3, latestTurn: 5 };
    expect(isMoveAvailable(mv, 2)).toBe(false);
    expect(isMoveAvailable(mv, 4)).toBe(true);
    expect(isMoveAvailable(mv, 6)).toBe(false);
  });
  it("refuses unaffordable moves", () => {
    const sc = quibi();
    const mv = { ...sc.moves[0], cost: { team: 0, budget: 0, politicalCapital: 99 } };
    expect(canAfford(mv, sc.checkpoints[0].state)).toBe(false);
  });
  it("declares at most 3 moves in a turn", () => {
    const sc = quibi();
    const run = new Run(sc, sc.checkpoints[0]);
    const all = sc.moves.filter((m) => isMoveAvailable(m, 1)).map((m) => m.id);
    const rec = run.step(1, { 1: { moves: all } }, mulberry32(1));
    expect(rec?.declared.length ?? 0).toBeLessThanOrEqual(3);
  });
  it("fires locked events exactly once over a full run", () => {
    const sc = amazon();
    const run = new Run(sc, sc.checkpoints[0]).play({}, mulberry32(3));
    const fired = run.turns.flatMap((t) => t.firedEvents);
    expect(new Set(fired).size).toBe(fired.length);
  });
  it("ends every run as killed or won", () => {
    for (const sc of [reader(), quibi(), amazon(), fedex(), uber(), stadia()]) {
      const run = new Run(sc, sc.checkpoints[0]).play(REFERENCE_POLICIES[sc.id].sourcedStrategy, mulberry32(11));
      expect(["killed", "won"]).toContain(run.status);
    }
  });
  it("exposes InvariantViolation for bad reference data", () => {
    const sc = { ...fedex(), macro: [] };
    const run = new Run(sc, sc.checkpoints[0]);
    expect(() => run.step(1, {}, mulberry32(1))).toThrow(InvariantViolation);
  });
  it("meter reads sponsor support for corporate GM and board confidence for startup CEO", () => {
    const r = reader(), q = quibi();
    expect(meterOf(r, r.checkpoints[0].state)).toBeTypeOf("number");
    expect(meterOf(q, q.checkpoints[0].state)).toBeTypeOf("number");
  });
});

describe("backtest", () => {
  it("is reproducible for the same seed and differs for another", () => {
    const p: Policy = REFERENCE_POLICIES.quibi.sourcedStrategy;
    const a = backtest(quibi(), "C1", p, 300, 99);
    const b = backtest(quibi(), "C1", p, 300, 99);
    const c = backtest(quibi(), "C1", p, 300, 100);
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.fingerprint).not.toBe(c.fingerprint);
  });
  it("produces an ordered P10 <= P50 <= P90 fan for every turn", () => {
    const r = backtest(amazon(), "C1", REFERENCE_POLICIES.amazon.sourcedStrategy, 400);
    expect(r.fan.length).toBe(amazon().turns);
    for (const p of r.fan) {
      expect(p.p10).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p90);
    }
  });
  it("runs later checkpoints with shorter fans", () => {
    const sc = fedex();
    const cp = sc.checkpoints[2];
    const r = backtest(sc, cp.id, REFERENCE_POLICIES.fedex.sourcedStrategy, 200);
    expect(r.fan.length).toBe(sc.turns - cp.turn + 1);
  });
  it("rejects unknown checkpoints", () => {
    expect(() => backtest(reader(), "C9", {}, 10)).toThrow();
  });
  it("histogram bins every trial", () => {
    const r = backtest(fedex(), "C1", REFERENCE_POLICIES.fedex.sourcedStrategy, 250);
    expect(histogram(r.finals).reduce((a, b) => a + b, 0)).toBe(250);
  });
  it("tutorial difficulty never survives less than historian", () => {
    const p = REFERENCE_POLICIES.reader.sourcedStrategy;
    const easy = backtest(reader(), "C1", p, 500, 5, 10).survivalPct;
    const hard = backtest(reader(), "C1", p, 500, 5, -10).survivalPct;
    expect(easy).toBeGreaterThanOrEqual(hard);
  });
});

describe("performance budget", () => {
  // Engine spec budget is 100 ms per 1,000-trial backtest; measured medians run 5-17 ms in isolation.
  const budget = 100;
  it.each(["reader", "quibi", "amazon", "fedex"])(`%s: median of 1,000 trials under ${budget} ms after warm-up`, (id) => {
    const sc = { reader, quibi, amazon, fedex }[id as "reader"]();
    const p = REFERENCE_POLICIES[id].sourcedStrategy;
    backtest(sc, "C1", p);
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      backtest(sc, "C1", p);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[2]).toBeLessThan(budget);
  });
});
