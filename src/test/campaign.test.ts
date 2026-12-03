// GS-703 RPG Engine Pillar 3, headless: the 3-Act campaign graph and unlock rules, the Board Legend Capstone, Free Play
// and the ?dev=1 bypass, quest assignment and evaluation across roles and scenarios, idempotent quest XP, achievements,
// backward-compatible saves and the 106-concept Framework Codex index. Every run is driven through the real store.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getEntry, SCENARIO_REGISTRY } from "../data/registry";
import { makeForecastEntry, type ForecastEntry } from "../domain/calibration";
import { ACT_IDS, ACTS, actOf, campaignOf, emptyCampaign } from "../domain/campaign";
import { ROLE_IDS, type RoleId } from "../domain/character";
import { CONCEPTS, conceptUrl } from "../domain/kb";
import { PILLAR_IDS } from "../domain/mastery";
import { QUEST_XP, questKey, type QuestId } from "../domain/quests";
import { campaignView, wonScenarios, type CampaignInput } from "../engine/campaignEngine";
import { buildCodexIndex, DEFAULT_CODEX_FILTER, filterCodex } from "../engine/codex";
import { REFERENCE_POLICIES } from "../engine/policies";
import { assignQuests, evaluateQuest, radicalMovesFrom, settleQuests, type QuestRunView } from "../engine/questEngine";
import { settleAchievements, slotCampaign } from "../state/campaignSlice";
import { campaignJourney, campaignSnapshot, codexEntries, runQuestCards } from "../state/campaignSelectors";
import { activeSlot, emptySlot, loadSave, STORAGE_KEY, writeSave, type KeyValueStore } from "../state/persistence";
import { bugSnapshot, devJump, playTurn, referencePolicyName } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(seed?: string): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (seed !== undefined) data.set(STORAGE_KEY, seed);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
const golden = (name: string): string => readFileSync(join(__dirname, "fixtures", name), "utf8");
const slotOfStore = (store: GameStore) => activeSlot(store.getState().save);
const input = (p: Partial<CampaignInput>): CampaignInput => ({ totalXp: 0, wonScenarioIds: [], forecasts: [], freePlayUnlocked: false, dev: false, ...p });
const fc = (pred: number, survived: boolean): ForecastEntry => {
  const e = makeForecastEntry({ scenarioId: "amazon", checkpointId: "C1", turn: 1, predictedSurvivalPct: pred, actualSurvivalRatePct: 50, survived, recordedAt: "" });
  if (!e) throw new Error("bad forecast");
  return e;
};
/** Plays the rest of the run on the scenario's reference plan, through the store. */
function playOut(store: GameStore, scenarioId: string): void {
  const policy = REFERENCE_POLICIES[scenarioId]?.[referencePolicyName(scenarioId)] ?? {};
  for (let guard = 0; guard < 64; guard++) {
    const run = store.getState().run;
    if (!run || run.finished) return;
    playTurn(store, policy[run.nextTurn]);
  }
}

