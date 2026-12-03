// @vitest-environment jsdom
// GS-804 Diegetic 2D visuals: the Forensic Bench gauges (Altman Z zone bar, Piotroski 9-pip strip, Beneish M against the
// -1.78 line, with the ghost-to-needle shift a quarter-end close leaves) and the masked filing sparkline, the 6 avatar
// and 5 C-Suite seat portraits, the stance-ticked trust meters, and the Backtest Lab survival chart. Every run goes
// through the real store and Run.step (playDriver). These checks are jsdom-level (DOM, aria and CSS-rule presence);
// how the SVG actually draws at 1440/1024/390px still needs a browser pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { AltmanGauge, BeneishGauge, FilingSparkline, PiotroskiStrip, piotroskiBand } from "../components/ForensicCharts";
import { survivalCurve } from "../components/SurvivalCurveChart";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { AVATAR_IDS } from "../domain/character";
import { PANEL_SEAT_IDS } from "../domain/panel";
import { altmanZ, beneishM, BENEISH_THRESHOLD, piotroskiF } from "../engine/forensics";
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
const policyOf = (id: string) => REFERENCE_POLICIES[id][referencePolicyName(id)];
const ALL_NAMES = SCENARIO_REGISTRY.map((e) => e.meta.name);
const REAL_NAMES = BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].reveal.realName);
const EMOJI = /\p{Extended_Pictographic}/u;
const REAL_YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;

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
/** Visible text plus every aria-label and SVG title under a node: what a screen reader could announce. */
function announced(el: Element): string {
  const labels = [...el.querySelectorAll("[aria-label]")].map((n) => n.getAttribute("aria-label") ?? "");
  return [el.getAttribute("aria-label") ?? "", el.textContent ?? "", ...labels].join(" ");
}
function expectNoLeaks(text: string, id: BlindCaseId): void {
  for (const n of [...REAL_NAMES, ...ALL_NAMES]) expect(text).not.toContain(n);
  for (const t of BLIND_OVERLAYS[id].tellInventory) {
    expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
  }
  expect(text).not.toMatch(REAL_YEAR);
  expect(text).not.toMatch(EMOJI);
}

afterEach(() => cleanup());

describe("GS-804 forensic gauges (direct render from engine outputs)", () => {
  const files = BLIND_OVERLAYS.blockbuster.filings;
  const cur = files[1].lines;
  const prev = files[0].lines;

  it("draws the Altman Z zone bar with its needle in the engine's zone and an accessible label", () => {
    const a = altmanZ(cur);
    render(createElement(AltmanGauge, { z: a.z, zone: a.zone }));
    const g = screen.getByTestId("gauge-altman");
    expect(g.getAttribute("role")).toBe("img");
    expect(g.getAttribute("data-zone")).toBe(a.zone);
    expect(g.getAttribute("aria-label")).toMatch(/^Altman Z-Score -?\d+\.\d\d/);
    expect(screen.getByTestId("gauge-altman-needle")).toBeTruthy();
  });

  it("places the needle further right as Z rises across the three zones", () => {
    const xs = ([["distressed", 0.9], ["grey", 2.4], ["safe", 4.1]] as const).map(([zone, z]) => {
      render(createElement(AltmanGauge, { z, zone }));
      const x = Number(screen.getByTestId("gauge-altman-needle").getAttribute("data-x"));
      expect(screen.getByTestId("gauge-altman").getAttribute("data-zone")).toBe(zone);
      cleanup();
      return x;
    });
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
  });

  it("lights one Piotroski pip per passed signal out of nine and names the band", () => {
    const p = piotroskiF(cur, prev);
    render(createElement(PiotroskiStrip, { score: p.score, signals: p.signals }));
    const g = screen.getByTestId("gauge-piotroski");
    const pips = within(g as unknown as HTMLElement).getAllByTestId("gauge-piotroski-pip");
    expect(pips).toHaveLength(9);
    expect(pips.filter((x) => x.getAttribute("class")?.includes("vpip--on"))).toHaveLength(p.score);
    expect(g.getAttribute("data-band")).toBe(piotroskiBand(p.score));
    expect(g.getAttribute("aria-label")).toContain(`${p.score} of 9`);
    expect([0, 3, 4, 6, 7, 9].map(piotroskiBand)).toEqual(["Weak", "Weak", "Mixed", "Mixed", "Strong", "Strong"]);
  });

  it("draws the Beneish -1.78 threshold and shows a ghost-to-needle shift only when the M-Score moved", () => {
    const m = beneishM(cur, prev).m;
    render(createElement(BeneishGauge, { m, cleanM: m }));
    expect(screen.getByTestId("gauge-beneish-threshold")).toBeTruthy();
    expect(screen.queryByTestId("gauge-beneish-ghost")).toBeNull();
    expect(screen.getByTestId("gauge-beneish").getAttribute("aria-label")).toContain(String(BENEISH_THRESHOLD));
    cleanup();
    render(createElement(BeneishGauge, { m: -1.2, cleanM: -2.4 }));
    const g = screen.getByTestId("gauge-beneish");
    expect(g.getAttribute("data-elevated")).toBe("true");
    expect(screen.getByTestId("gauge-beneish-shift")).toBeTruthy();
    expect(screen.getByTestId("gauge-beneish-ghost")).toBeTruthy();
    expect(g.textContent).toContain("+1.20");
  });

  it("draws revenue and margin sparklines labelled only by masked fiscal years", () => {
    const points = files.map((f) => ({ label: f.label, revenue: f.lines.revenue, margin: f.lines.ebit / f.lines.revenue }));
    render(createElement(FilingSparkline, { points, formatRevenue: (v: number) => `${v.toFixed(0)} CU` }));
    const sp = screen.getByTestId("filing-sparkline");
    expect(sp.getAttribute("role")).toBe("img");
    expect(screen.getByTestId("sparkline-revenue")).toBeTruthy();
    expect(screen.getByTestId("sparkline-margin")).toBeTruthy();
    const text = announced(sp);
    expect(text).toContain(files[0].label);
    expect(text).toContain(files[files.length - 1].label);
    expectNoLeaks(text, "blockbuster");
  });
});

