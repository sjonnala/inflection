// GS-803: the Cycle 2 finale. The 106-concept knowledge base (mba-business-os 35b6027) with the a500-16 and a500-17
// chips wired into the Forensic Bench, the Industries drill and the Accrual Reversal Ledger; two AI-era cases, Chegg
// (Turnaround Case) and Duolingo (Contrarian Gauntlet), with schema, semantic, narrative and KB coverage, calibration
// bands and locked fingerprints (seed 20051007, C1, 1,000 trials); and byte-for-byte proof that the 13 earlier
// fixtures, their narrative blocks, the 5 Blind Chair overlays and the 4 golden saves are unchanged from main f29205e.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import cheggJson from "../data/chegg.json";
import duolingoJson from "../data/duolingo.json";
import kb from "../data/kb-skill-tree.json";
import narrativeJson from "../data/narrative.json";
import { getEntry, getNarrative, getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { ACTS } from "../domain/campaign";
import { LINEUP_CONCEPT_IDS } from "../domain/industryLineup";
import { CONCEPTS, conceptUrl, KB_IDS, requireConcept } from "../domain/kb";
import { parseNarrative } from "../domain/narrative";
import { parseScenario, SCENARIO_SCHEMA, semanticErrors, validateJson } from "../domain/schema";
import { ACCRUAL_LEDGER_CONCEPT_ID, ACCRUAL_OPTIONS } from "../engine/accrualLedger";
import { backtest } from "../engine/backtest";
import { realOutcomeOf, REAL_OUTCOME } from "../engine/dailyTape";
import { FORENSIC_SCORES_CONCEPT_ID, FORENSIC_TOOLS } from "../engine/forensics";
import { REFERENCE_POLICIES } from "../engine/policies";
import { TAPE_SOURCES } from "../state/dailyTapeSlice";
import { chunkFor } from "../../vite.config";

const SRC = join(__dirname, "..");
const sha = (rel: string): string => createHash("sha256").update(readFileSync(join(SRC, rel))).digest("hex");
const shaJson = (v: unknown): string => createHash("sha256").update(JSON.stringify(v)).digest("hex");

const NEW_CASES = ["chegg", "duolingo"] as const;
const RAW: Record<string, unknown> = { chegg: cheggJson, duolingo: duolingoJson };
const NARRATIVE_KEYS = ["turnNarratives", "assumptions", "comparables", "date", "briefing", "weakSignals", "inbox"];
const keysDeep = (v: unknown, acc: Set<string> = new Set()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, acc));
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) { acc.add(k); keysDeep(x, acc); }
  return acc;
};

const PARITY: [string, string, number, string][] = [
  ["chegg", "historical", 4.2, "c8aaef30"],
  ["chegg", "timid", 0.0, "470f35b"],
  ["chegg", "reckless", 0.0, "96e5ae31"],
  ["chegg", "sourcedStrategy", 34.8, "59c0a986"],
  ["duolingo", "historical", 3.0, "720b8c8d"],
  ["duolingo", "timid", 0.1, "9a90e96e"],
  ["duolingo", "reckless", 0.0, "a092cdd8"],
  ["duolingo", "sourcedStrategy", 42.9, "16bf90e3"],
];
const SEED7: Record<string, number> = { chegg: 34.1, duolingo: 43.3 };