describe("GS-703 campaign graph", () => {
  it("puts all 15 registry scenarios into Acts I-III exactly once, in the board's order", () => {
    expect(ACT_IDS).toEqual(["act-1", "act-2", "act-3"]);
    expect(ACTS.map((a) => a.scenarioIds)).toEqual([
      ["reader", "quibi", "airbnb"],
      ["netflix", "nokia", "blockbuster", "glass", "stadia", "chegg"],
      ["amazon", "fedex", "uber", "apple", "tesla", "duolingo"],
    ]);
    const all = ACTS.flatMap((a) => a.scenarioIds);
    expect(new Set(all).size).toBe(15);
    expect([...all].sort()).toEqual(SCENARIO_REGISTRY.map((e) => e.meta.id).sort());
    for (const id of all) expect(getEntry(id).meta.playable).toBe(true);
    expect(actOf("nokia")?.actId).toBe("act-2");
    expect(actOf("not-a-case")).toBeNull();
  });

  it("opens Act I from the start and Act II at 2 Act I wins or 400 XP", () => {
    const fresh = campaignView(input({}));
    expect(fresh.unlockedActs).toEqual(["act-1"]);
    expect(fresh.acts[0].openedBy).toBe("start");
    expect(fresh.acts[1].requirement).toBe("Win 2 Act I cases or reach 400 XP");
    const oneWin = campaignView(input({ wonScenarioIds: ["quibi"], totalXp: 200 }));
    expect(oneWin.unlockedActs).toEqual(["act-1"]);
    expect(oneWin.acts[1].gateProgress).toBeCloseTo(0.5, 6);
    const byWins = campaignView(input({ wonScenarioIds: ["quibi", "reader"] }));
    expect(byWins.unlockedActs).toEqual(["act-1", "act-2"]);
    expect(byWins.acts[1].openedBy).toBe("wins");
    const byXp = campaignView(input({ totalXp: 400 }));
    expect(byXp.acts[1].openedBy).toBe("xp");
    expect(campaignView(input({ totalXp: 399 })).acts[1].unlocked).toBe(false);
    // Act II wins do not count toward Act II's own gate.
    expect(campaignView(input({ wonScenarioIds: ["nokia", "glass"] })).acts[1].earned).toBe(false);
  });

  it("opens Act III at 2 Act II wins or 1,400 XP", () => {
    expect(campaignView(input({ wonScenarioIds: ["nokia", "glass"] })).acts[2].openedBy).toBe("wins");
    expect(campaignView(input({ totalXp: 1400 })).unlockedActs).toEqual(["act-1", "act-2", "act-3"]);
    const near = campaignView(input({ totalXp: 1399, wonScenarioIds: ["nokia"] }));
    expect(near.acts[2].unlocked).toBe(false);
    expect(near.acts[2].requirement).toBe("Win 2 Act II cases or reach 1,400 XP");
    expect(near.acts[2].gateProgress).toBeCloseTo(1399 / 1400, 6);
  });

  it("Free Play and ?dev=1 open every Act without counting as earned", () => {
    const free = campaignView(input({ freePlayUnlocked: true }));
    expect(free.unlockedActs).toEqual(["act-1", "act-2", "act-3"]);
    expect(free.acts.map((a) => a.openedBy)).toEqual(["start", "free_play", "free_play"]);
    expect(free.acts[2].earned).toBe(false);
    const dev = campaignView(input({ dev: true, freePlayUnlocked: true }));
    expect(dev.acts.map((a) => a.openedBy)).toEqual(["start", "dev", "dev"]);
  });

  it("awards the Board Legend Capstone only for 3 Act III wins and an average Brier of 0.20 or better over 3+ forecasts", () => {
    const wins = ["amazon", "fedex", "tesla"];
    const sharp = [fc(90, true), fc(80, true), fc(20, false)];
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: sharp })).capstone.met).toBe(true);
    expect(campaignView(input({ wonScenarioIds: wins.slice(0, 2), forecasts: sharp })).capstone.met).toBe(false);
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: sharp.slice(0, 2) })).capstone.met).toBe(false);
    // Brier exactly 0.20 passes; 0.25 (a coin flip) does not.
    const edge = [0, 1, 2].map(() => fc(80, false)).map((e) => ({ ...e, predictedSurvivalPct: 100 - Math.sqrt(0.2) * 100, survivedBinary: 1 as const }));
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: edge })).capstone.avgBrier).toBeCloseTo(0.2, 9);
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: edge })).capstone.met).toBe(true);
    const coin = [fc(50, true), fc(50, false), fc(50, true)];
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: coin })).capstone.met).toBe(false);
    expect(campaignView(input({ wonScenarioIds: wins, forecasts: sharp })).achievementsMet).toEqual(["act-3-cleared", "board-legend-capstone"]);
  });

  it("credits wins from completed scenarios and run history, so legacy saves keep their progress", () => {
    expect(wonScenarios(["nokia"], [{ scenarioId: "glass", status: "won" }, { scenarioId: "amazon", status: "killed" }]).sort()).toEqual(["glass", "nokia"]);
    const store = createGameStore(memStore(golden("save-v3.json")));
    const j = campaignJourney(store.getState(), false);
    const act2 = j.acts.find((a) => a.act.actId === "act-2");
    expect(act2?.wonIds.length).toBeGreaterThanOrEqual(1);
    expect(j.freePlayUnlocked).toBe(false);
  });
});

