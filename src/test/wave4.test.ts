// @vitest-environment jsdom
// GS-404: the 13-case library (15 since GS-803). The seven Wave 4 scenarios (GS-401, GS-402, GS-403) land unchanged from the approved
// Drive proofs: schema and semantic checks, narrative coverage, 100% KB concept IDs, survival parity and fingerprints
// (seed 20051007, C1, 1,000 trials), plus the Lobby counts and search and the Concept Reference Popover Escape close.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { ConceptPill } from "../components/ui/ConceptPill";
import { Drawer } from "../components/ui/Overlay";
import airbnbJson from "../data/airbnb.json";
import appleJson from "../data/apple.json";
import blockbusterJson from "../data/blockbuster.json";
import glassJson from "../data/glass.json";
import kb from "../data/kb-skill-tree.json";
import narrativeJson from "../data/narrative.json";
import netflixJson from "../data/netflix.json";
import nokiaJson from "../data/nokia.json";
import { getEntry, getNarrative, getScenario, SCENARIO_REGISTRY } from "../data/registry";
import teslaJson from "../data/tesla.json";
import { getConcept, KB_IDS, requireConcept } from "../domain/kb";
import { parseNarrative } from "../domain/narrative";
import { parseScenario, SCENARIO_SCHEMA, semanticErrors, validateJson } from "../domain/schema";
import { backtest } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import type { KeyValueStore } from "../state/persistence";
import { lobbyEntries, matchesSearch, trackCounts } from "../state/selectors";
import { createGameStore, type GameStore } from "../state/store";
import { clone } from "./helpers";

afterEach(cleanup);

const SRC = join(__dirname, "..");
const sha = (rel: string): string => createHash("sha256").update(readFileSync(join(SRC, rel))).digest("hex");

const WAVE4 = ["netflix", "apple", "nokia", "glass", "blockbuster", "tesla", "airbnb"] as const;
const RAW: Record<string, unknown> = {
  netflix: netflixJson, apple: appleJson, nokia: nokiaJson, glass: glassJson, blockbuster: blockbusterJson, tesla: teslaJson, airbnb: airbnbJson,
};
const SHAPE: Record<string, { archetype: string; mode: string; turns: number; radical: number }> = {
  netflix: { archetype: "contrarian_gauntlet", mode: "startup_ceo", turns: 8, radical: 4 },
  apple: { archetype: "contrarian_gauntlet", mode: "startup_ceo", turns: 8, radical: 4 },
  nokia: { archetype: "graveyard_reversal", mode: "corporate_gm", turns: 12, radical: 3 },
  glass: { archetype: "graveyard_reversal", mode: "corporate_gm", turns: 7, radical: 3 },
  blockbuster: { archetype: "graveyard_reversal", mode: "startup_ceo", turns: 10, radical: 3 },
  tesla: { archetype: "contrarian_gauntlet", mode: "startup_ceo", turns: 10, radical: 4 },
  airbnb: { archetype: "contrarian_gauntlet", mode: "startup_ceo", turns: 8, radical: 4 },
};

// Survival % and fingerprints exactly as printed in the approved GS-401, GS-402 and GS-403 proof outputs.
const PARITY: [string, string, number, string][] = [
  ["netflix", "historical", 0.0, "7a6535c4"],
  ["netflix", "timid", 0.0, "d5501dea"],
  ["netflix", "reckless", 0.0, "df10e045"],
  ["netflix", "sourcedStrategy", 37.8, "78719a7f"],
  ["apple", "historical", 0.0, "c20be8dd"],
  ["apple", "timid", 1.5, "41d82ac0"],
  ["apple", "reckless", 0.0, "ba89c865"],
  ["apple", "sourcedStrategy", 36.5, "dd874639"],
  ["nokia", "historical", 0.1, "c8431956"],
  ["nokia", "doNothing", 0.0, "f8a5dff"],
  ["nokia", "timid", 0.0, "746be4aa"],
  ["nokia", "reckless", 0.0, "238992a0"],
  ["nokia", "sourcedStrategy", 35.1, "ff333520"],
  ["glass", "historical", 0.6, "af215066"],
  ["glass", "doNothing", 2.8, "80a06023"],
  ["glass", "timid", 2.6, "42661a05"],
  ["glass", "reckless", 0.0, "31c7ebdd"],
  ["glass", "sourcedStrategy", 36.3, "fa9a1f8d"],
  ["blockbuster", "historical", 0.0, "1d349c6e"],
  ["blockbuster", "doNothing", 0.0, "72c4fe28"],
  ["blockbuster", "timid", 0.0, "d8bfa11a"],
  ["blockbuster", "reckless", 0.0, "3b24a0a2"],
  ["blockbuster", "sourcedStrategy", 35.4, "8e1d2708"],
  ["tesla", "historical", 0.0, "4407c248"],
  ["tesla", "timid", 0.0, "6503db32"],
  ["tesla", "reckless", 0.0, "eeac7055"],
  ["tesla", "sourcedStrategy", 40.1, "a7efe79f"],
  ["airbnb", "historical", 0.0, "96220dc5"],
  ["airbnb", "timid", 0.0, "4edadfc7"],
  ["airbnb", "reckless", 0.0, "6e8eeb45"],
  ["airbnb", "sourcedStrategy", 42.0, "573f4dbc"],
];