describe("GS-803 knowledge base: 106 concepts at mba-business-os 35b6027", () => {
  it("pins the commit, the count and the concept-set hash, with 27 concepts in P1", () => {
    expect(kb.source.commit).toBe("35b6027");
    expect(kb.source.conceptCount).toBe(106);
    expect(kb.source.conceptSetHash).toBe("sha256:7009691036c5da76a356ecdfad7b53ce173c3bc73bbcb51f87543f56a7259904");
    expect(CONCEPTS).toHaveLength(106);
    expect(CONCEPTS.filter((c) => c.pillarId === "P1")).toHaveLength(27);
  });
  it("appends a500-16 and a500-17 right after a500-15 and links both into the live knowledge base", () => {
    const ids = CONCEPTS.map((c) => c.id);
    const at = ids.findIndex((id) => id.startsWith("a500-15-"));
    expect(ids.slice(at + 1, at + 3)).toEqual([FORENSIC_SCORES_CONCEPT_ID, ACCRUAL_LEDGER_CONCEPT_ID]);
    for (const id of [FORENSIC_SCORES_CONCEPT_ID, ACCRUAL_LEDGER_CONCEPT_ID]) {
      expect(requireConcept(id).pillarId).toBe("P1");
      expect(conceptUrl(id)).toBe(`https://sjonnala.github.io/mba-business-os/#/concept/${id}`);
    }
  });
  it("wires a500-16 into the three forensic scores and the Industries drill, and a500-17 into every managed-earnings choice", () => {
    for (const t of ["altman_z", "piotroski_f", "beneish_m"] as const) expect(FORENSIC_TOOLS[t].conceptIds[0]).toBe(FORENSIC_SCORES_CONCEPT_ID);
    expect(FORENSIC_TOOLS.dupont.conceptIds).not.toContain(FORENSIC_SCORES_CONCEPT_ID);
    expect(LINEUP_CONCEPT_IDS).toContain(FORENSIC_SCORES_CONCEPT_ID);
    for (const o of ["pull_forward", "release_reserves", "trim_rd"] as const) expect(ACCRUAL_OPTIONS[o].conceptIds[0]).toBe(ACCRUAL_LEDGER_CONCEPT_ID);
    expect(ACCRUAL_OPTIONS.report_clean.conceptIds).not.toContain(ACCRUAL_LEDGER_CONCEPT_ID);
    for (const id of [...Object.values(FORENSIC_TOOLS).flatMap((t) => t.conceptIds), ...Object.values(ACCRUAL_OPTIONS).flatMap((o) => o.conceptIds)]) {
      expect(KB_IDS.has(id)).toBe(true);
    }
  });
});

describe("GS-803 leaves every earlier fixture, narrative block, overlay and golden save byte-for-byte untouched", () => {
  it.each([
    ["reader", "f317ac2803b3cd999d304671095863fe103ff05662b11bb74fbb10d761f90607", "9bf2d8c784f2da09c034baad6d29d58cb208016a28a8b9071259597a041d9ca1"],
    ["quibi", "2101c7695147f683091ec34905a86dd565dcd6aed7d283a2330b3b4d6bb819ac", "6f6bd9e3aed561325d3ddb79a898505704dd18b9d8a0367afa7e48dc77d0c2b3"],
    ["amazon", "80111e9a959e5e6ba8530f0c836239a8750ad8c23738dcbbaff72268a2687bba", "f717955270183d9eeb0f9a0b48b86179eccdc0b74ae455f088cef1b1aa422852"],
    ["fedex", "8869ddf67e69c62c674e999bcf6fa01b8378a4e004d3b152621be13b075f4c30", "e4acefbef7e5234da83cdc626642367a6bec7c9fc00266483e4bdec7bce84998"],
    ["uber", "572849a193e3bbd55d6f1e6b52c59011fd485611c2f103ea75ce0fd140aaf4e6", "2542ec5c9c3ab9d10806e30ea262c48ea2a7f70c81e88cc436fe460ea4449155"],
    ["stadia", "2306c7e43cdbda744e342c2582325c5c963d9c6132a7b0f1945f6937a007c370", "f61b8629fabcb2bd9ee1c7dd24c329ddbf8ad9afa0bfadb906f2dbcb31eaca28"],
    ["netflix", "988d955d126c9fc01f25543b0cb9268d69b9bb9db1594f027d159c4f1770a863", "0c07b71cc8b8f8e0c22c9d25b2bb0749ac88dca85afc4fe7dc8cfc01ab7cdfdd"],
    ["apple", "82773bd7fea026228933c6e8ec58888a3305a1fcca9b92adcca28120f02a3b05", "62a1685f320701491e61b99a7ff1c9f74633bbb9ee1ce04a591e0f73c5b38cb3"],
    ["nokia", "e50d3beda70a8b22d1d3ec03c26fd934d4ff3fbdecfd24b3820f99678585362c", "7da3fa73e971fc8a15b84ec651a22e1b23e2f0a6b9effbee67eb67303b4464a5"],
    ["glass", "4bd7597373305e856fa4f2c4b8fcf88f96e662ce270744e2acc87098189a3d18", "ff9363e71bd5e26750736f2c115133a017d8f76f78de3a529c23c363f4b65fc7"],
    ["blockbuster", "f63615a37955bd8ac16435be0b246c31e6f28cd9ad0e8c9ebd99e39fe634fb32", "032f2d17e13328e65cdf58473f471b6208a546fc245da3214e17646f3803054d"],
    ["tesla", "5c75c9a5b56d6545a9ecd8c7bebbed84c4e99bfa04ec5e7e496f753edf7ae520", "590729ec3e957e667dc0085933b6bd423c0dae7e0f4f7514b415f1dd1a8f9a03"],
    ["airbnb", "4ee1c05d6c4ef96d600f7d23c3ae34f085c5c19d223342e33f229bab858b6c49", "c4785c3d81f68e68e8a0154c5cd75160e6b5dc43b4350e53696014ab6426f39b"],
  ])("keeps the %s fixture and its narrative block identical to main f29205e", (id, fixtureSha, narrativeSha) => {
    expect(sha(`data/${id}.json`)).toBe(fixtureSha);
    const stories: Record<string, unknown> = narrativeJson.scenarios;
    expect(shaJson(stories[id])).toBe(narrativeSha);
  });
  it.each([
    ["amazon", "4ce6d031ce1a44f223f7c0968fa3fdec3800f4a33a48a9a2ce8fbe6c040fe915"],
    ["apple", "b52243cbd8a43c2fca3f02ba727bab7c15ae9c779b4bde5b9304018fd848a4b5"],
    ["blockbuster", "d2fd46386240f6546e66ba5aba591d3fa4d494284b69a504f202a75537860b42"],
    ["fedex", "0aed19625dc9942218e690ca9fe1891e22206affb6ce708a83de6497f219e996"],
    ["nokia", "53d9963ccfbe7be8fceb17e01cf77897ae16e7e28036d00cc3f8aa8ab00c0612"],
  ])("keeps the %s Blind Chair overlay identical to main f29205e", (id, overlaySha) => {
    expect(sha(`data/blindChair/${id}.json`)).toBe(overlaySha);
  });
  it.each([
    ["save-v0-legacy", "a0d342db484c5c1ccaf82db46c42f12e8c1d1c699d57d97d2e205001bbd8375a"],
    ["save-v1", "993544fefe5e2247f3e743ed5aa9f98235d5ee6b1630534e98a4cf8c2ee0de1f"],
    ["save-v2", "b883c2aff734628a9a3d57742218f106d009ccd961c8f6d32789b34e623b3fcc"],
    ["save-v3", "b23235f9968602228c392e6c8ffc3ffca68789e3052991d3994aa20ced73db32"],
  ])("keeps the %s golden save identical to main f29205e", (id, saveSha) => {
    expect(sha(`test/fixtures/${id}.json`)).toBe(saveSha);
  });
  it("keeps scenario.schema.json byte-identical", () => {
    expect(sha("domain/scenario.schema.json")).toBe("d5fc6f837fbab80d4b669a1092ebad8de9875a902ace6a819a60a832b9c52217");
  });
});

