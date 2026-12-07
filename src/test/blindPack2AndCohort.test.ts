// GS-805 headless gates: Blind Chair Pack #2 (ten BLIND-READY overlays), zero-backend ?blind= invite links, and the
// static Cohort Brier Compare parser and aggregator. Every run is driven through the real SDK and Run.step. The SHA-256
// pins prove the locked inputs (15 scenario fixtures, narrative, registry, the five GS-801 overlays, the KB tree and the
// four golden saves) are byte-for-byte what main shipped at 8628711.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { blindAlias, blindInviteUrl, readBlindParams, resolveBlindLink } from "../domain/blindLink";
import { compareCohort, MIN_COHORT, parseShareCards, SAMPLE_COHORT_TEXT } from "../domain/cohortCompare";
import { FORENSIC_TOOL_IDS } from "../engine/forensics";
import { findLeaks, maskedStrings, maskNarrative, maskScenario, scaleLines } from "../engine/masking";
import { REFERENCE_POLICIES } from "../engine/policies";
import { createInflectionEngine, createMemoryStorage, type InflectionEngine } from "../engine/sdk";
import { referencePolicyName } from "../state/playDriver";
import { blindDossiers } from "../state/blindSelectors";

const SRC = join(__dirname, "..");
const sha = (rel: string): string => createHash("sha256").update(readFileSync(join(SRC, rel))).digest("hex");
const SEED = 20261203;
const PACK2: readonly BlindCaseId[] = ["chegg", "duolingo", "netflix", "tesla", "airbnb"];
const PACK2_CODENAMES: Record<string, string> = {
  chegg: "Summit Study Systems",
  duolingo: "Polyglot Pulse Inc.",
  netflix: "Harborlight Media Corp.",
  tesla: "Voltline Automotive Inc.",
  airbnb: "Waypoint Stays Marketplace",
};
/** Every registry company name plus every overlay's tell inventory: nothing shared may contain any of them. */
const ALL_TELLS = [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_CASE_IDS.flatMap((id) => BLIND_OVERLAYS[id].tellInventory)])];
const YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;

function playBlind(id: BlindCaseId, bet: string | null = null): InflectionEngine {
  const eng = createInflectionEngine({ storage: createMemoryStorage() });
  eng.blindChair.startRun({ caseId: id, seed: SEED });
  eng.blindChair.answerRecognition("no");
  eng.blindChair.lockStance("pivot", 40);
  const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
  let guard = 0;
  while (!eng.getRun()?.finished && guard++ < 40) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
  if (bet) eng.blindChair.placeIdentityBet(bet);
  return eng;
}

