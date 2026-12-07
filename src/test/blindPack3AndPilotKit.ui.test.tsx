// @vitest-environment jsdom
// GS-806 UI: ?blind=<codename-slug> boots each Pack #3 dossier with no real name on screen, in the title or in any
// ARIA label; the Student Handout prints from the Blind Desk once the stance is sealed and stays spoiler-free; the
// Faculty Debrief stays disabled until reveal step 4 opens the sealed incentive cards; and the Cohort Compare drawer
// downloads a formula-safe CSV once at least one valid card is pasted. Every run is driven through the real store and
// Run.step. Print checks here are jsdom-only (portal, class and CSS-rule level); a real print preview needs a browser.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { PRINT_CLASS } from "../components/ui/PrintSheet";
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
  const store = createGameStore(memStore(), () => new Date(2026, 11, 7, 9, 30));
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
function visit(search: string): void {
  window.history.replaceState({}, "", `/inflection/${search}`);
}
const PACK3: readonly BlindCaseId[] = ["reader", "glass", "stadia", "quibi", "uber"];
const ALL_TELLS = [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_CASE_IDS.flatMap((id) => BLIND_OVERLAYS[id].tellInventory)])];
const YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;
const slug = (id: BlindCaseId): string => blindAlias(BLIND_OVERLAYS[id].codename);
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
  document.documentElement.classList.remove(PRINT_CLASS);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GS-806 ?blind= deep links for Pack #3", () => {
  it.each(PACK3)("%s boots straight into Blind Chair from its codename slug with no real name on screen or in ARIA", (id) => {
    visit(`?blind=${slug(id)}`);
    const store = mountApp();
    expect(store.getState().blindMode).toBe(true);
    expect(store.getState().scenarioId).toBe(id);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(BLIND_OVERLAYS[id].codename);
    sealStance();
    act(() => { playTurn(store, REFERENCE_POLICIES[id][referencePolicyName(id)][0]); });
    const strings = [bodyNoBet(), ...ariaLabels(), document.title];
    expect(findLeaks(strings, ALL_TELLS)).toEqual([]);
    for (const str of strings) expect(str).not.toMatch(YEAR);
  });

  it.each(PACK3)("ignores ?blind=%s, the real id", (id) => {
    visit(`?blind=${id}`);
    const store = mountApp();
    expect(store.getState().blindMode).toBe(false);
    expect(store.getState().screen).toBe("lobby");
  });
});

describe("GS-806 Student Handout print", () => {
  it("appears only after the stance is sealed, mounts a spoiler-free sheet for print and unmounts after printing", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    visit(`?blind=${slug("stadia")}`);
    const store = mountApp();
    expect(screen.queryByTestId("print-handout")).toBeNull();
    sealStance();
    act(() => { playTurn(store, REFERENCE_POLICIES.stadia[referencePolicyName("stadia")][0]); });
    expect(screen.queryByTestId("print-handout-sheet")).toBeNull();
    fireEvent.click(screen.getByTestId("print-handout"));
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains(PRINT_CLASS)).toBe(true);
    const sheet = screen.getByTestId("print-handout-sheet");
    expect(sheet.parentElement).toBe(document.body);
    expect(sheet.getAttribute("aria-label")).toBe("Student handout");
    const text = sheet.textContent ?? "";
    expect(text).toContain(BLIND_OVERLAYS.stadia.codename);
    expect(text).toContain("CU ");
    expect(findLeaks([text], ALL_TELLS)).toEqual([]);
    expect(text).not.toMatch(YEAR);
    expect(text).not.toContain(BLIND_OVERLAYS.stadia.reveal.realName);
    act(() => { window.dispatchEvent(new Event("afterprint")); });
    expect(screen.queryByTestId("print-handout-sheet")).toBeNull();
    expect(document.documentElement.classList.contains(PRINT_CLASS)).toBe(false);
  });
});

describe("GS-806 Faculty Debrief print", () => {
  it("stays disabled until reveal step 4, then prints the real identity, outcome and incentive cards", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    visit(`?blind=${slug("uber")}`);
    const store = mountApp();
    sealStance();
    playToEnd(store, "uber");
    act(() => store.actions.openReview());
    const btn = screen.getByTestId("print-debrief") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("title")).toContain("step 4");
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId("reveal-next"));
    expect((screen.getByTestId("print-debrief") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("print-debrief"));
    expect(print).toHaveBeenCalledTimes(1);
    const text = screen.getByTestId("print-debrief-sheet").textContent ?? "";
    expect(text).toContain(BLIND_OVERLAYS.uber.reveal.realName);
    expect(text).toContain("REAL Brier");
    expect(text).toContain("verify before reuse");
    act(() => { window.dispatchEvent(new Event("afterprint")); });
    expect(screen.queryByTestId("print-debrief-sheet")).toBeNull();
  });
});

describe("GS-806 Cohort CSV download", () => {
  it("is disabled with no valid card and downloads a ranked CSV once one is pasted", () => {
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this); });
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-cohort"));
    const dialog = screen.getByRole("dialog", { name: "Cohort Compare" });
    const csvBtn = within(dialog).getByTestId("cohort-csv") as HTMLButtonElement;
    expect(csvBtn.disabled).toBe(true);
    fireEvent.change(within(dialog).getByTestId("cohort-input"), { target: { value: "Inflection · Daily Tape #2026-12-01 · Brier 0.30 · Streak 1" } });
    expect((within(dialog).getByTestId("cohort-csv") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(dialog).getByTestId("cohort-csv"));
    expect(clicks).toHaveLength(1);
    expect(clicks[0].download).toBe("inflection-cohort-brier.csv");
    expect(clicks[0].href.startsWith("data:text/csv")).toBe(true);
    const body = decodeURIComponent(clicks[0].href.slice(clicks[0].href.indexOf(",") + 1));
    expect(body.split("\r\n")[0]).toMatch(/rank,participant,card,case,bracket,real_brier/);
    expect(body.endsWith("\r\n")).toBe(true);
    expect(body).toContain("Daily Tape #2026-12-01");
  });
});

describe("GS-806 print styles", () => {
  it("print.css uses tokens only and hides the app behind the gs-print class", () => {
    const css = readFileSync(join(__dirname, "..", "styles", "print.css"), "utf8");
    expect(css).toMatch(/@media print/);
    expect(css).toContain(`html.${PRINT_CLASS}`);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/font-family:(?!\s*var\()|cubic-bezier/);
  });
});