describe.each(NEW_CASES)("GS-803 %s fixture", (id) => {
  it("validates against scenario.schema.json and the semantic checks with zero errors", () => {
    expect(validateJson(SCENARIO_SCHEMA, RAW[id])).toEqual([]);
    expect(semanticErrors(parseScenario(RAW[id], KB_IDS), KB_IDS)).toEqual([]);
  });
  it("is a pure engine fixture with no narrative fields", () => {
    const keys = keysDeep(RAW[id]);
    expect(NARRATIVE_KEYS.filter((k) => keys.has(k))).toEqual([]);
  });
  it("is a 6-turn startup_ceo run with 14 moves, 3 or 4 radical bets and 100% known KB concept IDs", () => {
    const sc = getScenario(id);
    expect(sc.mode).toBe("startup_ceo");
    expect(sc.turns).toBe(6);
    expect(sc.moves).toHaveLength(14);
    const radical = sc.moves.filter((m) => m.riskTier === "radical").length;
    expect(radical).toBeGreaterThanOrEqual(3);
    expect(radical).toBeLessThanOrEqual(4);
    const cited = sc.moves.flatMap((m) => m.conceptIds);
    expect(cited.length).toBeGreaterThan(0);
    expect(cited.filter((c) => !KB_IDS.has(c))).toEqual([]);
    const lesson = getEntry(id).meta.lessonConceptId;
    expect(lesson && KB_IDS.has(lesson)).toBe(true);
  });
  it("has a narrative block that parses, with a briefing, weak signal, inbox and sources every turn, and notes for every move", () => {
    const stories: Record<string, unknown> = narrativeJson.scenarios;
    expect(() => parseNarrative(stories[id], getScenario(id))).not.toThrow();
    const sc = getScenario(id);
    const n = getNarrative(id);
    for (let t = 1; t <= sc.turns; t++) {
      const turn = n.turns.find((x) => x.turn === t);
      expect(turn?.briefing.length ?? 0).toBeGreaterThan(20);
      expect(turn?.weakSignals.length ?? 0).toBeGreaterThanOrEqual(1);
      expect(turn?.inbox.length ?? 0).toBeGreaterThanOrEqual(1);
    }
    for (const m of sc.moves) {
      expect(n.moves[m.id].assumptions.length).toBeGreaterThanOrEqual(1);
      expect(n.moves[m.id].comparable.case.length).toBeGreaterThan(0);
    }
  });
});

