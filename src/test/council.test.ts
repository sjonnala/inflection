import { describe, expect, it } from "vitest";
import { getScenario } from "../data/registry";
import { ADVISORS, advise, knowableEventIds, MAX_CONSULTS_PER_TURN } from "../engine/advisors";
import { DRILL_FIELDS, DRILL_SOURCE, exportDrills, validateDrill } from "../engine/drillExport";
import { REFERENCE_POLICIES } from "../engine/policies";
import { buildPostMortem, deriveLessons, LENSES } from "../engine/postMortem";
import { mulberry32 } from "../engine/prng";
import { Run } from "../engine/run";
import type { LessonCard } from "../domain/types";

const IDS = ["reader", "quibi", "amazon", "fedex"];

describe("advisor council", () => {
  it("has four advisors and two consults per turn", () => {
    expect(ADVISORS.map((a) => a.name)).toEqual(["CFO", "Strategist", "Head of Product", "People & Board"]);
    expect(MAX_CONSULTS_PER_TURN).toBe(2);
  });
  it.each(IDS)("%s: every advisor answers in 3 to 5 sentences with a period seal", (id) => {
    const sc = getScenario(id);
    for (const a of ADVISORS) {
      const ans = advise(a.id, { scenario: sc, turn: 1, state: sc.checkpoints[0].state, selectedMoveIds: [] });
      expect(ans.sentences.length).toBeGreaterThanOrEqual(3);
      expect(ans.sentences.length).toBeLessThanOrEqual(5);
      expect(ans.seal).toBe(`No Look-Ahead — ${sc.macro[0].period} Knowledge Only`);
      expect(ans.conceptIds.length).toBeGreaterThan(0);
    }
  });
  it.each(IDS)("%s: advice never names an event from a later period", (id) => {
    const sc = getScenario(id);
    const known = knowableEventIds(sc, 1);
    const future = sc.events.filter((e) => !known.has(e.id));
    for (const a of ADVISORS) {
      const text = advise(a.id, { scenario: sc, turn: 1, state: sc.checkpoints[0].state, selectedMoveIds: [] }).sentences.join(" ");
      for (const e of future) expect(text.includes(e.title)).toBe(false);
    }
  });
  it("flags a radical bet in the selection", () => {
    const sc = getScenario("amazon");
    const radical = sc.moves.find((m) => m.riskTier === "radical" && m.earliestTurn <= 1);
    if (!radical) return;
    const ans = advise("cfo", { scenario: sc, turn: 1, state: sc.checkpoints[0].state, selectedMoveIds: [radical.id] });
    expect(ans.sentences.join(" ")).toMatch(/radical bet|Push back/);
  });
});

function lessonsFor(id: string): LessonCard[] {
  const sc = getScenario(id);
  const run = new Run(sc, sc.checkpoints[0]).play(REFERENCE_POLICIES[id].sourcedStrategy, mulberry32(20051007));
  return deriveLessons(sc, run.turns);
}

describe("Case Gym exporter", () => {
  it("lists exactly the 11 gym fields", () => {
    expect(DRILL_FIELDS).toEqual(["id", "pillarId", "courseCode", "title", "difficulty", "scenario", "question", "cfoFounderAnswer", "antiPatternTrap", "relatedConceptId", "sourceConceptSlug"]);
  });
  it.each(IDS)("%s: exports valid gym-gs- drills", (id) => {
    const cards = lessonsFor(id);
    expect(cards.length).toBeGreaterThan(0);
    const file = exportDrills(getScenario(id), id, cards, "standard");
    expect(file.source).toBe(DRILL_SOURCE);
    expect(file.drillCount).toBe(cards.length);
    for (const d of file.drills) {
      expect(Object.keys(d)).toEqual([...DRILL_FIELDS]);
      expect(validateDrill(d)).toEqual([]);
      expect(d.id).toMatch(new RegExp(`^gym-gs-${id}-\\d{2}$`));
      expect(d.question.endsWith("?")).toBe(true);
    }
  });
  it("numbers drills from a running counter", () => {
    const file = exportDrills(getScenario("fedex"), "FedEx", lessonsFor("fedex"), "historian", 7);
    expect(file.drills[0].id).toBe("gym-gs-fedex-07");
    expect(file.drills[0].difficulty).toBe("advanced");
  });
  it("catches a broken drill", () => {
    const d = exportDrills(getScenario("quibi"), "Quibi", lessonsFor("quibi"), "tutorial").drills[0];
    expect(validateDrill({ ...d, question: "No question here." }).length).toBeGreaterThan(0);
    expect(validateDrill({ ...d, title: "Too short" }).length).toBeGreaterThan(0);
  });
});

describe("post-mortem", () => {
  it("stamps a killed run PRODUCT TERMINATED with 8 lenses and a rewind option", () => {
    const sc = getScenario("reader");
    const run = new Run(sc, sc.checkpoints[0]).play({}, mulberry32(20051007));
    expect(run.status).toBe("killed");
    const pm = buildPostMortem({ scenario: sc, checkpoint: sc.checkpoints[0], status: run.status, turns: run.turns, policy: {}, difficultyBonus: 0, seed: 20051007 });
    expect(pm.stamp).toBe("PRODUCT TERMINATED");
    expect(pm.lenses.map((l) => l.lens)).toEqual([...LENSES]);
    expect(pm.rewindOptions.length).toBeGreaterThan(0);
    expect(pm.scores.decisionQuality).toBeGreaterThanOrEqual(0);
    expect(pm.scores.decisionQuality).toBeLessThanOrEqual(100);
  });
  it("scores a sourced strategy above doing nothing on decision quality", () => {
    const sc = getScenario("amazon");
    const policy = REFERENCE_POLICIES.amazon.sourcedStrategy;
    const good = new Run(sc, sc.checkpoints[0]).play(policy, mulberry32(1));
    const idle = new Run(sc, sc.checkpoints[0]).play({}, mulberry32(1));
    const pmGood = buildPostMortem({ scenario: sc, checkpoint: sc.checkpoints[0], status: good.status, turns: good.turns, policy, difficultyBonus: 0, seed: 1 });
    const pmIdle = buildPostMortem({ scenario: sc, checkpoint: sc.checkpoints[0], status: idle.status, turns: idle.turns, policy: {}, difficultyBonus: 0, seed: 1 });
    expect(pmGood.scores.decisionQuality).toBeGreaterThan(pmIdle.scores.decisionQuality);
  });
});
