// GS-303: Uber (Contrarian Gauntlet, startup_ceo) and Google Stadia (Turnaround Case, corporate_gm) unlocked.
// Parity + fingerprints (seed 20051007, C1, 1,000 trials), the Director's Stadia calibration band, pure engine
// fixtures under the unified PR #2 schema, full narrative coverage and 100% KB concept-ID coverage.
import { describe, expect, it } from "vitest";
import kb from "../data/kb-skill-tree.json";
import narrativeJson from "../data/narrative.json";
import { getEntry, getNarrative, getScenario, SCENARIO_REGISTRY } from "../data/registry";
import stadiaJson from "../data/stadia.json";
import uberJson from "../data/uber.json";
import { KB_IDS, requireConcept } from "../domain/kb";
import { parseNarrative } from "../domain/narrative";
import { parseScenario, SCENARIO_SCHEMA, validateJson } from "../domain/schema";
import type { Policy, TurnPlan } from "../domain/types";
import { backtest } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { tornado } from "../engine/tornado";
import { clone } from "./helpers";

const PARITY: [string, string, number, string][] = [
  ["uber", "historical", 0.0, "e9f7ff05"],
  ["uber", "timid", 0.0, "48b1bb88"],
  ["uber", "reckless", 2.5, "60a296cd"],
  ["uber", "sourcedStrategy", 35.8, "eceabc52"],
  ["stadia", "historical", 0.0, "d88cc3e0"],
  ["stadia", "doNothing", 0.0, "1d06ebc"],
  ["stadia", "reckless", 0.0, "61a827db"],
  ["stadia", "sourcedStrategy", 39.9, "a1d1d31e"],
];

const RAW: Record<string, unknown> = { uber: uberJson, stadia: stadiaJson };
const NARRATIVE_KEYS = ["turnNarratives", "assumptions", "comparables", "date", "briefing", "weakSignals", "inbox"];
const finalP90 = (id: string, policy: string): number => {
  const fan = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id][policy]).fan;
  return fan[fan.length - 1].p90;
};
const without = (p: Policy, ids: readonly string[]): Policy => {
  const out: Policy = {};
  for (const [t, plan] of Object.entries(p) as [string, TurnPlan][]) out[Number(t)] = { ...plan, moves: plan.moves.filter((m) => !ids.includes(m)) };
  return out;
};
const keysDeep = (v: unknown, acc: Set<string> = new Set()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, acc));
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) { acc.add(k); keysDeep(x, acc); }
  return acc;
};

describe("GS-303 parity and fingerprints", () => {
  it.each(PARITY)("%s / %s survives %s%% with fingerprint %s and zero violations", (id, policy, pct, fp) => {
    const r = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id][policy]);
    expect(r.survivalPct).toBeCloseTo(pct, 1);
    expect(r.fingerprint.replace(/^0+/, "")).toBe(fp.replace(/^0+/, ""));
    expect(r.violations).toBe(0);
  });
  it("is reproducible with the same seed and differs with another", () => {
    const sc = getScenario("stadia");
    const p = REFERENCE_POLICIES.stadia.sourcedStrategy;
    expect(backtest(sc, "C1", p).fingerprint).toBe(backtest(sc, "C1", p).fingerprint);
    expect(backtest(sc, "C1", p, 1000, 7).fingerprint).not.toBe(backtest(sc, "C1", p).fingerprint);
  });
  it("runs every later checkpoint with zero invariant violations", () => {
    for (const id of ["uber", "stadia"]) {
      const sc = getScenario(id);
      for (const cp of sc.checkpoints) for (const p of Object.values(REFERENCE_POLICIES[id])) expect(backtest(sc, cp.id, p, 200).violations).toBe(0);
    }
  });
});

