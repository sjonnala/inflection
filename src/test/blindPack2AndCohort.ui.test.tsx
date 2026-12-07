// @vitest-environment jsdom
// GS-805 UI: ?blind=<alias>&role=<roleId> invites boot straight into a disguised Blind Chair run with no real name on
// screen, in the title or in any ARIA label (Panel v2 testimony and the Forensic Bench included) for the five Pack #2
// dossiers; Copy blind invite link sits beside each BLIND-READY dossier and on the reveal's share step without nesting
// interactive elements; and the Cohort Compare drawer opens from the Lobby, the reveal and the Daily Tape, loads the
// sample classroom and ranks it live. Every run is driven through the real store and Run.step.
// Layout checks here are jsdom-only (class and CSS-rule level); real 1440/1024/390 overflow needs a browser pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { blindAlias } from "../domain/blindLink";
import { findLeaks } from "../engine/masking";
import { REFERENCE_POLICIES } from "../engine/policies";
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
function visit(search: string): void {
  window.history.replaceState({}, "", `/inflection/${search}`);
}
const PACK2: readonly BlindCaseId[] = ["chegg", "duolingo", "netflix", "tesla", "airbnb"];
const ALL_TELLS = [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_CASE_IDS.flatMap((id) => BLIND_OVERLAYS[id].tellInventory)])];
const YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;
const slug = (id: BlindCaseId): string => blindAlias(BLIND_OVERLAYS[id].codename);
/** Page text without the identity-bet picker, whose options list every playable case by name on purpose. */
const bodyNoBet = (): string => {
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-testid='identity-bet']").forEach((n) => n.remove());
  return clone.textContent ?? "";
};
const ariaLabels = (): string[] => Array.from(document.querySelectorAll("[aria-label]"))
  .filter((n) => !n.closest("[data-testid='identity-bet']"))
  .map((n) => n.getAttribute("aria-label") ?? "");
function playToEnd(store: GameStore, id: BlindCaseId): void {
  const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
  let guard = 0;
  act(() => {
    while (!store.getState().run?.finished && guard++ < 40) playTurn(store, policy[store.getState().run?.nextTurn ?? 0]);
  });
}
function sealStance(): void {
  fireEvent.click(screen.getByTestId("gate-no"));
  fireEvent.click(screen.getByTestId("posture-pivot"));
  fireEvent.change(screen.getByTestId("stance-pct"), { target: { value: "40" } });
  fireEvent.click(screen.getByTestId("stance-lock"));
}

afterEach(() => {
  cleanup();
  visit("");
  vi.unstubAllGlobals();
});

