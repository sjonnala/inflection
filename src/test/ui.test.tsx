// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { createGameStore, type GameStore } from "../state/store";
import type { KeyValueStore } from "../state/persistence";

afterEach(cleanup);
const kv = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
function mount(store: GameStore = createGameStore(kv())) {
  render(<StoreContext.Provider value={store}><App /></StoreContext.Provider>);
  return store;
}

describe("UI smoke", () => {
  it("renders the lobby with all fifteen scenario cards and the track filter", () => {
    mount();
    expect(screen.getByRole("heading", { name: "Inflection" })).toBeTruthy();
    for (const id of ["reader", "quibi", "amazon", "fedex", "uber", "stadia", "netflix", "apple", "nokia", "glass", "blockbuster", "tesla", "airbnb", "chegg", "duolingo"]) expect(screen.getByTestId(`scenario-${id}`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Contrarian Gauntlets (8)" }));
    expect(screen.queryByTestId("scenario-reader")).toBeNull();
    expect(screen.getByTestId("scenario-amazon")).toBeTruthy();
  });
  it("shows no locked preview cards: Uber and Stadia are playable (GS-303)", () => {
    mount();
    expect(screen.queryByText("Locked preview")).toBeNull();
    for (const id of ["uber", "stadia"]) expect(screen.getByTestId(`scenario-${id}`).getAttribute("aria-disabled")).toBe("false");
    expect(within(screen.getByTestId("scenario-stadia")).getByText("Corporate GM")).toBeTruthy();
    fireEvent.click(screen.getByTestId("scenario-uber"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
  });
  it("opens the War Room with telemetry, a hand and radical badges", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
    expect(screen.getByTestId("meter")).toBeTruthy();
    expect(screen.getAllByText("Radical bet").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Resolve Turn (d100)" })).toBeTruthy();
  });
  it("renders the advisor drawer over the still-visible War Room with a 2x2 selector", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    fireEvent.click(screen.getByRole("button", { name: "Ask the council" }));
    expect(screen.getByTestId("scrim").className).toBe("scrim");
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
    const group = screen.getByRole("group", { name: "Choose an advisor" });
    expect(group.className).toBe("advisors");
    expect(within(group).getAllByRole("button")).toHaveLength(4);
    expect(screen.getByText(/No Look-Ahead — .* Knowledge Only/)).toBeTruthy();
    fireEvent.click(within(group).getByRole("button", { name: "CFO" }));
    expect(screen.getByText(/My recommendation/)).toBeTruthy();
  });
  it("resolves a turn and shows the d100 panel", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    fireEvent.click(screen.getByTestId("resolve"));
    expect(screen.getByRole("dialog", { name: "Turn resolution" })).toBeTruthy();
  });
  it("reaches the kill review with a stamp and drill export", () => {
    const store = mount();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    let guard = 0;
    while (!store.getState().run?.finished && guard++ < 40) {
      fireEvent.click(screen.getByTestId("resolve"));
      if (!store.getState().run?.finished) fireEvent.click(screen.getByRole("button", { name: "Next turn" }));
    }
    fireEvent.click(within(screen.getByRole("dialog", { name: "Turn resolution" })).getByRole("button", { name: "Open the post-mortem" }));
    expect(screen.getByTestId("stamp").textContent).toMatch(/PRODUCT TERMINATED|SURVIVED/);
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(screen.getByTestId("drill-json").textContent).toContain("gym-gs-reader-01");
  });
  it("runs the Backtest Lab from the War Room", () => {
    mount();
    fireEvent.click(screen.getByTestId("scenario-quibi"));
    fireEvent.click(screen.getByRole("button", { name: "Backtest Lab" }));
    fireEvent.click(screen.getByRole("button", { name: "Sourced strategy" }));
    fireEvent.click(screen.getByTestId("run-backtest"));
    expect(screen.getByTestId("survival").textContent).toBe("21.3%");
  });
});
