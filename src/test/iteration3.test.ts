// Iteration 3 (GS-301): one-pitch rule, clean resets, playbook navigation, narrative coverage, worker singleton.
import { afterEach, describe, expect, it } from "vitest";
import { getEntry, getNarrative, getScenario } from "../data/registry";
import { Run } from "../engine/run";
import type { Rng } from "../engine/prng";
import { mulberry32 } from "../engine/prng";
import { REFERENCE_POLICIES } from "../engine/policies";
import { parseNarrative } from "../domain/narrative";
import { loadSave, type KeyValueStore } from "../state/persistence";
import {
  activeRunInProgress, advanceLabel, formatMoney, formatPct, formatSigned, formatTurns, hand, oddsBand, policyLabel,
  resolvedMoves, telemetry, weakSignalEmphasis, worldTape,
} from "../state/selectors";
import { createGameStore } from "../state/store";
import { runTornado, setTornadoWorkerFactory, tornadoWorkersCreated, type TornadoWorkerLike } from "../state/tornadoClient";
import { tornado, type TornadoRequest } from "../engine/tornado";
import { clone, reader } from "./helpers";

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

/** Every d100 lands at 1 (every pitch passes) and execution noise is zero. */
const luckyRng = (): Rng => ({ next: () => 0.5, d100: () => 1 });

