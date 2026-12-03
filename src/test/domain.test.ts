import { describe, expect, it } from "vitest";
import { SCENARIO_REGISTRY, getEntry, getScenario, PRODUCT_NAME, PRODUCT_TAGLINE } from "../data/registry";
import { CONCEPTS, conceptUrl, KB_IDS, requireConcept } from "../domain/kb";
import { parseScenario, ScenarioValidationError } from "../domain/schema";
import { ARCHETYPE_LABEL, DIFFICULTY_BONUS } from "../domain/types";
import amazonJson from "../data/amazon.json";
import fedexJson from "../data/fedex.json";
import quibiJson from "../data/quibi.json";
import readerJson from "../data/reader.json";
import { clone, rawReader } from "./helpers";
import { lobbyEntries, TRACKS } from "../state/selectors";

describe("scenario schema", () => {
  it.each([["reader", readerJson], ["quibi", quibiJson], ["amazon", amazonJson], ["fedex", fedexJson]])("accepts the %s fixture", (_id, raw) => {
    expect(() => parseScenario(clone(raw), KB_IDS)).not.toThrow();
  });
  it("requires archetype on every fixture", () => {
    const raw = rawReader();
    delete raw.archetype;
    expect(() => parseScenario(raw, KB_IDS)).toThrow(ScenarioValidationError);
  });
  it("rejects an unknown archetype", () => {
    expect(() => parseScenario({ ...rawReader(), archetype: "moonshot" }, KB_IDS)).toThrow(ScenarioValidationError);
  });
  it("rejects an unknown riskTier", () => {
    const raw = rawReader() as { moves: Record<string, unknown>[] };
    raw.moves[0].riskTier = "yolo";
    expect(() => parseScenario(raw, KB_IDS)).toThrow(ScenarioValidationError);
  });
  it("rejects a move citing a concept outside the skill tree (KB GAP)", () => {
    const raw = rawReader() as { moves: { conceptIds: string[] }[] };
    raw.moves[0].conceptIds = ["zz999-99-not-a-concept"];
    expect(() => parseScenario(raw, KB_IDS)).toThrow(/KB GAP/);
  });
  it("rejects a missing macro period", () => {
    const raw = rawReader() as { macro: unknown[] };
    raw.macro.pop();
    expect(() => parseScenario(raw, KB_IDS)).toThrow(ScenarioValidationError);
  });
  it("defaults riskTier to standard", () => {
    expect(getScenario("reader").moves.every((m) => m.riskTier === "standard" || m.riskTier === "radical")).toBe(true);
  });
  it("gives both contrarian gauntlets 3 or 4 radical bets", () => {
    for (const id of ["amazon", "fedex"]) {
      const n = getScenario(id).moves.filter((m) => m.riskTier === "radical").length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(4);
    }
  });
  it("treats Amazon A1 (the EUR 690M raise) as a radical move", () => {
    expect(getScenario("amazon").moves.find((m) => m.id === "A1")?.riskTier).toBe("radical");
  });
  it("ends FedEx in FY1976", () => {
    const sc = getScenario("fedex");
    expect(sc.macro[sc.macro.length - 1].period).toMatch(/1976/);
  });
});

describe("scenario registry", () => {
  it("names the product", () => {
    expect(PRODUCT_NAME).toBe("Inflection");
    expect(PRODUCT_TAGLINE).toMatch(/inflection points/);
  });
  it("ships all 15 scenarios as playable, with no locked previews left (GS-303, GS-404)", () => {
    expect(SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => e.meta.id)).toEqual([
      "reader", "quibi", "amazon", "fedex", "uber", "stadia", "netflix", "apple", "nokia", "glass", "blockbuster", "tesla", "airbnb", "chegg", "duolingo",
    ]);
    expect(SCENARIO_REGISTRY.filter((e) => !e.meta.playable)).toHaveLength(0);
  });
  it("loads Uber and Stadia with their fixture and narrative", () => {
    expect(getScenario("uber").archetype).toBe("contrarian_gauntlet");
    expect(getScenario("stadia").mode).toBe("corporate_gm");
    expect(getEntry("stadia").narrative).not.toBeNull();
    expect(() => getScenario("nope")).toThrow();
  });
  it("uses the two-track labels", () => {
    expect(TRACKS.map((t) => t.label)).toEqual(["All", "Turnaround Cases", "Contrarian Gauntlets"]);
    expect(ARCHETYPE_LABEL.graveyard_reversal).toBe("Turnaround Case");
    expect(ARCHETYPE_LABEL.contrarian_gauntlet).toBe("Contrarian Gauntlet");
  });
  it("filters the lobby by track", () => {
    expect(lobbyEntries("all")).toHaveLength(15);
    expect(lobbyEntries("graveyard_reversal").map((e) => e.meta.id)).toEqual(["reader", "quibi", "stadia", "nokia", "glass", "blockbuster", "chegg"]);
    expect(lobbyEntries("contrarian_gauntlet").map((e) => e.meta.id)).toEqual(["amazon", "fedex", "uber", "netflix", "apple", "tesla", "airbnb", "duolingo"]);
  });
  it("sets difficulty bonuses to +10 / 0 / -10", () => {
    expect(DIFFICULTY_BONUS).toEqual({ tutorial: 10, standard: 0, historian: -10 });
  });
});

describe("knowledge bank", () => {
  it("loads the 106-concept skill tree", () => {
    expect(CONCEPTS.length).toBe(106);
  });
  it("links concepts into mba-business-os", () => {
    expect(conceptUrl("e557-13-runway-bridge")).toBe("https://sjonnala.github.io/mba-business-os/#/concept/e557-13-runway-bridge");
  });
  it("every registry lesson concept exists", () => {
    for (const e of SCENARIO_REGISTRY) if (e.meta.lessonConceptId) expect(() => requireConcept(e.meta.lessonConceptId as string)).not.toThrow();
  });
});