describe("Stadia calibration (Director call, GS-303)", () => {
  const pct = (policy: string): number => backtest(getScenario("stadia"), "C1", REFERENCE_POLICIES.stadia[policy]).survivalPct;
  it("kills actual history, do-nothing and reckless content spend (< 2%)", () => {
    expect(pct("historical")).toBeLessThan(2);
    expect(pct("doNothing")).toBeLessThan(2);
    expect(pct("reckless")).toBeLessThan(2);
  });
  it("lands the disciplined platform/B2B turnaround in the 35% to 45% band", () => {
    const s = pct("sourcedStrategy");
    expect(s).toBeGreaterThanOrEqual(35);
    expect(s).toBeLessThanOrEqual(45);
  });
  it("stays in the band on a second seed, so the calibration is not seed luck", () => {
    const s = backtest(getScenario("stadia"), "C1", REFERENCE_POLICIES.stadia.sourcedStrategy, 1000, 7).survivalPct;
    expect(s).toBeGreaterThanOrEqual(35);
    expect(s).toBeLessThanOrEqual(45);
  });
  it("keeps a final P90 breakout of at least 80", () => {
    expect(finalP90("stadia", "sourcedStrategy")).toBeGreaterThanOrEqual(80);
  });
  it("makes the platform moves (S1, S6, S7, S8) worth at least 15 points", () => {
    const sc = getScenario("stadia");
    const p = REFERENCE_POLICIES.stadia.sourcedStrategy;
    expect(backtest(sc, "C1", p).survivalPct - backtest(sc, "C1", without(p, ["S1", "S6", "S7", "S8"])).survivalPct).toBeGreaterThanOrEqual(15);
  });
  it("ranks the B2B white-label bet S6 as the top survival driver", () => {
    const t = tornado({ scenario: getScenario("stadia"), checkpointId: "C1", policy: REFERENCE_POLICIES.stadia.sourcedStrategy });
    expect(t.bars[0].id).toBe("S6");
    expect(t.bars[0].deltaPct).toBeCloseTo(-15.8, 1);
  });
  it("orders difficulty: Tutorial beats Standard beats Historian", () => {
    const sc = getScenario("stadia");
    const p = REFERENCE_POLICIES.stadia.sourcedStrategy;
    const [tut, std, his] = [10, 0, -10].map((b) => backtest(sc, "C1", p, 1000, 20051007, b).survivalPct);
    expect(tut).toBeGreaterThan(std);
    expect(std).toBeGreaterThan(his);
  });
});

describe("Uber convexity (Contrarian Gauntlet)", () => {
  it("disciplined radical beats timid retreat and reckless burn by at least 15 points", () => {
    const sc = getScenario("uber");
    const p = REFERENCE_POLICIES.uber;
    const dr = backtest(sc, "C1", p.sourcedStrategy).survivalPct;
    expect(dr - backtest(sc, "C1", p.timid).survivalPct).toBeGreaterThanOrEqual(15);
    expect(dr - backtest(sc, "C1", p.reckless).survivalPct).toBeGreaterThanOrEqual(15);
  });
  it("has a final P90 breakout of at least 80 and removing the 4 radical bets costs at least 15 points", () => {
    expect(finalP90("uber", "sourcedStrategy")).toBeGreaterThanOrEqual(80);
    const sc = getScenario("uber");
    const radical = sc.moves.filter((m) => m.riskTier === "radical").map((m) => m.id);
    expect(radical).toEqual(["U1", "U2", "U3", "U4"]);
    const p = REFERENCE_POLICIES.uber.sourcedStrategy;
    expect(backtest(sc, "C1", p).survivalPct - backtest(sc, "C1", without(p, radical)).survivalPct).toBeGreaterThanOrEqual(15);
  });
  it("ranks the U5 financing round as the top driver at -35.8", () => {
    const t = tornado({ scenario: getScenario("uber"), checkpointId: "C1", policy: REFERENCE_POLICIES.uber.sourcedStrategy });
    expect(t.bars[0].id).toBe("U5");
    expect(t.bars[0].deltaPct).toBeCloseTo(-35.8, 1);
  });
});

