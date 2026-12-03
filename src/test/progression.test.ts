// GS-702 RPG Engine Pillar 2: XP economy, ranks, perks, 106-concept mastery and profile slots.
// Every run here is played through the real store (Run.step on every turn) or built with the real Run constructor.
import { describe, expect, it } from "vitest";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { makeForecastEntry, type ForecastEntry } from "../domain/calibration";
import { CONCEPTS, KB_IDS } from "../domain/kb";
import { summarizeMastery, upgradeMastery, masteryOf, type MasteryMap } from "../domain/mastery";
import {
  emptyProgression, MAX_TOTAL_XP, nextRank, PERK_CATALOG, progressionOf, rankForXp, RANKS, validPerkSelection, XP,
} from "../domain/progression";
import type { TurnRecord } from "../domain/types";
import type { RoleContext } from "../engine/characterModifiers";
import { replayRunCommands, roleContextOf, runFingerprint } from "../engine/commandLog";
import { DEFAULT_SEED } from "../engine/backtest";
import { mulberry32 } from "../engine/prng";
import { perkMoveBreakdown, perkPitchBreakdown, perkStartingCashM } from "../engine/perkModifiers";
import {
  awardConceptReview, awardRunXp, calibrationXp, emitAward, runXpBreakdown, singleBrier, turnXp,
} from "../engine/progressionEngine";
import { REFERENCE_POLICIES } from "../engine/policies";
import { Run } from "../engine/run";
import { createEventBus } from "../engine/eventBus";
import { activeSlot, exportActiveSlotJson, importSlotJson, MAX_IMPORT_CHARS, STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { bugSnapshot, devJump, playTurn, referencePolicyName } from "../state/playDriver";
import { masteryTree, perksView, rankView, slotsView } from "../state/progressionSelectors";
import { oddsBand, pitchModifier } from "../state/selectors";
import { createGameStore, type GameStore } from "../state/store";

function memStore(seed?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
const PLAYABLE = SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => e.meta.id);
const slot = (store: GameStore) => activeSlot(store.getState().save);
const xp = (store: GameStore): number => slot(store).progression.totalXp;
const ENV = { appVersion: "test", viewport: { width: 1280, height: 800 }, url: "http://localhost/?dev=1" };

/** Reviews the first n concepts through the store's own action (the Concept Reference Popover path). */
function reviewConcepts(store: GameStore, n: number): void {
  for (const c of CONCEPTS.slice(0, n)) store.actions.reviewConcept(c.id);
}

function forecast(predicted: number, actual: number, survived: boolean): ForecastEntry {
  const f = makeForecastEntry({ scenarioId: "nokia", checkpointId: "C1", turn: 1, predictedSurvivalPct: predicted, actualSurvivalRatePct: actual, survived, recordedAt: "" });
  if (!f) throw new Error("bad forecast");
  return f;
}

describe("rank ladder (board v3.1)", () => {
  it("has six ranks at the agreed XP floors and perk slots", () => {
    expect(RANKS.map((r) => [r.rankId, r.minXp, r.perkSlots, r.level])).toEqual([
      ["associate", 0, 0, 1], ["director", 400, 1, 2], ["vp", 1000, 1, 3], ["gm", 2000, 2, 4], ["chief_executive", 3500, 2, 5], ["board_legend", 5500, 2, 6],
    ]);
  });
  it("finds the rank at each boundary and the next rank up", () => {
    expect(rankForXp(0).rankId).toBe("associate");
    expect(rankForXp(399).rankId).toBe("associate");
    expect(rankForXp(400).rankId).toBe("director");
    expect(rankForXp(5499).rankId).toBe("chief_executive");
    expect(rankForXp(5500).rankId).toBe("board_legend");
    expect(nextRank(450)?.rankId).toBe("vp");
    expect(nextRank(99999)).toBeNull();
  });
});

describe("perk selection", () => {
  it("lists five perks with their unlock ranks", () => {
    expect(PERK_CATALOG.map((p) => [p.perkId, p.unlockRank])).toEqual([
      ["stage_gate_discipline", "director"], ["board_whisperer", "director"], ["bridge_architect", "vp"], ["calibrated_forecaster", "gm"], ["ecosystem_builder", "chief_executive"],
    ]);
  });
  it("keeps only unique, unlocked perks within the rank's slots (max 2)", () => {
    expect(validPerkSelection(["board_whisperer"], 399)).toEqual([]);
    expect(validPerkSelection(["board_whisperer", "stage_gate_discipline"], 400)).toEqual(["board_whisperer"]);
    expect(validPerkSelection(["bridge_architect"], 999)).toEqual([]);
    expect(validPerkSelection(["calibrated_forecaster", "calibrated_forecaster", "board_whisperer", "stage_gate_discipline"], 2000)).toEqual(["calibrated_forecaster", "board_whisperer"]);
    expect(validPerkSelection(["ecosystem_builder", "x", 7], 9999)).toEqual(["ecosystem_builder"]);
  });
  it("parses progression defensively", () => {
    expect(progressionOf(null)).toEqual(emptyProgression());
    expect(progressionOf({ totalXp: -5 }).totalXp).toBe(0);
    expect(progressionOf({ totalXp: Number.POSITIVE_INFINITY }).totalXp).toBe(0);
    expect(progressionOf({ totalXp: 5e9 }).totalXp).toBe(MAX_TOTAL_XP);
    expect(progressionOf({ totalXp: 12.9, completedScenarios: ["a", "a", 3, ""] })).toMatchObject({ totalXp: 12, completedScenarios: ["a"] });
  });
});

describe("XP economy", () => {
  it("pays turn XP by the rule on every real turn of all 13 reference runs (40 radical hit, 15 all missed, else 25)", () => {
    const seen = new Set<number>();
    for (const id of PLAYABLE) {
      const store = createGameStore(memStore());
      devJump(store, id, "postmortem");
      const run = store.getState().run;
      if (!run) throw new Error("no run");
      for (const t of run.turns) {
        const radicalHit = t.resolutions.some((r) => r.success && run.scenario.moves.find((m) => m.id === r.moveId)?.riskTier === "radical");
        const allMissed = t.resolutions.length > 0 && t.resolutions.every((r) => !r.success);
        const expected = radicalHit ? 40 : allMissed ? 15 : 25;
        expect(turnXp(run.scenario, t)).toBe(expected);
        seen.add(expected);
      }
    }
    expect([...seen].sort()).toEqual([15, 25, 40]);
  });

  it("scores calibration without stacking: Well-Calibrated +120, else Brier <= 0.15 +50, else 0", () => {
    expect(calibrationXp(null)).toBe(0);
    expect(calibrationXp(forecast(62, 60, false))).toBe(XP.wellCalibrated);
    const sharp = forecast(70, 40, true);
    expect(singleBrier(sharp)).toBeCloseTo(0.09, 6);
    expect(calibrationXp(sharp)).toBe(XP.brierBonus);
    expect(calibrationXp(forecast(90, 30, false))).toBe(0);
    expect(calibrationXp(forecast(90, 90, true))).toBe(XP.wellCalibrated);
  });

  it("itemizes a finished run: turns + round(DQ x 2) + survival + first completion + calibration", () => {
    const store = createGameStore(memStore());
    store.actions.quickStart("nokia", "C1", "standard");
    store.actions.lockForecast(60);
    devJump(store, "nokia", "postmortem");
    const s = store.getState();
    const x = s.runXp;
    if (!x || !s.run || !s.postMortem) throw new Error("run did not finish");
    expect(s.run.status).toBe("won");
    const by = Object.fromEntries(x.lines.map((l) => [l.reason, l.amount]));
    expect(by.turns).toBe(s.run.turns.reduce((n, t) => n + turnXp(s.run!.scenario, t), 0));
    expect(by.decision_quality).toBe(Math.round(s.postMortem.scores.decisionQuality * 2));
    expect(by.survival).toBe(150);
    expect(by.first_completion).toBe(75);
    expect(by.calibration ?? 0).toBe(calibrationXp(s.forecastEntry));
    expect(x.total).toBe(x.lines.reduce((n, l) => n + l.amount, 0));
    expect(x.awarded).toBe(x.total);
    expect(xp(store)).toBe(x.total);
    expect(slot(store).progression.completedScenarios).toEqual(["nokia"]);
  });

  it("pays no survival or first-completion bonus on a killed run", () => {
    const store = createGameStore(memStore());
    devJump(store, "amazon", "postmortem");
    const s = store.getState();
    expect(s.run?.status).toBe("killed");
    expect(s.runXp?.lines.some((l) => l.reason === "survival" || l.reason === "first_completion")).toBe(false);
    expect(slot(store).progression.completedScenarios).toEqual([]);
  });

  it("is anti-grind: the identical run pays once, a second win pays no first-completion bonus", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const first = xp(store);
    devJump(store, "nokia", "postmortem");
    expect(store.getState().runXp?.awarded).toBe(0);
    expect(store.getState().runXp?.alreadyPaid).toBe(true);
    expect(xp(store)).toBe(first);
    store.actions.setSeed(7);
    devJump(store, "nokia", "postmortem");
    const third = store.getState().runXp;
    if (store.getState().run?.status === "won") expect(third?.lines.some((l) => l.reason === "first_completion")).toBe(false);
    expect(xp(store)).toBe(first + (third?.awarded ?? 0));
  });

  it("awardRunXp and awardConceptReview are idempotent by key", () => {
    const b = { lines: [{ reason: "turns" as const, amount: 100, detail: "" }], total: 100 };
    const once = awardRunXp(emptyProgression(), "run:k", b, "nokia", true);
    const twice = awardRunXp(once.progression, "run:k", b, "nokia", true);
    expect(once.awarded).toBe(100);
    expect(twice.awarded).toBe(0);
    expect(twice.progression).toBe(once.progression);
    const r1 = awardConceptReview(emptyProgression(), CONCEPTS[0].id, KB_IDS);
    expect(r1.awarded).toBe(15);
    expect(awardConceptReview(r1.progression, CONCEPTS[0].id, KB_IDS).awarded).toBe(0);
    expect(awardConceptReview(emptyProgression(), "not-a-concept", KB_IDS).awarded).toBe(0);
  });

  it("caps concept-review XP at 106 x 15 = 1,590 and emits XP_EARNED and LEVEL_UP on the bus", () => {
    const store = createGameStore(memStore());
    reviewConcepts(store, CONCEPTS.length);
    reviewConcepts(store, CONCEPTS.length);
    expect(CONCEPTS.length).toBe(106);
    expect(xp(store)).toBe(1590);
    const h = store.events.getHistory();
    const earned = h.filter((e) => e.type === "XP_EARNED");
    expect(earned).toHaveLength(106);
    expect(earned[earned.length - 1].payload).toEqual({ amount: 15, reason: "concept_review", totalXp: 1590 });
    const ups = h.filter((e) => e.type === "LEVEL_UP").map((e) => e.payload);
    expect(ups).toEqual([
      { level: 2, rankId: "director", title: "Director", totalXp: 405 },
      { level: 3, rankId: "vp", title: "Vice President", totalXp: 1005 },
    ]);
    expect(store.getState().telemetry.eventCount).toBe(h.length);
  });

  it("emitAward publishes one XP_EARNED per line with a running total, then LEVEL_UP", () => {
    const bus = createEventBus();
    const b = { lines: [{ reason: "turns" as const, amount: 300, detail: "" }, { reason: "survival" as const, amount: 150, detail: "" }], total: 450 };
    const res = awardRunXp(emptyProgression(), "k", b, "nokia", true);
    emitAward(bus, 0, res);
    expect(bus.getHistory().map((e) => [e.type, e.payload])).toEqual([
      ["XP_EARNED", { amount: 300, reason: "turns", totalXp: 300 }],
      ["XP_EARNED", { amount: 150, reason: "survival", totalXp: 450 }],
      ["LEVEL_UP", { level: 2, rankId: "director", title: "Director", totalXp: 450 }],
    ]);
  });
});

