import { describe, expect, it } from "vitest";
import { createGameStore, labPolicy, MAX_MOVES_PER_TURN } from "../state/store";
import { activeSlot, emptySave, loadSave, STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { hand, meterTone, realHistoryLine, telemetry, tokensLeft } from "../state/selectors";
import { getScenario } from "../data/registry";
import { REFERENCE_POLICIES } from "../engine/policies";

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function playToEnd(id: string) {
  const kv = memStore();
  const store = createGameStore(kv);
  store.actions.openScenario(id);
  let guard = 0;
  while (store.getState().run && !store.getState().run?.finished && guard++ < 40) {
    for (const c of hand(store.getState()).filter((h) => h.affordable).slice(0, 2)) store.actions.toggleMove(c.move.id);
    store.actions.resolveTurn();
  }
  return { store, kv };
}

describe("headless game store", () => {
  it("starts in the lobby", () => {
    expect(createGameStore(memStore()).getState().screen).toBe("lobby");
  });
  it("opens a scenario into the War Room at C1", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("amazon");
    expect(s.getState().screen).toBe("war");
    expect(s.getState().run?.checkpoint.id).toBe("C1");
  });
  it("opens Uber and Stadia like any other scenario (GS-303)", () => {
    for (const id of ["uber", "stadia"]) {
      const s = createGameStore(memStore());
      s.actions.openScenario(id);
      expect(s.getState().screen).toBe("war");
      expect(s.getState().notice).toBeNull();
      expect(s.getState().run?.checkpoint.id).toBe("C1");
    }
  });
  it("caps the hand at three selected moves", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("quibi");
    for (const c of hand(s.getState())) s.actions.toggleMove(c.move.id);
    expect(s.getState().selected.length).toBeLessThanOrEqual(MAX_MOVES_PER_TURN);
  });
  it("allows two advisor consults per turn, then resets on resolve", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("reader");
    expect(s.actions.consult("cfo")).not.toBeNull();
    expect(s.actions.consult("strategist")).not.toBeNull();
    expect(s.actions.consult("product")).toBeNull();
    s.actions.resolveTurn();
    expect(s.getState().consults).toEqual([]);
  });
  it("caps political-capital tokens at what you hold", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("reader");
    const run = s.getState().run;
    const ev = run?.scenario.events.find((e) => e.tier === "influenceable");
    if (!run || !ev) return;
    s.actions.setTokens(ev.id, 99);
    expect(s.getState().tokens[ev.id]).toBe(run.state.politicalCapital);
    expect(tokensLeft(s.getState())).toBe(0);
  });
  it("resolves a turn into a record and advances the turn", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("fedex");
    const rec = s.actions.resolveTurn();
    expect(rec?.turn).toBe(1);
    expect(s.getState().run?.nextTurn).toBe(2);
    expect(s.getState().lastTurn).toBe(rec);
  });
  it.each(["reader", "quibi", "amazon", "fedex"])("%s: plays to the end and builds a post-mortem", (id) => {
    const { store } = playToEnd(id);
    const st = store.getState();
    expect(st.run?.finished).toBe(true);
    expect(st.postMortem).not.toBeNull();
    store.actions.dismissResolution();
    expect(store.getState().screen).toBe("review");
  });
  it("persists lessons and run history, and rewind keeps lessons", () => {
    const { store, kv } = playToEnd("amazon");
    const lessons = activeSlot(store.getState().save).lessonCards.length;
    expect(lessons).toBeGreaterThan(0);
    expect(kv.data.has(STORAGE_KEY)).toBe(true);
    expect(activeSlot(loadSave(kv)).recentRuns.length).toBe(1);
    store.actions.rewind("C2");
    expect(store.getState().run?.checkpoint.id).toBe("C2");
    expect(activeSlot(store.getState().save).lessonCards.length).toBe(lessons);
  });
  it("exports drills and advances the per-scenario counter", () => {
    const { store } = playToEnd("fedex");
    const f1 = store.actions.exportDrills();
    expect(f1?.drills[0].id).toBe("gym-gs-fedex-01");
    const f2 = store.actions.exportDrills();
    expect(f2?.drills[0].id).toBe(`gym-gs-fedex-${String((f1?.drillCount ?? 0) + 1).padStart(2, "0")}`);
  });
  it("runs the Backtest Lab on reference plans with parity", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("reader");
    s.actions.openLab("sourcedStrategy");
    expect(s.actions.runBacktest()?.survivalPct).toBeCloseTo(38.4, 1);
  });
  it("runs the tornado through the client fallback", async () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("fedex");
    s.actions.openLab("sourcedStrategy");
    const t = await s.actions.requestTornado();
    expect(t?.bars[0].id).toBe("F3");
  });
  it("falls back to the player plan for an unknown lab policy name", () => {
    const p = { 1: { moves: ["Q1"] } };
    expect(labPolicy("quibi", "your plan", p)).toBe(p);
    expect(labPolicy("quibi", "nope", p)).toBe(p);
    expect(labPolicy("quibi", "historical", p)).toBe(REFERENCE_POLICIES.quibi.historical);
  });
  it("survives corrupt saved data", () => {
    const kv = memStore();
    kv.setItem(STORAGE_KEY, "{not json");
    expect(loadSave(kv)).toEqual(emptySave());
  });
  it("notifies subscribers on change", () => {
    const s = createGameStore(memStore());
    let n = 0;
    const off = s.subscribe(() => n++);
    s.actions.setTrack("contrarian_gauntlet");
    off();
    s.actions.setTrack("all");
    expect(n).toBe(1);
  });
});

describe("selectors", () => {
  it("maps the ECG tone from the meter", () => {
    expect(meterTone(70, 30)).toBe("calm");
    expect(meterTone(35, 30)).toBe("watch");
    expect(meterTone(20, 30)).toBe("tense");
  });
  it("reports telemetry with runway for startup modes", () => {
    const s = createGameStore(memStore());
    s.actions.openScenario("quibi");
    expect(telemetry(s.getState())?.label).toBe("Board confidence");
    expect(telemetry(s.getState())?.runway).not.toBeNull();
  });
  it("draws a real-history line covering the remaining turns", () => {
    const sc = getScenario("reader");
    const line = realHistoryLine(sc, "C1", 20051007);
    expect(line.length).toBeGreaterThan(1);
    expect(line.length).toBeLessThanOrEqual(sc.turns + 1);
  });
});