describe.each(["uber", "stadia"])("%s fixture under the unified PR #2 schema", (id) => {
  it("validates against scenario.schema.json with zero errors", () => {
    expect(validateJson(SCENARIO_SCHEMA, RAW[id])).toEqual([]);
    expect(() => parseScenario(RAW[id], KB_IDS)).not.toThrow();
  });
  it("is a pure engine fixture with no narrative fields", () => {
    const keys = keysDeep(RAW[id]);
    expect(NARRATIVE_KEYS.filter((k) => keys.has(k))).toEqual([]);
  });
  it("declares the right archetype and mode and agrees with the registry", () => {
    const e = getEntry(id);
    expect(e.meta.playable).toBe(true);
    expect(e.scenario?.archetype).toBe(id === "uber" ? "contrarian_gauntlet" : "graveyard_reversal");
    expect(e.scenario?.mode).toBe(id === "uber" ? "startup_ceo" : "corporate_gm");
    expect(e.scenario?.killMeter.kind).toBe(e.scenario?.mode);
  });
  it("cites only concept IDs that exist in the pinned 106-concept KB (100% coverage)", () => {
    const sc = getScenario(id);
    const cited = sc.moves.flatMap((m) => m.conceptIds);
    expect(cited.length).toBeGreaterThan(0);
    expect(cited.filter((c) => !KB_IDS.has(c))).toEqual([]);
    expect(kb.concepts.length).toBe(106);
    const lesson = getEntry(id).meta.lessonConceptId;
    expect(lesson).not.toBeNull();
    expect(() => requireConcept(lesson as string)).not.toThrow();
    expect(cited).toContain(lesson);
  });
  it("sources every locked event with no U or V2 tags, and tags every influenceable event as design calibration", () => {
    const sc = getScenario(id);
    const locked = sc.events.filter((e) => e.tier === "locked");
    expect(locked.every((e) => e.source.length > 0 && (e.sourceTag === "V" || e.sourceTag === "D"))).toBe(true);
    expect(locked.filter((e) => e.sourceTag === "V").length).toBeGreaterThanOrEqual(locked.length - 1);
    expect(sc.events.filter((e) => e.tier === "influenceable").every((e) => e.sourceTag === "D")).toBe(true);
  });
  it("rejects a narrative field smuggled back into the fixture", () => {
    const bad = clone(RAW[id]) as Record<string, unknown>;
    bad.turnNarratives = [];
    expect(() => parseScenario(bad, KB_IDS)).toThrow(/unexpected turnNarratives/);
  });
});

describe.each(["uber", "stadia"])("%s narrative in narrative.json", (id) => {
  it("gives every turn a briefing, a weak signal and an inbox crisis", () => {
    const sc = getScenario(id);
    const n = getNarrative(id);
    for (let t = 1; t <= sc.turns; t++) {
      const turn = n.turns.find((x) => x.turn === t);
      expect(turn?.briefing.length ?? 0).toBeGreaterThan(20);
      expect(turn?.weakSignals.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(turn?.inbox.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(turn?.sources?.length ?? 0).toBeGreaterThanOrEqual(1);
    }
  });
  it("gives every move 1-2 assumptions and a sourced comparable", () => {
    const sc = getScenario(id);
    const n = getNarrative(id);
    for (const m of sc.moves) {
      const mn = n.moves[m.id];
      expect(mn.assumptions.length).toBeGreaterThanOrEqual(1);
      expect(mn.assumptions.length).toBeLessThanOrEqual(2);
      expect(mn.comparable.case.length).toBeGreaterThan(0);
      expect(mn.comparable.source?.length ?? 0).toBeGreaterThan(0);
    }
  });
  it("has no notes for moves the fixture does not define", () => {
    const stories: Record<string, { moves: Record<string, unknown> }> = narrativeJson.scenarios;
    const ids = new Set(getScenario(id).moves.map((m) => m.id));
    expect(Object.keys(stories[id].moves).filter((k) => !ids.has(k))).toEqual([]);
  });
  it("rejects a comparable with a non-text source", () => {
    const stories: Record<string, unknown> = narrativeJson.scenarios;
    const bad = clone(stories[id]) as { moves: Record<string, { comparable: Record<string, unknown> }> };
    const first = Object.keys(bad.moves)[0];
    bad.moves[first].comparable.source = 42;
    expect(() => parseNarrative(bad, getScenario(id))).toThrow(/comparable source/);
  });
});

describe("Lobby tracks keep the first six scenarios playable", () => {
  it("puts Reader, Quibi, Stadia in Turnaround Cases and Amazon, FedEx, Uber in Contrarian Gauntlets", () => {
    const byTrack = (a: string) => SCENARIO_REGISTRY.filter((e) => e.meta.archetype === a && e.meta.playable).map((e) => e.meta.id);
    expect(byTrack("graveyard_reversal").slice(0, 3)).toEqual(["reader", "quibi", "stadia"]);
    expect(byTrack("contrarian_gauntlet").slice(0, 3)).toEqual(["amazon", "fedex", "uber"]);
  });
});
