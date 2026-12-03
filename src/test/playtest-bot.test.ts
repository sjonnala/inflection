// GS-501: permanent state-reset fingerprint test and the 15 x 4 multi-persona playtest smoke bot.
// Every turn goes through the store (toggleMove, setTokens, resolveTurn) via playTurn, so each playthrough runs the
// real Run.step; nothing here copies the engine loop.
import { describe, expect, it } from "vitest";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import type { Metrics, TurnPlan } from "../domain/types";
import { DEFAULT_SEED } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { activeSlot, type KeyValueStore } from "../state/persistence";
import { playTurn, referencePolicyName } from "../state/playDriver";
import { hand, pressures } from "../state/selectors";
import { createGameStore, type GameState, type GameStore } from "../state/store";

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const PLAYABLE = SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => e.meta.id);
const BOUNDED: readonly (keyof Metrics)[] = ["users", "engagement", "strategicValue", "morale", "trust", "sponsorSupport", "boardConfidence"];

// ---------- Fingerprint ----------

/** Everything a run can leak, serialized. The save (Lesson Cards, run history) is meant to survive and is left out. */
function fingerprint(s: GameState): string {
  const run = s.run;
  return JSON.stringify({
    screen: s.screen, scenarioId: s.scenarioId, checkpointId: s.checkpointId, difficulty: s.difficulty, seed: s.seed,
    policy: s.policy, selected: s.selected, tokens: s.tokens, drawerOpen: s.drawerOpen, consults: s.consults, lastTurn: s.lastTurn,
    postMortem: s.postMortem, playbookReturn: s.playbookReturn, lab: s.lab, notice: s.notice,
    forecast: s.forecast, forecastEntry: s.forecastEntry,
    run: run && {
      checkpoint: run.checkpoint.id, state: run.state, turns: run.turns, status: run.status, belowCount: run.belowCount,
      killedAt: run.killedAt, killPitchUsed: run.killPitchUsed, nextTurn: run.nextTurn, difficultyBonus: run.difficultyBonus,
    },
  });
}

/** Resolves one fixed turn and returns its record: equal records prove the RNG was re-seeded as well. */
function probeTurn(store: GameStore): string {
  const first = hand(store.getState()).find((h) => h.affordable);
  if (first) store.actions.toggleMove(first.move.id);
  return JSON.stringify(store.actions.resolveTurn());
}

/** Finds a scenario and plan where the run's one kill-review pitch gets used, playing do-nothing turns through the store. */
function messyRunWithPitch(store: GameStore): string {
  for (const id of PLAYABLE) {
    store.actions.openScenario(id);
    for (let guard = 0; guard < 40; guard++) {
      const run = store.getState().run;
      if (!run || run.finished || run.killPitchUsed) break;
      playTurn(store, { moves: [] });
    }
    if (store.getState().run?.killPitchUsed) return id;
  }
  throw new Error("no scenario used its kill-review pitch under do-nothing play");
}