describe("GS-805 ?blind= deep links", () => {
  it.each(PACK2)("%s boots straight into Blind Chair from its codename alias with no real name anywhere on screen or in ARIA", (id) => {
    visit(`?blind=${slug(id)}&role=turnaround_cfo`);
    const store = mountApp();
    const s = store.getState();
    expect(s.blindMode).toBe(true);
    expect(s.scenarioId).toBe(id);
    expect(s.screen).toBe("war");
    expect(s.profile.roleId).toBe("turnaround_cfo");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(BLIND_OVERLAYS[id].codename);
    expect(screen.getByTestId("recognition-gate")).toBeTruthy();
    expect(window.location.search).not.toContain(id === "fedex" ? "fedex" : `=${id}`);
    sealStance();
    act(() => { playTurn(store, REFERENCE_POLICIES[id][referencePolicyName(id)][0]); });
    for (const t of ["dupont", "altman_z"]) {
      const b = screen.queryByTestId(`tool-${t}`) as HTMLButtonElement | null;
      if (b && !b.disabled) fireEvent.click(b);
    }
    expect(document.querySelectorAll("[data-testid^='tool-result-']").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Ask the council"));
    const panel = screen.getByTestId("panel");
    fireEvent.change(within(panel).getByTestId("panel-seat-select"), { target: { value: "cfo" } });
    fireEvent.change(within(panel).getByTestId("panel-question-select"), { target: { value: "accounting" } });
    fireEvent.click(within(panel).getByTestId("panel-ask"));
    expect(screen.getByTestId("panel-answer-cfo-accounting")).toBeTruthy();
    const strings = [bodyNoBet(), ...ariaLabels(), document.title];
    expect(findLeaks(strings, ALL_TELLS)).toEqual([]);
    for (const str of strings) expect(str).not.toMatch(YEAR);
  });

  it("ignores a link that names a real case id, so a URL can never carry the company", () => {
    visit("?blind=netflix");
    const store = mountApp();
    expect(store.getState().screen).toBe("lobby");
    expect(store.getState().blindMode).toBe(false);
  });

  it("launches once per store, so a remount does not reopen the dossier over a run in progress", () => {
    visit(`?blind=${slug("airbnb")}`);
    const store = mountApp();
    sealStance();
    act(() => { playTurn(store, REFERENCE_POLICIES.airbnb[referencePolicyName("airbnb")][0]); });
    const turns = store.getState().run?.turns.length ?? 0;
    expect(turns).toBe(1);
    cleanup();
    render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
    expect(store.getState().run?.turns.length).toBe(turns);
  });
});

describe("GS-805 Copy blind invite link", () => {
  it("sits beside every BLIND-READY dossier as a sibling control and copies a spoiler-free link", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const store = mountApp();
    act(() => store.actions.selectRole("growth_strategist"));
    fireEvent.click(screen.getByTestId("lobby-view-archive"));
    fireEvent.click(screen.getByTestId("blind-toggle"));
    const grid = screen.getByLabelText("Blind dossiers");
    const cards = grid.querySelectorAll(".card--dossier");
    expect(cards).toHaveLength(BLIND_CASE_IDS.length);
    for (const c of Array.from(cards)) {
      expect(c.tagName).toBe("ARTICLE");
      expect(c.querySelectorAll("button button, button a, a button")).toHaveLength(0);
      expect(c.querySelectorAll("button")).toHaveLength(2);
    }
    for (const id of BLIND_CASE_IDS) {
      const btn = screen.getByTestId(`blind-invite-${slug(id)}`);
      const url = btn.getAttribute("data-invite") ?? "";
      expect(url).toMatch(new RegExp(`\\?blind=${slug(id)}&role=growth_strategist$`));
      expect(findLeaks([url.replace(/[-/?=&.:]/g, " ")], ALL_TELLS)).toEqual([]);
      expect(btn.getAttribute("aria-label")).toBe(`Copy blind invite link for ${BLIND_OVERLAYS[id].codename}`);
    }
    await act(async () => { fireEvent.click(screen.getByTestId(`blind-invite-${slug("tesla")}`)); });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?blind=voltline-automotive-inc&role=growth_strategist"));
    expect(screen.getByTestId(`blind-invite-${slug("tesla")}`).textContent).toBe("Invite link copied");
    fireEvent.click(screen.getByTestId(`blind-dossier-${slug("tesla")}`));
    expect(store.getState().scenarioId).toBe("tesla");
  });

  it("shows the link to copy by hand when the clipboard is unavailable", () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-view-archive"));
    fireEvent.click(screen.getByTestId("blind-toggle"));
    fireEvent.click(screen.getByTestId(`blind-invite-${slug("chegg")}`));
    expect(screen.getByTestId(`blind-invite-${slug("chegg")}-url`).textContent).toMatch(/\?blind=summit-study-systems$/);
  });

  it("appears on the reveal's share step with the Cohort Compare entry point", () => {
    visit(`?blind=${slug("duolingo")}`);
    const store = mountApp();
    sealStance();
    playToEnd(store, "duolingo");
    act(() => store.actions.openReview());
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByTestId("reveal-next"));
    expect(screen.getByTestId("share-card").textContent).toMatch(/Identity bet none/);
    expect(screen.getByTestId("reveal-invite").getAttribute("data-invite")).toMatch(/\?blind=polyglot-pulse-inc$/);
    fireEvent.click(screen.getByTestId("reveal-cohort"));
    expect(screen.getByRole("dialog", { name: "Cohort Compare" })).toBeTruthy();
  });
});