describe("GS-703 Free Play flag and saves", () => {
  it("keeps the flag per slot, persists it, and leaves a slot without it byte-for-byte unchanged", () => {
    const kv = memStore();
    const store = createGameStore(kv);
    expect("campaign" in slotOfStore(store)).toBe(false);
    store.actions.setFreePlay(true);
    expect(slotCampaign(slotOfStore(store)).freePlayUnlocked).toBe(true);
    const saved = JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}") as { slots: Record<string, { campaign?: unknown }> };
    expect(saved.slots["slot-1"].campaign).toEqual({ freePlayUnlocked: true, completedQuestKeys: [], achievements: [] });
    expect("campaign" in saved.slots["slot-2"]).toBe(false);
    store.actions.switchSlot("slot-2");
    expect(slotCampaign(slotOfStore(store)).freePlayUnlocked).toBe(false);
    const reloaded = createGameStore(memStore(kv.data.get(STORAGE_KEY)));
    expect(slotCampaign(reloaded.getState().save.slots["slot-1"]).freePlayUnlocked).toBe(true);
  });

  it("round-trips the golden v3 save unchanged and parses a forged campaign record safely", () => {
    const raw = golden("save-v3.json");
    const kv = memStore();
    writeSave(loadSave(memStore(raw)), kv);
    expect(JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}")).toEqual(JSON.parse(raw));
    expect(campaignOf({ freePlayUnlocked: "yes", completedQuestKeys: ["a", "a", 7, ""], achievements: ["act-1-cleared", "made-up"] })).toEqual({
      freePlayUnlocked: false, completedQuestKeys: ["a"], achievements: ["act-1-cleared"],
    });
    expect(campaignOf(null)).toEqual(emptyCampaign());
    expect(emptySlot("slot-3")).not.toHaveProperty("campaign");
  });

  it("exports and imports the campaign record with the slot", () => {
    const source = createGameStore(memStore());
    source.actions.setFreePlay(true);
    devJump(source, "quibi", "postmortem");
    const json = source.actions.exportSlotJson();
    const target = createGameStore(memStore());
    expect(target.actions.importSlotJson(json).ok).toBe(true);
    expect(slotCampaign(slotOfStore(target))).toEqual(slotCampaign(slotOfStore(source)));
  });
});

describe("GS-703 quest assignment", () => {
  const roles: (RoleId | null)[] = [null, ...ROLE_IDS];
  it("assigns 1 Primary + 2 distinct Bonus quests to every scenario, checkpoint and role, deterministically", () => {
    for (const e of SCENARIO_REGISTRY) {
      const sc = e.scenario;
      if (!sc) continue;
      for (const cp of sc.checkpoints) {
        for (const role of roles) {
          const q = assignQuests(sc, cp.turn, role);
          expect(q).toHaveLength(3);
          expect(q[0]).toBe("survive_kill_review");
          expect(q[1]).toBe(sc.mode === "startup_ceo" ? "capital_steward" : "sponsor_shield");
          expect(new Set(q).size).toBe(3);
          expect(assignQuests(sc, cp.turn, role)).toEqual(q);
        }
      }
    }
  });

  it("makes Bonus 2 Contrarian Conviction only for contrarian-leaning roles with 2+ radical bets still reachable", () => {
    const nokia = getEntry("nokia").scenario;
    const reader = getEntry("reader").scenario;
    if (!nokia || !reader) throw new Error("missing fixtures");
    expect(radicalMovesFrom(reader, 1)).toBe(0);
    expect(radicalMovesFrom(nokia, 1)).toBeGreaterThanOrEqual(2);
    for (const r of ["contrarian_operator", "product_founder", "growth_strategist"] as const) expect(assignQuests(nokia, 1, r)[2]).toBe("contrarian_conviction");
    for (const r of [null, "turnaround_cfo", "corporate_gm"] as const) expect(assignQuests(nokia, 1, r)[2]).toBe("calibrated_mind");
    expect(assignQuests(reader, 1, "contrarian_operator")[2]).toBe("calibrated_mind");
  });

  it("assigns quests when the run starts and resets results on a new run", () => {
    const store = createGameStore(memStore());
    store.actions.selectRole("contrarian_operator");
    store.actions.openScenario("nokia");
    expect(store.getState().runQuests).toEqual(["survive_kill_review", "sponsor_shield", "contrarian_conviction"]);
    expect(runQuestCards(store.getState()).map((q) => q.status)).toEqual(["active", "active", "active"]);
    devJump(store, "quibi", "postmortem");
    expect(store.getState().questResults).not.toBeNull();
    store.actions.newRun();
    expect(store.getState().questResults).toBeNull();
    expect(store.getState().runQuests).toEqual(["survive_kill_review", "capital_steward", "calibrated_mind"]);
  });
});