describe("state-reset fingerprint (New run hygiene, docs/TRAPS.md)", () => {
  it("two fresh runs after a messy session are identical to each other and to a pristine store", () => {
    const store = createGameStore(memStore());
    const pitched = messyRunWithPitch(store);
    expect(store.getState().run?.killPitchUsed).toBe(true);

    // Leave half-made decisions and side screens behind, then switch difficulty, seed and scenario.
    const target = "amazon";
    store.actions.openScenario(target);
    store.actions.lockForecast(80);
    playTurn(store, { moves: [] });
    const card = hand(store.getState()).find((h) => h.affordable);
    if (card) store.actions.toggleMove(card.move.id);
    const ev = pressures(store.getState())[0];
    if (ev) store.actions.setTokens(ev.id, 1);
    store.actions.openDrawer();
    store.actions.consult("cfo");
    store.actions.openLab("sourcedStrategy");
    store.actions.runBacktest();
    store.actions.setDifficulty("historian");
    store.actions.setSeed(4242);
    store.actions.openScenario(pitched === target ? "fedex" : pitched);
    store.actions.setCheckpoint("C2");
    playTurn(store, { moves: [] });

    // Back to the same scenario, seed and difficulty: fresh run A, then New run B.
    store.actions.setDifficulty("standard");
    store.actions.setSeed(DEFAULT_SEED);
    store.actions.openScenario(target);
    const a = fingerprint(store.getState());
    store.actions.newRun();
    const b = fingerprint(store.getState());
    expect(b).toBe(a);

    const pristine = createGameStore(memStore());
    pristine.actions.openScenario(target);
    expect(fingerprint(pristine.getState())).toBe(a);

    const s = store.getState();
    const run = s.run;
    if (!run) throw new Error("no run");
    expect(run.killPitchUsed).toBe(false);
    expect(run.turns).toEqual([]);
    expect(run.status).toBe("running");
    expect(run.belowCount).toBe(0);
    expect(run.state).toEqual(getScenario(target).checkpoints[0].state);
    expect(s.selected).toEqual([]);
    expect(s.tokens).toEqual({});
    expect(s.consults).toEqual([]);
    expect(s.policy).toEqual({});
    expect(s.postMortem).toBeNull();
    expect(s.lab.result).toBeNull();
    expect(s.drawerOpen).toBe(false);
    expect(s.forecast).toEqual({ status: "open", pct: null });
    expect(s.forecastEntry).toBeNull();

    // The next resolved turn matches too, so the dice were re-seeded, not just the meters.
    expect(probeTurn(store)).toBe(probeTurn(pristine));
  });
});

// ---------- Personas ----------

type Persona = "do_nothing" | "timid_consensus" | "reckless_all_in" | "reference_disciplined";
const PERSONAS: readonly Persona[] = ["do_nothing", "timid_consensus", "reckless_all_in", "reference_disciplined"];

const costOf = (c: { politicalCapital: number; budget: number; team: number; cashM?: number }): number => c.politicalCapital + c.budget + c.team + (c.cashM ?? 0);

/** Deterministic plan for the turn the run is waiting on, chosen only from what the player can see. */
function choose(persona: Persona, scenarioId: string, s: GameState): TurnPlan {
  const run = s.run;
  if (!run) return { moves: [] };
  const cards = hand(s).filter((h) => h.affordable);
  switch (persona) {
    case "do_nothing":
      return { moves: [] };
    case "timid_consensus": {
      const safe = cards.filter((h) => !h.radical).sort((x, y) => y.move.baseOdds - x.move.baseOdds || costOf(x.move.cost) - costOf(y.move.cost));
      return { moves: safe.slice(0, 1).map((h) => h.move.id) };
    }
    case "reckless_all_in": {
      const bold = [...cards].sort((x, y) => Number(y.radical) - Number(x.radical) || costOf(y.move.cost) - costOf(x.move.cost));
      const ev = pressures(s)[0];
      return { moves: bold.slice(0, 3).map((h) => h.move.id), tokensAgainst: ev ? { [ev.id]: run.state.politicalCapital } : undefined };
    }
    case "reference_disciplined":
      return REFERENCE_POLICIES[scenarioId]?.[referencePolicyName(scenarioId)]?.[run.nextTurn] ?? { moves: [] };
  }
}

interface Playthrough {
  scenarioId: string;
  persona: Persona;
  turns: number;
  status: string;
  problems: string[];
}

function finite(n: number): boolean {
  return typeof n === "number" && Number.isFinite(n);
}

