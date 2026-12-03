// @vitest-environment jsdom
// GS-802 UI: the Daily Tape from the Lobby hero and the top nav (no company name before the call, Brier, reveal and
// share after it), the C-Suite Panel in the advisor drawer with its three-question budget, the quarter-end card on
// the Blind Chair desk, the incentive cards and ledger at reveal step 4 (never earlier), the Post-Mortem Panel
// Scorecard, and the grouped "revenue CU" filing summary. Every run goes through the real store and Run.step.
// Layout checks here are jsdom-only (class and CSS-rule level); the 390x844 zero-overflow check needs a browser pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { PANEL_SEAT_IDS } from "../domain/panel";
import { REFERENCE_POLICIES } from "../engine/policies";
import { pressureView } from "../state/panelSelectors";
import type { KeyValueStore } from "../state/persistence";
import { playTurn, referencePolicyName } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(): GameStore {
  const store = createGameStore(memStore(), () => new Date(2026, 11, 3, 9, 30));
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const body = (): string => document.body.textContent ?? "";
const policyOf = (id: string) => REFERENCE_POLICIES[id][referencePolicyName(id)];
const ALL_NAMES = SCENARIO_REGISTRY.map((e) => e.meta.name);

function step(store: GameStore, id: string): void {
  act(() => { playTurn(store, policyOf(id)[store.getState().run?.nextTurn ?? 0]); });
}
function playToEnd(store: GameStore, id: string): void {
  let guard = 0;
  while (!store.getState().run?.finished && guard++ < 40) step(store, id);
}
function enterBlind(store: GameStore, id: BlindCaseId): void {
  fireEvent.click(screen.getByTestId("lobby-view-archive"));
  fireEvent.click(screen.getByTestId("blind-toggle"));
  const slug = BLIND_OVERLAYS[id].codename.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  fireEvent.click(screen.getByTestId(`blind-dossier-${slug}`));
  fireEvent.click(screen.getByTestId("gate-no"));
  fireEvent.click(screen.getByTestId("posture-pivot"));
  fireEvent.change(screen.getByTestId("stance-pct"), { target: { value: "40" } });
  fireEvent.click(screen.getByTestId("stance-lock"));
  expect(store.getState().blind?.stance).toBeTruthy();
}

afterEach(() => cleanup());

describe("GS-802 Daily Tape screen", () => {
  it("opens from the Lobby hero, hides the company until the call, then scores it and shares a spoiler-free card", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("lobby-daily"));
    expect(store.getState().screen).toBe("tape");
    const tape = screen.getByTestId("daily-tape");
    expect(within(tape).getByTestId("daily-streak").textContent).toBe("0");
    for (const n of ALL_NAMES) expect(tape.textContent).not.toContain(n);
    expect((tape.textContent ?? "").replace("2026-12-03", "")).not.toMatch(/\b(19[5-9]\d|20[0-2]\d)\b/);
    expect(screen.queryByTestId("daily-result")).toBeNull();
    fireEvent.change(screen.getByTestId("daily-pct"), { target: { value: "30" } });
    fireEvent.click(screen.getByTestId("daily-submit"));
    expect(screen.getByTestId("daily-brier").textContent).toMatch(/^0\.\d\d$/);
    expect(screen.getAllByTestId("daily-reveal").length).toBe(2);
    const share = screen.getByTestId("daily-share").textContent ?? "";
    expect(share).toMatch(/^Inflection · Daily Tape #2026-12-03 · Brier 0\.\d\d · Streak 1/);
    for (const n of ALL_NAMES) expect(share).not.toContain(n);
    expect(screen.getByTestId("daily-streak").textContent).toBe("1");
    expect(screen.queryByTestId("daily-submit")).toBeNull();
    fireEvent.click(screen.getByTestId("daily-close"));
    expect(store.getState().screen).toBe("lobby");
    expect(screen.getByTestId("lobby-daily").textContent).toBe("Today's tape is in");
    expect(screen.getByTestId("nav-daily").textContent).toContain("1");
  });

  it("toggles from the top nav and returns to the screen it came from", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("nav-daily"));
    expect(screen.getByTestId("nav-daily").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("daily-tape")).toBeTruthy();
    fireEvent.click(screen.getByTestId("nav-daily"));
    expect(store.getState().screen).toBe("lobby");
    expect(screen.queryByTestId("daily-tape")).toBeNull();
  });
});