describe("perks are bounded, transparent and exactly 0 outside RPG Mode", () => {
  const stageGateMoves = PLAYABLE.flatMap((id) => getScenario(id).moves.filter((m) => m.conceptIds.includes("f502-08-real-options-stage-gate")).map((m) => ({ id, m })));
  const rpg: RoleContext = { roleId: null, mode: "rpg", perkIds: ["stage_gate_discipline", "board_whisperer"] };
  const pure: RoleContext = { roleId: null, mode: "pure_benchmark", perkIds: ["stage_gate_discipline", "board_whisperer"] };

  it("adds +3 to moves citing the Stage-Gate concepts and +4 to the pitch in RPG Mode, with reasons", () => {
    expect(stageGateMoves.length).toBeGreaterThan(0);
    for (const { id, m } of stageGateMoves) {
      const macro = getScenario(id).macro[0];
      const band = oddsBand(m, macro, 0, rpg);
      expect(band.perk).toBe(3);
      expect(band.perkReason).toContain("Stage-Gate Discipline");
      expect(band.target).toBe(Math.max(5, Math.min(95, band.base + band.difficulty + band.hindsight + band.macro + band.role + band.perk)));
    }
    expect(perkPitchBreakdown(rpg)).toEqual({ value: 4, reason: "Board Whisperer +4" });
  });

  it("is exactly 0 in Pure Benchmark, with no context, and never enters a Pure Benchmark run's context", () => {
    for (const { m } of stageGateMoves) {
      expect(perkMoveBreakdown(pure, m).value).toBe(0);
      expect(perkMoveBreakdown(null, m).value).toBe(0);
    }
    expect(perkPitchBreakdown(pure).value).toBe(0);
    for (const id of PLAYABLE) expect(perkStartingCashM({ roleId: null, mode: "pure_benchmark", perkIds: ["bridge_architect"] }, getScenario(id))).toBe(0);
    expect(roleContextOf({ displayName: "x", avatarId: null, roleId: null, simulationMode: "pure_benchmark" }, ["board_whisperer"])).toEqual({ roleId: null, mode: "pure_benchmark" });
  });

  it("gives Bridge Architect +0.3 turns of runway on Startup CEO cases only", () => {
    let startups = 0;
    for (const id of PLAYABLE) {
      const sc = getScenario(id);
      const ctx: RoleContext = { roleId: null, mode: "rpg", perkIds: ["bridge_architect"] };
      const plain = new Run(sc, sc.checkpoints[0]);
      const buffered = new Run(sc, sc.checkpoints[0], undefined, 0, ctx);
      const rw = sc.killMeter.runway;
      if (sc.mode === "startup_ceo" && rw) {
        startups += 1;
        expect(buffered.state.cashM - plain.state.cashM).toBeCloseTo(0.3 * rw.burnPerTurnM, 9);
      } else {
        expect(buffered.state).toEqual(plain.state);
      }
    }
    expect(startups).toBeGreaterThan(0);
  });

  it("Calibrated Forecaster adds 25% of the run's XP when the forecast's Brier is 0.15 or better (RPG only)", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const s = store.getState();
    if (!s.run || !s.postMortem) throw new Error("no run");
    const base = { scenario: s.run.scenario, turns: s.run.turns, status: s.run.status, decisionQuality: s.postMortem.scores.decisionQuality, forecast: forecast(80, 30, true), firstCompletion: true };
    const plain = runXpBreakdown({ ...base, role: null });
    const perk = runXpBreakdown({ ...base, role: { roleId: null, mode: "rpg", perkIds: ["calibrated_forecaster"] } });
    const pureRun = runXpBreakdown({ ...base, role: { roleId: null, mode: "pure_benchmark", perkIds: ["calibrated_forecaster"] } });
    expect(perk.total - plain.total).toBe(Math.round(plain.total * 0.25));
    expect(pureRun.total).toBe(plain.total);
    const dull = runXpBreakdown({ ...base, forecast: forecast(10, 90, true), role: { roleId: null, mode: "rpg", perkIds: ["calibrated_forecaster"] } });
    expect(dull.lines.some((l) => l.reason === "calibrated_forecaster")).toBe(false);
  });

  it("locks perks at run start: equipping mid-run never changes the running run", () => {
    const store = createGameStore(memStore());
    reviewConcepts(store, 27);
    expect(rankView(store.getState()).rank.rankId).toBe("director");
    store.actions.openScenario("netflix");
    store.actions.togglePerk("stage_gate_discipline");
    expect(slot(store).progression.activePerkIds).toEqual(["stage_gate_discipline"]);
    expect(store.getState().run?.role).toEqual({ roleId: null, mode: "rpg" });
    store.actions.newRun();
    expect(store.getState().run?.role).toEqual({ roleId: null, mode: "rpg", perkIds: ["stage_gate_discipline"] });
    store.actions.setSimulationMode("pure_benchmark");
    store.actions.newRun();
    expect(store.getState().run?.role).toEqual({ roleId: null, mode: "pure_benchmark" });
  });

  it("refuses perks above the rank and beyond the free slots", () => {
    const store = createGameStore(memStore());
    store.actions.togglePerk("board_whisperer");
    expect(slot(store).progression.activePerkIds).toEqual([]);
    reviewConcepts(store, 27);
    store.actions.togglePerk("board_whisperer");
    store.actions.togglePerk("stage_gate_discipline");
    expect(slot(store).progression.activePerkIds).toEqual(["board_whisperer"]);
    expect(perksView(store.getState()).perks.find((p) => p.perk.perkId === "stage_gate_discipline")?.canToggle).toBe(false);
    store.actions.togglePerk("board_whisperer");
    expect(slot(store).progression.activePerkIds).toEqual([]);
  });

  it("shows the perk term in the Screen 4 pitch modifier of a run that started with Board Whisperer", () => {
    const store = createGameStore(memStore());
    reviewConcepts(store, 27);
    store.actions.togglePerk("board_whisperer");
    store.actions.openScenario("reader");
    expect(pitchModifier(store.getState())).toEqual({ value: 4, reason: "Board Whisperer +4" });
  });

  it("leaves every reference-plan fingerprint untouched in Pure Benchmark, even with every perk listed (parity)", () => {
    const allPerks: RoleContext = { roleId: "turnaround_cfo", mode: "pure_benchmark", perkIds: ["bridge_architect", "board_whisperer", "stage_gate_discipline", "ecosystem_builder", "calibrated_forecaster"] };
    for (const id of PLAYABLE) {
      const sc = getScenario(id);
      const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
      const ref = new Run(sc, sc.checkpoints[0]).play(policy, mulberry32(DEFAULT_SEED));
      const pure = new Run(sc, sc.checkpoints[0], undefined, 0, allPerks).play(policy, mulberry32(DEFAULT_SEED));
      const noPerks = new Run(sc, sc.checkpoints[0], undefined, 0, { roleId: null, mode: "rpg" }).play(policy, mulberry32(DEFAULT_SEED));
      expect(runFingerprint(pure)).toBe(runFingerprint(ref));
      expect(runFingerprint(noPerks)).toBe(runFingerprint(ref));
    }
  });
});

