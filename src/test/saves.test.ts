// GS-501 / GS-601 / GS-702: versioned save schema. Golden saves in src/test/fixtures/ are real payloads written by the
// game itself: save-v0-legacy.json by the pre-GS-501 build (main @ 066b2a9), save-v1.json by GS-501 (main @ 748e72d),
// save-v2.json by GS-601 (the store booted from save-v1.json, then four runs played through playDriver: three with a
// locked forecast, one skipped) and save-v3.json by GS-702 (the store booted from save-v2.json, then slot-1 played
// Nokia, Amazon and Glass with locked forecasts, reviewed three concepts and equipped a perk, and slot-2 played Quibi
// in Pure Benchmark). Never delete or edit them; every schema bump adds a new golden save and keeps the older ones
// passing (docs/TRAPS.md, docs/DECISIONS.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultProfile } from "../domain/character";
import { emptyProgression } from "../domain/progression";
import {
  activeSlot, emptySave, emptySlot, loadSave, migrateSavedState, migrateSavedStateWithOrigin, SAVE_SCHEMA_VERSION, STORAGE_KEY, writeSave,
  type KeyValueStore, type SaveData,
} from "../state/persistence";
import { createGameStore } from "../state/store";

const FIXTURES = join(__dirname, "fixtures");
const golden = (name: string): string => readFileSync(join(FIXTURES, name), "utf8");
const parsed = (name: string): Record<string, unknown> => JSON.parse(golden(name)) as Record<string, unknown>;
const slot1 = (save: SaveData) => save.slots["slot-1"];

function memStore(seed?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
const stored = (kv: { data: Map<string, string> }): SaveData => JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}") as SaveData;

/** Every legacy (v0-v2) save lands in slot-1 with empty progression and mastery; slot-2 and slot-3 stay empty. */
function expectLegacyShape(save: SaveData): void {
  expect(save.schemaVersion).toBe(3);
  expect(save.activeSlotId).toBe("slot-1");
  expect(slot1(save).progression).toEqual(emptyProgression());
  expect(slot1(save).conceptMastery).toEqual({});
  expect(save.slots["slot-2"]).toEqual(emptySlot("slot-2"));
  expect(save.slots["slot-3"]).toEqual(emptySlot("slot-3"));
}

describe("save schema version", () => {
  it("is 3 and is written into every save, with three empty slots and slot-1 active", () => {
    expect(SAVE_SCHEMA_VERSION).toBe(3);
    const e = emptySave();
    expect(e.schemaVersion).toBe(3);
    expect(e.activeSlotId).toBe("slot-1");
    expect(Object.keys(e.slots)).toEqual(["slot-1", "slot-2", "slot-3"]);
    expect(activeSlot(e)).toEqual(emptySlot("slot-1"));
    const kv = memStore();
    writeSave(e, kv);
    expect(stored(kv).schemaVersion).toBe(3);
  });
  it("keeps the storage key so pre-GS-501 saves are still found", () => {
    expect(STORAGE_KEY).toBe("inflection.save.v1");
  });
});