describe("GS-802 C-Suite Panel in the advisor drawer", () => {
  it("shows five sealed seats and spends the three-question budget one ask at a time", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("netflix"));
    fireEvent.click(screen.getByText("Ask the council"));
    const panel = screen.getByTestId("panel");
    for (const id of PANEL_SEAT_IDS) expect(within(panel).getByTestId(`panel-seat-${id}`).textContent).toContain("Card sealed");
    expect(within(panel).queryByTestId("incentive-cfo")).toBeNull();
    expect(screen.getByTestId("panel-left").textContent).toBe("3 of 3 questions left");
    fireEvent.change(screen.getByTestId("panel-seat-select"), { target: { value: "cfo" } });
    fireEvent.change(screen.getByTestId("panel-question-select"), { target: { value: "accounting" } });
    fireEvent.click(screen.getByTestId("panel-ask"));
    expect(screen.getByTestId("panel-answer-cfo-accounting")).toBeTruthy();
    expect(screen.getByTestId("panel-left").textContent).toBe("2 of 3 questions left");
    expect(screen.getByTestId("panel-ask").textContent).toBe("Asked");
    expect((screen.getByTestId("panel-ask") as HTMLButtonElement).disabled).toBe(true);
    for (const [seat, q] of [["ceo", "downside"], ["short_seller", "incentive"]] as const) {
      fireEvent.change(screen.getByTestId("panel-seat-select"), { target: { value: seat } });
      fireEvent.change(screen.getByTestId("panel-question-select"), { target: { value: q } });
      fireEvent.click(screen.getByTestId("panel-ask"));
    }
    expect(screen.getByTestId("panel-left").textContent).toBe("0 of 3 questions left");
    fireEvent.change(screen.getByTestId("panel-seat-select"), { target: { value: "audit_chair" } });
    expect((screen.getByTestId("panel-ask") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("GS-802 Blind Chair: quarter-end, reveal step 4 and the scorecard", () => {
  it("books a quarter-end close, keeps cards and ledger off steps 1-3, opens them at step 4, and leaves no real name live", () => {
    const store = mountApp();
    enterBlind(store, "blockbuster");
    let guard = 0;
    while (!pressureView(store.getState()) && guard++ < 30) step(store, "blockbuster");
    const card = screen.getByTestId("quarter-end");
    for (const n of ALL_NAMES) expect(card.textContent).not.toContain(n);
    fireEvent.click(screen.getByTestId("quarter-end-pull_forward"));
    expect(screen.getByTestId("quarter-end-booked").textContent).toContain("Pull forward");
    expect(screen.queryByTestId("quarter-end-report_clean")).toBeNull();
    fireEvent.click(screen.getByText("Ask the council"));
    expect(screen.getByTestId("panel")).toBeTruthy();
    for (const n of BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].reveal.realName)) expect(body()).not.toContain(n);
    playToEnd(store, "blockbuster");
    expect(store.getState().screen).toBe("review");
    expect(screen.queryByTestId("panel-scorecard")).toBeNull();
    for (let i = 1; i <= 3; i++) {
      expect(screen.queryByTestId("ledger-reveal")).toBeNull();
      expect(screen.queryByTestId("incentive-ceo")).toBeNull();
      fireEvent.click(screen.getByTestId("reveal-next"));
    }
    expect(screen.getByTestId("blind-reveal").getAttribute("data-step")).toBe("4");
    expect(screen.getByTestId("ledger-reveal")).toBeTruthy();
    for (const id of PANEL_SEAT_IDS) expect(screen.getByTestId(`incentive-${id}`)).toBeTruthy();
    expect(screen.getByTestId("ledger-lines").textContent).toMatch(/Pull forward/);
    expect(screen.getByTestId("ledger-cost").textContent).toMatch(/Market trust -\d+/);
    while (screen.queryByTestId("reveal-next")) fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("panel-scorecard")).toBeTruthy();
  });

  it("puts the incentive cards behind the Post-Mortem scorecard toggle once an open run ends", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("quibi"));
    playToEnd(store, "quibi");
    const toggle = screen.getByTestId("scorecard-toggle") as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
    expect(screen.queryByTestId("incentive-cfo")).toBeNull();
    for (const id of PANEL_SEAT_IDS) expect(screen.getByTestId(`scorecard-${id}`)).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    for (const id of PANEL_SEAT_IDS) expect(screen.getByTestId(`incentive-${id}`)).toBeTruthy();
  });
});

describe("GS-802 polish and layout (jsdom-level)", () => {
  it("keeps each filing fact on one line so the revenue figure never splits from its label", () => {
    const store = mountApp();
    enterBlind(store, "nokia");
    step(store, "nokia");
    const revenue = screen.getAllByTestId("filing-revenue")[0];
    expect(revenue.className).toBe("filing__fact");
    expect(revenue.textContent).toMatch(/^revenue \S/);
    expect(revenue.parentElement?.className).toBe("filing__summary");
  });

  it("ships the layout rules the new screens depend on, with no raw values", () => {
    const css = readFileSync(join(__dirname, "../styles/app.css"), "utf8");
    for (const sel of [".filing__fact", ".filing__summary", ".cross-exam", ".daily-cta", ".quarter-end__options", ".incentive-grid"]) expect(css).toContain(sel);
    expect(css).toMatch(/\.filing__fact\s*\{[^}]*white-space:\s*nowrap/);
  });
});
