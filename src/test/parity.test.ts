// Parity with the Director-approved GS-102 and GS-202 proofs (seed 20051007, checkpoint C1, 1,000 trials).
import { describe, expect, it } from "vitest";
import { getScenario } from "../data/registry";
import { backtest, DEFAULT_SEED, DEFAULT_TRIALS } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { tornado } from "../engine/tornado";

const CASES: [string, string, number, string][] = [
  ["reader", "historical", 0.0, "6174d64e"],
  ["reader", "sourcedStrategy", 38.4, "d66a1ac1"],
  ["quibi", "historical", 3.8, "c77b6d3"],
  ["quibi", "sourcedStrategy", 21.3, "369017f"],
  ["amazon", "historical", 0.0, "486fec62"],
  ["amazon", "timid", 0.0, "cd6ea64d"],
  ["amazon", "reckless", 0.0, "ea251739"],
  ["amazon", "sourcedStrategy", 31.9, "af81a882"],
  ["fedex", "historical", 0.0, "d31f4027"],
  ["fedex", "timid", 0.1, "6aefccad"],
  ["fedex", "reckless", 0.0, "56de0f97"],
  ["fedex", "sourcedStrategy", 25.4, "18ecc204"],
];

describe("backtest parity with approved dossiers", () => {
  it("uses the approved defaults", () => {
    expect(DEFAULT_SEED).toBe(20051007);
    expect(DEFAULT_TRIALS).toBe(1000);
  });
  it.each(CASES)("%s / %s survives %s%% with fingerprint %s and zero violations", (id, policy, pct, fp) => {
    const r = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id][policy]);
    expect(r.survivalPct).toBeCloseTo(pct, 1);
    expect(r.fingerprint.replace(/^0+/, "")).toBe(fp.replace(/^0+/, ""));
    expect(r.violations).toBe(0);
  });
  it("disciplined radical beats timid and reckless by at least 15 points in both gauntlets", () => {
    for (const id of ["amazon", "fedex"]) {
      const p = REFERENCE_POLICIES[id];
      const sc = getScenario(id);
      const dr = backtest(sc, "C1", p.sourcedStrategy).survivalPct;
      expect(dr - backtest(sc, "C1", p.timid).survivalPct).toBeGreaterThanOrEqual(15);
      expect(dr - backtest(sc, "C1", p.reckless).survivalPct).toBeGreaterThanOrEqual(15);
    }
  });
});

describe("sensitivity tornado", () => {
  it("ranks Amazon A1 as the top driver at -30.4", () => {
    const t = tornado({ scenario: getScenario("amazon"), checkpointId: "C1", policy: REFERENCE_POLICIES.amazon.sourcedStrategy });
    expect(t.bars[0].id).toBe("A1");
    expect(t.bars[0].deltaPct).toBeCloseTo(-30.4, 1);
  });
  it("ranks FedEx F3 as the top driver at -21.6", () => {
    const t = tornado({ scenario: getScenario("fedex"), checkpointId: "C1", policy: REFERENCE_POLICIES.fedex.sourcedStrategy });
    expect(t.bars[0].id).toBe("F3");
    expect(t.bars[0].deltaPct).toBeCloseTo(-21.6, 1);
  });
});
