// @vitest-environment jsdom
// GS-501 UI regressions: the Concept Reference Popover is portaled into document.body (PR #4 browser QA: Netflix N11
// painted over N1's popover), and the ?dev=1 Dev Jump Bar is invisible by default and steps the real engine on jump.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { ConceptPill, placePopover } from "../components/ui/ConceptPill";
import { getScenario } from "../data/registry";
import { REFERENCE_POLICIES } from "../engine/policies";
import { mulberry32 } from "../engine/prng";
import { Run } from "../engine/run";
import type { KeyValueStore } from "../state/persistence";
import { bugSnapshot, devJump, isDevMode } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(store: GameStore = createGameStore(memStore())): GameStore {
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const setUrl = (search: string): void => window.history.replaceState(null, "", `/inflection/${search}`);

beforeEach(() => setUrl(""));
afterEach(() => {
  cleanup();
  setUrl("");
});

describe("Concept Reference Popover portal (GS-501)", () => {
  it("mounts in document.body, outside the move card, and closes on Escape", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("scenario-netflix"));
    const card = document.querySelector("article.move");
    const pill = card?.querySelector(".pill > button");
    if (!(card instanceof HTMLElement) || !(pill instanceof HTMLElement)) throw new Error("no Netflix move card pill");
    fireEvent.click(pill);
    const pop = screen.getByTestId("concept-popover");
    expect(pop.parentElement).toBe(document.body);
    expect(card.contains(pop)).toBe(false);
    expect(pill.closest(".pill")?.contains(pop)).toBe(false);
    expect(pill.getAttribute("aria-controls")).toBe(pop.id);
    expect(pop.style.top).not.toBe("");
    expect(pop.style.left).not.toBe("");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("concept-popover")).toBeNull();
    expect(document.activeElement).toBe(pill);
  });
  it("uses position: fixed and the --z-popover layer token, which sits above drawers and modals", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(__dirname, "..", "styles", "app.css"), "utf8");
    const rule = css.match(/\.popover \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("position: fixed");
    expect(rule).toContain("z-index: var(--z-popover)");
    expect(rule).not.toMatch(/position: absolute/);
    const tokens = readFileSync(join(__dirname, "..", "styles", "tokens.css"), "utf8");
    const z = (name: string): number => Number(tokens.match(new RegExp(`--${name}: (\\d+);`))?.[1] ?? NaN);
    expect(z("z-popover")).toBeGreaterThan(z("z-overlay"));
    expect(z("z-overlay")).toBeGreaterThan(z("z-dev-bar"));
  });
  it("closes on a pointer press outside, but not on a press inside the popover", () => {
    render(createElement("div", null, createElement(ConceptPill, { id: "a501-07-transfer-pricing" }), createElement("p", { "data-testid": "outside" }, "elsewhere")));
    fireEvent.click(screen.getByRole("button", { name: "a501-07-transfer-pricing" }));
    const pop = screen.getByTestId("concept-popover");
    fireEvent.pointerDown(pop);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    fireEvent.pointerDown(screen.getByTestId("outside"));
    expect(screen.queryByTestId("concept-popover")).toBeNull();
  });
  it("clamps the popover inside the viewport and flips below the pill when there is no room above", () => {
    const vp = { width: 400, height: 800 };
    const box = { width: 280, height: 120 };
    expect(placePopover({ top: 500, bottom: 528, left: 40 }, box, vp)).toEqual({ top: 374, left: 40 });
    expect(placePopover({ top: 500, bottom: 528, left: 300 }, box, vp)).toEqual({ top: 374, left: 108 });
    expect(placePopover({ top: 500, bottom: 528, left: -50 }, box, vp)).toEqual({ top: 374, left: 12 });
    expect(placePopover({ top: 60, bottom: 88, left: 40 }, box, vp)).toEqual({ top: 94, left: 40 });
    expect(placePopover({ top: 790, bottom: 818, left: 40 }, { width: 280, height: 900 }, vp)).toEqual({ top: 12, left: 40 });
  });
  it("follows the pill on scroll and resize", () => {
    render(createElement(ConceptPill, { id: "a501-07-transfer-pricing" }));
    const pill = screen.getByRole("button", { name: "a501-07-transfer-pricing" });
    const rect = (top: number): DOMRect => ({ top, bottom: top + 28, left: 40, right: 140, width: 100, height: 28, x: 40, y: top, toJSON: () => ({}) });
    const spy = vi.spyOn(pill, "getBoundingClientRect").mockReturnValue(rect(400));
    fireEvent.click(pill);
    const pop = screen.getByTestId("concept-popover");
    const first = pop.style.top;
    spy.mockReturnValue(rect(600));
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(pop.style.top).not.toBe(first);
    spy.mockReturnValue(rect(300));
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(pop.style.top).toBe(`${300 - 6 - 0}px`);
    spy.mockRestore();
  });
});

