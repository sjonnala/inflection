// @vitest-environment jsdom
// GS-801 UI: the Lobby Blind Chair toggle and BLIND-READY badges, the disguised War Room (Recognition Gate, sealed
// stance, Forensic Bench, no real-history line, no fed funds), the 7-step outcome-first reveal, and the Identifying
// Industries drill behind the top-nav Forensic Drill button. Every run is driven through the real store and Run.step.
// Layout checks here are jsdom-only (class and CSS-rule level); real 1440/1024/390 overflow needs a browser pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { getScenario } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { LINEUP, type ColumnId } from "../domain/industryLineup";
import { REFERENCE_POLICIES } from "../engine/policies";
import type { KeyValueStore } from "../state/persistence";
import { playTurn, referencePolicyName } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(): GameStore {
  const store = createGameStore(memStore());
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const body = (): string => document.body.textContent ?? "";
/** Page text without the identity-bet picker, whose options list every playable case by name on purpose. */
const bodyNoBet = (): string => {
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-testid='identity-bet']").forEach((n) => n.remove());
  return clone.textContent ?? "";
};
const realNames = BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].reveal.realName);

function playToEnd(store: GameStore, id: BlindCaseId): void {
  const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
  let guard = 0;
  act(() => {
    while (!store.getState().run?.finished && guard++ < 40) playTurn(store, policy[store.getState().run?.nextTurn ?? 0]);
  });
}

function enterBlind(store: GameStore, id: BlindCaseId): void {
  fireEvent.click(screen.getByTestId("lobby-view-archive"));
  fireEvent.click(screen.getByTestId("blind-toggle"));
  const codename = BLIND_OVERLAYS[id].codename;
  const slug = codename.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  fireEvent.click(screen.getByTestId(`blind-dossier-${slug}`));
  expect(store.getState().screen).toBe("war");
}

afterEach(() => cleanup());

describe("GS-801 Lobby", () => {
  it("badges all fifteen blind-ready cases and swaps the grid for fifteen disguised dossiers with no real names (GS-806)", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-view-archive"));
    for (const id of BLIND_CASE_IDS) expect(within(screen.getByTestId(`scenario-${id}`)).getByText("BLIND-READY")).toBeTruthy();
    // GS-806: Pack #3 closes the set, so every archive case now carries the badge (uber was the last unbadged case).
    expect(within(screen.getByTestId("scenario-uber")).getByText("BLIND-READY")).toBeTruthy();
    fireEvent.click(screen.getByTestId("blind-toggle"));
    expect(screen.getByTestId("blind-toggle").getAttribute("aria-pressed")).toBe("true");
    const grid = screen.getByLabelText("Blind dossiers");
    expect(within(grid).getAllByText("BLIND-READY")).toHaveLength(BLIND_CASE_IDS.length);
    expect(BLIND_CASE_IDS).toHaveLength(15);
    for (const n of realNames) expect(grid.textContent).not.toContain(n);
    expect(screen.queryByTestId("scenario-uber")).toBeNull();
    expect(screen.getByTestId("blind-stats-blind").textContent).toContain("runs 0");
  });
});