describe("GS-804 Forensic Bench in a live Blind Chair run", () => {
  it("draws Altman and Piotroski instruments and the masked filing trend with zero leaks", () => {
    const store = mountApp();
    enterBlind(store, "blockbuster");
    fireEvent.click(screen.getByTestId("tool-altman_z"));
    fireEvent.click(screen.getByTestId("tool-piotroski_f"));
    const altman = within(screen.getByTestId("tool-result-altman_z")).getByTestId("gauge-altman");
    const piotroski = within(screen.getByTestId("tool-result-piotroski_f")).getByTestId("gauge-piotroski");
    expect(within(piotroski as unknown as HTMLElement).getAllByTestId("gauge-piotroski-pip")).toHaveLength(9);
    const spark = screen.getByTestId("filing-sparkline");
    for (const el of [altman, piotroski, spark]) expectNoLeaks(announced(el), "blockbuster");
    expectNoLeaks(announced(document.body), "blockbuster");
  });

  it("moves the Beneish needle off its as-filed ghost after an aggressive quarter-end close, still with no leaks", () => {
    const store = mountApp();
    enterBlind(store, "blockbuster");
    let guard = 0;
    while (!pressureView(store.getState()) && guard++ < 30) step(store, "blockbuster");
    fireEvent.click(screen.getByTestId("quarter-end-pull_forward"));
    const booked = store.getState().run?.nextTurn ?? 0;
    const shownAt = (): number => document.querySelectorAll("[data-testid^='filing-FY']").length;
    const before = shownAt();
    guard = 0;
    while (shownAt() <= before && !store.getState().run?.finished && guard++ < 30) step(store, "blockbuster");
    expect(store.getState().run?.nextTurn ?? 0).toBeGreaterThan(booked);
    fireEvent.click(screen.getByTestId("tool-beneish_m"));
    const results = screen.getAllByTestId("tool-result-beneish_m");
    const g = within(results[results.length - 1]).getByTestId("gauge-beneish");
    expect(within(g as unknown as HTMLElement).getByTestId("gauge-beneish-threshold")).toBeTruthy();
    expect(within(g as unknown as HTMLElement).getByTestId("gauge-beneish-ghost")).toBeTruthy();
    expectNoLeaks(announced(document.body), "blockbuster");
  });
});

describe("GS-804 portraits", () => {
  it("gives all six avatars a portrait in the selector, then the chosen one in the Lobby badge and the top-nav chip", () => {
    const store = mountApp();
    expect(within(screen.getByTestId("lobby-profile-badge")).getByTestId("portrait-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("onboarding-toggle"));
    for (const id of AVATAR_IDS) {
      const p = within(screen.getByTestId(`avatar-${id}`)).getByTestId(`portrait-${id}`);
      expect(p.getAttribute("role")).toBe("img");
      expect(p.getAttribute("aria-label")).toMatch(/ portrait, /);
    }
    fireEvent.click(screen.getByTestId("avatar-noor"));
    expect(store.getState().profile.avatarId).toBe("noor");
    expect(within(screen.getByTestId("lobby-profile-badge")).getByTestId("portrait-noor")).toBeTruthy();
    expect(within(screen.getByTestId("nav-profile")).getByTestId("portrait-noor")).toBeTruthy();
    expect(screen.getByTestId("lobby-profile-badge").textContent).not.toMatch(EMOJI);
  });

  it("puts a crest on all five C-Suite seats in the Panel drawer and in the Post-Mortem scorecard", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("quibi"));
    fireEvent.click(screen.getByText("Ask the council"));
    const panel = screen.getByTestId("panel");
    for (const id of PANEL_SEAT_IDS) {
      const crest = within(within(panel).getByTestId(`panel-seat-${id}`)).getByTestId(`seat-portrait-${id}`);
      expect(crest.getAttribute("aria-label")).toMatch(/ crest, /);
    }
    fireEvent.keyDown(document, { key: "Escape" });
    playToEnd(store, "quibi");
    expect(store.getState().screen).toBe("review");
    for (const id of PANEL_SEAT_IDS) expect(within(screen.getByTestId(`scorecard-${id}`)).getByTestId(`seat-portrait-${id}`)).toBeTruthy();
  });
});