describe("one kill-review pitch per run (QA fix 7)", () => {
  function doomedReader() {
    const sc = clone(reader());
    sc.killMeter.threshold = 101; // always below the line, so a review is due every second turn
    return sc;
  }
  it("survives the first review with a pitch and is terminated on the second breach without one", () => {
    const sc = doomedReader();
    const run = new Run(sc, sc.checkpoints[0]).play({}, luckyRng());
    const reviews = run.turns.flatMap((t) => (t.review ? [t.review] : []));
    expect(reviews.length).toBe(2);
    expect(reviews[0]).toMatchObject({ passed: true, pitchSpent: false });
    expect(reviews[0].roll).toBe(1);
    expect(reviews[1]).toMatchObject({ passed: false, pitchSpent: true, roll: null });
    expect(run.status).toBe("killed");
    expect(run.killPitchUsed).toBe(true);
  });
  it("never rolls more than one pitch in any reference run", () => {
    for (const id of ["reader", "quibi", "amazon", "fedex", "uber", "stadia"]) {
      const sc = getScenario(id);
      for (const policy of Object.values(REFERENCE_POLICIES[id])) {
        for (let seed = 1; seed <= 25; seed++) {
          const run = new Run(sc, sc.checkpoints[0]).play(policy, mulberry32(seed));
          const pitched = run.turns.filter((t) => t.review && t.review.roll !== null);
          expect(pitched.length).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  it("starts every store run with the pitch unspent", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("reader");
    const run = store.getState().run;
    expect(run?.killPitchUsed).toBe(false);
  });
});

describe("clean reset on New run and checkpoint switch (QA fix 2)", () => {
  const ids = (s: ReturnType<ReturnType<typeof createGameStore>["getState"]>) => hand(s).map((c) => c.move.id).sort();
  it("Reader C2 after a Lab New run shows the same 9 moves as a fresh load", () => {
    const fresh = createGameStore(memStore());
    fresh.actions.openScenario("reader");
    fresh.actions.setCheckpoint("C2");
    const expected = ids(fresh.getState());
    expect(expected.length).toBe(9);

    const store = createGameStore(memStore());
    store.actions.openScenario("reader");
    store.actions.setCheckpoint("C2");
    for (const c of hand(store.getState()).filter((h) => h.affordable).slice(0, 3)) store.actions.toggleMove(c.move.id);
    store.actions.resolveTurn();
    store.actions.dismissResolution();
    store.actions.openLab("sourcedStrategy");
    store.actions.runBacktest();
    store.actions.newRun();
    const s = store.getState();
    expect(s.screen).toBe("war");
    expect(s.checkpointId).toBe("C2");
    expect(ids(s)).toEqual(expected);
    expect(s.selected).toEqual([]);
    expect(s.lastTurn).toBeNull();
    expect(s.lab.result).toBeNull();
    expect(s.run?.turns.length).toBe(0);
  });
  it("switching checkpoint mid-run resets the run, selection and tokens", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("reader");
    const first = hand(store.getState()).find((h) => h.affordable);
    if (first) store.actions.toggleMove(first.move.id);
    store.actions.setCheckpoint("C3");
    const s = store.getState();
    expect(s.checkpointId).toBe("C3");
    expect(s.selected).toEqual([]);
    expect(s.tokens).toEqual({});
    expect(s.run?.checkpoint.id).toBe("C3");
  });
  it("switching scenario starts a fresh run with no carried-over selection", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("reader");
    const first = hand(store.getState()).find((h) => h.affordable);
    if (first) store.actions.toggleMove(first.move.id);
    store.actions.goLobby();
    store.actions.openScenario("quibi");
    expect(store.getState().selected).toEqual([]);
    expect(store.getState().run?.scenario.id).toBe("quibi");
  });
});

describe("Operator's Playbook navigation", () => {
  it("opens from the War Room without touching the run and returns to it", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("fedex");
    const run = store.getState().run;
    const first = hand(store.getState()).find((h) => h.affordable);
    if (first) store.actions.toggleMove(first.move.id);
    const selected = store.getState().selected;
    store.actions.openPlaybook();
    expect(store.getState().screen).toBe("playbook");
    expect(store.getState().run).toBe(run);
    expect(activeRunInProgress(store.getState())).toBe(true);
    store.actions.closePlaybook();
    expect(store.getState().screen).toBe("war");
    expect(store.getState().selected).toEqual(selected);
    expect(store.getState().run).toBe(run);
  });
  it("returns to the Lab or the Lobby when opened from there", () => {
    const store = createGameStore(memStore());
    store.actions.openPlaybook();
    store.actions.closePlaybook();
    expect(store.getState().screen).toBe("lobby");
    store.actions.openScenario("quibi");
    store.actions.openLab();
    store.actions.openPlaybook();
    store.actions.closePlaybook();
    expect(store.getState().screen).toBe("lab");
  });
  it("persists the dismissed Lobby nudge", () => {
    const kv = memStore();
    const store = createGameStore(kv);
    expect(store.getState().save.playbookNudgeDismissed).toBe(false);
    store.actions.dismissPlaybookNudge();
    expect(loadSave(kv).playbookNudgeDismissed).toBe(true);
    expect(createGameStore(kv).getState().save.playbookNudgeDismissed).toBe(true);
  });
  it("quick-starts the guided tutorial and the contrarian gauntlet", () => {
    const store = createGameStore(memStore());
    store.actions.quickStart("reader", "C2", "tutorial");
    let s = store.getState();
    expect([s.screen, s.scenarioId, s.checkpointId, s.difficulty]).toEqual(["war", "reader", "C2", "tutorial"]);
    store.actions.quickStart("amazon", "C1", "standard");
    s = store.getState();
    expect([s.screen, s.scenarioId, s.checkpointId, s.difficulty]).toEqual(["war", "amazon", "C1", "standard"]);
  });
  it("ignores a quick-start to an unknown checkpoint", () => {
    const store = createGameStore(memStore());
    store.actions.quickStart("reader", "C99", "tutorial");
    expect(store.getState().screen).toBe("lobby");
  });
});

describe("telemetry formatting (QA fix 1)", () => {
  it("rounds runway to one decimal", () => {
    expect(formatTurns(7.272727)).toBe("7.3");
    const store = createGameStore(memStore());
    store.actions.openScenario("quibi");
    const runway = telemetry(store.getState())?.runway ?? "";
    expect(runway).toMatch(/^\d+\.\d$/);
  });
  it("formats money, percentages and signed deltas", () => {
    expect(formatPct(21.333)).toBe("21.3%");
    expect(formatSigned(4)).toBe("+4");
    expect(formatSigned(-2.25, 1)).toBe("-2.3");
    expect(formatMoney(650)).toContain("650");
  });
  it("labels Lab policies in plain words (QA fix 5)", () => {
    expect(policyLabel("sourcedStrategy")).toBe("Sourced strategy");
    expect(policyLabel("your plan")).toBe("Your plan");
    expect(policyLabel("historical")).toBe("Real history");
  });
});

describe("world tape and resolution detail (QA fixes 3 and 4)", () => {
  it("covers every turn and every move of all six playable scenarios", () => {
    for (const id of ["reader", "quibi", "amazon", "fedex", "uber", "stadia"]) {
      const sc = getScenario(id);
      const n = getNarrative(id);
      expect(n).not.toBeNull();
      for (let t = 1; t <= sc.turns; t++) expect(n?.turns.find((x) => x.turn === t)?.briefing.length ?? 0).toBeGreaterThan(20);
      for (const m of sc.moves) {
        const mn = n?.moves[m.id];
        expect(mn?.assumptions.length ?? 0).toBeGreaterThanOrEqual(1);
        expect(mn?.assumptions.length ?? 0).toBeLessThanOrEqual(2);
        expect(mn?.comparable.case.length ?? 0).toBeGreaterThan(0);
      }
    }
  });
  it("rejects narrative data with a missing briefing", () => {
    const sc = getScenario("fedex");
    expect(() => parseNarrative({ turns: [], moves: {} }, sc)).toThrow();
  });
  it("gives Amazon C1 T1 a briefing and an advance button, not a broken empty hand", () => {
    const store = createGameStore(memStore());
    store.actions.quickStart("amazon", "C1", "standard");
    const s = store.getState();
    expect(hand(s).length).toBe(0);
    expect(advanceLabel(s)).toMatch(/^Advance to T2 · /);
    expect(worldTape(s)?.narrative?.briefing).toBeTruthy();
  });
  it("shows locked world events with source tags and highlights weak signals only on Tutorial", () => {
    expect(weakSignalEmphasis("tutorial")).toBe("highlight");
    expect(weakSignalEmphasis("standard")).toBe("subtle");
    const store = createGameStore(memStore());
    store.actions.openScenario("fedex");
    const sc = getScenario("fedex");
    const locked = sc.events.filter((e) => e.tier === "locked");
    expect(locked.every((e) => e.sourceTag && e.source)).toBe(true);
    expect(getEntry("fedex").narrative).not.toBeNull();
  });
  it("lists assumptions, a comparable, the odds band and deltas for every resolved move", () => {
    const store = createGameStore(memStore());
    store.actions.openScenario("fedex");
    for (const c of hand(store.getState()).filter((h) => h.affordable).slice(0, 2)) store.actions.toggleMove(c.move.id);
    store.actions.resolveTurn();
    const views = resolvedMoves(store.getState());
    expect(views.length).toBeGreaterThan(0);
    for (const v of views) {
      expect(v.notes?.assumptions.length ?? 0).toBeGreaterThan(0);
      expect(v.notes?.comparable.case).toBeTruthy();
      expect(v.band?.target).toBe(v.resolution.target);
    }
  });
  it("odds band parts add up to the clamped target", () => {
    const sc = getScenario("reader");
    const m = sc.moves[0];
    const band = oddsBand(m, sc.macro[0], 10);
    expect(Math.max(5, Math.min(95, band.base + band.difficulty + band.hindsight + band.macro))).toBe(band.target);
  });
});

describe("tornado worker singleton (QA fix 5)", () => {
  afterEach(() => setTornadoWorkerFactory(null));
  it("creates one worker for repeated runs", async () => {
    const fake = (): TornadoWorkerLike => {
      const w: TornadoWorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage(msg: { id: number; req: TornadoRequest }) {
          queueMicrotask(() => w.onmessage?.({ data: { id: msg.id, result: tornado(msg.req) } } as MessageEvent));
        },
      };
      return w;
    };
    setTornadoWorkerFactory(fake);
    const before = tornadoWorkersCreated();
    const sc = getScenario("fedex");
    const req: TornadoRequest = { scenario: sc, checkpointId: sc.checkpoints[0].id, policy: REFERENCE_POLICIES.fedex.sourcedStrategy, seed: 7, difficultyBonus: 0 };
    const a = await runTornado(req);
    const b = await runTornado(req);
    expect(a.bars.length).toBeGreaterThan(0);
    expect(b.bars).toEqual(a.bars);
    expect(tornadoWorkersCreated() - before).toBe(1);
  });
});
