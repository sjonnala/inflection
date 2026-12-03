// GS-701 RPG Engine Pillar 1 (headless): roles, avatars, bounded modifiers, the Pure Benchmark identity, the event bus,
// the command log and deterministic replay. Every run goes through the real store and Run.step (playDriver); the
// Pure Benchmark checks compare against the unmodified engine that the locked parity fingerprints pin.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import {
  AVATAR_CATALOG, AVATAR_IDS, defaultProfile, profileOf, ROLE_CATALOG, ROLE_IDS, sanitizeDisplayName, STAT_KEYS, STAT_MAX, STAT_MIN,
  type RoleId,
} from "../domain/character";
import { backtest, DEFAULT_SEED } from "../engine/backtest";
import {
  computeRoleMoveModifier, computeRolePitchModifier, MOVE_MODIFIER_MAX, MOVE_MODIFIER_MIN, PITCH_MODIFIER_MAX, PITCH_MODIFIER_MIN,
  roleMoveBreakdown,
} from "../engine/characterModifiers";
import { createCommandLog, parseCommand, replayRunCommands, ReplayError, runFingerprint, type GameCommand } from "../engine/commandLog";
import { createEventBus, GAME_EVENT_TYPES, type GameEvent } from "../engine/eventBus";
import { REFERENCE_POLICIES } from "../engine/policies";
import { mulberry32 } from "../engine/prng";
import { Run } from "../engine/run";
import { migrateSavedState, STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { playTurn, referencePolicyName } from "../state/playDriver";
import { oddsBand, pitchModifier, profileView, showOnboarding } from "../state/selectors";
import { createGameStore, type GameStore } from "../state/store";

function memStore(seed?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const PLAYABLE = SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => e.meta.id);

/** Plays the scenario's reference plan to the end through the store (real Run.step on every turn). */
function playReference(store: GameStore, id: string): void {
  const policy = REFERENCE_POLICIES[id]?.[referencePolicyName(id)] ?? {};
  store.actions.openScenario(id);
  for (let g = 0; g < 64; g++) {
    const run = store.getState().run;
    if (!run || run.finished) return;
    playTurn(store, policy[run.nextTurn]);
  }
}

/** Plays do-nothing turns until the run's one kill-review pitch is used; returns true when it was. */
function playUntilPitch(store: GameStore, id: string): boolean {
  store.actions.openScenario(id);
  for (let g = 0; g < 64; g++) {
    const run = store.getState().run;
    if (!run || run.finished || run.killPitchUsed) break;
    playTurn(store, { moves: [] });
  }
  return store.getState().run?.killPitchUsed ?? false;
}

describe("GS-701 roles", () => {
  it("ships exactly the 5 spec roles, each with 5 stats on the 1-10 scale, a strength and a trade-off", () => {
    expect(ROLE_IDS).toEqual(["turnaround_cfo", "product_founder", "corporate_gm", "contrarian_operator", "growth_strategist"]);
    expect(ROLE_CATALOG.map((r) => r.roleId)).toEqual(ROLE_IDS);
    for (const r of ROLE_CATALOG) {
      expect(Object.keys(r.stats).sort()).toEqual([...STAT_KEYS].sort());
      for (const k of STAT_KEYS) {
        expect(Number.isInteger(r.stats[k])).toBe(true);
        expect(r.stats[k]).toBeGreaterThanOrEqual(STAT_MIN);
        expect(r.stats[k]).toBeLessThanOrEqual(STAT_MAX);
      }
      const values = STAT_KEYS.map((k) => r.stats[k]);
      expect(Math.max(...values), `${r.roleId} has a signature strength`).toBeGreaterThanOrEqual(8);
      expect(Math.min(...values), `${r.roleId} has a real weakness`).toBeLessThanOrEqual(6);
      expect(r.strength.length).toBeGreaterThan(10);
      expect(r.tradeOff.length).toBeGreaterThan(10);
      expect(r.mechanics.length).toBeGreaterThan(10);
    }
  });

  it("gives every role a real upside and a real downside somewhere in the 13 fixtures", () => {
    for (const roleId of ROLE_IDS) {
      const values = PLAYABLE.flatMap((id) => getScenario(id).moves.map((m) => computeRoleMoveModifier(roleId, m, "rpg")));
      expect(values.some((v) => v > 0), `${roleId} upside`).toBe(true);
      expect(values.some((v) => v < 0), `${roleId} downside`).toBe(true);
    }
  });

  it("matches the spec table on representative moves", () => {
    const sc = getScenario(PLAYABLE[0]);
    const base = sc.moves[0];
    const move = (pillarConcept: string, extra: Partial<typeof base> = {}) => ({ ...base, conceptIds: [pillarConcept], hindsight: false, riskTier: undefined, baseOdds: 40, ...extra });
    const ids: Record<string, string> = { P1: "", P2: "", P3: "", P4: "", P5: "" };
    // Pillar concept ids straight from the pinned KB skill tree.
    const tree = JSON.parse(readFileSync(join(process.cwd(), "src/data/kb-skill-tree.json"), "utf8")) as { concepts: { id: string; pillarId: string }[] };
    for (const p of Object.keys(ids)) ids[p] = tree.concepts.find((c) => c.pillarId === p)?.id ?? "";
    const v = (roleId: RoleId, m: ReturnType<typeof move>) => computeRoleMoveModifier(roleId, m, "rpg");
    expect(v("turnaround_cfo", move(ids.P1))).toBe(4);
    expect(v("turnaround_cfo", move(ids.P2))).toBe(4);
    expect(v("turnaround_cfo", move(ids.P4, { riskTier: "radical" }))).toBe(-2);
    expect(v("product_founder", move(ids.P4))).toBe(4);
    expect(v("product_founder", move(ids.P2))).toBe(-2);
    expect(v("corporate_gm", move(ids.P5))).toBe(3);
    expect(v("corporate_gm", move(ids.P3, { riskTier: "radical" }))).toBe(-2);
    expect(computeRolePitchModifier("corporate_gm", "rpg")).toBe(6);
    expect(v("contrarian_operator", move(ids.P3, { riskTier: "radical" }))).toBe(5);
    expect(v("contrarian_operator", move(ids.P3, { baseOdds: 70 }))).toBe(-3);
    expect(v("growth_strategist", move(ids.P3))).toBe(4);
    expect(v("growth_strategist", move(ids.P1))).toBe(-2);
  });
});

describe("GS-701 bounded modifiers", () => {
  it("keeps every move modifier in [-4, +6] and every pitch modifier in [0, +6] across all 13 fixtures", () => {
    for (const roleId of ROLE_IDS) {
      const p = computeRolePitchModifier(roleId, "rpg");
      expect(p).toBeGreaterThanOrEqual(PITCH_MODIFIER_MIN);
      expect(p).toBeLessThanOrEqual(PITCH_MODIFIER_MAX);
      for (const id of PLAYABLE) for (const m of getScenario(id).moves) {
        const b = roleMoveBreakdown({ roleId, mode: "rpg" }, m);
        expect(b.value).toBeGreaterThanOrEqual(MOVE_MODIFIER_MIN);
        expect(b.value).toBeLessThanOrEqual(MOVE_MODIFIER_MAX);
        expect(b.value === 0 ? b.reason === "" : b.reason.length > 0).toBe(true);
      }
    }
  });

  it("shows the role term in the Screen 4 odds band and keeps the target inside 5..95", () => {
    for (const id of PLAYABLE) {
      const sc = getScenario(id);
      for (const m of sc.moves) {
        const band = oddsBand(m, sc.macro[0], 0, { roleId: "contrarian_operator", mode: "rpg" });
        const plain = oddsBand(m, sc.macro[0], 0);
        expect(plain.role).toBe(0);
        expect(band.target).toBeGreaterThanOrEqual(5);
        expect(band.target).toBeLessThanOrEqual(95);
        if (band.role !== 0) expect(band.roleReason.length).toBeGreaterThan(0);
        expect(Math.abs(band.target - plain.target)).toBeLessThanOrEqual(Math.abs(band.role));
      }
    }
  });
});

describe("GS-701 Pure Benchmark identity (all 13 locked fixtures stay bit for bit)", () => {
  it("returns exactly 0 for every role and move in pure_benchmark mode and with no role", () => {
    for (const roleId of [...ROLE_IDS, null]) {
      expect(computeRolePitchModifier(roleId, "pure_benchmark")).toBe(0);
      for (const id of PLAYABLE) for (const m of getScenario(id).moves) {
        expect(computeRoleMoveModifier(roleId, m, "pure_benchmark")).toBe(0);
        expect(computeRoleMoveModifier(null, m, "rpg")).toBe(0);
      }
    }
  });

  it.each(PLAYABLE.map((id, i) => [id, ROLE_IDS[i % ROLE_IDS.length]] as const))(
    "%s backtests identically with no role, a null role in RPG Mode and %s in Pure Benchmark",
    (id, roleId) => {
      const sc = getScenario(id);
      const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
      const ref = backtest(sc, "C1", policy);
      const pure = backtest(sc, "C1", policy, undefined, DEFAULT_SEED, 0, { roleId, mode: "pure_benchmark" });
      const none = backtest(sc, "C1", policy, undefined, DEFAULT_SEED, 0, { roleId: null, mode: "rpg" });
      expect(pure.fingerprint).toBe(ref.fingerprint);
      expect(none.fingerprint).toBe(ref.fingerprint);
      expect(pure.survivalPct).toBe(ref.survivalPct);
    },
  );

  it("does change outcomes in RPG Mode with a role (the modifiers are live, not cosmetic)", () => {
    const changed = PLAYABLE.some((id) => {
      const sc = getScenario(id);
      const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
      const ref = backtest(sc, "C1", policy, 200);
      return ROLE_IDS.some((roleId) => backtest(sc, "C1", policy, 200, DEFAULT_SEED, 0, { roleId, mode: "rpg" }).fingerprint !== ref.fingerprint);
    });
    expect(changed).toBe(true);
  });

  it("adds exactly +6 to the Corporate GM's kill-review pitch odds, and nothing in Pure Benchmark", () => {
    let unclamped = 0;
    const clamp = (v: number) => Math.max(2, Math.min(90, v));
    for (const id of PLAYABLE) {
      const sc = getScenario(id);
      for (const policy of [{}, REFERENCE_POLICIES[id][referencePolicyName(id)]]) {
        for (const [role, bonus] of [[{ roleId: "corporate_gm", mode: "rpg" }, 6], [{ roleId: "corporate_gm", mode: "pure_benchmark" }, 0]] as const) {
          const run = new Run(sc, sc.checkpoints[0], undefined, 0, role);
          run.play(policy, mulberry32(DEFAULT_SEED));
          for (const t of run.turns) {
            if (!t.review) continue;
            const raw = sc.mode === "corporate_gm" ? t.stateAfter.strategicValue + t.review.meter / 2 - 20 : t.review.meter - 25;
            expect(t.review.pitchOdds).toBe(clamp(raw + bonus));
            if (bonus > 0 && raw + bonus > 2 && raw + bonus < 90) unclamped += 1;
          }
        }
      }
    }
    expect(unclamped).toBeGreaterThan(0);
  });
});

describe("GS-701 avatars", () => {
  it("ships 6 avatars with unique monograms and a full future asset-slot manifest", () => {
    expect(AVATAR_IDS).toHaveLength(6);
    expect(new Set(AVATAR_CATALOG.map((a) => a.monogram)).size).toBe(6);
    for (const a of AVATAR_CATALOG) {
      expect(Object.keys(a.assetSlots).sort()).toEqual(["idleAnim", "model3dGlb", "portrait2d", "spriteSheet2d", "voiceProfile"]);
      expect(a.assetSlots.idleAnim.length).toBeGreaterThan(0);
      expect(a.monogram).toMatch(/^[A-Z]{2}$/);
    }
  });

  it("uses only accent tokens defined in tokens.css", () => {
    const css = readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8");
    for (const a of AVATAR_CATALOG) expect(css).toContain(`${a.accentToken}:`);
  });
});

describe("GS-701 profile parsing", () => {
  it("never throws and falls back field by field", () => {
    for (const bad of [null, undefined, 3, "x", [], { avatarId: "zed", roleId: 9, simulationMode: "chaos" }]) {
      const p = profileOf(bad);
      expect(p.avatarId).toBeNull();
      expect(p.roleId).toBeNull();
      expect(p.simulationMode).toBe("rpg");
    }
    expect(profileOf({ displayName: "  Ada   L. ", avatarId: "noor", roleId: "corporate_gm", simulationMode: "pure_benchmark" }))
      .toEqual({ displayName: "Ada L.", avatarId: "noor", roleId: "corporate_gm", simulationMode: "pure_benchmark" });
    expect(sanitizeDisplayName("")).toBe(defaultProfile().displayName);
    expect(sanitizeDisplayName("x".repeat(80))).toHaveLength(32);
  });
});

describe("GS-701 event bus", () => {
  it("numbers events monotonically, stamps them from the injected clock and keeps history", () => {
    let t = 1000;
    const bus = createEventBus({ now: () => (t += 5) });
    const seen: GameEvent[] = [];
    const typed: GameEvent[] = [];
    bus.subscribe((e) => seen.push(e));
    const off = bus.subscribe((e) => typed.push(e), "CONCEPT_REVIEWED");
    bus.emit("AVATAR_SELECTED", { avatarId: "aria" });
    bus.emit("CONCEPT_REVIEWED", { conceptId: "m502-08" });
    off();
    bus.emit("CONCEPT_REVIEWED", { conceptId: "qm501-02" });
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(seen.map((e) => e.timestamp)).toEqual([1005, 1010, 1015]);
    expect(typed.map((e) => e.type)).toEqual(["CONCEPT_REVIEWED"]);
    expect(bus.getHistory()).toHaveLength(3);
    bus.clear();
    expect(bus.getHistory()).toHaveLength(0);
    expect(bus.emit("LEVEL_UP", { level: 2, rankId: "director", title: "Director", totalXp: 400 }).seq).toBe(1);
  });

  it("survives a throwing listener and caps history", () => {
    const bus = createEventBus({ now: () => 0, maxHistory: 3 });
    const got: number[] = [];
    bus.subscribe(() => { throw new Error("boom"); });
    bus.subscribe((e) => got.push(e.seq));
    for (let i = 0; i < 5; i++) bus.emit("XP_EARNED", { amount: 1, reason: "test", totalXp: i + 1 });
    expect(got).toEqual([1, 2, 3, 4, 5]);
    expect(bus.getHistory().map((e) => e.seq)).toEqual([3, 4, 5]);
    expect(GAME_EVENT_TYPES).toHaveLength(24);
  });

  it("emits store events in play order: RUN_STARTED, TURN_RESOLVED per turn, RUN_COMPLETED, then quests, XP awards and achievements", () => {
    const store = createGameStore(memStore());
    store.actions.selectRole("growth_strategist");
    store.actions.selectAvatar("kenji");
    store.actions.setSimulationMode("pure_benchmark");
    playReference(store, "netflix");
    const h = store.events.getHistory();
    const types = h.map((e) => e.type);
    expect(types.slice(0, 4)).toEqual(["ROLE_CHANGED", "AVATAR_SELECTED", "MODE_CHANGED", "RUN_STARTED"]);
    const done = types.indexOf("RUN_COMPLETED");
    expect(done).toBeGreaterThan(0);
    // GS-703: after RUN_COMPLETED come QUEST_COMPLETED, then XP_EARNED / LEVEL_UP, then ACHIEVEMENT_UNLOCKED, in that order.
    const phase: Record<string, number> = { QUEST_COMPLETED: 0, XP_EARNED: 1, LEVEL_UP: 1, ACHIEVEMENT_UNLOCKED: 2 };
    const tail = types.slice(done + 1);
    expect(tail.every((x) => x in phase)).toBe(true);
    for (let i = 1; i < tail.length; i++) expect(phase[tail[i]]).toBeGreaterThanOrEqual(phase[tail[i - 1]]);
    expect(tail.filter((x) => x === "XP_EARNED").length).toBeGreaterThan(0);
    const run = store.getState().run;
    expect(types.filter((x) => x === "TURN_RESOLVED")).toHaveLength(run?.turns.length ?? -1);
    for (let i = 1; i < h.length; i++) expect(h[i].seq).toBe(h[i - 1].seq + 1);
    expect(store.getState().telemetry.eventCount).toBe(h.length);
  });

  it("emits KILL_REVIEW_TRIGGERED when a pitch is attempted", () => {
    const store = createGameStore(memStore());
    expect(PLAYABLE.some((id) => playUntilPitch(store, id))).toBe(true);
    expect(store.events.getHistory().some((e) => e.type === "KILL_REVIEW_TRIGGERED")).toBe(true);
  });
});

describe("GS-701 command log and deterministic replay", () => {
  it("parses only well-formed commands and serializes as plain JSON", () => {
    expect(parseCommand({ type: "COMMIT_TURN", turn: 1, moves: ["M1"], tokensAgainst: {} })).not.toBeNull();
    expect(parseCommand({ type: "COMMIT_TURN", turn: "1", moves: [], tokensAgainst: {} })).toBeNull();
    expect(parseCommand({ type: "SELECT_PROFILE", displayName: "x", avatarId: "nope", roleId: null })).toBeNull();
    expect(parseCommand({ type: "WIPE" })).toBeNull();
    const log = createCommandLog(2);
    log.record({ type: "SKIP_FORECAST" });
    log.record({ type: "REVIEW_CONCEPT", conceptId: "a" });
    log.record({ type: "REVIEW_CONCEPT", conceptId: "b" });
    expect(log.toJSON()).toEqual([{ type: "REVIEW_CONCEPT", conceptId: "a" }, { type: "REVIEW_CONCEPT", conceptId: "b" }]);
  });

  it.each(PLAYABLE.map((id, i) => [id, ROLE_IDS[i % ROLE_IDS.length]] as const))(
    "%s replays to the live run's exact fingerprint in RPG Mode as %s",
    (id, roleId) => {
      const store = createGameStore(memStore());
      store.actions.selectRole(roleId);
      store.actions.selectAvatar("sofia");
      playReference(store, id);
      const cmds = JSON.parse(JSON.stringify(store.commands.toJSON())) as GameCommand[];
      const replay = replayRunCommands(getScenario(id), cmds);
      const live = store.getState().run;
      expect(live?.finished).toBe(true);
      expect(replay.fingerprint).toBe(runFingerprint(live));
      expect(replay.run?.status).toBe(live?.status);
      expect(replay.profile.roleId).toBe(roleId);
      expect(store.getState().telemetry.commandCount).toBe(cmds.length);
    },
  );

  it("replays forecasts, concept reviews, a rewind and a kill pitch", () => {
    const store = createGameStore(memStore());
    store.actions.selectRole("corporate_gm");
    const id = PLAYABLE.find((x) => playUntilPitch(store, x));
    expect(id).toBeDefined();
    if (!id) return;
    // Rewind under the same seed and difficulty extends the log; then lock a forecast and review a concept.
    const sc = getScenario(id);
    store.actions.rewind(sc.checkpoints[0].id);
    store.actions.lockForecast(42);
    store.actions.reviewConcept(sc.moves[0].conceptIds[0]);
    playUntilPitchSameRun(store);
    const cmds = store.commands.toJSON();
    const types = cmds.map((c) => c.type);
    expect(types).toContain("REWIND_CHECKPOINT");
    expect(types).toContain("ATTEMPT_KILL_PITCH");
    expect(types).toContain("LOCK_FORECAST");
    expect(types).toContain("REVIEW_CONCEPT");
    const replay = replayRunCommands(sc, cmds);
    expect(replay.fingerprint).toBe(runFingerprint(store.getState().run));
    expect(replay.forecast).toEqual({ status: "locked", pct: 42 });
    expect(replay.reviewedConcepts).toEqual([sc.moves[0].conceptIds[0]]);
  });

  it("rejects a command stream that could not have happened live", () => {
    const sc = getScenario(PLAYABLE[0]);
    expect(() => replayRunCommands(sc, [{ type: "COMMIT_TURN", turn: 1, moves: [], tokensAgainst: {} }])).toThrow(ReplayError);
    expect(() => replayRunCommands(sc, [{ type: "START_RUN", scenarioId: "not-this", checkpointId: "C1", seed: 1, difficulty: "standard" }])).toThrow(ReplayError);
  });
});

function playUntilPitchSameRun(store: GameStore): void {
  for (let g = 0; g < 64; g++) {
    const run = store.getState().run;
    if (!run || run.finished || run.killPitchUsed) return;
    playTurn(store, { moves: [] });
  }
}

describe("GS-701 store and saves", () => {
  it("keeps the running run's role; a role or mode change applies from the next run", () => {
    const store = createGameStore(memStore());
    store.actions.selectRole("turnaround_cfo");
    store.actions.openScenario(PLAYABLE[0]);
    store.actions.selectRole("contrarian_operator");
    store.actions.setSimulationMode("pure_benchmark");
    expect(store.getState().run?.role).toEqual({ roleId: "turnaround_cfo", mode: "rpg" });
    expect(profileView(store.getState()).pendingForNextRun).toBe(true);
    store.actions.newRun();
    expect(store.getState().run?.role).toEqual({ roleId: "contrarian_operator", mode: "pure_benchmark" });
    expect(pitchModifier(store.getState()).value).toBe(0);
  });

  it("default profile changes nothing: the same live run as before GS-701", () => {
    const a = createGameStore(memStore());
    playReference(a, "amazon");
    const run = a.getState().run;
    const sc = getScenario("amazon");
    const ref = new Run(sc, sc.checkpoints[0]);
    const policy = REFERENCE_POLICIES.amazon[referencePolicyName("amazon")];
    ref.play(policy, mulberry32(DEFAULT_SEED));
    expect(runFingerprint(run)).toBe(runFingerprint(ref));
  });

  it("persists the profile in the active slot and the onboarding flag, and reloads them", () => {
    const kv = memStore();
    const store = createGameStore(kv);
    expect(showOnboarding(store.getState())).toBe(true);
    store.actions.selectAvatar("theo");
    store.actions.selectRole("product_founder");
    store.actions.setDisplayName("  Satish  ");
    store.actions.dismissOnboarding();
    const raw = JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    expect(raw.schemaVersion).toBe(3);
    const slots = raw.slots as Record<string, { profile: unknown }>;
    expect(slots["slot-1"].profile).toEqual({ displayName: "Satish", avatarId: "theo", roleId: "product_founder", simulationMode: "rpg" });
    expect(raw.onboardingDismissed).toBe(true);
    const again = createGameStore(kv).getState();
    expect(again.profile).toEqual(slots["slot-1"].profile);
    expect(showOnboarding(again)).toBe(false);
  });

  it("loads the three pre-v3 golden saves with the default profile in slot-1", () => {
    for (const f of ["save-v0-legacy.json", "save-v1.json", "save-v2.json"]) {
      const text = readFileSync(join(process.cwd(), "src/test/fixtures", f), "utf8");
      const save = migrateSavedState(text);
      expect(save.slots["slot-1"].profile).toEqual(defaultProfile());
      expect(save.onboardingDismissed).toBe(false);
      expect(createGameStore(memStore(text)).getState().profile).toEqual(defaultProfile());
    }
  });
});
