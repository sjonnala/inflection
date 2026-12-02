// GS-501 / GS-601: versioned save schema. Golden saves in src/test/fixtures/ are real payloads written by the game
// itself: save-v0-legacy.json by the pre-GS-501 build (main @ 066b2a9), save-v1.json by GS-501 (main @ 748e72d) and
// save-v2.json by GS-601 (the store booted from save-v1.json, then four runs played through playDriver: three with a
// locked forecast, one skipped). Never delete or edit them; every schema bump adds a new golden save and keeps the
// older ones passing (docs/TRAPS.md, docs/DECISIONS.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  emptySave, loadSave, migrateSavedState, migrateSavedStateWithOrigin, SAVE_SCHEMA_VERSION, STORAGE_KEY, writeSave, type KeyValueStore,
} from "../state/persistence";
import { createGameStore } from "../state/store";

const FIXTURES = join(__dirname, "fixtures");
const golden = (name: string): string => readFileSync(join(FIXTURES, name), "utf8");
const parsed = (name: string): Record<string, unknown> => JSON.parse(golden(name)) as Record<string, unknown>;

function memStore(seed?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("save schema version", () => {
  it("is 2 and is written into every save, with an empty calibration history", () => {
    expect(SAVE_SCHEMA_VERSION).toBe(2);
    expect(emptySave().schemaVersion).toBe(2);
    expect(emptySave().calibrationHistory).toEqual([]);
    const kv = memStore();
    writeSave(emptySave(), kv);
    expect(JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}").schemaVersion).toBe(2);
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
  it("migrates to the current version with every lesson, run, counter and flag intact", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v0-legacy.json"));
    expect(from).toBe(0);
    expect(save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(save.calibrationHistory).toEqual([]);
    expect(save.lessons).toEqual(raw.lessons);
    expect(save.runs).toEqual(raw.runs);
    expect(save.drillCounters).toEqual(raw.drillCounters);
    expect(save.playbookNudgeDismissed).toBe(raw.playbookNudgeDismissed);
    expect(save.lessons.length).toBeGreaterThan(0);
    expect(save.runs.length).toBeGreaterThan(0);
  });
  it("migrates the older GS-201 shape (no Playbook flag) too", () => {
    const gs201 = { ...raw };
    delete gs201.playbookNudgeDismissed;
    const save = migrateSavedState(JSON.stringify(gs201));
    expect(save.playbookNudgeDismissed).toBe(false);
    expect(save.lessons).toEqual(raw.lessons);
  });
  it("boots a store from a legacy save and rewrites it as the current version on the next save", () => {
    const kv = memStore(golden("save-v0-legacy.json"));
    const store = createGameStore(kv);
    expect(store.getState().save.lessons).toEqual(raw.lessons);
    store.actions.dismissPlaybookNudge();
    const rewritten = JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    expect(rewritten.schemaVersion).toBe(2);
    expect(rewritten.lessons).toEqual(raw.lessons);
    expect(rewritten.runs).toEqual(raw.runs);
    expect(rewritten.calibrationHistory).toEqual([]);
  });
});

describe("golden save v1 (written by GS-501, main @ 748e72d)", () => {
  const raw = parsed("save-v1.json");
  it("is the exact v1 shape: schemaVersion 1 and no calibration history", () => {
    expect(raw.schemaVersion).toBe(1);
    expect(Object.keys(raw).sort()).toEqual(["drillCounters", "lessons", "playbookNudgeDismissed", "runs", "schemaVersion"]);
  });
  it("migrates to v2 with every v1 field unchanged and an empty calibration history", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v1.json"));
    expect(from).toBe(1);
    expect(save).toEqual({ ...raw, schemaVersion: 2, calibrationHistory: [] });
  });
  it("boots a store from a v1 save and rewrites it as v2 on the next save", () => {
    const kv = memStore(golden("save-v1.json"));
    const store = createGameStore(kv);
    store.actions.dismissPlaybookNudge();
    const rewritten = JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    expect(rewritten.schemaVersion).toBe(2);
    expect(rewritten.lessons).toEqual(raw.lessons);
    expect(rewritten.runs).toEqual(raw.runs);
    expect(rewritten.drillCounters).toEqual(raw.drillCounters);
    expect(rewritten.calibrationHistory).toEqual([]);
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
  it("round-trips unchanged", () => {
    const { save, from } = migrateSavedStateWithOrigin(golden("save-v2.json"));
    expect(from).toBe(2);
    expect(save).toEqual(raw);
  });
  it("is stable: migrating twice gives the same save", () => {
    const once = migrateSavedState(golden("save-v2.json"));
    expect(migrateSavedState(JSON.stringify(once))).toEqual(once);
  });
  it("boots the Lobby track record from the saved history", () => {
    const store = createGameStore(memStore(golden("save-v2.json")));
    expect(store.getState().save.calibrationHistory).toEqual(raw.calibrationHistory);
  });
  it("drops only malformed forecasts and caps the history at 100", () => {
    const history = raw.calibrationHistory as unknown[];
    const mixed = {
      ...raw,
      calibrationHistory: [history[0], { scenarioId: "x" }, { ...(history[1] as object), predictedSurvivalPct: 140 }, { ...(history[1] as object), survivedBinary: 2 }, null, history[2]],
    };
    expect(migrateSavedState(JSON.stringify(mixed)).calibrationHistory).toEqual([history[0], history[2]]);
    const many = migrateSavedState({ ...raw, calibrationHistory: Array.from({ length: 130 }, () => history[0]) });
    expect(many.calibrationHistory).toHaveLength(100);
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
    const save = migrateSavedState(JSON.stringify(mixed));
    expect(save.lessons).toEqual([lessons[0], lessons[1]]);
    expect(save.runs).toEqual([runs[0]]);
    expect(save.drillCounters).toEqual({ netflix: 3 });
  });
  it("caps stored runs at 50", () => {
    const run = (parsed("save-v1.json").runs as unknown[])[0];
    const save = migrateSavedState({ schemaVersion: 1, runs: Array.from({ length: 80 }, () => run) });
    expect(save.runs).toHaveLength(50);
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