describe("golden save v0 (pre-GS-501 shape, written by main @ 066b2a9)", () => {
  const raw = parsed("save-v0-legacy.json");
  it("is the exact legacy shape: a fixed version tag and no schemaVersion", () => {
    expect(Object.keys(raw).sort()).toEqual(["drillCounters", "lessons", "playbookNudgeDismissed", "runs", "version"]);
    expect(raw.version).toBe(1);
    expect(raw.schemaVersion).toBeUndefined();
  });
  it("migrates into slot-1 with every lesson, run, counter and flag intact", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v0-legacy.json"));
    expect(from).toBe(0);
    expectLegacyShape(save);
    expect(slot1(save).calibrationHistory).toEqual([]);
    expect(slot1(save).lessonCards).toEqual(raw.lessons);
    expect(slot1(save).recentRuns).toEqual(raw.runs);
    expect(slot1(save).drillCounters).toEqual(raw.drillCounters);
    expect(slot1(save).profile).toEqual(defaultProfile());
    expect(save.playbookNudgeDismissed).toBe(raw.playbookNudgeDismissed);
    expect(slot1(save).lessonCards.length).toBeGreaterThan(0);
    expect(slot1(save).recentRuns.length).toBeGreaterThan(0);
  });
  it("migrates the older GS-201 shape (no Playbook flag) too", () => {
    const gs201 = { ...raw };
    delete gs201.playbookNudgeDismissed;
    const save = migrateSavedState(JSON.stringify(gs201));
    expect(save.playbookNudgeDismissed).toBe(false);
    expect(slot1(save).lessonCards).toEqual(raw.lessons);
  });
  it("boots a store from a legacy save and rewrites it as v3 on the next save", () => {
    const kv = memStore(golden("save-v0-legacy.json"));
    const store = createGameStore(kv);
    expect(slot1(store.getState().save).lessonCards).toEqual(raw.lessons);
    store.actions.dismissPlaybookNudge();
    const rewritten = stored(kv);
    expect(rewritten.schemaVersion).toBe(3);
    expect(slot1(rewritten).lessonCards).toEqual(raw.lessons);
    expect(slot1(rewritten).recentRuns).toEqual(raw.runs);
    expect(slot1(rewritten).calibrationHistory).toEqual([]);
  });
});

describe("golden save v1 (written by GS-501, main @ 748e72d)", () => {
  const raw = parsed("save-v1.json");
  it("is the exact v1 shape: schemaVersion 1 and no calibration history", () => {
    expect(raw.schemaVersion).toBe(1);
    expect(Object.keys(raw).sort()).toEqual(["drillCounters", "lessons", "playbookNudgeDismissed", "runs", "schemaVersion"]);
  });
  it("migrates into slot-1 with every v1 field unchanged and an empty calibration history", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v1.json"));
    expect(from).toBe(1);
    expectLegacyShape(save);
    expect(slot1(save)).toEqual({
      ...emptySlot("slot-1"), lessonCards: raw.lessons, recentRuns: raw.runs, drillCounters: raw.drillCounters, calibrationHistory: [],
    });
    expect(save.playbookNudgeDismissed).toBe(raw.playbookNudgeDismissed);
  });
  it("boots a store from a v1 save and rewrites it as v3 on the next save", () => {
    const kv = memStore(golden("save-v1.json"));
    const store = createGameStore(kv);
    store.actions.dismissPlaybookNudge();
    const rewritten = stored(kv);
    expect(rewritten.schemaVersion).toBe(3);
    expect(slot1(rewritten).lessonCards).toEqual(raw.lessons);
    expect(slot1(rewritten).recentRuns).toEqual(raw.runs);
    expect(slot1(rewritten).drillCounters).toEqual(raw.drillCounters);
    expect(slot1(rewritten).calibrationHistory).toEqual([]);
  });
  it("is stable: migrating twice gives the same save", () => {
    const once = migrateSavedState(golden("save-v1.json"));
    expect(migrateSavedState(JSON.stringify(once))).toEqual(once);
  });
  it("accepts an already-parsed object as well as a JSON string", () => {
    expect(migrateSavedState(raw)).toEqual(migrateSavedState(golden("save-v1.json")));
  });
});

