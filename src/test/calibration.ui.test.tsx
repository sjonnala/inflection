// @vitest-environment jsdom
// GS-601 UI: the optional survival forecast (presets, slider, skip), the Post-Mortem and Backtest Lab Calibration
// Scorecard, the Lobby track record and the calibration block in the ?dev=1 Copy Bug Snapshot. Runs are played through
// the real store with playDriver, never faked.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { REFERENCE_POLICIES } from "../engine/policies";
import { STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { playTurn, referencePolicyName } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(seed?: string): KeyValueStore {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(store: GameStore = createGameStore(memStore())): GameStore {
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
function playToEnd(store: GameStore, id: string): void {
  const policy = REFERENCE_POLICIES[id]?.[referencePolicyName(id)] ?? {};
  for (let g = 0; g < 64; g++) {
    const run = store.getState().run;
    if (!run || run.finished) return;
    act(() => playTurn(store, policy[run.nextTurn]));
  }
}
const setUrl = (search: string): void => window.history.replaceState(null, "", `/inflection/${search}`);

beforeEach(() => setUrl(""));
afterEach(() => {
  cleanup();
  setUrl("");
});

describe("survival forecast prompt (War Room)", () => {
  it("shows five presets, locks with one click and can be changed until the first turn", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-netflix"));
    expect(screen.getByTestId("forecast")).toBeTruthy();
    for (const p of [10, 25, 50, 75, 90]) expect(screen.getByTestId(`forecast-preset-${p}`).textContent).toBe(`${p}%`);
    fireEvent.click(screen.getByTestId("forecast-preset-75"));
    expect(store.getState().forecast).toEqual({ status: "locked", pct: 75 });
    expect(screen.getByTestId("forecast-state").textContent).toContain("75%");
    expect(screen.getByTestId("forecast-metric").textContent).toBe("75%");
    fireEvent.click(screen.getByTestId("forecast-change"));
    expect(screen.getByTestId("forecast-preset-75").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("resolve"));
    expect(screen.queryByTestId("forecast")).toBeNull();
    expect(store.getState().forecast).toEqual({ status: "skipped", pct: null });
  });
  it("locks a custom slider value", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    fireEvent.change(screen.getByTestId("forecast-slider"), { target: { value: "37" } });
    expect(screen.getByTestId("forecast-lock").textContent).toBe("Lock 37%");
    fireEvent.click(screen.getByTestId("forecast-lock"));
    expect(store.getState().forecast).toEqual({ status: "locked", pct: 37 });
  });
  it("skips in one click and never blocks the turn", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-fedex"));
    fireEvent.click(screen.getByTestId("forecast-skip"));
    expect(screen.getByTestId("forecast-state").textContent).toBe("Skipped this run.");
    expect((screen.getByTestId("resolve") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("resolve"));
    expect(store.getState().run?.turns.length).toBe(1);
  });
});

describe("Calibration Scorecard and track record", () => {
  it("renders on the Post-Mortem and in the Backtest Lab after a forecast run", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-netflix"));
    fireEvent.click(screen.getByTestId("forecast-preset-75"));
    playToEnd(store, "netflix");
    act(() => store.actions.openReview());
    const card = screen.getByTestId("calibration-scorecard");
    expect(card.textContent).toContain("Your forecast");
    expect(screen.getByTestId("calib-forecast").textContent).toBe("75%");
    expect(screen.getByTestId("calib-brier").textContent).toMatch(/^\d\.\d{3}$/);
    expect(screen.getByTestId("calib-engine").textContent).toMatch(/^\d+\.\d%$/);
    expect(card.textContent).toMatch(/Well-Calibrated|Overconfident|Underconfident/);
    act(() => store.actions.openLab());
    expect(screen.getByTestId("calibration-scorecard")).toBeTruthy();
    act(() => store.actions.goLobby());
    expect(screen.getByTestId("track-record").textContent).toContain("1 forecast");
  });
  it("shows a hint instead of a scorecard when the forecast was skipped, and no Lobby strip", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-reader"));
    fireEvent.click(screen.getByTestId("forecast-skip"));
    playToEnd(store, "reader");
    act(() => store.actions.openReview());
    expect(screen.queryByTestId("calibration-scorecard")).toBeNull();
    expect(screen.getByTestId("calibration-none")).toBeTruthy();
    act(() => store.actions.goLobby());
    expect(screen.queryByTestId("track-record")).toBeNull();
  });
  it("loads the Lobby track record from a v2 save", () => {
    const v2 = readFileSync(join(__dirname, "fixtures", "save-v2.json"), "utf8");
    mountApp(createGameStore(memStore(v2)));
    const strip = screen.getByTestId("track-record");
    expect(strip.textContent).toContain("3 forecasts");
    expect(strip.textContent).toContain("1 survived");
    expect(screen.getByTestId("track-brier").textContent).toMatch(/^\d\.\d{3}$/);
  });
});

describe("Copy Bug Snapshot (?dev=1)", () => {
  it("includes the calibration summary", async () => {
    setUrl("?dev=1");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const v2 = readFileSync(join(__dirname, "fixtures", "save-v2.json"), "utf8");
    const store = mountApp(createGameStore(memStore(v2)));
    act(() => store.actions.openScenario("tesla"));
    act(() => store.actions.lockForecast(55));
    fireEvent.click(screen.getByTestId("dev-toggle"));
    await act(async () => { fireEvent.click(screen.getByTestId("dev-copy")); });
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as { calibration: { forecast: unknown; history: { count: number; bias: string } } };
    expect(payload.calibration.forecast).toEqual({ status: "locked", pct: 55 });
    expect(payload.calibration.history.count).toBe(3);
    expect(["Well-Calibrated", "Overconfident", "Underconfident"]).toContain(payload.calibration.history.bias);
    Reflect.deleteProperty(navigator, "clipboard");
  });
});
