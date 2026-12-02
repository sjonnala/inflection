// @vitest-environment jsdom
// Iteration 3 UI: Playbook from every screen, Lobby nudge, no nested buttons, Screen 2/4/5 polish.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { createGameStore, type GameStore } from "../state/store";
import { hand } from "../state/selectors";
import type { KeyValueStore } from "../state/persistence";

afterEach(cleanup);
const kv = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
function mount(store: GameStore = createGameStore(kv())) {
  render(<StoreContext.Provider value={store}><App /></StoreContext.Provider>);
  return store;
}

describe("Operator's Playbook UI", () => {
  it("shows the Playbook button on Lobby, War Room, Backtest Lab and Post-Mortem", () => {
    const store = mount();
    expect(screen.getByTestId("nav-playbook")).toBeTruthy();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    expect(screen.getByTestId("nav-playbook")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Backtest Lab" }));
    expect(screen.getByRole("main", { name: "Backtest Lab" })).toBeTruthy();
    expect(screen.getByTestId("nav-playbook")).toBeTruthy();
    store.actions.openReview();
    fireEvent.click(screen.getByTestId("nav-playbook"));
    expect(screen.getByRole("main", { name: "Operator's Playbook" })).toBeTruthy();
  });
  it("opens over an active run and Return to War Room resumes it", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    const run = store.getState().run;
    fireEvent.click(screen.getByTestId("nav-playbook"));
    const pb = screen.getByRole("main", { name: "Operator's Playbook" });
    for (const h of ["Two kinds of case", "Three tiers of variables", "The turn loop", "Reading the Monte Carlo Lab", "Start now"]) {
      expect(within(pb).getByRole("heading", { name: h })).toBeTruthy();
    }
    expect(within(pb).getByRole("button", { name: "Return to Active Run" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("playbook-return"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
    expect(store.getState().run).toBe(run);
  });
  it("launches the guided tutorial from the Playbook", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("nav-playbook"));
    expect(screen.queryByRole("button", { name: "Return to Active Run" })).toBeNull();
    fireEvent.click(screen.getByTestId("quick-tutorial"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
    expect(store.getState().difficulty).toBe("tutorial");
    expect(screen.getByTestId("weak-signals").className).toContain("signals--highlight");
  });
  it("shows a dismissible Lobby nudge that stays dismissed", () => {
    const storage = kv();
    mount(createGameStore(storage));
    const nudge = screen.getByTestId("playbook-nudge");
    expect(nudge.textContent).toContain("New to Inflection? Read the 60-Second Playbook");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss playbook nudge" }));
    expect(screen.queryByTestId("playbook-nudge")).toBeNull();
    cleanup();
    mount(createGameStore(storage));
    expect(screen.queryByTestId("playbook-nudge")).toBeNull();
  });
});

describe("Iteration 3 QA polish in the UI", () => {
  it("never nests a button inside a button on the War Room (QA fix 6)", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    expect(document.querySelectorAll("button button").length).toBe(0);
    expect(document.querySelectorAll("article.move").length).toBeGreaterThan(0);
  });
  it("opens a concept popover from a move card without selecting the move", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    const card = document.querySelector("article.move");
    const pill = card?.querySelector(".pill > button");
    if (!(pill instanceof HTMLElement)) throw new Error("no concept pill");
    fireEvent.click(pill);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    expect(store.getState().selected).toEqual([]);
  });
  it("shows the period briefing and locked world cards on Screen 2 (QA fix 3)", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    expect(screen.getByLabelText("Period briefing").textContent).toContain("Period briefing");
    expect(screen.getByRole("region", { name: "World tape" })).toBeTruthy();
  });
  it("gives Amazon C1 T1 an advance button instead of an empty hand", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("nav-playbook"));
    fireEvent.click(screen.getByTestId("quick-gauntlet"));
    expect(store.getState().scenarioId).toBe("amazon");
    expect(screen.getByTestId("empty-hand")).toBeTruthy();
    expect(screen.getByTestId("resolve").textContent).toMatch(/^Advance to T2 · /);
  });
  it("shows assumptions and a real comparable for each resolved move (QA fix 4)", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    const pick = hand(store.getState()).find((h) => h.affordable);
    if (!pick) throw new Error("no affordable move");
    fireEvent.click(screen.getByTestId(`move-${pick.move.id}`));
    fireEvent.click(screen.getByTestId("resolve"));
    const row = screen.getByTestId(`resolved-${pick.move.id}`);
    expect(within(row).getByText("Assumptions")).toBeTruthy();
    expect(within(row).getByText("Real comparable")).toBeTruthy();
    expect(within(row).getByLabelText("Odds band")).toBeTruthy();
  });
  it("shows the Stadia briefing and a sourced comparable on a resolved move (GS-303)", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-stadia"));
    expect(screen.getByText(/Google reveals Stadia at GDC/)).toBeTruthy();
    const pick = hand(store.getState()).find((h) => h.affordable);
    if (!pick) throw new Error("no affordable move");
    fireEvent.click(screen.getByTestId(`move-${pick.move.id}`));
    fireEvent.click(screen.getByTestId("resolve"));
    const row = screen.getByTestId(`resolved-${pick.move.id}`);
    expect(within(row).getByText("Real comparable")).toBeTruthy();
    expect(within(row).getByTestId("comparable-source").textContent?.length ?? 0).toBeGreaterThan(10);
  });
  it("labels Lab tabs in plain words and renders the tornado as readable rows (QA fix 5)", async () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-quibi"));
    fireEvent.click(screen.getByRole("button", { name: "Backtest Lab" }));
    for (const n of ["Your plan", "Sourced strategy", "Real history"]) expect(screen.getByRole("button", { name: n })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Run sensitivity tornado" }));
    const t = await screen.findByTestId("tornado");
    expect(t.querySelectorAll(".tornado__row").length).toBeGreaterThan(0);
  });
  it("New run in the Lab returns to a clean War Room (QA fix 2)", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    fireEvent.click(screen.getByRole("button", { name: "Backtest Lab" }));
    fireEvent.click(screen.getByTestId("run-backtest"));
    fireEvent.click(screen.getByTestId("new-run"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
    expect(store.getState().lab.result).toBeNull();
  });
});