describe("golden save v2 (written by GS-601)", () => {
  const raw = parsed("save-v2.json");
  it("carries scored forecasts, including a survived run", () => {
    expect(raw.schemaVersion).toBe(2);
    const history = raw.calibrationHistory as { survivedBinary: number }[];
    expect(history.length).toBe(3);
    expect(history.some((f) => f.survivedBinary === 1)).toBe(true);
    expect(history.some((f) => f.survivedBinary === 0)).toBe(true);
  });
  it("migrates into slot-1 with every v2 record unchanged", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v2.json"));
    expect(from).toBe(2);
    expectLegacyShape(save);
    expect(slot1(save)).toEqual({
      ...emptySlot("slot-1"), lessonCards: raw.lessons, recentRuns: raw.runs, drillCounters: raw.drillCounters, calibrationHistory: raw.calibrationHistory,
    });
    expect(save.playbookNudgeDismissed).toBe(raw.playbookNudgeDismissed);
  });
  it("is stable: migrating twice gives the same save", () => {
    const once = migrateSavedState(golden("save-v2.json"));
    expect(migrateSavedState(JSON.stringify(once))).toEqual(once);
  });
  it("boots the Lobby track record from the saved history", () => {
    const store = createGameStore(memStore(golden("save-v2.json")));
    expect(slot1(store.getState().save).calibrationHistory).toEqual(raw.calibrationHistory);
  });
  it("carries a v2 profile and onboarding flag into slot-1 and the device flags", () => {
    const profile = { displayName: "Chair", avatarId: "noor", roleId: "turnaround_cfo", simulationMode: "pure_benchmark" };
    const save = migrateSavedState({ ...raw, profile, onboardingDismissed: true });
    expect(slot1(save).profile).toEqual(profile);
    expect(save.onboardingDismissed).toBe(true);
  });
  it("drops only malformed forecasts and caps the history at 100", () => {
    const history = raw.calibrationHistory as unknown[];
    const mixed = {
      ...raw,
      calibrationHistory: [history[0], { scenarioId: "x" }, { ...(history[1] as object), predictedSurvivalPct: 140 }, { ...(history[1] as object), survivedBinary: 2 }, null, history[2]],
    };
    expect(slot1(migrateSavedState(JSON.stringify(mixed))).calibrationHistory).toEqual([history[0], history[2]]);
    const many = migrateSavedState({ ...raw, calibrationHistory: Array.from({ length: 130 }, () => history[0]) });
    expect(slot1(many).calibrationHistory).toHaveLength(100);
  });
});

describe("golden save v3 (written by GS-702)", () => {
  const raw = parsed("save-v3.json") as unknown as SaveData;
  it("holds three slots: two played, one empty, slot-1 active", () => {
    expect(raw.schemaVersion).toBe(3);
    expect(raw.activeSlotId).toBe("slot-1");
    expect(Object.keys(raw.slots)).toEqual(["slot-1", "slot-2", "slot-3"]);
    expect(raw.slots["slot-1"].progression.totalXp).toBeGreaterThan(0);
    expect(raw.slots["slot-1"].progression.completedScenarios.length).toBeGreaterThan(0);
    expect(raw.slots["slot-1"].progression.activePerkIds).toEqual(["stage_gate_discipline"]);
    expect(Object.keys(raw.slots["slot-1"].conceptMastery).length).toBeGreaterThan(0);
    expect(raw.slots["slot-2"].profile.displayName).toBe("Golden Slot Two");
    expect(raw.slots["slot-2"].progression.totalXp).toBeGreaterThan(0);
    expect(raw.slots["slot-3"]).toEqual(emptySlot("slot-3"));
  });
  it("round-trips unchanged", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v3.json"));
    expect(from).toBe(3);
    expect(save).toEqual(raw);
  });
  it("is stable: migrating twice gives the same save", () => {
    const once = migrateSavedState(golden("save-v3.json"));
    expect(migrateSavedState(JSON.stringify(once))).toEqual(once);
  });
  it("boots the active slot's profile and keeps the slots isolated", () => {
    const store = createGameStore(memStore(golden("save-v3.json")));
    expect(store.getState().profile.displayName).toBe("Golden Slot One");
    store.actions.switchSlot("slot-2");
    expect(store.getState().profile.displayName).toBe("Golden Slot Two");
    expect(store.getState().profile.simulationMode).toBe("pure_benchmark");
    expect(activeSlot(store.getState().save).recentRuns.every((r) => r.scenarioId === "quibi")).toBe(true);
  });
  it("falls back field by field inside a slot and keeps the other slots", () => {
    const bad = { ...raw, activeSlotId: "slot-9", slots: { ...raw.slots, "slot-2": { profile: 7, progression: { totalXp: "lots" }, conceptMastery: { "not-a-concept": "mastered" } } } };
    const save = migrateSavedState(JSON.stringify(bad));
    expect(save.activeSlotId).toBe("slot-1");
    expect(save.slots["slot-1"]).toEqual(raw.slots["slot-1"]);
    expect(save.slots["slot-2"]).toEqual(emptySlot("slot-2"));
  });
  it("never trusts forged XP or locked perks", () => {
    const forged = { ...raw, slots: { ...raw.slots, "slot-3": { ...emptySlot("slot-3"), progression: { totalXp: 1e12, activePerkIds: ["ecosystem_builder", "nope", "board_whisperer", "bridge_architect"] } } } };
    const p = migrateSavedState(forged).slots["slot-3"].progression;
    expect(p.totalXp).toBe(1_000_000);
    expect(p.activePerkIds).toEqual(["ecosystem_builder", "board_whisperer"]);
    const low = migrateSavedState({ ...raw, slots: { ...raw.slots, "slot-3": { progression: { totalXp: 10, activePerkIds: ["board_whisperer"] } } } });
    expect(low.slots["slot-3"].progression.activePerkIds).toEqual([]);
  });
});

