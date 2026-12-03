// GS-704 Pillar 4, headless: stakeholder catalog and stances, deterministic role-aware trust, STAKEHOLDER_SHIFT on the
// EventBus, the three-seat Council behind AdvisorProvider, and the createInflectionEngine SDK surface.
import { describe, expect, it } from "vitest";
import { getScenario } from "../data/registry";
import { ROLE_IDS } from "../domain/character";
import { KB_IDS } from "../domain/kb";
import {
  getStakeholder, neutralTrust, STAKEHOLDER_CATALOG, STAKEHOLDER_IDS, stanceOf, standingsOf,
} from "../domain/stakeholders";
import { replayRunCommands } from "../engine/commandLog";
import {
  buildCouncilContext, COUNCIL_ANCHORS, councilBrief, rulesAdvisorProvider, sanitizeBrief, validateBrief, type AdvisorProvider,
} from "../engine/councilIntelligence";
import { GAME_EVENT_TYPES } from "../engine/eventBus";
import { REFERENCE_POLICIES } from "../engine/policies";
import { Run } from "../engine/run";
import { applyTrust, diffTrust, initialTrust, MAX_TURN_SHIFT, ROLE_TILT, trustTrack, turnTrustDeltas } from "../engine/stakeholders";
import { createInflectionEngine, createMemoryStorage } from "../engine/sdk";
import { mulberry32 } from "../engine/prng";

describe("GS-704 stakeholder catalog and stances", () => {
  it("tracks exactly four stakeholders with mode-specific titles", () => {
    expect(STAKEHOLDER_IDS).toEqual(["board_chair", "cfo", "product_lead", "market_investors"]);
    expect(STAKEHOLDER_CATALOG.map((s) => s.title.startup_ceo)).toEqual(["Board Chair", "Chief Financial Officer", "Head of Product & Engineering", "Public Market & Investors"]);
    expect(STAKEHOLDER_CATALOG.map((s) => s.title.corporate_gm)).toEqual(["Executive Sponsor", "Finance Partner", "Head of Product & Engineering", "Customers & Ecosystem"]);
    expect(() => getStakeholder("nobody" as never)).toThrow();
  });
  it("maps trust to stances at the 70 / 50 / 30 lines", () => {
    expect([100, 70, 69, 50, 49, 30, 29, 0].map(stanceOf)).toEqual(["allied", "allied", "supportive", "supportive", "skeptical", "skeptical", "hostile", "hostile"]);
    expect(standingsOf(neutralTrust(), "corporate_gm")[0]).toEqual({ id: "board_chair", title: "Executive Sponsor", trust: 60, stance: "supportive" });
  });
});

describe("GS-704 deterministic trust", () => {
  const nf = getScenario("netflix");
  it("starts at neutral 60 in Pure Benchmark, with no role, or with no context", () => {
    expect(initialTrust(nf, nf.checkpoints[0], null)).toEqual(neutralTrust());
    for (const roleId of ROLE_IDS) expect(initialTrust(nf, nf.checkpoints[0], { roleId, mode: "pure_benchmark" })).toEqual(neutralTrust());
  });
  it("tilts by role in RPG Mode toward the camp the role wins", () => {
    const none = initialTrust(nf, nf.checkpoints[0], { roleId: null, mode: "rpg" });
    for (const roleId of ROLE_IDS) {
      const t = initialTrust(nf, nf.checkpoints[0], { roleId, mode: "rpg" });
      for (const id of STAKEHOLDER_IDS) expect(t[id] - none[id]).toBe(Math.max(0, Math.min(100, none[id] + (ROLE_TILT[roleId][id] ?? 0))) - none[id]);
    }
    expect(initialTrust(nf, nf.checkpoints[0], { roleId: "turnaround_cfo", mode: "rpg" }).cfo).toBeGreaterThan(none.cfo);
    expect(initialTrust(nf, nf.checkpoints[0], { roleId: "product_founder", mode: "rpg" }).product_lead).toBeGreaterThan(none.product_lead);
  });
  it("folds the same trust for the same run, bounds each turn's shift and clamps to 0..100", () => {
    const play = () => new Run(nf, nf.checkpoints[0], undefined, 0, { roleId: "growth_strategist", mode: "rpg" }).play(REFERENCE_POLICIES.netflix.sourcedStrategy, mulberry32(7));
    const a = trustTrack(play());
    expect(trustTrack(play())).toEqual(a);
    const run = play();
    for (const rec of run.turns) for (const v of Object.values(turnTrustDeltas(nf, rec))) expect(Math.abs(v)).toBeLessThanOrEqual(MAX_TURN_SHIFT);
    for (const t of a) for (const v of Object.values(t)) expect(v >= 0 && v <= 100 && Number.isInteger(v)).toBe(true);
    expect(applyTrust({ board_chair: 98, cfo: 2, product_lead: 50, market_investors: 50 }, { board_chair: 9, cfo: -9, product_lead: 0, market_investors: 0 }))
      .toEqual({ board_chair: 100, cfo: 0, product_lead: 50, market_investors: 50 });
    expect(diffTrust(neutralTrust(), { ...neutralTrust(), cfo: 55 })).toEqual([{ stakeholderId: "cfo", delta: -5, trust: 55, stance: "supportive" }]);
  });
});