function playthrough(scenarioId: string, persona: Persona): Playthrough {
  const problems: string[] = [];
  const store = createGameStore(memStore());
  const sc = getScenario(scenarioId);
  let turns = 0;
  try {
    store.actions.openScenario(scenarioId);
    for (let guard = 0; guard <= sc.turns + 1; guard++) {
      const before = store.getState().run;
      if (!before || before.finished) break;
      const count = before.turns.length;
      playTurn(store, choose(persona, scenarioId, store.getState()));
      const run = store.getState().run;
      if (!run) {
        problems.push("run disappeared");
        break;
      }
      turns++;
      if (run.turns.length !== count + 1) problems.push(`turn ${before.nextTurn}: expected one new turn record`);
      const rec = run.turns[run.turns.length - 1];
      if (rec.declared.length > 3) problems.push(`turn ${rec.turn}: more than 3 moves`);
      for (const [k, v] of Object.entries(run.state)) if (!finite(v)) problems.push(`turn ${rec.turn}: ${k} is ${v}`);
      for (const k of BOUNDED) if (run.state[k] < 0 || run.state[k] > 100) problems.push(`turn ${rec.turn}: ${k} out of 0..100`);
      if (run.state.politicalCapital < 0 || run.state.team < 0 || run.state.budget < 0 || run.state.cashM < 0) problems.push(`turn ${rec.turn}: resource below 0`);
      const m = run.meter();
      if (!finite(m) || m < 0 || m > 100) problems.push(`turn ${rec.turn}: meter ${m}`);
      if (!finite(rec.meter) || !finite(rec.meterDelta)) problems.push(`turn ${rec.turn}: record meter not finite`);
      const pitches = run.turns.filter((t) => t.review && t.review.roll !== null).length;
      if (pitches > 1) problems.push("more than one kill-review pitch");
      if (run.killPitchUsed !== pitches > 0) problems.push("killPitchUsed disagrees with the reviews");
    }
    const s = store.getState();
    const run = s.run;
    if (!run || !run.finished) problems.push("run did not finish");
    else {
      if (run.status !== "won" && run.status !== "killed") problems.push(`ended as ${run.status}`);
      if (!s.postMortem) problems.push("no post-mortem");
      if (s.screen !== "review") problems.push(`ended on ${s.screen}`);
      if (activeSlot(s.save).recentRuns[0]?.scenarioId !== scenarioId) problems.push("run summary not saved");
      const scores = s.postMortem ? Object.values(s.postMortem.scores) : [];
      if (scores.some((v) => typeof v === "number" && !finite(v))) problems.push("post-mortem score not finite");
    }
    return { scenarioId, persona, turns, status: run?.status ?? "none", problems };
  } catch (e) {
    problems.push(`threw: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
    return { scenarioId, persona, turns, status: "threw", problems };
  }
}

describe("multi-persona playtest smoke bot (15 scenarios x 4 personas)", () => {
  it("covers all 15 playable scenarios and 4 personas", () => {
    expect(PLAYABLE).toHaveLength(15);
    expect(PERSONAS).toHaveLength(4);
  });
  it("plays 60 complete runs with zero errors, zero NaN or Infinity and zero invariant violations in under 6s", () => {
    const t0 = performance.now();
    const results = PLAYABLE.flatMap((id) => PERSONAS.map((p) => playthrough(id, p)));
    const elapsed = performance.now() - t0;
    expect(results).toHaveLength(60);
    const failures = results.filter((r) => r.problems.length > 0).map((r) => `${r.scenarioId}/${r.persona}: ${r.problems.join("; ")}`);
    expect(failures).toEqual([]);
    for (const r of results) expect(r.turns).toBeGreaterThan(0);
    // GS-704: 6s, not 2s. On a shared CI runner this full-store loop measured over 2s with nothing wrong (docs/TRAPS.md).
    expect(elapsed).toBeLessThan(6000);
  });
  it("is deterministic: the same persona on the same scenario ends the same way twice", () => {
    for (const id of ["reader", "airbnb"]) {
      const a = playthrough(id, "reckless_all_in");
      const b = playthrough(id, "reckless_all_in");
      expect(b).toEqual(a);
    }
  });
});