describe("GS-703 quest evaluation", () => {
  it("settles a won run: Primary and the mode bonus complete from the real final state", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const s = store.getState();
    expect(s.run?.status).toBe("won");
    const byId = Object.fromEntries((s.questResults ?? []).map((q) => [q.questId, q]));
    expect(byId.survive_kill_review.status).toBe("completed");
    expect(byId.survive_kill_review.xp).toBe(QUEST_XP.primary);
    expect(byId.sponsor_shield.status).toBe((s.run?.state.sponsorSupport ?? 0) >= 45 ? "completed" : "failed");
    expect(byId.calibrated_mind.status).toBe("failed");
    expect(byId.calibrated_mind.detail).toBe("forecast skipped");
  });

  it("fails the survival quests on a killed run but still credits landed radical bets", () => {
    const store = createGameStore(memStore());
    store.actions.selectRole("contrarian_operator");
    devJump(store, "amazon", "postmortem");
    const s = store.getState();
    expect(s.run?.status).toBe("killed");
    const status = Object.fromEntries((s.questResults ?? []).map((q) => [q.questId, q.status]));
    expect(status).toEqual({ survive_kill_review: "failed", capital_steward: "failed", contrarian_conviction: "completed" });
  });

  it("completes Calibrated Mind when the locked forecast is within 10 points of the 1,000-trial survival rate", () => {
    const run = (pct: number): string => {
      const store = createGameStore(memStore());
      devJump(store, "glass", "turn1");
      store.actions.lockForecast(pct);
      playOut(store, "glass");
      const s = store.getState();
      const ps = s.postMortem?.scores.policySurvivalPct ?? -1;
      const q = s.questResults?.find((x) => x.questId === "calibrated_mind");
      expect(q?.status).toBe(Math.abs(pct - ps) <= 10 ? "completed" : "failed");
      return q?.status ?? "";
    };
    expect(run(36)).toBe("completed");
    expect(run(95)).toBe("failed");
  });

  it("evaluates live standing on a real checkpoint state and never completes the survival quests early", () => {
    const sc = getEntry("quibi").scenario;
    if (!sc) throw new Error("no quibi");
    const view: QuestRunView = {
      scenario: sc, status: "running", finished: false, turns: [], state: sc.checkpoints[0].state, forecast: { status: "open", pct: null }, policySurvivalPct: null,
    };
    expect(evaluateQuest("survive_kill_review", view).status).toBe("active");
    expect(evaluateQuest("capital_steward", view).detail).toMatch(/^runway \d+\.\d turns$/);
    expect(evaluateQuest("calibrated_mind", view).status).toBe("active");
    expect(evaluateQuest("calibrated_mind", { ...view, forecast: { status: "skipped", pct: null } }).status).toBe("failed");
    expect(evaluateQuest("contrarian_conviction", view)).toEqual({ questId: "contrarian_conviction", status: "active", detail: "0 / 2 radical bets" });
  });
});