describe("Dev Jump Bar (?dev=1)", () => {
  it("parses the gate from the query string only", () => {
    expect(isDevMode("")).toBe(false);
    expect(isDevMode("?dev=0")).toBe(false);
    expect(isDevMode("?dev=true")).toBe(false);
    expect(isDevMode("?devx=1")).toBe(false);
    expect(isDevMode("?dev=1")).toBe(true);
    expect(isDevMode("?seed=3&dev=1")).toBe(true);
  });
  it("does not render without ?dev=1", () => {
    mountApp();
    expect(screen.queryByTestId("dev-jump-bar")).toBeNull();
    expect(screen.queryByText("Dev tools")).toBeNull();
  });
  it("renders collapsed with ?dev=1 and expands to the 15 scenarios and jump targets", () => {
    setUrl("?dev=1");
    mountApp();
    expect(screen.getByTestId("dev-jump-bar")).toBeTruthy();
    expect(screen.queryByTestId("dev-scenario")).toBeNull();
    fireEvent.click(screen.getByTestId("dev-toggle"));
    const scenarios = screen.getByTestId("dev-scenario") as HTMLSelectElement;
    expect(scenarios.options).toHaveLength(15);
    const targets = Array.from((screen.getByTestId("dev-target") as HTMLSelectElement).options).map((o) => o.value);
    expect(targets).toEqual(["turn1", "C1", "C2", "C3", "C4", "postmortem", "lab"]);
  });
  it("jumps to a checkpoint with a genuine engine state from the UI", () => {
    setUrl("?dev=1");
    const store = mountApp();
    fireEvent.click(screen.getByTestId("dev-toggle"));
    fireEvent.change(screen.getByTestId("dev-scenario"), { target: { value: "nokia" } });
    fireEvent.change(screen.getByTestId("dev-target"), { target: { value: "C3" } });
    fireEvent.click(screen.getByTestId("dev-jump"));
    const s = store.getState();
    expect(s.screen).toBe("war");
    expect(s.scenarioId).toBe("nokia");
    expect(s.run?.nextTurn).toBe(getScenario("nokia").checkpoints.find((c) => c.id === "C3")?.turn);
    expect(screen.getByTestId("dev-last-jump").textContent).toContain("nokia");
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
  });
  it("copies a structured bug snapshot and shows Copied", async () => {
    setUrl("?dev=1");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const store = mountApp();
    devJump(store, "tesla", "C2");
    fireEvent.click(screen.getByTestId("dev-toggle"));
    await act(async () => { fireEvent.click(screen.getByTestId("dev-copy")); });
    expect(writeText).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as Record<string, unknown>;
    for (const k of ["appVersion", "scenarioId", "screen", "turn", "seed", "difficulty", "meters", "movesTaken", "killPitchUsed", "viewport", "url"]) expect(payload).toHaveProperty(k);
    expect(payload.scenarioId).toBe("tesla");
    expect(payload.url).toContain("dev=1");
    expect(screen.getByTestId("dev-copy-state").textContent).toBe("Copied");
    Reflect.deleteProperty(navigator, "clipboard");
  });
});

describe("devJump steps the real engine (never fakes state)", () => {
  it("matches a Run stepped by hand with the same reference plan, seed and difficulty", () => {
    for (const id of ["reader", "uber", "airbnb"]) {
      const store = createGameStore(memStore());
      const res = devJump(store, id, "C2");
      const sc = getScenario(id);
      const cp2 = sc.checkpoints.find((c) => c.id === "C2");
      const run = store.getState().run;
      if (!run || !cp2) throw new Error("no run");
      const ref = new Run(sc, sc.checkpoints[0]);
      const rng = mulberry32(store.getState().seed);
      const plan = REFERENCE_POLICIES[id].sourcedStrategy;
      for (let t = sc.checkpoints[0].turn; t < cp2.turn && !ref.finished; t++) ref.step(t, plan, rng);
      expect(res.policyName).toBe("sourcedStrategy");
      expect(run.state).toEqual(ref.state);
      expect(run.turns.map((x) => x.declared)).toEqual(ref.turns.map((x) => x.declared));
      expect(res.reached).toBe(!ref.finished);
    }
  });
  it("reaches Turn 1, every checkpoint C1 to C4, the Post-Mortem and the Backtest Lab on all 15 scenarios", () => {
    const store = createGameStore(memStore());
    for (const entry of ["reader", "quibi", "amazon", "fedex", "uber", "stadia", "netflix", "apple", "nokia", "glass", "blockbuster", "tesla", "airbnb", "chegg", "duolingo"]) {
      const t1 = devJump(store, entry, "turn1");
      expect(t1.turn).toBe(1);
      expect(store.getState().run?.turns).toEqual([]);
      for (const cp of ["C1", "C2", "C3", "C4"] as const) {
        const r = devJump(store, entry, cp);
        const run = store.getState().run;
        if (!run) throw new Error("no run");
        for (const v of Object.values(run.state)) expect(Number.isFinite(v)).toBe(true);
        if (r.reached) expect(run.nextTurn).toBe(getScenario(entry).checkpoints.find((c) => c.id === cp)?.turn);
        else expect(run.finished).toBe(true);
      }
      const pm = devJump(store, entry, "postmortem");
      expect(pm.screen).toBe("review");
      expect(store.getState().postMortem).not.toBeNull();
      const lab = devJump(store, entry, "lab");
      expect(lab.screen).toBe("lab");
      expect(store.getState().lab.policyName).toBe("sourcedStrategy");
    }
  });
  it("builds a snapshot from the live state with no run as well", () => {
    const store = createGameStore(memStore());
    const snap = bugSnapshot(store.getState(), { appVersion: "0.1.0", viewport: { width: 390, height: 844 }, url: "https://example.test/?dev=1" });
    expect(snap.scenarioId).toBeNull();
    expect(snap.screen).toBe("lobby");
    expect(snap.movesTaken).toEqual([]);
    expect(snap.killPitchUsed).toBeNull();
  });
});