describe("106-concept mastery", () => {
  it("only moves up: unseen -> reviewed -> applied -> mastered", () => {
    const id = CONCEPTS[0].id;
    let m: MasteryMap = {};
    m = upgradeMastery(m, id, "applied");
    expect(upgradeMastery(m, id, "reviewed")).toBe(m);
    m = upgradeMastery(m, id, "mastered");
    expect(upgradeMastery(m, id, "applied")[id]).toBe("mastered");
    expect(masteryOf({ [id]: "mastered", bogus: "mastered", [CONCEPTS[1].id]: "legendary" }, KB_IDS)).toEqual({ [id]: "mastered" });
  });

  it("summarizes P1-P5 with counts out of 106", () => {
    const sum = summarizeMastery({}, CONCEPTS);
    expect(sum.overall).toEqual({ total: 106, reviewed: 0, applied: 0, mastered: 0, pct: 0 });
    expect(sum.pillars.map((p) => [p.pillarId, p.label, p.total])).toEqual([
      ["P1", "Accounting", 27], ["P2", "Finance & VC", 16], ["P3", "Strategy & Ops", 25], ["P4", "AI Founder & PM", 18], ["P5", "Leadership & Boards", 20],
    ]);
    const all: MasteryMap = Object.fromEntries(CONCEPTS.map((c) => [c.id, "mastered" as const]));
    expect(summarizeMastery(all, CONCEPTS).overall.pct).toBe(100);
  });

  it("marks cited concepts applied, and mastered when the move landed, from real turns", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const run = store.getState().run;
    if (!run) throw new Error("no run");
    const m = slot(store).conceptMastery;
    const turns: TurnRecord[] = run.turns;
    for (const t of turns) {
      for (const moveId of t.declared) {
        const move = run.scenario.moves.find((x) => x.id === moveId);
        const landed = t.resolutions.some((r) => r.moveId === moveId && r.success);
        for (const c of move?.conceptIds ?? []) {
          if (!KB_IDS.has(c)) continue;
          expect(m[c] === "applied" || m[c] === "mastered").toBe(true);
          if (landed) expect(m[c]).toBe("mastered");
        }
      }
    }
    expect(Object.keys(m).length).toBeGreaterThan(0);
    const tree = masteryTree(store.getState());
    expect(tree.reduce((n, b) => n + b.concepts.length, 0)).toBe(106);
  });

  it("marks a reviewed concept reviewed, never downgrading an applied one", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const applied = Object.entries(slot(store).conceptMastery).find(([, st]) => st !== "reviewed");
    if (!applied) throw new Error("no applied concept");
    store.actions.reviewConcept(applied[0]);
    expect(slot(store).conceptMastery[applied[0]]).toBe(applied[1]);
    const fresh = CONCEPTS.find((c) => !(c.id in slot(store).conceptMastery));
    if (!fresh) throw new Error("all seen");
    store.actions.reviewConcept(fresh.id);
    expect(slot(store).conceptMastery[fresh.id]).toBe("reviewed");
  });
});