describe("GS-805 Blind Chair Pack #2: ten BLIND-READY overlays", () => {
  it("ships the five originals plus the five Pack #2 codenames (GS-806 Pack #3 adds five more, fifteen in all)", () => {
    expect(BLIND_CASE_IDS).toHaveLength(15);
    expect(BLIND_CASE_IDS.slice(0, 5)).toEqual(["blockbuster", "nokia", "fedex", "amazon", "apple"]);
    for (const id of PACK2) {
      expect(BLIND_CASE_IDS).toContain(id);
      expect(BLIND_OVERLAYS[id].codename).toBe(PACK2_CODENAMES[id]);
    }
    expect(new Set(BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].codename)).size).toBe(15);
    expect(blindDossiers()).toHaveLength(15);
  });

  it.each(PACK2)("%s carries a multi-year CU filing run every bench tool can read", (id) => {
    const o = BLIND_OVERLAYS[id];
    expect(o.filings.length).toBeGreaterThanOrEqual(3);
    expect(o.filings.length).toBeLessThanOrEqual(4);
    for (const f of o.filings) expect(f.label).toMatch(/^FY Y(-\d|\d)$/);
    expect(o.scaleK).not.toBe(Math.round(o.scaleK));
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    for (let i = 1; i < o.filings.length; i++) {
      const cur = scaleLines(o.filings[i].lines, o.scaleK);
      const prior = scaleLines(o.filings[i - 1].lines, o.scaleK);
      for (const tool of FORENSIC_TOOL_IDS) {
        const out = eng.forensics.analyze(tool, cur, prior);
        expect(out, `${id} ${tool} ${o.filings[i].label}`).not.toBeNull();
        const nums = JSON.stringify(out).match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? [];
        expect(nums.length).toBeGreaterThan(0);
        expect(JSON.stringify(out)).not.toMatch(/null|NaN|Infinity/);
      }
    }
    eng.blindChair.startRun({ caseId: id, seed: SEED });
    eng.blindChair.answerRecognition("no");
    eng.blindChair.lockStance("harvest", 50);
    const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
    let guard = 0;
    while (eng.forensics.listFilings().length < 2 && !eng.getRun()?.finished && guard++ < 40) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
    expect(eng.forensics.listFilings().length).toBeGreaterThanOrEqual(2);
    expect(eng.forensics.runTool("dupont")).not.toBeNull();
    const runs = eng.blindChair.getSession()?.toolRuns ?? [];
    expect(runs).toHaveLength(1);
    expect(findLeaks(runs.flatMap((r) => [r.headline, r.filingLabel]), ALL_TELLS)).toEqual([]);
  });

  it.each(PACK2)("%s masked briefing, moves, filings and ledger name no company, product, executive or real year", (id) => {
    const o = BLIND_OVERLAYS[id];
    const sc = getScenario(id);
    const strings = [...maskedStrings(sc, o), ...Object.values(maskNarrative(o)).flatMap((v) => (typeof v === "string" ? [v] : []))];
    expect(findLeaks(strings, ALL_TELLS)).toEqual([]);
    for (const s of strings) expect(s).not.toMatch(YEAR);
    expect(maskScenario(sc, o).title).toContain(o.codename);
  });

  it.each(PACK2)("%s plays to a scored reveal whose share card stays spoiler-free", (id) => {
    const eng = playBlind(id);
    const r = eng.blindChair.getReport();
    expect(r?.realOutcome).toBe(BLIND_OVERLAYS[id].reveal.realOutcome);
    const v = eng.blindChair.getReveal();
    expect(v?.shareText).toContain(BLIND_OVERLAYS[id].codename);
    expect(findLeaks([v?.shareText ?? ""], ALL_TELLS)).toEqual([]);
    expect(v?.shareText).toMatch(/Identity bet none$/m);
  });

  it("records the identity bet on the share card as right or wrong only, never naming the guess", () => {
    const right = playBlind("tesla", "tesla").blindChair.getReveal()?.shareText ?? "";
    const wrong = playBlind("tesla", "uber").blindChair.getReveal()?.shareText ?? "";
    expect(right).toMatch(/^Identity bet correct$/m);
    expect(wrong).toMatch(/^Identity bet missed$/m);
    expect(findLeaks([right, wrong], ALL_TELLS)).toEqual([]);
  });
});

