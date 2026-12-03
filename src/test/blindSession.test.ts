// GS-801 session flow, headless and through the real store via createInflectionEngine(): the Recognition Gate and
// brackets, the sealed stance and belief trajectory, the REAL vs MODEL Brier split, the outcome-first reveal, the
// spoiler-free share card, the Forensic Bench budget and XP, the Identifying Industries triple-lock, and save round-trips.
import { describe, expect, it } from "vitest";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { getScenario } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { REVEAL_STEPS } from "../domain/blindSession";
import { COLUMN_IDS, LINEUP, LINEUP_CONCEPT_IDS, LINEUP_XP, type ColumnId, type IndustryId } from "../domain/industryLineup";
import { brier, commitHash } from "../engine/blindScoring";
import { parseCommand, runFingerprint } from "../engine/commandLog";
import { REFERENCE_POLICIES } from "../engine/policies";
import { createInflectionEngine, createMemoryStorage, type InflectionEngine } from "../engine/sdk";
import { referencePolicyName } from "../state/playDriver";

const SEED = 20051007;
const policyOf = (id: string) => REFERENCE_POLICIES[id][referencePolicyName(id)];

/** Plays the rest of the run on the case's reference plan, re-forecasting whenever a checkpoint opens one. */
function playOut(eng: InflectionEngine, id: string, reforecastPct?: number): void {
  const policy = policyOf(id);
  let guard = 0;
  while (!eng.getRun()?.finished && guard++ < 40) {
    if (reforecastPct !== undefined) eng.blindChair.reforecast(reforecastPct);
    eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
  }
}

function blindRun(id: BlindCaseId, answer: "no" | "suspect" | "yes" = "no", pct = 40, storage = createMemoryStorage()): InflectionEngine {
  const eng = createInflectionEngine({ storage });
  eng.blindChair.startRun({ caseId: id, seed: SEED });
  eng.blindChair.answerRecognition(answer);
  eng.blindChair.lockStance("pivot", pct);
  return eng;
}

const answers = (): Record<ColumnId, IndustryId> => Object.fromEntries(LINEUP.map((c) => [c.id, c.industryId])) as Record<ColumnId, IndustryId>;
const triple = (cols: ColumnId[], map: Partial<Record<ColumnId, IndustryId>>): Partial<Record<ColumnId, IndustryId>> => Object.fromEntries(cols.map((c) => [c, map[c]]));

describe("GS-801 Blind Chair: gate, stance and masked play", () => {
  it("plays the masked scenario: codename on the dossier, CU filings, and the same fingerprint as the open case", () => {
    const eng = createInflectionEngine();
    expect(eng.blindChair.listDossiers().map((d) => d.caseId).sort()).toEqual([...BLIND_CASE_IDS].sort());
    eng.blindChair.startRun({ caseId: "blockbuster", seed: SEED });
    const masked = eng.getState().run?.scenario;
    expect(masked?.events.map((e) => e.title)).not.toEqual(getScenario("blockbuster").events.map((e) => e.title));
    eng.blindChair.answerRecognition("no");
    eng.blindChair.lockStance("defend_core", 30);
    playOut(eng, "blockbuster");
    const open = createInflectionEngine();
    open.startRun({ scenarioId: "blockbuster", seed: SEED });
    open.lockForecast(30);
    playOut(open, "blockbuster");
    expect(eng.getRun()?.fingerprint).toBe(open.getRun()?.fingerprint);
    expect(open.getState().blind).toBeNull();
    expect(eng.replayCommands()?.matches).toBe(true);
  });

  it("waits for the Recognition Gate, then the stance, before any turn or Council memo", () => {
    const eng = createInflectionEngine();
    eng.blindChair.startRun({ caseId: "fedex", seed: SEED });
    expect(eng.commitTurn({ moves: [] })).toBeNull();
    expect(eng.getState().notice).toMatch(/Recognition Gate/);
    expect(eng.askCouncil()).toBeNull();
    eng.blindChair.lockStance("pivot", 50);
    expect(eng.blindChair.getSession()?.stance).toBeNull();
    eng.blindChair.answerRecognition("no");
    expect(eng.commitTurn({ moves: [] })).toBeNull();
    expect(eng.getState().notice).toMatch(/stance/);
    eng.blindChair.lockStance("pivot", 61.4);
    const st = eng.blindChair.getSession()?.stance;
    expect(st?.pct).toBe(61);
    expect(st?.hash).toBe(commitHash("fedex", "pivot", 61, SEED, "C1"));
    expect(eng.askCouncil()).not.toBeNull();
    eng.blindChair.lockStance("harvest", 10);
    expect(eng.blindChair.getSession()?.stance?.pct).toBe(61);
    expect(eng.commitTurn({ moves: [] })).not.toBeNull();
    eng.blindChair.answerRecognition("yes");
    expect(eng.blindChair.getSession()?.recognition).toBe("no");
  });

  it("re-forecasts only at C2 to C4, once each, and keeps the trajectory", () => {
    const eng = blindRun("apple", "no", 35);
    eng.blindChair.reforecast(90);
    expect(eng.blindChair.getSession()?.trajectory).toEqual([]);
    playOut(eng, "apple", 55);
    const traj = eng.blindChair.getSession()?.trajectory ?? [];
    expect(traj.length).toBeGreaterThanOrEqual(1);
    expect(traj.length).toBeLessThanOrEqual(3);
    expect(new Set(traj.map((t) => t.checkpointId)).size).toBe(traj.length);
    expect(traj.every((t) => ["C2", "C3", "C4"].includes(t.checkpointId) && t.pct === 55)).toBe(true);
    expect(eng.blindChair.getReport()?.beliefDelta).toBe(20);
  });
});