describe("GS-703 quest XP", () => {
  it("folds quest XP into the run's XP once per (slot, scenarioId, questId) and emits QUEST_COMPLETED", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    const first = store.getState().runXp;
    const quest = first?.lines.find((l) => l.reason === "quest");
    expect(quest?.amount).toBe(QUEST_XP.primary + QUEST_XP.bonus);
    expect(first?.awarded).toBe(first?.total);
    expect(slotOfStore(store).progression.totalXp).toBe(first?.total);
    expect(slotCampaign(slotOfStore(store)).completedQuestKeys).toEqual([questKey("nokia", "survive_kill_review"), questKey("nokia", "sponsor_shield")]);
    const done = store.events.getHistory().filter((e) => e.type === "QUEST_COMPLETED").map((e) => e.payload);
    expect(done).toEqual([
      { questId: "survive_kill_review", scenarioId: "nokia", xp: 100 },
      { questId: "sponsor_shield", scenarioId: "nokia", xp: 50 },
    ]);
    const xpBefore = slotOfStore(store).progression.totalXp;
    store.actions.setSeed(7);
    devJump(store, "nokia", "postmortem");
    const again = store.getState();
    expect(again.questResults?.every((q) => q.xp === 0)).toBe(true);
    expect(again.questResults?.filter((q) => q.status === "completed").every((q) => q.alreadyPaid)).toBe(true);
    expect(again.runXp?.lines.some((l) => l.reason === "quest")).toBe(false);
    expect(slotOfStore(store).progression.totalXp).toBe(xpBefore + (again.runXp?.awarded ?? 0));
    expect(slotCampaign(slotOfStore(store)).completedQuestKeys).toHaveLength(2);
  });

  it("pays a different slot again: quest keys never cross slots", () => {
    const store = createGameStore(memStore());
    devJump(store, "quibi", "postmortem");
    store.actions.switchSlot("slot-2");
    devJump(store, "quibi", "postmortem");
    expect(store.getState().runXp?.lines.find((l) => l.reason === "quest")?.amount).toBe(QUEST_XP.primary + QUEST_XP.bonus);
  });

  it("settleQuests is idempotent by key", () => {
    const sc = getEntry("quibi").scenario;
    if (!sc) throw new Error("no quibi");
    const ids: QuestId[] = ["survive_kill_review", "capital_steward", "calibrated_mind"];
    const view: QuestRunView = {
      scenario: sc, status: "won", finished: true, turns: [], state: sc.checkpoints[0].state, forecast: { status: "locked", pct: 40 }, policySurvivalPct: 45,
    };
    const once = settleQuests(ids, view, []);
    expect(once.results.map((r) => r.xp)).toEqual([100, once.results[1].status === "completed" ? 50 : 0, 50]);
    const twice = settleQuests(ids, view, once.newKeys);
    expect(twice.results.every((r) => r.xp === 0)).toBe(true);
    expect(twice.lines).toEqual([]);
    expect(twice.newKeys).toEqual([]);
  });
});

describe("GS-703 achievements", () => {
  it("emits ACHIEVEMENT_UNLOCKED once for an Act clear, driven by real wins", () => {
    const store = createGameStore(memStore());
    devJump(store, "nokia", "postmortem");
    devJump(store, "glass", "postmortem");
    const unlocked = () => store.events.getHistory().filter((e) => e.type === "ACHIEVEMENT_UNLOCKED").map((e) => e.payload);
    expect(unlocked()).toEqual([{ achievementId: "act-2-cleared", title: "Act II Cleared" }]);
    devJump(store, "stadia", "postmortem");
    expect(unlocked()).toHaveLength(1);
    expect(slotCampaign(slotOfStore(store)).achievements).toEqual(["act-2-cleared"]);
  });

  it("records the Act III clear and the capstone together when a slot meets both", () => {
    const base = emptySlot("slot-1");
    const slot = {
      ...base, progression: { ...base.progression, completedScenarios: ["amazon", "fedex", "uber"] },
      calibrationHistory: [fc(90, true), fc(85, true), fc(10, false)],
    };
    const first = settleAchievements(slot);
    expect(first.unlocked).toEqual(["act-3-cleared", "board-legend-capstone"]);
    expect(settleAchievements(first.slot).unlocked).toEqual([]);
  });
});