describe("GS-805 zero-backend ?blind= invite links", () => {
  const dossiers = blindDossiers();

  it("slugs codenames and resolves only codename aliases, never real case ids or names", () => {
    expect(blindAlias("Summit Study Systems")).toBe("summit-study-systems");
    expect(blindAlias("Polyglot Pulse Inc.")).toBe("polyglot-pulse-inc");
    for (const d of dossiers) {
      const t = resolveBlindLink(`?blind=${blindAlias(d.codename)}`, dossiers);
      expect(t).toEqual({ caseId: d.caseId, alias: blindAlias(d.codename), roleId: null });
    }
    for (const id of BLIND_CASE_IDS) expect(resolveBlindLink(`?blind=${id}`, dossiers)).toBeNull();
    expect(resolveBlindLink("?blind=tesla-motors", dossiers)).toBeNull();
    expect(resolveBlindLink("", dossiers)).toBeNull();
    expect(resolveBlindLink("?dev=1", dossiers)).toBeNull();
  });

  it("keeps a valid role, drops an unknown one, and tolerates case and spacing", () => {
    expect(resolveBlindLink("?blind=Voltline-Automotive-Inc&role=turnaround_cfo", dossiers)?.roleId).toBe("turnaround_cfo");
    expect(resolveBlindLink("?blind=voltline-automotive-inc&role=ceo_of_everything", dossiers)).toEqual({ caseId: "tesla", alias: "voltline-automotive-inc", roleId: null });
    expect(readBlindParams("?role=growth_strategist&blind=%20waypoint-stays-marketplace%20")).toEqual({ alias: "waypoint-stays-marketplace", role: "growth_strategist" });
  });

  it("builds invite URLs on the page's own base path with no real name, id or year in them", () => {
    const url = blindInviteUrl("https://sjonnala.github.io/inflection/?dev=1#top", "summit-study-systems", null);
    expect(url).toBe("https://sjonnala.github.io/inflection/?blind=summit-study-systems");
    expect(blindInviteUrl("https://sjonnala.github.io/inflection/", "harborlight-media-corp", "product_founder")).toBe(
      "https://sjonnala.github.io/inflection/?blind=harborlight-media-corp&role=product_founder",
    );
    for (const d of dossiers) {
      const u = blindInviteUrl("https://sjonnala.github.io/inflection/", blindAlias(d.codename), "corporate_gm");
      expect(findLeaks([u.replace(/[-/?=&.:]/g, " ")], ALL_TELLS)).toEqual([]);
      expect(u).not.toContain(d.caseId === "fedex" ? "fedex" : `=${d.caseId}`);
      expect(u).not.toMatch(YEAR);
    }
  });

  it("opens a link through the SDK straight into a disguised run with the role preselected", () => {
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    const target = eng.blindChair.openLink("?blind=polyglot-pulse-inc&role=growth_strategist");
    expect(target?.caseId).toBe("duolingo");
    const s = eng.store.getState();
    expect(s.blindMode).toBe(true);
    expect(s.profile.roleId).toBe("growth_strategist");
    expect(s.scenarioId).toBe("duolingo");
    expect(s.screen).toBe("war");
    expect(eng.blindChair.openLink("?blind=duolingo")).toBeNull();
    expect(eng.blindChair.inviteUrl("netflix", "https://sjonnala.github.io/inflection/")).toBe("https://sjonnala.github.io/inflection/?blind=harborlight-media-corp");
  });
});

