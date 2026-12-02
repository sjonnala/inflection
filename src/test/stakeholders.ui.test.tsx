// @vitest-environment jsdom
// GS-704 UI: the War Room Stakeholder Trust strip, the upgraded Council drawer (three memos with concept pills that
// pay +15 XP on a first review), stakeholders in the ?dev=1 Bug Snapshot, and the 390px nav and Codex drawer fixes.
// Every run is driven through the real store.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import type { KeyValueStore } from "../state/persistence";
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

describe("GS-704 War Room Stakeholder Trust strip", () => {
  it("shows four stakeholders with trust meters and stance tags, neutral 60 in Pure Benchmark", () => {
    const store = mountApp();
    act(() => store.actions.setSimulationMode("pure_benchmark"));
    act(() => store.actions.openScenario("tesla"));
    const strip = screen.getByTestId("stakeholder-strip");
    const meters = within(strip).getAllByRole("meter");
    expect(meters).toHaveLength(4);
    for (const m of meters) expect(m.getAttribute("aria-valuenow")).toBe("60");
    expect(within(strip).getByText("Board Chair")).toBeTruthy();
    expect(within(strip).getAllByText("Supportive")).toHaveLength(4);
  });

  it("uses corporate titles and shows the last turn's shift after a resolved turn", () => {
    const store = mountApp();
    act(() => store.actions.selectRole("corporate_gm"));
    act(() => store.actions.openScenario("reader"));
    expect(screen.getByText("Executive Sponsor")).toBeTruthy();
    expect(screen.getByText("Customers & Ecosystem")).toBeTruthy();
    act(() => { store.actions.resolveTurn(); });
    act(() => store.actions.dismissResolution());
    const deltas = screen.getAllByTestId(/^stakeholder-delta-/);
    expect(deltas.length).toBeGreaterThan(0);
    for (const d of deltas) expect(d.textContent).toMatch(/^[+-]\d+$/);
    const shifts = store.events.getHistory().filter((e) => e.type === "STAKEHOLDER_SHIFT");
    expect(shifts).toHaveLength(deltas.length);
  });
});

describe("GS-704 Council drawer", () => {
  it("renders three conflicting memos whose concept pills open a popover and pay +15 XP once", () => {
    const store = mountApp();
    act(() => store.actions.selectRole("growth_strategist"));
    act(() => store.actions.openScenario("netflix"));
    fireEvent.click(screen.getByRole("button", { name: "Ask the council" }));
    const brief = screen.getByTestId("council-brief");
    for (const seat of ["board", "finance", "strategy"]) expect(within(brief).getByTestId(`council-memo-${seat}`)).toBeTruthy();
    expect(screen.getByTestId("council-conflict").textContent).toMatch(/Finance backs .+, Strategy presses/);
    const pill = within(screen.getByTestId("council-memo-board")).getAllByRole("button")[0];
    const before = store.getState().save.slots[store.getState().save.activeSlotId].progression.totalXp;
    fireEvent.click(pill);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    const reviewed = store.events.getHistory().filter((e) => e.type === "CONCEPT_REVIEWED");
    expect(reviewed).toHaveLength(1);
    const after = store.getState().save.slots[store.getState().save.activeSlotId].progression.totalXp;
    expect(after - before).toBe(15);
    // The four-advisor consults still sit below the memos.
    expect(screen.getByRole("group", { name: "Choose an advisor" })).toBeTruthy();
  });
});

describe("GS-704 ?dev=1 Bug Snapshot", () => {
  it("includes the four trust scores and stances", async () => {
    setUrl("?dev=1");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const store = mountApp();
    act(() => store.actions.selectRole("turnaround_cfo"));
    act(() => store.actions.openScenario("apple"));
    fireEvent.click(screen.getByTestId("dev-toggle"));
    await act(async () => { fireEvent.click(screen.getByTestId("dev-copy")); });
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as {
      stakeholders: { trust: Record<string, number>; stances: Record<string, string> } | null;
    };
    expect(Object.keys(payload.stakeholders?.trust ?? {})).toEqual(["board_chair", "cfo", "product_lead", "market_investors"]);
    expect(Object.keys(payload.stakeholders?.stances ?? {})).toHaveLength(4);
    for (const v of Object.values(payload.stakeholders?.trust ?? {})) expect(v >= 0 && v <= 100).toBe(true);
    Reflect.deleteProperty(navigator, "clipboard");
  });
});

describe("GS-704 390px polish carried over from GS-703 QA", () => {
  it("gives the Codex drawer its own viewport-capped class and keeps the nav in one wrapping row", () => {
    const store = mountApp();
    act(() => store.actions.openCodex());
    expect(screen.getByRole("dialog", { name: "Framework Codex" }).className).toContain("drawer--codex");
    expect(screen.getByRole("navigation", { name: "Primary" }).className).toBe("nav");
    // jsdom does no layout, so the rules themselves are checked; a real 390x844 browser pass is still owed.
    const css = readFileSync(join(__dirname, "..", "styles", "app.css"), "utf8");
    expect(css).toMatch(/\.drawer--codex \{ max-width: 100vw; width: min\(100vw, 520px\); \}/);
    expect(css).toMatch(/@media \(max-width: 639px\) \{\s*\.nav \{ flex-wrap: wrap;/);
  });
});