describe("GS-704 STAKEHOLDER_SHIFT on the EventBus", () => {
  it("emits one event per nonzero shift, after TURN_RESOLVED and before RUN_COMPLETED, never moving the run fingerprint", () => {
    const eng = createInflectionEngine();
    eng.selectRole("corporate_gm");
    eng.startRun({ scenarioId: "quibi" });
    const policy = REFERENCE_POLICIES.quibi.sourcedStrategy;
    while (!eng.getRun()?.finished) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
    expect(GAME_EVENT_TYPES).toHaveLength(24);
    const h = eng.getEvents();
    const shifts = h.filter((e) => e.type === "STAKEHOLDER_SHIFT");
    expect(shifts.length).toBeGreaterThan(0);
    for (const e of shifts) {
      if (e.type !== "STAKEHOLDER_SHIFT") continue;
      expect(e.payload.delta).not.toBe(0);
      expect(e.payload.stance).toBe(stanceOf(e.payload.trust));
      expect(e.payload.scenarioId).toBe("quibi");
    }
    const completed = h.findIndex((e) => e.type === "RUN_COMPLETED");
    expect(h.slice(completed).some((e) => e.type === "STAKEHOLDER_SHIFT")).toBe(false);
    // The trust each event reports is the trust the run derives after that turn.
    const track = eng.getStakeholderHistory();
    for (const e of shifts) {
      if (e.type !== "STAKEHOLDER_SHIFT") continue;
      const idx = (eng.getRun()?.turns.findIndex((t) => t.turn === e.payload.turn) ?? -1) + 1;
      expect(track[idx][e.payload.stakeholderId as keyof (typeof track)[number]]).toBe(e.payload.trust);
    }
    const replay = replayRunCommands(getScenario("quibi"), eng.getCommandLog());
    expect(replay.fingerprint).toBe(eng.getRun()?.fingerprint);
  });
  it("profile actions emit no stakeholder events", () => {
    const eng = createInflectionEngine();
    eng.selectAvatar("noor");
    eng.selectRole("product_founder");
    expect(eng.getEvents().map((e) => e.type)).toEqual(["AVATAR_SELECTED", "ROLE_CHANGED"]);
  });
});

describe("GS-704 Council intelligence", () => {
  const started = (scenarioId: string, roleId: (typeof ROLE_IDS)[number] | null = null, mode: "rpg" | "pure_benchmark" = "rpg") => {
    const eng = createInflectionEngine();
    eng.selectRole(roleId);
    eng.setSimulationMode(mode);
    eng.startRun({ scenarioId });
    return eng;
  };
  it("returns three conflicting seats, each grounded and citing only pinned concept IDs", () => {
    const eng = started("netflix", "growth_strategist");
    const brief = eng.askCouncil();
    expect(brief?.memos.map((m) => m.seat)).toEqual(["board", "finance", "strategy"]);
    expect(brief?.memos.map((m) => m.stakeholderId)).toEqual(["board_chair", "cfo", "product_lead"]);
    for (const m of brief?.memos ?? []) {
      expect(m.sentences.length).toBeGreaterThanOrEqual(3);
      expect(m.sentences.length).toBeLessThanOrEqual(5);
      expect(m.conceptIds.length).toBeGreaterThan(0);
      for (const id of m.conceptIds) expect(KB_IDS.has(id)).toBe(true);
    }
    const [, fin, strat] = brief?.memos ?? [];
    expect(fin.recommendedMoveId).not.toBe(strat.recommendedMoveId);
    expect(brief?.conflict).toContain("Finance backs");
    expect(brief?.memos[1].sentences.join(" ")).toMatch(/runway/);
  });
  it("anchors on pinned concepts, including all five Wave M8 concepts", () => {
    for (const id of Object.values(COUNCIL_ANCHORS)) expect(KB_IDS.has(id)).toBe(true);
    const cited = new Set<string>();
    for (const id of ["netflix", "reader", "nokia", "amazon"]) for (const m of started(id).askCouncil()?.memos ?? []) m.conceptIds.forEach((c) => cited.add(c));
    for (const id of ["m502-08-corporate-venturing-resource-allocation", "m510-03-managing-up-executive-sponsorship", "mk554-06-product-portfolio-kill-criteria", "e510-05-platform-cold-start-developer-ecosystems", "qm501-02-decision-quality-vs-outcome"]) {
      expect(cited.has(id)).toBe(true);
    }
  });
  it("is role-aware in RPG Mode and role-blind in Pure Benchmark", () => {
    const rpg = started("netflix", "product_founder").askCouncil()?.memos.flatMap((m) => m.sentences).join(" ") ?? "";
    const pure = started("netflix", "product_founder", "pure_benchmark").askCouncil()?.memos.flatMap((m) => m.sentences).join(" ") ?? "";
    expect(rpg).toMatch(/Your role moves it/);
    expect(pure).not.toMatch(/Your role moves it/);
  });
  it("validates and sanitises any provider, and runs an async provider through the SDK", async () => {
    const eng = started("amazon");
    const run = eng.store.getState().run;
    if (!run) throw new Error("no run");
    const ctx = buildCouncilContext(run);
    const good = rulesAdvisorProvider.brief(ctx);
    if (good instanceof Promise) throw new Error("rules provider must be sync");
    expect(validateBrief(good, ctx).valid).toBe(true);
    const bad = { ...good, memos: good.memos.map((m) => ({ ...m, conceptIds: ["x-made-up", ...m.conceptIds], recommendedMoveId: "ZZ9" })) };
    const v = validateBrief(bad, ctx);
    expect(v.valid).toBe(false);
    expect(v.unknownConceptIds).toContain("x-made-up");
    expect(v.unknownMoveIds).toContain("ZZ9");
    const clean = sanitizeBrief(bad, ctx);
    expect(validateBrief(clean, ctx).unknownConceptIds).toEqual([]);
    expect(clean.memos.every((m) => m.recommendedMoveId === null)).toBe(true);
    const scripted: AdvisorProvider = { id: "scripted", brief: async () => ({ ...bad, providerId: "scripted" }) };
    const viaSdk = await createInflectionEngine({ advisorProvider: scripted }).askCouncilAsync();
    expect(viaSdk).toBeNull();
    const eng2 = createInflectionEngine({ advisorProvider: scripted });
    eng2.startRun({ scenarioId: "amazon" });
    const brief = await eng2.askCouncilAsync();
    expect(brief?.providerId).toBe("scripted");
    expect(brief?.memos.flatMap((m) => m.conceptIds).every((id) => KB_IDS.has(id))).toBe(true);
    expect(councilBrief(run).providerId).toBe("rules-v1");
  });
});