describe("profile slots, export and import", () => {
  it("keeps three isolated slots and switching resets the session to the Lobby", () => {
    const kv = memStore();
    const store = createGameStore(kv);
    store.actions.setDisplayName("First");
    devJump(store, "nokia", "postmortem");
    const firstXp = xp(store);
    store.actions.switchSlot("slot-2");
    const s = store.getState();
    expect(s.screen).toBe("lobby");
    expect(s.run).toBeNull();
    expect(s.profile.displayName).toBe("Operator");
    expect(xp(store)).toBe(0);
    expect(store.commands.size).toBe(0);
    store.actions.setDisplayName("Second");
    store.actions.switchSlot("slot-1");
    expect(store.getState().profile.displayName).toBe("First");
    expect(xp(store)).toBe(firstXp);
    const reloaded = createGameStore(kv);
    expect(reloaded.getState().save.activeSlotId).toBe("slot-1");
    expect(slotsView(reloaded.getState()).map((v) => [v.displayName, v.empty])).toEqual([["First", false], ["Second", false], ["Operator", true]]);
  });

  it("exports the active slot and imports it into another slot with the same data", () => {
    const store = createGameStore(memStore());
    store.actions.setDisplayName("Portable");
    reviewConcepts(store, 30);
    const json = store.actions.exportSlotJson();
    const doc = JSON.parse(json) as { format: string; schemaVersion: number; slot: { progression: { totalXp: number } } };
    expect(doc.format).toBe("inflection.profile");
    expect(doc.schemaVersion).toBe(3);
    expect(doc.slot.progression.totalXp).toBe(450);
    store.actions.switchSlot("slot-3");
    expect(store.actions.importSlotJson(json)).toEqual({ ok: true, error: null });
    expect(store.getState().save.activeSlotId).toBe("slot-3");
    expect(slot(store).slotId).toBe("slot-3");
    expect(store.getState().profile.displayName).toBe("Portable");
    expect(xp(store)).toBe(450);
    expect(store.getState().save.slots["slot-1"].progression.totalXp).toBe(450);
  });

  it("rejects malformed, foreign, wrong-version and oversized imports without touching the save", () => {
    const store = createGameStore(memStore());
    const before = store.getState().save;
    const good = JSON.parse(store.actions.exportSlotJson()) as Record<string, unknown>;
    const bad: string[] = [
      "", "   ", "{not json", "[]", "42", JSON.stringify({ hello: "world" }),
      JSON.stringify({ ...good, format: "other" }), JSON.stringify({ ...good, schemaVersion: 2 }), JSON.stringify({ ...good, slot: null }),
      JSON.stringify({ ...good, slot: { profile: {} } }), "x".repeat(MAX_IMPORT_CHARS + 1),
    ];
    for (const text of bad) {
      const res = store.actions.importSlotJson(text);
      expect(res.ok).toBe(false);
      expect(res.error?.length).toBeGreaterThan(0);
    }
    expect(store.getState().save).toBe(before);
  });

  it("sanitizes an imported slot: forged XP is capped, locked perks and unknown concepts dropped", () => {
    const store = createGameStore(memStore());
    const base = JSON.parse(store.actions.exportSlotJson()) as { slot: Record<string, unknown> };
    const forged = { ...base, slot: { ...base.slot, progression: { totalXp: 300, activePerkIds: ["ecosystem_builder"] }, conceptMastery: { "no-such": "mastered", [CONCEPTS[2].id]: "applied" } } };
    const res = importSlotJson(store.getState().save, JSON.stringify(forged));
    if (!res.ok) throw new Error(res.error);
    const s = res.save.slots["slot-1"];
    expect(s.progression.activePerkIds).toEqual([]);
    expect(s.conceptMastery).toEqual({ [CONCEPTS[2].id]: "applied" });
    expect(exportActiveSlotJson(res.save)).toContain("\"inflection.profile\"");
  });
});