describe("GS-703 Framework Codex index", () => {
  const scenarios = SCENARIO_REGISTRY.flatMap((e) => (e.scenario ? [{ id: e.meta.id, name: e.meta.name, moves: e.scenario.moves }] : []));
  it("indexes all 106 concepts with pillar, course, lever, rule, mastery, citing cases and a deep link", () => {
    const idx = buildCodexIndex(CONCEPTS, scenarios, {});
    expect(idx).toHaveLength(106);
    expect(new Set(idx.map((e) => e.id)).size).toBe(106);
    for (const p of PILLAR_IDS) expect(idx.some((e) => e.pillarId === p)).toBe(true);
    for (const e of idx) {
      expect(e.url).toBe(conceptUrl(e.id));
      expect(e.mastery).toBe("unseen");
      expect(e.title && e.courseCode && e.lever && e.ruleOfThumb).toBeTruthy();
    }
    const cited = new Set(scenarios.flatMap((s) => s.moves.flatMap((m) => m.conceptIds)));
    for (const e of idx) expect(e.citedIn.length > 0).toBe(cited.has(e.id));
    const nokiaConcept = scenarios.find((s) => s.id === "nokia")?.moves[0].conceptIds[0] ?? "";
    expect(idx.find((e) => e.id === nokiaConcept)?.citedIn.map((c) => c.id)).toContain("nokia");
  });

  it("filters by pillar, mastery and search", () => {
    const idx = buildCodexIndex(CONCEPTS, scenarios, { [CONCEPTS[0].id]: "mastered", [CONCEPTS[1].id]: "reviewed" });
    expect(PILLAR_IDS.reduce((n, p) => n + filterCodex(idx, { ...DEFAULT_CODEX_FILTER, pillar: p }).length, 0)).toBe(106);
    expect(filterCodex(idx, { ...DEFAULT_CODEX_FILTER, mastery: "mastered" }).map((e) => e.id)).toEqual([CONCEPTS[0].id]);
    expect(filterCodex(idx, { ...DEFAULT_CODEX_FILTER, mastery: "unseen" })).toHaveLength(104);
    expect(filterCodex(idx, { ...DEFAULT_CODEX_FILTER, query: CONCEPTS[5].title.toUpperCase() }).map((e) => e.id)).toContain(CONCEPTS[5].id);
    expect(filterCodex(idx, { ...DEFAULT_CODEX_FILTER, query: "Nokia" }).length).toBeGreaterThan(0);
    expect(filterCodex(idx, { ...DEFAULT_CODEX_FILTER, query: "zzz-no-such-concept" })).toEqual([]);
  });

  it("reflects the active slot's mastery through the store", () => {
    const store = createGameStore(memStore());
    store.actions.reviewConcept(CONCEPTS[3].id);
    expect(codexEntries(store.getState()).find((e) => e.id === CONCEPTS[3].id)?.mastery).toBe("reviewed");
  });
});

describe("GS-703 ?dev=1 Bug Snapshot campaign block", () => {
  it("reports view, Free Play, earned Acts, paid quests and the live run's quests", () => {
    const store = createGameStore(memStore());
    store.actions.setLobbyView("campaign");
    devJump(store, "quibi", "postmortem");
    store.actions.openScenario("reader");
    const snap = bugSnapshot(store.getState(), { appVersion: "test", viewport: { width: 1, height: 1 }, url: "" });
    expect(snap.campaign).toEqual({
      view: "campaign", freePlayUnlocked: false, unlockedActs: ["act-1", "act-2"], completedQuestsCount: 2,
      activeRunQuests: [
        { questId: "survive_kill_review", status: "active" }, { questId: "sponsor_shield", status: "active" }, { questId: "calibrated_mind", status: "active" },
      ],
    });
    expect(campaignSnapshot(store.getState())).toEqual(snap.campaign);
  });

  it("lets ?dev=1 open every Act in the journey while the snapshot still shows what was earned", () => {
    const store = createGameStore(memStore());
    expect(campaignJourney(store.getState(), true).acts.every((a) => a.unlocked)).toBe(true);
    expect(campaignJourney(store.getState(), false).acts.map((a) => a.unlocked)).toEqual([true, false, false]);
    expect(campaignSnapshot(store.getState()).unlockedActs).toEqual(["act-1"]);
  });
});