describe("GS-704 createInflectionEngine SDK", () => {
  it("wraps profile, slots, campaign, quests, codex, progression, events and portable JSON on injected storage", () => {
    const storage = createMemoryStorage();
    const eng = createInflectionEngine({ storage });
    expect(eng.listAvatars()).toHaveLength(6);
    expect(eng.listRoles()).toHaveLength(5);
    expect(eng.listScenarios()).toHaveLength(13);
    expect(eng.listSlots()).toHaveLength(3);
    const seen: string[] = [];
    const off = eng.subscribe((e) => seen.push(e.type));
    eng.selectAvatar("kenji");
    eng.selectRole("turnaround_cfo");
    eng.setDisplayName("Chair of Record");
    expect(eng.getProfile()).toMatchObject({ avatarId: "kenji", roleId: "turnaround_cfo", displayName: "Chair of Record" });
    expect(eng.getCampaign().unlockedActs).toEqual(["act-1"]);
    expect(eng.getJourney().acts).toHaveLength(3);
    eng.startRun({ scenarioId: "reader" });
    expect(eng.getQuests()).toHaveLength(3);
    eng.lockForecast(40);
    expect(eng.getState().forecast).toEqual({ status: "locked", pct: 40 });
    const codex = eng.getCodex({ query: "runway" });
    expect(codex.length).toBeGreaterThan(0);
    eng.reviewConcept(codex[0].id);
    expect(eng.getProgression().rank.totalXp).toBe(15);
    const firstTurn = eng.getRun()?.nextTurn;
    expect(eng.commitTurn({ moves: [] })?.turn).toBe(firstTurn);
    expect(eng.getStakeholderHistory()).toHaveLength(2);
    expect(eng.rewindCheckpoint("C2")?.checkpointId).toBe("C2");
    expect(eng.getCommandLog().some((c) => c.type === "REWIND_CHECKPOINT")).toBe(true);
    expect(seen).toContain("STAKEHOLDER_SHIFT");
    off();
    const json = eng.exportSlotJson();
    expect(Object.keys(storage.dump()).length).toBeGreaterThan(0);
    const other = createInflectionEngine();
    expect(other.importSlotJson(json)).toEqual({ ok: true, error: null });
    expect(other.getProfile()).toMatchObject({ avatarId: "kenji", roleId: "turnaround_cfo" });
    expect(other.getProgression().rank.totalXp).toBe(15);
    expect(other.importSlotJson("{not json")).toMatchObject({ ok: false });
  });
  it("returns null or empty for run reads before a run starts", () => {
    const eng = createInflectionEngine();
    expect(eng.getRun()).toBeNull();
    expect(eng.getStakeholders()).toEqual([]);
    expect(eng.askCouncil()).toBeNull();
    expect(eng.commitTurn()).toBeNull();
    expect(eng.replayCommands()).toBeNull();
    expect(eng.runBacktest()).toBeNull();
    expect(eng.startRun({ scenarioId: "no-such-case" })).toBeNull();
  });
});