describe("dev Bug Snapshot", () => {
  it("carries the active slot, XP, rank, perks and mastery counts", () => {
    const store = createGameStore(memStore());
    reviewConcepts(store, 27);
    store.actions.togglePerk("board_whisperer");
    const p = bugSnapshot(store.getState(), ENV).progression;
    expect(p).toEqual({ activeSlotId: "slot-1", totalXp: 405, rankId: "director", activePerkIds: ["board_whisperer"], masteryCounts: { total: 106, reviewed: 27, applied: 0, mastered: 0 } });
  });
});

describe("command log", () => {
  it("records SET_ACTIVE_PERKS and replays a perk run to the same fingerprint", () => {
    const store = createGameStore(memStore());
    reviewConcepts(store, 27);
    store.actions.togglePerk("stage_gate_discipline");
    store.actions.openScenario("netflix");
    const policy = REFERENCE_POLICIES.netflix[referencePolicyName("netflix")];
    for (let g = 0; g < 64; g++) {
      const run = store.getState().run;
      if (!run || run.finished) break;
      playTurn(store, policy[run.nextTurn]);
    }
    const cmds = store.commands.toJSON();
    expect(cmds.some((c) => c.type === "SET_ACTIVE_PERKS")).toBe(true);
    const replay = replayRunCommands(getScenario("netflix"), cmds);
    expect(runFingerprint(replay.run)).toBe(runFingerprint(store.getState().run));
    expect(replay.perkIds).toEqual(["stage_gate_discipline"]);
  });
});