describe("GS-804 trust meters", () => {
  it("draws four stance-ticked meters whose fill scales with trust, and signed delta pills after a turn", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("netflix"));
    const strip = screen.getByTestId("stakeholder-strip");
    const meters = within(strip).getAllByRole("meter");
    expect(meters).toHaveLength(4);
    for (const m of meters) {
      const v = Number(m.getAttribute("aria-valuenow"));
      expect(m.getAttribute("aria-label")).toMatch(/trust \d+ of 100/);
      expect((within(m).getByTestId("trust-fill") as HTMLElement).style.transform).toBe(`scaleX(${v / 100})`);
      expect(m.querySelectorAll(".trust__tick")).toHaveLength(3);
    }
    step(store, "netflix");
    if (store.getState().screen === "war") act(() => store.actions.dismissResolution());
    const pills = screen.queryAllByTestId(/^stakeholder-delta-/);
    expect(pills.length).toBeGreaterThan(0);
    for (const p of pills) {
      expect(p.textContent).toMatch(/^[+-]\d+$/);
      expect(p.getAttribute("aria-label")).toMatch(/^(up|down) \d+ last turn$/);
    }
  });

  it("animates by transform only and stops the animation under prefers-reduced-motion", () => {
    const css = readFileSync(join(__dirname, "../styles/app.css"), "utf8");
    expect(css).toMatch(/\.trust__fill\s*\{[^}]*transition:\s*transform/);
    const reduced = css.slice(css.indexOf("GS-804"));
    expect(reduced).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^@]*\.trust__fill\s*\{\s*transition:\s*none/);
    expect(reduced).toMatch(/\.delta-pill\s*\{\s*animation:\s*none/);
    for (const sel of [".vgauge", ".vpip", ".vspark", ".vportrait", ".vchart", ".delta-pill", ".lobby-badge"]) expect(css).toContain(sel);
  });
});

describe("GS-804 Backtest Lab survival chart", () => {
  it("compares the plan against the historical baseline and the kill line over the existing backtest result", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("netflix"));
    act(() => store.actions.openLab());
    expect(screen.queryByTestId("survival-comparison")).toBeNull();
    fireEvent.click(screen.getByTestId("run-backtest"));
    const r = store.getState().lab.result;
    expect(r?.trials).toBe(1000);
    const box = screen.getByTestId("survival-comparison");
    for (const id of ["survival-curve", "survival-trajectory", "survival-curve-svg", "survival-kill-line", "survival-curve-plan", "survival-curve-baseline"]) {
      expect(within(box).getByTestId(id)).toBeTruthy();
    }
    expect(within(box).getByTestId("survival-trajectory").getAttribute("role")).toBe("img");
    expect(within(box).getByTestId("survival-curve-svg").getAttribute("aria-label")).toMatch(/Survival curve/);
    expect(box.textContent).toContain("1,000 histories");
    expect(box.textContent).toContain("historical baseline");
    expect(box.textContent).not.toMatch(EMOJI);
  });

  it("keeps the historical baseline off the chart while identity is hidden in the Blind Chair", () => {
    const store = mountApp();
    enterBlind(store, "fedex");
    act(() => store.actions.openLab());
    fireEvent.click(screen.getByTestId("run-backtest"));
    const box = screen.getByTestId("survival-comparison");
    expect(within(box).getByTestId("survival-curve-plan")).toBeTruthy();
    expect(within(box).queryByTestId("survival-curve-baseline")).toBeNull();
    expect(announced(box)).not.toContain("historical baseline");
    expectNoLeaks(announced(box), "fedex");
  });

  it("computes the survival curve as the share of all histories standing at or above each meter level", () => {
    const finals = [0, 0, 10, 40, 40, 80, 100, 0, 55, 60];
    expect(survivalCurve(finals, [0, 1, 40, 41, 100, 101])).toEqual([70, 70, 60, 40, 10, 0]);
  });
});

describe("GS-804 governance", () => {
  it("ships the three visual components with no emoji, no raw hex and no inline font or easing", () => {
    for (const f of ["ForensicCharts.tsx", "ExecutivePortraits.tsx", "SurvivalCurveChart.tsx"]) {
      const src = readFileSync(join(__dirname, "../components", f), "utf8");
      expect(src).not.toMatch(EMOJI);
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src).not.toMatch(/cubic-bezier|font-family/);
      expect(src.split("\n").length).toBeLessThan(800);
    }
  });
});