describe("GS-805 Cohort Compare drawer", () => {
  it("opens from the Lobby, loads the sample classroom and ranks it by REAL Brier", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-cohort"));
    const dialog = screen.getByRole("dialog", { name: "Cohort Compare" });
    expect(within(dialog).queryByTestId("cohort-board")).toBeNull();
    expect(within(dialog).getByTestId("cohort-status").textContent).toContain("paste at least 2");
    fireEvent.click(within(dialog).getByTestId("cohort-sample"));
    expect(within(dialog).getByTestId("cohort-status").textContent).toBe("4 valid cards.");
    expect(within(dialog).getByTestId("cohort-mean").textContent).toBe("0.155");
    expect(within(dialog).getByTestId("cohort-spread").textContent).toBe("0.350");
    const order = [1, 2, 3, 4].map((r) => within(dialog).getByTestId(`cohort-row-${r}`).textContent ?? "");
    expect(order.map((t) => t.match(/^\d(\w+)/)?.[1])).toEqual(["Chen", "Ana", "Dara", "Ben"]);
    expect(order[0]).toContain("Historian");
    expect(order[2]).toContain("Daily Tape");
    expect(within(dialog).getByTestId("cohort-strip").querySelectorAll(".cohort-strip__dot")).toHaveLength(4);
    expect(findLeaks([dialog.textContent?.replace(/#\d{4}-\d{2}-\d{2}/g, "") ?? ""], ALL_TELLS)).toEqual([]);
    fireEvent.click(within(dialog).getByTestId("cohort-close"));
    expect(screen.queryByRole("dialog", { name: "Cohort Compare" })).toBeNull();
  });

  it("updates live as cards are pasted and lists ignored lines", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-cohort"));
    const input = screen.getByTestId("cohort-input");
    fireEvent.change(input, { target: { value: "hello there, this line is much too long to be a participant label\nInflection · Daily Tape #2026-12-01 · Brier 0.30 · Streak 1" } });
    expect(screen.getByTestId("cohort-status").textContent).toBe("1 valid card, 1 ignored · paste at least 2 to compare.");
    expect(screen.getByTestId("cohort-rejected").textContent).toContain("Line 1");
    fireEvent.change(input, { target: { value: `${(input as HTMLTextAreaElement).value}\n\nName: Kai\nInflection · Daily Tape #2026-12-02 · Brier 0.10 · Streak 3` } });
    expect(screen.getByTestId("cohort-row-1").textContent).toContain("Kai");
    expect(screen.getByTestId("cohort-spread").textContent).toBe("0.200");
    fireEvent.click(screen.getByTestId("cohort-clear"));
    expect(screen.queryByTestId("cohort-board")).toBeNull();
  });

  it("opens from the Daily Tape share row", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-daily"));
    fireEvent.change(screen.getByTestId("daily-pct"), { target: { value: "30" } });
    fireEvent.click(screen.getByTestId("daily-submit"));
    fireEvent.click(screen.getByTestId("daily-cohort"));
    expect(screen.getByRole("dialog", { name: "Cohort Compare" })).toBeTruthy();
  });

  it("keeps the top nav uncrowded and ships tokens-only layout rules for the drawer and dossier cards", () => {
    mountApp();
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).queryByText("Cohort Compare")).toBeNull();
    const css = readFileSync(join(__dirname, "../styles/app.css"), "utf8");
    expect(css).toMatch(/\.drawer--cohort\s*\{[^}]*width:\s*min\(100vw,\s*640px\)/);
    expect(css).toMatch(/\.blind-invite__url\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.cohort-input\s*\{[^}]*width:\s*100%/);
    const gs805 = css.slice(css.indexOf("GS-805"));
    expect(gs805).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\d+px\s*solid\s*#|rgb\(/);
  });
});