// Second-seed (7) disciplined survival from the same proofs, so calibration is not seed luck.
const SEED7: Record<string, number> = { nokia: 36.9, glass: 37.3, blockbuster: 35.8, tesla: 40.0, airbnb: 38.8 };

const NARRATIVE_KEYS = ["turnNarratives", "assumptions", "comparables", "date", "briefing", "weakSignals", "inbox"];
const keysDeep = (v: unknown, acc: Set<string> = new Set()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, acc));
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) { acc.add(k); keysDeep(x, acc); }
  return acc;
};
const finalP90 = (id: string): number => {
  const fan = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id].sourcedStrategy).fan;
  return fan[fan.length - 1].p90;
};

describe("GS-404 leaves the schema and the first six scenarios untouched", () => {
  it("keeps scenario.schema.json byte-identical to main 16a059f", () => {
    expect(sha("domain/scenario.schema.json")).toBe("d5fc6f837fbab80d4b669a1092ebad8de9875a902ace6a819a60a832b9c52217");
  });
  it.each([
    ["reader", "f317ac2803b3cd999d304671095863fe103ff05662b11bb74fbb10d761f90607", "9bf2d8c784f2da09c034baad6d29d58cb208016a28a8b9071259597a041d9ca1"],
    ["quibi", "2101c7695147f683091ec34905a86dd565dcd6aed7d283a2330b3b4d6bb819ac", "6f6bd9e3aed561325d3ddb79a898505704dd18b9d8a0367afa7e48dc77d0c2b3"],
    ["amazon", "80111e9a959e5e6ba8530f0c836239a8750ad8c23738dcbbaff72268a2687bba", "f717955270183d9eeb0f9a0b48b86179eccdc0b74ae455f088cef1b1aa422852"],
    ["fedex", "8869ddf67e69c62c674e999bcf6fa01b8378a4e004d3b152621be13b075f4c30", "e4acefbef7e5234da83cdc626642367a6bec7c9fc00266483e4bdec7bce84998"],
    ["uber", "572849a193e3bbd55d6f1e6b52c59011fd485611c2f103ea75ce0fd140aaf4e6", "2542ec5c9c3ab9d10806e30ea262c48ea2a7f70c81e88cc436fe460ea4449155"],
    ["stadia", "2306c7e43cdbda744e342c2582325c5c963d9c6132a7b0f1945f6937a007c370", "f61b8629fabcb2bd9ee1c7dd24c329ddbf8ad9afa0bfadb906f2dbcb31eaca28"],
  ])("keeps the %s fixture and its narrative block identical to main 16a059f", (id, fixtureSha, narrativeSha) => {
    expect(sha(`data/${id}.json`)).toBe(fixtureSha);
    const stories: Record<string, unknown> = narrativeJson.scenarios;
    expect(createHash("sha256").update(JSON.stringify(stories[id])).digest("hex")).toBe(narrativeSha);
  });
});