describe("GS-801 disguised War Room", () => {
  it("gates on recognition, seals the stance, opens the bench and never shows the company, its years or real move ids", () => {
    const store = mountApp();
    enterBlind(store, "blockbuster");
    const o = BLIND_OVERLAYS.blockbuster;
    expect(screen.getByTestId("recognition-gate")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(o.codename);
    expect(body()).not.toMatch(/Fed funds/);
    expect(screen.queryByTestId("forecast")).toBeNull();
    fireEvent.click(screen.getByTestId("resolve"));
    expect(store.getState().run?.turns).toHaveLength(0);
    expect(body()).toContain("Answer the Recognition Gate first.");
    fireEvent.click(screen.getByTestId("gate-no"));
    expect(screen.getByTestId("stance-panel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("posture-pivot"));
    fireEvent.change(screen.getByTestId("stance-pct"), { target: { value: "35" } });
    fireEvent.click(screen.getByTestId("stance-lock"));
    expect(screen.getByTestId("stance-sealed").textContent).toContain("35%");
    expect(screen.getByTestId("hours-left").textContent).toBe("4 of 4 left");
    fireEvent.click(screen.getByTestId("tool-dupont"));
    expect(screen.getByTestId("tool-result-dupont").textContent).toMatch(/ROE/);
    expect(screen.getByTestId("hours-left").textContent).toBe("3 of 4 left");
    const text = body();
    for (const n of realNames) expect(text).not.toContain(n);
    for (const t of o.tellInventory) expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
    for (const m of getScenario("blockbuster").moves) expect(screen.queryByText(m.id, { exact: true })).toBeNull();
    const cards = document.querySelectorAll("[data-testid^='move-'] .row > .num.muted");
    expect(cards.length).toBeGreaterThan(0);
    for (const c of Array.from(cards)) expect(c.textContent).toMatch(/^M\d+$/);
    expect(text).toMatch(/CU /);
    expect(document.querySelector(".chart path.history")?.getAttribute("d") ?? "").toBe("");
    expect(screen.getByTestId("macro-blind")).toBeTruthy();
    fireEvent.click(screen.getByTestId("ethics-flag"));
    expect(store.getState().blind?.ethicsFlags).toHaveLength(1);
  });
});

describe("GS-801 outcome-first reveal", () => {
  it("shows the receipt, then the REAL outcome and Brier, and names the company only at step 3", () => {
    const store = mountApp();
    enterBlind(store, "nokia");
    fireEvent.click(screen.getByTestId("gate-no"));
    fireEvent.click(screen.getByTestId("stance-lock"));
    playToEnd(store, "nokia");
    act(() => store.actions.openReview());
    const name = BLIND_OVERLAYS.nokia.reveal.realName;
    expect(screen.getByTestId("reveal-receipt")).toBeTruthy();
    expect(bodyNoBet()).not.toContain(name);
    expect(screen.queryByText("Eight lenses")).toBeNull();
    fireEvent.change(screen.getByTestId("identity-bet"), { target: { value: "nokia" } });
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("real-brier")).toBeTruthy();
    expect(screen.getByTestId("model-brier")).toBeTruthy();
    expect(bodyNoBet()).not.toContain(name);
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("reveal-name").textContent).toContain(name);
    expect(body()).toContain("Identity bet correct");
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("reveal-translation").textContent).toContain(BLIND_OVERLAYS.nokia.codename);
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("reveal-percentile")).toBeTruthy();
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("share-card").textContent).not.toContain(name);
    fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("reveal-debrief")).toBeTruthy();
    expect(screen.queryByTestId("reveal-next")).toBeNull();
    expect(screen.getByText("Eight lenses")).toBeTruthy();
    expect(screen.getByTestId("stamp")).toBeTruthy();
  });
});

describe("GS-801 Identifying Industries drill", () => {
  it("opens from the top nav, checks only triples without naming the miss, and opens the key at 9 of 9", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("nav-drill"));
    expect(store.getState().screen).toBe("drill");
    expect(screen.getAllByRole("columnheader")).toHaveLength(10);
    const pick = (c: ColumnId, v: string) => fireEvent.change(screen.getByTestId(`lineup-pick-${c}`), { target: { value: v } });
    const ans = Object.fromEntries(LINEUP.map((c) => [c.id, c.industryId])) as Record<ColumnId, string>;
    pick("A", ans.B);
    pick("B", ans.A);
    expect((screen.getByTestId("lineup-check") as HTMLButtonElement).disabled).toBe(true);
    pick("C", ans.C);
    fireEvent.click(screen.getByTestId("lineup-check"));
    expect(screen.getByTestId("lineup-message").textContent).toBe("Not all three match.");
    expect(screen.queryByTestId("lineup-locked-A")).toBeNull();
    pick("A", ans.A);
    pick("B", ans.B);
    fireEvent.click(screen.getByTestId("lineup-check"));
    expect(screen.getByTestId("lineup-locked-C")).toBeTruthy();
    expect(screen.getByTestId("lineup-locked-count").textContent).toBe("3 of 9 locked");
    for (const g of [["D", "E", "F"], ["G", "H", "I"]] as ColumnId[][]) {
      for (const c of g) pick(c, ans[c]);
      fireEvent.click(screen.getByTestId("lineup-check"));
    }
    expect(screen.getByTestId("signature-key").textContent).toContain("+150 XP");
    fireEvent.click(screen.getByTestId("nav-drill"));
    expect(store.getState().screen).toBe("lobby");
  });

  it("keeps wide tables in scroll wrappers and lets the top nav wrap (jsdom: CSS rules only)", () => {
    const css = readFileSync(join(__dirname, "..", "styles", "app.css"), "utf8");
    expect(css).toMatch(/\.table-wrap \{[^}]*overflow-x: auto/);
    expect(css).toMatch(/@media \(max-width: 639px\) \{\s*\.nav \{ flex-wrap: wrap/);
    mountApp();
    fireEvent.click(screen.getByTestId("nav-drill"));
    expect(screen.getByTestId("lineup-table").className).toBe("table-wrap");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getByTestId("nav-drill").textContent).toBe("Forensic Drill");
  });
});