describe("GS-803 calibration and locked fingerprints", () => {
  it.each(PARITY)("%s / %s survives %s%% with fingerprint %s and zero violations", (id, policy, pct, fp) => {
    const r = backtest(getScenario(id), "C1", REFERENCE_POLICIES[id][policy]);
    expect(r.survivalPct).toBeCloseTo(pct, 1);
    expect(r.fingerprint).toBe(fp);
    expect(r.violations).toBe(0);
  });
  it.each(NEW_CASES)("keeps %s disciplined play in 25-45%% on both seeds and every trap policy under 5%%", (id) => {
    const sc = getScenario(id);
    const pols = REFERENCE_POLICIES[id];
    for (const s of [backtest(sc, "C1", pols.sourcedStrategy).survivalPct, backtest(sc, "C1", pols.sourcedStrategy, 1000, 7).survivalPct]) {
      expect(s).toBeGreaterThanOrEqual(25);
      expect(s).toBeLessThanOrEqual(45);
    }
    expect(backtest(sc, "C1", pols.sourcedStrategy, 1000, 7).survivalPct).toBeCloseTo(SEED7[id], 1);
    for (const trap of ["historical", "timid", "reckless"]) expect(backtest(sc, "C1", pols[trap]).survivalPct).toBeLessThan(5);
  });
});

describe("GS-803 library, Campaign and Daily Tape coverage", () => {
  it("registers 15 playable cases with both new ones in the right track", () => {
    expect(SCENARIO_REGISTRY).toHaveLength(15);
    expect(getEntry("chegg").meta.archetype).toBe("graveyard_reversal");
    expect(getEntry("duolingo").meta.archetype).toBe("contrarian_gauntlet");
  });
  it("places Chegg in Act II and Duolingo in Act III, so the Acts still cover all 15 cases once", () => {
    const byAct = Object.fromEntries(ACTS.map((a) => [a.actId, a.scenarioIds]));
    expect(byAct["act-2"]).toContain("chegg");
    expect(byAct["act-3"]).toContain("duolingo");
    const all = ACTS.flatMap((a) => a.scenarioIds);
    expect(new Set(all).size).toBe(15);
    expect(all).toHaveLength(15);
  });
  it("draws both cases into the Daily Tape pool and scores Chegg as a survivor, not a shutdown", () => {
    expect(TAPE_SOURCES.map((s) => s.id)).toEqual(expect.arrayContaining(["chegg", "duolingo"]));
    expect(realOutcomeOf("chegg", "graveyard_reversal")).toBe(1);
    expect(realOutcomeOf("duolingo", "contrarian_gauntlet")).toBe(1);
    expect(realOutcomeOf("reader", "graveyard_reversal")).toBe(REAL_OUTCOME.graveyard_reversal);
  });
});

describe("GS-803 Vite chunking", () => {
  it("puts React in vendor-react, every src/data JSON in scenario-data and leaves app code to the default chunk", () => {
    expect(chunkFor("/repo/node_modules/react-dom/cjs/react-dom.production.min.js")).toBe("vendor-react");
    expect(chunkFor("C:\\repo\\node_modules\\scheduler\\index.js")).toBe("vendor-react");
    expect(chunkFor("/repo/src/data/chegg.json")).toBe("scenario-data");
    expect(chunkFor("/repo/src/data/blindChair/nokia.json")).toBe("scenario-data");
    expect(chunkFor("/repo/src/data/registry.ts")).toBeUndefined();
    expect(chunkFor("/repo/src/views/Lobby.tsx")).toBeUndefined();
    expect(chunkFor("/repo/node_modules/react-router/index.js")).toBeUndefined();
  });
});