describe.each(WAVE4)("%s fixture", (id) => {
  it("validates against scenario.schema.json and the semantic checks with zero errors", () => {
    expect(validateJson(SCENARIO_SCHEMA, RAW[id])).toEqual([]);
    const sc = parseScenario(RAW[id], KB_IDS);
    expect(semanticErrors(sc, KB_IDS)).toEqual([]);
  });
  it("is a pure engine fixture with no narrative fields", () => {
    const keys = keysDeep(RAW[id]);
    expect(NARRATIVE_KEYS.filter((k) => keys.has(k))).toEqual([]);
  });
  it("has the approved archetype, mode, turns, 14 moves and its radical bets, and agrees with the registry", () => {
    const e = getEntry(id);
    const sc = getScenario(id);
    expect(e.meta.playable).toBe(true);
    expect(sc.archetype).toBe(SHAPE[id].archetype);
    expect(sc.mode).toBe(SHAPE[id].mode);
    expect(sc.killMeter.kind).toBe(sc.mode);
    expect(e.meta.archetype).toBe(sc.archetype);
    expect(e.meta.mode).toBe(sc.mode);
    expect(sc.turns).toBe(SHAPE[id].turns);
    expect(sc.moves).toHaveLength(14);
    expect(sc.moves.filter((m) => m.riskTier === "radical")).toHaveLength(SHAPE[id].radical);
    expect(sc.checkpoints.map((c) => c.id)).toEqual(["C1", "C2", "C3", "C4"]);
  });
  it("cites only concept IDs from the pinned 106-concept KB (100% coverage), including its lesson concept", () => {
    const sc = getScenario(id);
    const cited = sc.moves.flatMap((m) => m.conceptIds);
    expect(cited.length).toBeGreaterThan(0);
    expect(cited.filter((c) => !KB_IDS.has(c))).toEqual([]);
    expect(kb.concepts.length).toBe(106);
    const lesson = getEntry(id).meta.lessonConceptId;
    expect(lesson).not.toBeNull();
    expect(() => requireConcept(lesson as string)).not.toThrow();
    expect(cited).toContain(lesson);
  });
  it("sources every locked event", () => {
    const locked = getScenario(id).events.filter((e) => e.tier === "locked");
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every((e) => e.source.length > 0)).toBe(true);
  });
  it("rejects a narrative field smuggled back into the fixture", () => {
    const bad = clone(RAW[id]) as Record<string, unknown>;
    bad.turnNarratives = [];
    expect(() => parseScenario(bad, KB_IDS)).toThrow(/unexpected turnNarratives/);
  });
});

describe.each(WAVE4)("%s narrative block in narrative.json", (id) => {
  it("passes parseNarrative against its fixture", () => {
    const stories: Record<string, unknown> = narrativeJson.scenarios;
    expect(() => parseNarrative(stories[id], getScenario(id))).not.toThrow();
  });
  it("gives every turn a briefing, a weak signal and an inbox crisis", () => {
    const sc = getScenario(id);
    const n = getNarrative(id);
    for (let t = 1; t <= sc.turns; t++) {
      const turn = n.turns.find((x) => x.turn === t);
      expect(turn?.briefing.length ?? 0).toBeGreaterThan(20);
      expect(turn?.weakSignals.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(turn?.inbox.length ?? 0).toBeGreaterThanOrEqual(1);
    }
  });
  it("gives every move 1-2 assumptions and a comparable, and has no notes for unknown moves", () => {
    const sc = getScenario(id);
    const n = getNarrative(id);
    for (const m of sc.moves) {
      const mn = n.moves[m.id];
      expect(mn.assumptions.length).toBeGreaterThanOrEqual(1);
      expect(mn.assumptions.length).toBeLessThanOrEqual(2);
      expect(mn.comparable.case.length).toBeGreaterThan(0);
    }
    const ids = new Set(sc.moves.map((m) => m.id));
    expect(Object.keys(n.moves).filter((k) => !ids.has(k))).toEqual([]);
  });
});

describe("Wave 4 parity and fingerprints with the approved proofs", () => {
  it.each(PARITY)("%s / %s survives %s%% with fingerprint %s and zero violations", (id, policy, pct, fp) => {
    const r = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id][policy]);
    expect(r.survivalPct).toBeCloseTo(pct, 1);
    expect(r.fingerprint.replace(/^0+/, "")).toBe(fp.replace(/^0+/, ""));
    expect(r.violations).toBe(0);
  });
  it.each(WAVE4)("%s: disciplined plan lands in the 25%%-45%% band with a final P90 of at least 80", (id) => {
    const s = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id].sourcedStrategy).survivalPct;
    expect(s).toBeGreaterThanOrEqual(25);
    expect(s).toBeLessThanOrEqual(45);
    expect(finalP90(id)).toBeGreaterThanOrEqual(80);
  });
  it.each(WAVE4)("%s: every trap policy (historical, do-nothing, timid, reckless) stays under 5%%", (id) => {
    const sc = getScenario(id);
    for (const [name, p] of Object.entries(REFERENCE_POLICIES[id])) {
      if (name === "sourcedStrategy") continue;
      expect(backtest(sc, "C1", p).survivalPct).toBeLessThan(5);
    }
  });
  it.each(Object.entries(SEED7))("%s: reproduces the second-seed disciplined result (%s%%)", (id, pct) => {
    expect(backtest(getScenario(id), "C1", REFERENCE_POLICIES[id].sourcedStrategy, 1000, 7).survivalPct).toBeCloseTo(pct, 1);
  });
  it("runs every checkpoint of every Wave 4 policy with zero invariant violations", () => {
    for (const id of WAVE4) {
      const sc = getScenario(id);
      for (const cp of sc.checkpoints) for (const p of Object.values(REFERENCE_POLICIES[id])) expect(backtest(sc, cp.id, p, 200).violations).toBe(0);
    }
  });
});

