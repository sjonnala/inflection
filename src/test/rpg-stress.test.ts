// GS-704 RPG stress test, strictly through the headless SDK in Node: 5 Roles x 15 scenarios (75 full RPG runs) plus
// 15 Pure Benchmark runs. Proves 0 crashes, 0 NaN or Infinity, 0 invariant violations, trust bounded to integers in
// 0..100, every Council concept ID valid, replay identical, balanced do-nothing traps and bit-for-bit Pure Benchmark
// parity with the 15 locked sourced-strategy fingerprints.
import { describe, expect, it } from "vitest";
import { SCENARIO_REGISTRY } from "../data/registry";
import { ROLE_IDS, type RoleId } from "../domain/character";
import { KB_IDS } from "../domain/kb";
import { NEUTRAL_TRUST, STAKEHOLDER_IDS, stanceOf } from "../domain/stakeholders";
import type { Metrics } from "../domain/types";
import { COUNCIL_ANCHORS, validateBrief, buildCouncilContext } from "../engine/councilIntelligence";
import { REFERENCE_POLICIES } from "../engine/policies";
import { createInflectionEngine, type InflectionEngine } from "../engine/sdk";

/** Locked sourced-strategy fingerprints (seed 20051007, C1, 1,000 trials), as in parity, gs303 and wave4 tests. */
const LOCKED: Record<string, [number, string]> = {
  reader: [38.4, "d66a1ac1"], quibi: [21.3, "369017f"], amazon: [31.9, "af81a882"], fedex: [25.4, "18ecc204"],
  uber: [35.8, "eceabc52"], stadia: [39.9, "a1d1d31e"], netflix: [37.8, "78719a7f"], apple: [36.5, "dd874639"],
  nokia: [35.1, "ff333520"], glass: [36.3, "fa9a1f8d"], blockbuster: [35.4, "8e1d2708"], tesla: [40.1, "a7efe79f"],
  airbnb: [42.0, "573f4dbc"], chegg: [34.8, "59c0a986"], duolingo: [42.9, "16bf90e3"],
};
const PLAYABLE = SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => e.meta.id);
const WAVE_M8 = [
  COUNCIL_ANCHORS.corporateVenturing, COUNCIL_ANCHORS.managingUp, COUNCIL_ANCHORS.killCriteria, COUNCIL_ANCHORS.coldStart,
  COUNCIL_ANCHORS.decisionQuality,
];

interface StressResult {
  scenarioId: string;
  label: string;
  turns: number;
  status: string;
  problems: string[];
  cited: Set<string>;
  shifts: number;
  councilMovesDeclared: number;
}

const finite = (m: Metrics): boolean => Object.values(m).every((v) => Number.isFinite(v));

/**
 * One complete run through the SDK. RPG runs follow the Council: each turn they declare the Board's call and the
 * Finance seat's call. Pure Benchmark runs play the sourced strategy. Every turn checks the Council and the trust map.
 */