describe("corrupt and unknown payloads never crash boot", () => {
  const cases: readonly [string, unknown][] = [
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["truncated JSON", golden("save-v1.json").slice(0, 120)],
    ["not JSON", "{lessons: oops"],
    ["a JSON number", "42"],
    ["a JSON array", "[1,2,3]"],
    ["a JSON string", "\"hello\""],
    ["schemaVersion as text", JSON.stringify({ schemaVersion: "1", lessons: [] })],
    ["negative schemaVersion", JSON.stringify({ schemaVersion: -3 })],
  ];
  it.each(cases)("falls back to an empty save for %s", (_label, value) => {
    expect(() => migrateSavedState(value)).not.toThrow();
    expect(migrateSavedState(value)).toEqual(emptySave());
  });
  it("treats a save from a newer build as unknown and starts clean", () => {
    expect(migrateSavedStateWithOrigin(JSON.stringify({ schemaVersion: 99, lessons: [] })).from).toBe("future");
  });
  it("drops only malformed records and keeps the valid ones", () => {
    const raw = parsed("save-v1.json");
    const lessons = raw.lessons as unknown[];
    const runs = raw.runs as unknown[];
    const mixed = {
      ...raw,
      lessons: [lessons[0], { id: 7 }, "junk", null, lessons[1]],
      runs: [{ id: "x" }, runs[0]],
      drillCounters: { netflix: 3, bad: "four", neg: -1, nan: null },
    };
    const save = slot1(migrateSavedState(JSON.stringify(mixed)));
    expect(save.lessonCards).toEqual([lessons[0], lessons[1]]);
    expect(save.recentRuns).toEqual([runs[0]]);
    expect(save.drillCounters).toEqual({ netflix: 3 });
  });
  it("caps stored runs at 50", () => {
    const run = (parsed("save-v1.json").runs as unknown[])[0];
    const save = migrateSavedState({ schemaVersion: 1, runs: Array.from({ length: 80 }, () => run) });
    expect(slot1(save).recentRuns).toHaveLength(50);
  });
  it("boots the store on a corrupt payload and on storage that throws", () => {
    expect(createGameStore(memStore("{{{")).getState().save).toEqual(emptySave());
    const throwing: KeyValueStore = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceeded"); } };
    expect(loadSave(throwing)).toEqual(emptySave());
    const store = createGameStore(throwing);
    expect(() => store.actions.dismissPlaybookNudge()).not.toThrow();
    expect(store.getState().save.playbookNudgeDismissed).toBe(true);
  });
});