describe("GS-805 Cohort Brier Compare", () => {
  it("ranks the sample classroom by REAL Brier with its mean, spread and group means", () => {
    const c = compareCohort(SAMPLE_COHORT_TEXT);
    expect(c.rejected).toEqual([]);
    expect(c.count).toBe(4);
    expect(c.enough).toBe(true);
    expect(c.ranked.map((e) => e.participant.split(" ")[0])).toEqual(["Chen", "Ana", "Dara", "Ben"]);
    expect(c.ranked.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
    expect(c.meanBrier).toBeCloseTo(0.155, 9);
    expect(c.spread).toBeCloseTo(0.35, 9);
    expect(c.groupMeans.blind).toBeCloseTo(0.225, 9);
    expect(c.groupMeans.historian).toBeCloseTo(0.01, 9);
    expect(c.groupMeans.daily_tape).toBeCloseTo(0.16, 9);
    expect(c.best?.bracket).toBe("historian");
    expect(c.ranked.find((e) => e.participant.startsWith("Ana"))?.identityBet).toBe(false);
    expect(c.ranked.find((e) => e.participant.startsWith("Dara"))?.kind).toBe("daily_tape");
  });

  it("is deterministic and the sample names no company", () => {
    expect(compareCohort(SAMPLE_COHORT_TEXT)).toEqual(compareCohort(SAMPLE_COHORT_TEXT));
    // The Daily Tape card carries its play date (#YYYY-MM-DD), not a case year, so it is set aside before the year gate.
    expect(findLeaks([SAMPLE_COHORT_TEXT.replace(/#\d{4}-\d{2}-\d{2}/g, "#date")], ALL_TELLS)).toEqual([]);
  });

  it("parses real share cards produced by finished runs and the Daily Tape format", () => {
    const a = playBlind("airbnb").blindChair.getReveal()?.shareText ?? "";
    const b = playBlind("chegg", "chegg").blindChair.getReveal()?.shareText ?? "";
    const tape = "Inflection · Daily Tape #2026-12-01 · Brier 0.04 · Streak 2\nSkill [#########-]";
    const c = compareCohort(`Name: Uma\n${a}\n\nName: Vik\n${b}\n\n${tape}`);
    expect(c.rejected).toEqual([]);
    expect(c.count).toBe(3);
    expect(c.ranked.map((e) => e.participant)).toContain("Participant 3");
    const vik = c.ranked.find((e) => e.participant === "Vik");
    expect(vik?.identityBet).toBe(true);
    expect(vik?.caseLabel).toContain("Summit Study Systems");
    expect(vik?.bracket).toBe("blind");
  });

  it("ignores malformed lines and broken cards with a reason, and needs at least two valid cards", () => {
    const p = parseShareCards([
      "random chatter that is far too long to be anybody's name at all",
      "Inflection · Blind Chair",
      "Waypoint Stays Marketplace (Y0-Y1)",
      "Blind Bracket · no role",
      "REAL Brier oops",
      "",
      "Inflection · Daily Tape #2026-12-02 · Brier 0.25 · Streak 1",
    ].join("\n"));
    expect(p.entries).toHaveLength(1);
    expect(p.rejected.map((r) => r.line)).toEqual([1, 2]);
    expect(p.rejected.every((r) => r.reason.length > 0)).toBe(true);
    expect(compareCohort("").enough).toBe(false);
    expect(MIN_COHORT).toBe(2);
    expect(compareCohort(p.entries.length ? "Inflection · Daily Tape #2026-12-02 · Brier 0.25 · Streak 1" : "").enough).toBe(false);
  });

  it("is reachable headless through createInflectionEngine().cohort", () => {
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    expect(eng.cohort.sampleText()).toBe(SAMPLE_COHORT_TEXT);
    expect(eng.cohort.compare(eng.cohort.sampleText()).count).toBe(4);
    expect(eng.cohort.parse("nothing here").entries).toEqual([]);
  });
});

describe("GS-805 byte preservation (SHA-256 at 8628711)", () => {
  const PINS: Record<string, string> = {
    "data/airbnb.json": "4ee1c05d6c4ef96d600f7d23c3ae34f085c5c19d223342e33f229bab858b6c49",
    "data/amazon.json": "80111e9a959e5e6ba8530f0c836239a8750ad8c23738dcbbaff72268a2687bba",
    "data/apple.json": "82773bd7fea026228933c6e8ec58888a3305a1fcca9b92adcca28120f02a3b05",
    "data/blockbuster.json": "f63615a37955bd8ac16435be0b246c31e6f28cd9ad0e8c9ebd99e39fe634fb32",
    "data/chegg.json": "dcb2d8862761b38b10e3324739397eec0d42e7b10c36b513f783896ebda42050",
    "data/duolingo.json": "0bcc166b07d9465f3f016455ea368150d2a0054c4829a3e0a92059b051ddc9c5",
    "data/fedex.json": "8869ddf67e69c62c674e999bcf6fa01b8378a4e004d3b152621be13b075f4c30",
    "data/glass.json": "4bd7597373305e856fa4f2c4b8fcf88f96e662ce270744e2acc87098189a3d18",
    "data/netflix.json": "988d955d126c9fc01f25543b0cb9268d69b9bb9db1594f027d159c4f1770a863",
    "data/nokia.json": "e50d3beda70a8b22d1d3ec03c26fd934d4ff3fbdecfd24b3820f99678585362c",
    "data/quibi.json": "2101c7695147f683091ec34905a86dd565dcd6aed7d283a2330b3b4d6bb819ac",
    "data/reader.json": "f317ac2803b3cd999d304671095863fe103ff05662b11bb74fbb10d761f90607",
    "data/stadia.json": "2306c7e43cdbda744e342c2582325c5c963d9c6132a7b0f1945f6937a007c370",
    "data/tesla.json": "5c75c9a5b56d6545a9ecd8c7bebbed84c4e99bfa04ec5e7e496f753edf7ae520",
    "data/uber.json": "572849a193e3bbd55d6f1e6b52c59011fd485611c2f103ea75ce0fd140aaf4e6",
    "data/narrative.json": "677a17a73faa71bd1c456789c3485ec8d8579497d3a49bfabeba59b0935fc8dc",
    "data/registry.json": "2803ef4e80dccece8c177f97d9549c6e233a67483b0215efb5e8db7b9d1854f2",
    "data/blindChair/blockbuster.json": "d2fd46386240f6546e66ba5aba591d3fa4d494284b69a504f202a75537860b42",
    "data/blindChair/nokia.json": "53d9963ccfbe7be8fceb17e01cf77897ae16e7e28036d00cc3f8aa8ab00c0612",
    "data/blindChair/fedex.json": "0aed19625dc9942218e690ca9fe1891e22206affb6ce708a83de6497f219e996",
    "data/blindChair/amazon.json": "4ce6d031ce1a44f223f7c0968fa3fdec3800f4a33a48a9a2ce8fbe6c040fe915",
    "data/blindChair/apple.json": "b52243cbd8a43c2fca3f02ba727bab7c15ae9c779b4bde5b9304018fd848a4b5",
    "data/kb-skill-tree.json": "7cc0987b7296aaeda7c2fd00e6c90db785670ea635884eb74397711044bfce2e",
    "test/fixtures/save-v0-legacy.json": "a0d342db484c5c1ccaf82db46c42f12e8c1d1c699d57d97d2e205001bbd8375a",
    "test/fixtures/save-v1.json": "993544fefe5e2247f3e743ed5aa9f98235d5ee6b1630534e98a4cf8c2ee0de1f",
    "test/fixtures/save-v2.json": "b883c2aff734628a9a3d57742218f106d009ccd961c8f6d32789b34e623b3fcc",
    "test/fixtures/save-v3.json": "b23235f9968602228c392e6c8ffc3ffca68789e3052991d3994aa20ced73db32",
  };
  /** The Pack #2 overlays as shipped in this PR; a later edit must move these pins on purpose. */
  const PACK2_PINS: Record<string, string> = {
    "data/blindChair/chegg.json": "31c7f5c4d494dbd8df7cf5b4e478b7538ef8fbac73b92258c0ddd70631cdac1a",
    "data/blindChair/duolingo.json": "43d82b8b4a7c25cb2ab19c5c91e63a0a853a11bcc2deb88037028385d570f547",
    "data/blindChair/netflix.json": "52c883ad7371cfa8627934e2f68e947bf592ba00c6857bade49b0f52808f9850",
    "data/blindChair/tesla.json": "f26a91f8c42173d7d01d685ce42150df09db9724a3a7dc7a90fd684dd987a606",
    "data/blindChair/airbnb.json": "84d504150e00ee2ef74f8c2c9299a6d5fbb161e2ef68388df797d7fd8440a5c0",
  };

  it("leaves the 15 scenario fixtures, narrative, registry, five original overlays, KB tree and four golden saves untouched", () => {
    expect(Object.keys(PINS).filter((k) => /^data\/[a-z]+\.json$/.test(k) && !/narrative|registry|kb-skill-tree/.test(k))).toHaveLength(15);
    for (const [rel, hash] of Object.entries(PINS)) expect(`${rel} ${sha(rel)}`).toBe(`${rel} ${hash}`);
  });

  it("pins the five Pack #2 overlays", () => {
    for (const [rel, hash] of Object.entries(PACK2_PINS)) expect(`${rel} ${sha(rel)}`).toBe(`${rel} ${hash}`);
  });
});