function stressRun(scenarioId: string, role: RoleId | null, mode: "rpg" | "pure_benchmark"): StressResult {
  const eng: InflectionEngine = createInflectionEngine();
  const label = mode === "pure_benchmark" ? "pure" : role ?? "none";
  const problems: string[] = [];
  const cited = new Set<string>();
  let shifts = 0;
  let councilMovesDeclared = 0;
  eng.subscribe((e) => { if (e.type === "STAKEHOLDER_SHIFT") shifts++; }, "STAKEHOLDER_SHIFT");
  try {
    eng.selectRole(role);
    eng.setSimulationMode(mode);
    eng.startRun({ scenarioId });
    const start = eng.getStakeholders();
    if (mode === "pure_benchmark" && start.some((s) => s.trust !== NEUTRAL_TRUST)) problems.push("pure benchmark did not start at neutral 60");
    const policy = REFERENCE_POLICIES[scenarioId].sourcedStrategy;
    let guard = 0;
    while (eng.getRun() && !eng.getRun()?.finished && guard++ < 40) {
      const run = eng.store.getState().run;
      if (!run) break;
      const brief = eng.askCouncil();
      if (!brief) { problems.push("no council brief"); break; }
      const v = validateBrief(brief, buildCouncilContext(run, eng.store.getState().selected));
      if (!v.valid) problems.push(`T${run.nextTurn} council: ${v.problems.join("; ")}`);
      for (const m of brief.memos) {
        m.conceptIds.forEach((id) => cited.add(id));
        if (m.sentences.length < 3 || m.sentences.length > 5) problems.push(`T${run.nextTurn} ${m.seat} has ${m.sentences.length} sentences`);
      }
      let plan = policy[run.nextTurn];
      if (mode === "rpg") {
        const picks = [...new Set([brief.memos[0].recommendedMoveId, brief.memos[1].recommendedMoveId].filter((x): x is string => x !== null))];
        plan = { moves: picks };
      }
      const rec = eng.commitTurn(plan);
      if (!rec) { problems.push("commitTurn returned null on a running run"); break; }
      if (mode === "rpg") councilMovesDeclared += rec.declared.length;
      if (!finite(rec.stateAfter) || !Number.isFinite(rec.meter)) problems.push(`T${rec.turn} non-finite state`);
      for (const s of eng.getStakeholders()) {
        if (!Number.isInteger(s.trust) || s.trust < 0 || s.trust > 100) problems.push(`T${rec.turn} ${s.id} trust ${s.trust}`);
        if (s.stance !== stanceOf(s.trust)) problems.push(`T${rec.turn} ${s.id} stance ${s.stance} at ${s.trust}`);
      }
    }
    const end = eng.getRun();
    if (!end?.finished) problems.push(`not finished (${end?.status})`);
    const replay = eng.replayCommands();
    if (!replay?.matches) problems.push(`replay ${replay?.fingerprint} != live ${replay?.liveFingerprint}`);
    const history = eng.getStakeholderHistory();
    if (history.length !== (end?.turns.length ?? 0) + 1) problems.push("trust history length");
    return { scenarioId, label, turns: end?.turns.length ?? 0, status: end?.status ?? "none", problems, cited, shifts, councilMovesDeclared };
  } catch (e) {
    problems.push(`threw: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
    return { scenarioId, label, turns: 0, status: "threw", problems, cited, shifts, councilMovesDeclared };
  }
}

describe("GS-704 RPG stress through createInflectionEngine", () => {
  it("covers 15 scenarios and 5 roles", () => {
    expect(PLAYABLE).toHaveLength(15);
    expect(ROLE_IDS).toHaveLength(5);
    expect(Object.keys(LOCKED).sort()).toEqual([...PLAYABLE].sort());
  });

  it("plays 75 RPG runs and 15 Pure Benchmark runs with 0 crashes, 0 NaN, 0 violations and valid Council IDs", () => {
    const results: StressResult[] = [];
    for (const id of PLAYABLE) {
      for (const role of ROLE_IDS) results.push(stressRun(id, role, "rpg"));
      results.push(stressRun(id, null, "pure_benchmark"));
    }
    expect(results).toHaveLength(90);
    expect(results.filter((r) => r.label !== "pure")).toHaveLength(75);
    const failures = results.filter((r) => r.problems.length > 0).map((r) => `${r.scenarioId}/${r.label}: ${r.problems.join("; ")}`);
    expect(failures).toEqual([]);
    for (const r of results) {
      expect(r.turns).toBeGreaterThan(0);
      expect(r.shifts).toBeGreaterThan(0);
    }
    const cited = new Set(results.flatMap((r) => [...r.cited]));
    expect([...cited].filter((id) => !KB_IDS.has(id))).toEqual([]);
    for (const id of WAVE_M8) expect(cited.has(id)).toBe(true);
    // The Council's calls are real, affordable, in-hand moves: following it declares moves in every scenario.
    for (const id of PLAYABLE) expect(results.filter((r) => r.scenarioId === id && r.label !== "pure").every((r) => r.councilMovesDeclared > 0)).toBe(true);
  }, 60000);

  it("starts each role with its own tilt in RPG Mode and at neutral 60 in Pure Benchmark", () => {
    const starts = ROLE_IDS.map((role) => {
      const eng = createInflectionEngine();
      eng.selectRole(role);
      eng.startRun({ scenarioId: "netflix" });
      return eng.getStakeholders().map((s) => s.trust).join("/");
    });
    expect(new Set(starts).size).toBe(ROLE_IDS.length);
    const pure = createInflectionEngine();
    pure.selectRole("corporate_gm");
    pure.setSimulationMode("pure_benchmark");
    pure.startRun({ scenarioId: "netflix" });
    expect(pure.getStakeholders().map((s) => s.trust)).toEqual(STAKEHOLDER_IDS.map(() => NEUTRAL_TRUST));
  });

  it.each(PLAYABLE)("Pure Benchmark %s reproduces its locked sourced-strategy fingerprint through the SDK, bit for bit", (id) => {
    const eng = createInflectionEngine();
    eng.selectRole("contrarian_operator");
    eng.setSimulationMode("pure_benchmark");
    eng.startRun({ scenarioId: id, checkpointId: "C1" });
    const r = eng.runBacktest("sourcedStrategy");
    const [pct, fp] = LOCKED[id];
    expect(r?.survivalPct).toBeCloseTo(pct, 1);
    expect(r?.fingerprint.replace(/^0+/, "")).toBe(fp.replace(/^0+/, ""));
    expect(r?.violations).toBe(0);
  });

  it("keeps do-nothing traps closed: no role turns a sub-5% do-nothing checkpoint into a win", () => {
    const lifts: string[] = [];
    for (const id of PLAYABLE) {
      const sc = SCENARIO_REGISTRY.find((e) => e.meta.id === id)?.scenario;
      for (const cp of sc?.checkpoints ?? []) {
        const doNothing = (role: RoleId | null): number => {
          const eng = createInflectionEngine();
          eng.selectRole(role);
          eng.startRun({ scenarioId: id, checkpointId: cp.id });
          return eng.runBacktest("your plan")?.survivalPct ?? Number.NaN;
        };
        const base = doNothing(null);
        if (base >= 5) continue;
        for (const role of ROLE_IDS) {
          const pct = doNothing(role);
          expect(Number.isFinite(pct)).toBe(true);
          // A role may soften a trap through its kill-review pitch term, never open it: under 15% and at most +8 points.
          if (pct >= 15 || pct - base > 8) lifts.push(`${id}/${cp.id}/${role}: ${base} -> ${pct}`);
        }
      }
    }
    expect(lifts).toEqual([]);
  }, 60000);
});