describe("GS-801 Blind Chair: scoring, brackets and the reveal", () => {
  it.each(BLIND_CASE_IDS)("%s scores the sealed stance against the REAL outcome and the MODEL survival separately", (id) => {
    const eng = blindRun(id, "no", 40);
    playOut(eng, id);
    const r = eng.blindChair.getReport();
    expect(r).not.toBeNull();
    if (!r) return;
    const o = BLIND_OVERLAYS[id];
    expect(r.realOutcome).toBe(o.reveal.realOutcome);
    expect(r.realBrier).toBeCloseTo(brier(40, o.reveal.realOutcome), 12);
    expect(r.modelBrier).toBeCloseTo(brier(40, r.modelSurvivalPct / 100), 12);
    expect(r.modelSurvivalPct).toBe(eng.getPostMortem()?.scores.policySurvivalPct);
    expect(r.historyPercentile).toBeGreaterThanOrEqual(0);
    expect(r.historyPercentile).toBeLessThanOrEqual(100);
    expect(eng.blindChair.getStats().blind.runs).toBe(1);
  });

  it("walks the 7 steps outcome first: the real name appears only at step 3 and never on the share card", () => {
    const eng = blindRun("nokia", "no", 70);
    playOut(eng, "nokia");
    const name = BLIND_OVERLAYS.nokia.reveal.realName;
    const seen: string[] = [];
    let v = eng.blindChair.getReveal();
    for (let step = 1; step <= REVEAL_STEPS.length; step++) {
      expect(v?.step).toBe(step);
      expect(v?.key).toBe(REVEAL_STEPS[step - 1]);
      seen.push(v?.key ?? "");
      if (step < 3) expect(v?.realName).toBeNull();
      else expect(v?.realName).toBe(name);
      if (step >= 2) expect(v?.outcomeNote).toBeTruthy();
      expect(v?.translation === null).toBe(step < 4);
      expect(v?.shareText.toLowerCase()).not.toContain(name.toLowerCase());
      for (const tell of BLIND_OVERLAYS.nokia.tellInventory) expect(v?.shareText.toLowerCase()).not.toContain(tell.toLowerCase());
      if (step === 1) expect(eng.store.actions.exportDrills()).toBeNull();
      v = eng.blindChair.advanceReveal();
    }
    expect(seen).toEqual([...REVEAL_STEPS]);
    expect(eng.blindChair.getReveal()?.step).toBe(7);
    expect(eng.getEvents().filter((e) => e.type === "IDENTITY_REVEALED")).toHaveLength(1);
  });

  it("keeps recognized runs out of the Blind Bracket and scores identity bets only in Detective stats", () => {
    const storage = createMemoryStorage();
    const a = blindRun("amazon", "no", 80, storage);
    playOut(a, "amazon");
    a.blindChair.placeIdentityBet("amazon");
    a.blindChair.advanceReveal();
    a.blindChair.advanceReveal();
    a.blindChair.placeIdentityBet("apple");
    expect(a.blindChair.getReport()?.identity).toEqual({ guess: "amazon", correct: true });
    const before = a.blindChair.getStats().blind;
    a.blindChair.startRun({ caseId: "apple", seed: SEED });
    a.blindChair.answerRecognition("yes");
    a.blindChair.lockStance("bet_big", 95);
    playOut(a, "apple");
    a.blindChair.startRun({ caseId: "fedex", seed: SEED });
    a.blindChair.answerRecognition("suspect");
    a.blindChair.lockStance("harvest", 20);
    playOut(a, "fedex");
    const st = a.blindChair.getStats();
    expect(st.blind).toEqual(before);
    expect(st.blind.runs).toBe(1);
    expect(st.historian.runs).toBe(1);
    expect(st.suspect.runs).toBe(1);
    expect(st.detective).toEqual({ bets: 1, correct: 1 });
    const reloaded = createInflectionEngine({ storage });
    expect(reloaded.blindChair.getStats()).toEqual(st);
  });

  it("hides the historical reference plan and real-history survival from the Lab until the company is named", () => {
    const eng = blindRun("blockbuster");
    eng.runBacktest("historical");
    expect(eng.getState().lab.policyName).toBe("your plan");
    playOut(eng, "blockbuster");
    eng.blindChair.advanceReveal();
    eng.blindChair.advanceReveal();
    eng.runBacktest("historical");
    expect(eng.getState().lab.policyName).toBe("historical");
  });

  it("records blind commands in the log as replay-safe telemetry", () => {
    const eng = blindRun("fedex");
    const types = eng.getCommandLog().map((c) => c.type);
    expect(types).toEqual(expect.arrayContaining(["START_BLIND_RUN", "ANSWER_RECOGNITION", "LOCK_STANCE", "LOCK_FORECAST"]));
    for (const c of eng.getCommandLog()) expect(parseCommand(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(parseCommand({ type: "LOCK_STANCE", posture: "nope", pct: 10, hash: "x" })).toBeNull();
    expect(eng.getEvents().some((e) => JSON.stringify(e).includes(BLIND_OVERLAYS.fedex.reveal.realName))).toBe(false);
  });
});

describe("GS-801 Forensic Bench in a run", () => {
  it("spends Analyst Hours, refuses repeats on the same filing and pays concept XP once", () => {
    const eng = blindRun("apple");
    const h0 = eng.forensics.getHours();
    expect(h0).toEqual({ earned: 4, spent: 0, left: 4 });
    expect(eng.forensics.listFilings().every((f) => f.label.startsWith("FY"))).toBe(true);
    const xp0 = eng.getProgression().rank.totalXp;
    const out = eng.forensics.runTool("dupont");
    expect(out?.toolId).toBe("dupont");
    const xp1 = eng.getProgression().rank.totalXp;
    expect(xp1).toBeGreaterThan(xp0);
    expect(eng.forensics.runTool("dupont")).toBeNull();
    expect(eng.forensics.getHours()?.spent).toBe(1);
    const cards = eng.forensics.getToolCards();
    expect(cards.find((c) => c.def.id === "dupont")?.blocked).toMatch(/^Ran on /);
    let guard = 0;
    while (eng.forensics.getHours()!.left > 0 && guard++ < 10) {
      const open = eng.forensics.getToolCards().find((c) => c.blocked === null);
      if (!open) break;
      eng.forensics.runTool(open.def.id);
    }
    const blocked = eng.forensics.getToolCards().filter((c) => c.blocked !== null);
    expect(blocked.length).toBeGreaterThan(0);
    expect(eng.getEvents().filter((e) => e.type === "FORENSIC_TOOL_RUN").length).toBe(eng.blindChair.getSession()?.toolRuns.length);
  });

  it("analyze() runs any statement pair without touching hours or XP", () => {
    const eng = createInflectionEngine();
    const f = BLIND_OVERLAYS.amazon.filings;
    expect(eng.forensics.analyze("beneish_m", f[1].lines, f[0].lines)?.toolId).toBe("beneish_m");
    expect(eng.forensics.analyze("piotroski_f", f[1].lines)).toBeNull();
    expect(eng.forensics.listTools()).toHaveLength(5);
    expect(eng.getProgression().rank.totalXp).toBe(0);
  });

  it("flags each ethics reason once per turn and never scores it", () => {
    const eng = blindRun("blockbuster");
    eng.blindChair.flagEthics("customer_fees");
    eng.blindChair.flagEthics("customer_fees");
    eng.blindChair.flagEthics("governance");
    expect(eng.blindChair.getSession()?.ethicsFlags).toHaveLength(2);
    playOut(eng, "blockbuster");
    expect(eng.blindChair.getReport()?.ethics.count).toBe(2);
    expect(eng.blindChair.getReveal()?.ethics).toMatch(/recorded, not scored/);
  });
});

describe("GS-801 Identifying Industries triple-lock", () => {
  it("checks only exact triples, never says which one missed, and blocks the reuse exploits", () => {
    const eng = createInflectionEngine();
    const ans = answers();
    expect(eng.industries.check(triple(["A", "B"], ans))?.outcome).toBe("invalid");
    const wrong = { A: ans.A, B: ans.C, C: ans.B };
    const miss = eng.industries.check(wrong);
    expect(miss?.outcome).toBe("mismatch");
    expect(miss?.message).toBe("Not all three match.");
    expect(eng.industries.getLineup().columns.every((c) => c.locked === null)).toBe(true);
    expect(eng.industries.check({ A: ans.A, B: ans.A, C: ans.C })?.outcome).toBe("invalid");
    expect(eng.industries.check(triple(["A", "B", "C"], ans))?.outcome).toBe("locked");
    expect(eng.industries.check({ A: ans.A, D: ans.D, E: ans.E })?.outcome).toBe("invalid");
    expect(eng.industries.check({ D: ans.A, E: ans.E, F: ans.F })?.outcome).toBe("invalid");
    expect(eng.industries.getLineup().attempts).toBe(2);
    expect(eng.industries.getLineup().key).toBeNull();
  });

  it("solves 9 of 9 through the SDK, pays +150 XP and mastery once, and survives a save round-trip", () => {
    const storage = createMemoryStorage();
    const eng = createInflectionEngine({ storage });
    const ans = answers();
    const xp0 = eng.getProgression().rank.totalXp;
    for (const g of [["A", "B", "C"], ["D", "E", "F"], ["G", "H", "I"]] as ColumnId[][]) expect(eng.industries.check(triple(g, ans))?.outcome).toBe("locked");
    const v = eng.industries.getLineup();
    expect(v.solved && v.paid).toBe(true);
    expect(v.key?.map((k) => k.column)).toEqual([...COLUMN_IDS]);
    expect(eng.getProgression().rank.totalXp - xp0).toBe(LINEUP_XP);
    const mastery = eng.getState().save.slots[eng.getState().save.activeSlotId].conceptMastery;
    for (const id of LINEUP_CONCEPT_IDS) expect(mastery[id]).toBe("mastered");
    expect(eng.industries.check(triple(["A", "B", "C"], ans))?.outcome).toBe("invalid");
    expect(eng.getProgression().rank.totalXp - xp0).toBe(LINEUP_XP);
    const json = eng.exportSlotJson();
    expect(JSON.parse(json).slot.blindChair.lineup.paid).toBe(true);
    const other = createInflectionEngine();
    expect(other.importSlotJson(json).ok).toBe(true);
    expect(other.industries.getLineup().solved).toBe(true);
    const reloaded = createInflectionEngine({ storage });
    expect(reloaded.industries.getLineup().paid).toBe(true);
    expect(eng.getEvents().filter((e) => e.type === "LINEUP_CHECKED")).toHaveLength(3);
  });

  it("keeps the save free of a blindChair field until it is used", () => {
    const eng = createInflectionEngine();
    expect(JSON.parse(eng.exportSlotJson()).slot.blindChair).toBeUndefined();
    eng.startRun({ scenarioId: "tesla", seed: SEED });
    expect(eng.getState().blind).toBeNull();
    expect(runFingerprint(eng.getState().run!)).toBe(eng.getRun()?.fingerprint);
  });
});