describe("15-case library", () => {
  it("registers 15 playable scenarios: 7 Turnaround Cases and 8 Contrarian Gauntlets", () => {
    expect(SCENARIO_REGISTRY).toHaveLength(15);
    expect(SCENARIO_REGISTRY.every((e) => e.meta.playable && e.scenario !== null && e.narrative !== null)).toBe(true);
    expect(trackCounts()).toEqual({ all: 15, graveyard_reversal: 7, contrarian_gauntlet: 8 });
    expect(lobbyEntries("graveyard_reversal").map((e) => e.meta.id).sort()).toEqual(["blockbuster", "chegg", "glass", "nokia", "quibi", "reader", "stadia"]);
    expect(lobbyEntries("contrarian_gauntlet").map((e) => e.meta.id).sort()).toEqual(["airbnb", "amazon", "apple", "duolingo", "fedex", "netflix", "tesla", "uber"]);
  });
  it("gives every scenario reference policies, including a disciplined sourced strategy", () => {
    for (const e of SCENARIO_REGISTRY) expect(REFERENCE_POLICIES[e.meta.id]?.sourcedStrategy).toBeDefined();
  });
});

describe("Lobby search (selectors)", () => {
  it("matches names, years with either dash, eras, lessons, tracks and lesson-concept titles, case-insensitively", () => {
    expect(lobbyEntries("all", "NETFLIX").map((e) => e.meta.id)).toEqual(["netflix"]);
    expect(lobbyEntries("all", "2011-2014").map((e) => e.meta.id)).toEqual(["netflix"]);
    expect(lobbyEntries("all", "credit freeze").map((e) => e.meta.id)).toEqual(["blockbuster"]);
    expect(lobbyEntries("all", "covid").map((e) => e.meta.id).sort()).toEqual(["airbnb", "quibi"]);
    expect(lobbyEntries("all", "inventory to days").map((e) => e.meta.id)).toEqual(["apple"]);
    expect(lobbyEntries("all", "turnaround")).toHaveLength(7);
    const tesla = getEntry("tesla");
    const title = getConcept(tesla.meta.lessonConceptId as string)?.title ?? "";
    expect(title.length).toBeGreaterThan(0);
    expect(matchesSearch(tesla, title)).toBe(true);
  });
  it("combines the search with the track filter and returns everything for a blank query", () => {
    expect(lobbyEntries("contrarian_gauntlet", "google")).toEqual([]);
    expect(lobbyEntries("graveyard_reversal", "google").map((e) => e.meta.id)).toEqual(["reader", "stadia", "glass"]);
    expect(lobbyEntries("all", "   ")).toHaveLength(15);
    expect(lobbyEntries("all", "zzz-no-such-case")).toEqual([]);
  });
});

const kv = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
function mountApp(store: GameStore = createGameStore(kv())): GameStore {
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const cards = (): string[] => Array.from(document.querySelectorAll("[data-testid^='scenario-']")).map((n) => (n.getAttribute("data-testid") ?? "").replace("scenario-", ""));

describe("Lobby counts and search (UI)", () => {
  it("shows mono counts on the track pills: All (15), Turnaround Cases (7), Contrarian Gauntlets (8)", () => {
    mountApp();
    const group = screen.getByRole("group", { name: "Track" });
    expect(within(group).getByRole("button", { name: "All (15)" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Turnaround Cases (7)" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Contrarian Gauntlets (8)" })).toBeTruthy();
    expect(group.querySelectorAll(".chip__count.num")).toHaveLength(3);
    expect(cards()).toHaveLength(15);
  });
  it("filters the archive instantly as you type, alongside the track pills", () => {
    const store = mountApp();
    const input = screen.getByRole("searchbox", { name: "Search cases" });
    expect(input.getAttribute("placeholder")).toBe("Search cases, eras, or lessons...");
    fireEvent.change(input, { target: { value: "google" } });
    expect(store.getState().search).toBe("google");
    expect(cards().sort()).toEqual(["glass", "reader", "stadia"]);
    expect(screen.getByTestId("lobby-result-count").textContent).toBe("3 of 15");
    fireEvent.click(screen.getByRole("button", { name: "Contrarian Gauntlets (8)" }));
    expect(cards()).toEqual([]);
    expect(screen.getByTestId("lobby-empty")).toBeTruthy();
    expect(screen.getByTestId("lobby-result-count").textContent).toBe("0 of 8");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(cards()).toHaveLength(8);
  });
  it("clears the search with Escape and opens a Wave 4 scenario from a search result", () => {
    mountApp();
    const input = screen.getByRole("searchbox", { name: "Search cases" });
    fireEvent.change(input, { target: { value: "tesla" } });
    expect(cards()).toEqual(["tesla"]);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(cards()).toHaveLength(15);
    fireEvent.change(input, { target: { value: "airbnb" } });
    fireEvent.click(screen.getByTestId("scenario-airbnb"));
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
  });
});

describe("Concept Reference Popover (PR #2 browser QA follow-up)", () => {
  const LONG = "a501-07-transfer-pricing";
  it("wraps long titles and rule-of-thumb text inside the box (no right-edge clipping)", () => {
    const css = readFileSync(join(SRC, "styles", "app.css"), "utf8");
    const rule = css.match(/\.popover \{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("overflow-wrap: break-word");
    expect(rule).toContain("white-space: normal");
    expect(rule).toContain("box-sizing: border-box");
    expect(rule).toMatch(/max-width: min\(280px, calc\(100vw - 32px\)\)/);
    const child = css.match(/\.popover > \* \{[^}]*\}/)?.[0] ?? "";
    expect(child).toContain("min-width: 0");
    expect(child).toContain("max-width: 100%");
    expect(child).toContain("overflow-wrap: break-word");
    render(createElement(ConceptPill, { id: LONG }));
    fireEvent.click(screen.getByRole("button", { name: LONG }));
    const pop = screen.getByTestId("concept-popover");
    expect(pop.querySelector(".popover__title")?.textContent).toBe(getConcept(LONG)?.title);
    expect(pop.querySelector(".popover__body")?.textContent).toBe(getConcept(LONG)?.ruleOfThumb);
  });
  it("closes on Escape pressed anywhere on the page and returns focus to the pill", () => {
    render(createElement(ConceptPill, { id: LONG }));
    const pill = screen.getByRole("button", { name: LONG });
    fireEvent.click(pill);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    expect(pill.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("concept-popover")).toBeNull();
    expect(pill.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(pill);
  });
  it("ignores other keys and closes every open popover on Escape", () => {
    render(createElement("div", null, createElement(ConceptPill, { id: LONG }), createElement(ConceptPill, { id: "e557-13-runway-bridge" })));
    fireEvent.click(screen.getByRole("button", { name: LONG }));
    fireEvent.click(screen.getByRole("button", { name: "e557-13-runway-bridge" }));
    expect(screen.getAllByTestId("concept-popover")).toHaveLength(2);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(screen.getAllByTestId("concept-popover")).toHaveLength(2);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryAllByTestId("concept-popover")).toHaveLength(0);
  });
  it("closes the popover first inside a drawer; the next Escape closes the drawer", () => {
    const onClose = vi.fn();
    render(createElement(Drawer, { label: "Advisors", onClose, children: createElement(ConceptPill, { id: LONG }) }));
    fireEvent.click(screen.getByRole("button", { name: LONG }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("concept-popover")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("closes a popover opened from a Wave 4 move card in the War Room", () => {
    mountApp();
    fireEvent.click(screen.getByTestId("scenario-nokia"));
    const pill = document.querySelector("article.move .pill > button");
    if (!(pill instanceof HTMLElement)) throw new Error("no concept pill");
    fireEvent.click(pill);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("concept-popover")).toBeNull();
    expect(screen.getByRole("main", { name: "War Room" })).toBeTruthy();
  });
});
