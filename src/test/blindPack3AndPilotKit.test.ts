// GS-806 headless gates: Blind Chair Pack #3 closes the set at 15 of 15 BLIND-READY cases, and the Professor Pilot Kit
// adds a spoiler-free Student Handout, a Faculty Debrief answer key and an RFC 4180, formula-safe cohort CSV. Every run
// is driven through the real SDK and Run.step. The SHA-256 pins prove the locked inputs (15 scenario fixtures, the
// narrative, the registry, the KB tree, the ten earlier overlays and the four golden saves) are byte-for-byte what main
// shipped at a0f2760.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, isBlindCaseId, type BlindCaseId } from "../domain/blindChair";
import { blindAlias, resolveBlindLink } from "../domain/blindLink";
import {
  COHORT_CSV_COLUMNS, cohortCsvFromText, csvCell, exportCohortCsv, neutralizeFormula, parseShareCards, SAMPLE_COHORT_TEXT, summarizeCohort,
} from "../domain/cohortCompare";
import { getConcept } from "../domain/kb";
import { altmanZ, beneishM, FORENSIC_TOOL_IDS, piotroskiF } from "../engine/forensics";
import { findLeaks, maskedStrings, maskNarrative, scaleLines } from "../engine/masking";
import { REFERENCE_POLICIES } from "../engine/policies";
import { createInflectionEngine, createMemoryStorage, type InflectionEngine } from "../engine/sdk";
import { blindDossiers } from "../state/blindSelectors";
import { handoutStrings, HANDOUT_QUESTIONS } from "../state/pilotKit";
import { referencePolicyName } from "../state/playDriver";

const SRC = join(__dirname, "..");
const sha = (rel: string): string => createHash("sha256").update(readFileSync(join(SRC, rel))).digest("hex");
const SEED = 20261207;
const PACK3: readonly BlindCaseId[] = ["reader", "glass", "stadia", "quibi", "uber"];
const PACK3_CODENAMES: Record<string, string> = {
  reader: "Clearwire Feed Labs",
  glass: "OpticSpan Wearables",
  stadia: "Stratos Cloud Gaming",
  quibi: "PulseFrame Mobile Media",
  uber: "MetroGrid Mobility Inc.",
};
const PACK3_SLUGS: Record<string, string> = {
  reader: "clearwire-feed-labs",
  glass: "opticspan-wearables",
  stadia: "stratos-cloud-gaming",
  quibi: "pulseframe-mobile-media",
  uber: "metrogrid-mobility-inc",
};
/** Every registry company name plus every overlay's tell inventory: nothing pre-reveal may contain any of them. */
const ALL_TELLS = [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_CASE_IDS.flatMap((id) => BLIND_OVERLAYS[id].tellInventory)])];
/** Pack #3 is gated against every inventory; the ten locked prior overlays keep their own inventory plus every registry name. */
function tellsFor(id: BlindCaseId): string[] {
  if ((PACK3 as readonly string[]).includes(id)) return ALL_TELLS;
  return [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_OVERLAYS[id].tellInventory])];
}
const YEAR = /\b(19[5-9]\d|20[0-2]\d)\b/;
/** Unscaled US dollar amounts: a "$" next to a digit, or a bare "USD". */
const DOLLARS = /\$\s?\d|\bUSD\b/;

function startBlind(id: BlindCaseId): InflectionEngine {
  const eng = createInflectionEngine({ storage: createMemoryStorage() });
  eng.blindChair.startRun({ caseId: id, seed: SEED });
  eng.blindChair.answerRecognition("no");
  eng.blindChair.lockStance("pivot", 40);
  return eng;
}

function finish(eng: InflectionEngine, id: BlindCaseId): InflectionEngine {
  const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
  let guard = 0;
  while (!eng.getRun()?.finished && guard++ < 40) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
  return eng;
}

describe("GS-806 Blind Chair Pack #3: 15 of 15 BLIND-READY", () => {
  it("ships fifteen disguised dossiers, one for every playable case, with the five Pack #3 codenames", () => {
    expect(BLIND_CASE_IDS).toHaveLength(15);
    expect(SCENARIO_REGISTRY).toHaveLength(15);
    for (const e of SCENARIO_REGISTRY) expect(isBlindCaseId(e.meta.id), e.meta.id).toBe(true);
    for (const id of PACK3) expect(BLIND_OVERLAYS[id].codename).toBe(PACK3_CODENAMES[id]);
    expect(new Set(BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].codename)).size).toBe(15);
    expect(blindDossiers()).toHaveLength(15);
  });

  it.each(PACK3)("%s carries 3 or 4 masked CU filings every bench tool reads, on a non-round scaleK", (id) => {
    const o = BLIND_OVERLAYS[id];
    expect(o.currencyUnit).toBe("CU");
    expect(Math.abs(o.scaleK - Math.round(o.scaleK))).toBeGreaterThan(1e-3);
    expect(o.filings.length).toBeGreaterThanOrEqual(3);
    expect(o.filings.length).toBeLessThanOrEqual(4);
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    for (let i = 1; i < o.filings.length; i++) {
      const cur = scaleLines(o.filings[i].lines, o.scaleK);
      const prior = scaleLines(o.filings[i - 1].lines, o.scaleK);
      for (const tool of FORENSIC_TOOL_IDS) {
        const out = eng.forensics.analyze(tool, cur, prior);
        expect(out, `${id} ${tool}`).not.toBeNull();
        expect(JSON.stringify(out)).not.toMatch(/null|NaN|Infinity/);
      }
    }
  });

  it.each(PACK3)("%s real outcome follows the archetype rule (Turnaround 0, Contrarian 1)", (id) => {
    const meta = SCENARIO_REGISTRY.find((e) => e.meta.id === id)?.meta;
    expect(BLIND_OVERLAYS[id].reveal.realOutcome).toBe(meta?.archetype === "contrarian_gauntlet" ? 1 : 0);
  });

  it.each(PACK3)("%s masked copy, filings and ledger labels name no company, product, executive, real year or unscaled dollars", (id) => {
    const o = BLIND_OVERLAYS[id];
    const strings = [...maskedStrings(getScenario(id), o), ...maskNarrative(o).turns.map((t) => t.title)];
    expect(findLeaks(strings, ALL_TELLS)).toEqual([]);
    for (const s of strings) {
      expect(s).not.toMatch(YEAR);
      expect(s).not.toMatch(DOLLARS);
    }
  });

  it.each(PACK3)("%s plays to a scored reveal; bench headlines, panel testimony and the share card stay spoiler-free", (id) => {
    const eng = startBlind(id);
    const policy = REFERENCE_POLICIES[id][referencePolicyName(id)];
    let guard = 0;
    while (eng.forensics.listFilings().length < 2 && !eng.getRun()?.finished && guard++ < 40) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
    const seen: string[] = [];
    for (const t of FORENSIC_TOOL_IDS) {
      const out = eng.forensics.runTool(t);
      if (out) seen.push(JSON.stringify(out));
    }
    seen.push(...(eng.blindChair.getSession()?.toolRuns ?? []).flatMap((r) => [r.headline, r.filingLabel]));
    const panel = eng.panel.getPanel();
    if (panel) seen.push(...panel.seats.flatMap((x) => [x.title, ...x.sentences]));
    finish(eng, id);
    const v = eng.blindChair.getReveal();
    seen.push(v?.shareText ?? "");
    expect(v?.shareText).toContain(PACK3_CODENAMES[id]);
    expect(findLeaks(seen, ALL_TELLS)).toEqual([]);
    expect(eng.blindChair.getReport()?.realOutcome).toBe(BLIND_OVERLAYS[id].reveal.realOutcome);
  });
});

describe("GS-806 ratio invariance and leak gates across all 15", () => {
  it.each(BLIND_CASE_IDS)("%s: Altman Z, Piotroski F and Beneish M are unchanged by scaleK and by a second arbitrary k (within 1e-9)", (id) => {
    const o = BLIND_OVERLAYS[id];
    for (const k of [o.scaleK, 7.31]) {
      o.filings.forEach((f, i) => {
        const s = scaleLines(f.lines, k);
        expect(Math.abs(altmanZ(f.lines).z - altmanZ(s).z)).toBeLessThan(1e-9);
        if (i === 0) return;
        const p = o.filings[i - 1].lines;
        const sp = scaleLines(p, k);
        expect(piotroskiF(s, sp).score).toBe(piotroskiF(f.lines, p).score);
        expect(Math.abs(beneishM(f.lines, p).m - beneishM(s, sp).m)).toBeLessThan(1e-9);
      });
    }
  });

  it("no Pack #3 overlay carries a tell from any of the 15 inventories, and no overlay carries its own tells or a registry name (the union gate)", () => {
    const leaks = BLIND_CASE_IDS.flatMap((id) => findLeaks(maskedStrings(getScenario(id), BLIND_OVERLAYS[id]), tellsFor(id)).map((l) => `${id}: ${l.term}`));
    expect(leaks).toEqual([]);
  });
});

describe("GS-806 ?blind= links for Pack #3", () => {
  const dossiers = blindDossiers();
  it.each(PACK3)("%s resolves only from its codename slug", (id) => {
    expect(blindAlias(PACK3_CODENAMES[id])).toBe(PACK3_SLUGS[id]);
    expect(resolveBlindLink(`?blind=${PACK3_SLUGS[id]}`, dossiers)).toEqual({ caseId: id, alias: PACK3_SLUGS[id], roleId: null });
    expect(resolveBlindLink(`?blind=${id}`, dossiers)).toBeNull();
  });
  it("rejects real ids and real-name slugs", () => {
    for (const bad of ["uber", "quibi", "glass", "stadia", "reader", "google-reader", "google-glass", "google-stadia", "uber-technologies", "metrogrid"]) {
      expect(resolveBlindLink(`?blind=${bad}`, dossiers), bad).toBeNull();
    }
  });
  it("boots a Pack #3 link through the SDK into a disguised run", () => {
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    expect(eng.blindChair.openLink(`?blind=${PACK3_SLUGS.uber}&role=turnaround_cfo`)?.caseId).toBe("uber");
  });
});

describe("GS-806 cohort CSV export (RFC 4180, formula-safe)", () => {
  it("exports the sample classroom as a header plus one CRLF row per card in leaderboard order", () => {
    const csv = cohortCsvFromText(SAMPLE_COHORT_TEXT);
    expect(csv.endsWith("\r\n")).toBe(true);
    const rows = csv.split("\r\n").slice(0, -1);
    expect(rows[0]).toBe(COHORT_CSV_COLUMNS.join(","));
    expect(rows).toHaveLength(5);
    expect(rows.slice(1).map((r) => r.split(",")[1].split(" ")[0])).toEqual(["Chen", "Ana", "Dara", "Ben"]);
    expect(rows[1]).toBe("1,Chen (Section B),blind_chair,Voltline Automotive Inc. (Y0-Y5),historian,0.010,-0.145,correct,5,");
    expect(rows[3]).toBe("3,Dara (Section B),daily_tape,Daily Tape #2026-12-03,,0.160,0.005,,,4");
    expect(cohortCsvFromText(SAMPLE_COHORT_TEXT)).toBe(csv);
  });

  it("quotes commas, quotes and line breaks per RFC 4180", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("cr\rhere")).toBe('"cr\rhere"');
  });

  it("neutralizes formula injection in text cells and leaves numbers alone", () => {
    for (const bad of ["=HYPERLINK(\"x\")", "+1+1", "-2+3", "@SUM(A1)", "\tTAB", "\rCR"]) expect(neutralizeFormula(bad)).toBe(`'${bad}`);
    expect(neutralizeFormula("Ana")).toBe("Ana");
    const paste = [
      'Name: =cmd|"/c calc"!A1',
      "Inflection · Blind Chair",
      "Harborlight Media Corp. (Y0-Y3)",
      "Blind Bracket · no role",
      "REAL Brier 0.400 · belief 50% to 50% (+0)",
      "",
      "Name: @Ben, Jr.",
      "Inflection · Daily Tape #2026-12-01 · Brier 0.10 · Streak 2",
    ].join("\n");
    const parsed = parseShareCards(paste);
    const csv = exportCohortCsv(parsed.entries, summarizeCohort(parsed));
    const lines = csv.split("\r\n");
    expect(lines[1]).toBe("1,\"'@Ben, Jr.\",daily_tape,Daily Tape #2026-12-01,,0.100,-0.150,,,2");
    expect(lines[2]).toBe("2,\"'=cmd|\"\"/c calc\"\"!A1\",blind_chair,Harborlight Media Corp. (Y0-Y3),blind,0.400,0.150,,,");
    for (const cell of lines.slice(1, 3).flatMap((l) => l.split(","))) expect(cell).not.toMatch(/^[=+@]/);
  });

  it("gives the header alone for an empty paste and is reachable headless through the SDK", () => {
    expect(cohortCsvFromText("")).toBe(`${COHORT_CSV_COLUMNS.join(",")}\r\n`);
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    const parsed = eng.cohort.parse(eng.cohort.sampleText());
    expect(eng.cohort.exportCsv(parsed.entries, eng.cohort.compare(eng.cohort.sampleText()))).toBe(eng.cohort.csvFromText(SAMPLE_COHORT_TEXT));
  });
});

describe("GS-806 Professor Pilot Kit: Student Handout", () => {
  it.each(BLIND_CASE_IDS)("%s handout is spoiler-free: codename, CU table and M ids only", (id) => {
    const eng = startBlind(id);
    eng.commitTurn(REFERENCE_POLICIES[id][referencePolicyName(id)][0]);
    const h = eng.blindChair.studentHandout();
    expect(h?.codename).toBe(BLIND_OVERLAYS[id].codename);
    expect(h?.questions).toEqual([...HANDOUT_QUESTIONS]);
    expect(h?.filingLabels.length).toBeGreaterThan(0);
    expect(h?.table.find((r) => r.label === "Revenue")?.cells.every((c) => c.startsWith("CU "))).toBe(true);
    for (const m of h?.moves ?? []) expect(m.id).toMatch(/^M\d+$/);
    const strings = h ? handoutStrings(h) : [];
    expect(findLeaks(strings, tellsFor(id))).toEqual([]);
    for (const s of strings) {
      expect(s).not.toMatch(YEAR);
      expect(s).not.toMatch(DOLLARS);
    }
    expect(strings.join(" ")).not.toContain(BLIND_OVERLAYS[id].reveal.realName);
  });

  it("is null outside a blind run and once the reveal names the company", () => {
    const eng = createInflectionEngine({ storage: createMemoryStorage() });
    expect(eng.blindChair.studentHandout()).toBeNull();
    eng.startRun({ scenarioId: "uber" });
    expect(eng.blindChair.studentHandout()).toBeNull();
    const blind = finish(startBlind("stadia"), "stadia");
    expect(blind.blindChair.getReveal()?.step).toBe(1);
    expect(blind.blindChair.studentHandout()).not.toBeNull();
    blind.blindChair.advanceReveal();
    blind.blindChair.advanceReveal();
    expect(blind.blindChair.getReveal()?.realName).toBe("Google Stadia");
    expect(blind.blindChair.studentHandout()).toBeNull();
  });
});

describe("GS-806 Professor Pilot Kit: Faculty Debrief", () => {
  it.each(PACK3)("%s debrief opens at reveal step 4 with identity, outcome, incentives, Z/F/M, REAL Brier and cited KB concepts", (id) => {
    const eng = finish(startBlind(id), id);
    expect(eng.blindChair.facultyDebrief()).toBeNull();
    eng.blindChair.advanceReveal();
    eng.blindChair.advanceReveal();
    expect(eng.blindChair.facultyDebrief()).toBeNull();
    eng.blindChair.advanceReveal();
    expect(eng.blindChair.getReveal()?.step).toBe(4);
    const d = eng.blindChair.facultyDebrief();
    const o = BLIND_OVERLAYS[id];
    expect(d?.realName).toBe(o.reveal.realName);
    expect(d?.realOutcome).toBe(o.reveal.realOutcome);
    expect(d?.result.realBrier).toBeCloseTo((0.4 - o.reveal.realOutcome) ** 2, 9);
    expect(d?.incentives).toHaveLength(5);
    expect(d?.forensics).toHaveLength(o.filings.length);
    expect(d?.forensics[0].piotroskiF).toBeNull();
    expect(d?.forensics[1].beneishM).not.toBeNull();
    expect(d?.concepts.length).toBeGreaterThan(0);
    for (const c of d?.concepts ?? []) expect(getConcept(c.id), c.id).toBeDefined();
    expect(d?.translation.some((t) => t.real.includes(o.reveal.realName))).toBe(true);
  });
});

describe("GS-806 byte preservation (SHA-256 at a0f2760)", () => {
  const LOCKED: Record<string, string> = {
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
    "data/kb-skill-tree.json": "7cc0987b7296aaeda7c2fd00e6c90db785670ea635884eb74397711044bfce2e",
    "data/blindChair/blockbuster.json": "d2fd46386240f6546e66ba5aba591d3fa4d494284b69a504f202a75537860b42",
    "data/blindChair/nokia.json": "53d9963ccfbe7be8fceb17e01cf77897ae16e7e28036d00cc3f8aa8ab00c0612",
    "data/blindChair/fedex.json": "0aed19625dc9942218e690ca9fe1891e22206affb6ce708a83de6497f219e996",
    "data/blindChair/amazon.json": "4ce6d031ce1a44f223f7c0968fa3fdec3800f4a33a48a9a2ce8fbe6c040fe915",
    "data/blindChair/apple.json": "b52243cbd8a43c2fca3f02ba727bab7c15ae9c779b4bde5b9304018fd848a4b5",
    "data/blindChair/chegg.json": "31c7f5c4d494dbd8df7cf5b4e478b7538ef8fbac73b92258c0ddd70631cdac1a",
    "data/blindChair/duolingo.json": "43d82b8b4a7c25cb2ab19c5c91e63a0a853a11bcc2deb88037028385d570f547",
    "data/blindChair/netflix.json": "52c883ad7371cfa8627934e2f68e947bf592ba00c6857bade49b0f52808f9850",
    "data/blindChair/tesla.json": "f26a91f8c42173d7d01d685ce42150df09db9724a3a7dc7a90fd684dd987a606",
    "data/blindChair/airbnb.json": "84d504150e00ee2ef74f8c2c9299a6d5fbb161e2ef68388df797d7fd8440a5c0",
    "test/fixtures/save-v0-legacy.json": "a0d342db484c5c1ccaf82db46c42f12e8c1d1c699d57d97d2e205001bbd8375a",
    "test/fixtures/save-v1.json": "993544fefe5e2247f3e743ed5aa9f98235d5ee6b1630534e98a4cf8c2ee0de1f",
    "test/fixtures/save-v2.json": "b883c2aff734628a9a3d57742218f106d009ccd961c8f6d32789b34e623b3fcc",
    "test/fixtures/save-v3.json": "b23235f9968602228c392e6c8ffc3ffca68789e3052991d3994aa20ced73db32",
  };
  const PACK3_PINS: Record<string, string> = {
    "data/blindChair/reader.json": "f543e7e7eee351c8cc2077bba64bac3501daac32eda4c5aec0ecc2b76ee91b0c",
    "data/blindChair/glass.json": "0d6a3ef9137980e63c629ea700c9c52645435d54c0c87d4f6c8f2311bd0ec710",
    "data/blindChair/stadia.json": "38bea5c51efe928e15f915542d0f3f3be3fc17de102d4141f95bffaf2758b756",
    "data/blindChair/quibi.json": "fa8051d10706ce5f6e6ad3328fa395bb8c529697df7ba8e1e4be9bb5664ab55a",
    "data/blindChair/uber.json": "2183d1dfb1b3806208701c6604999686db067e9460bb04fa05cec81bd758b27c",
  };

  it("leaves the 15 fixtures, narrative, registry, KB tree, ten earlier overlays and four golden saves untouched", () => {
    const keys = Object.keys(LOCKED);
    expect(keys.filter((k) => /^data\/[a-z]+\.json$/.test(k) && !/narrative|registry|kb-skill-tree/.test(k))).toHaveLength(15);
    expect(keys.filter((k) => k.startsWith("data/blindChair/"))).toHaveLength(10);
    expect(keys.filter((k) => k.startsWith("test/fixtures/"))).toHaveLength(4);
    for (const [rel, hash] of Object.entries(LOCKED)) expect(`${rel} ${sha(rel)}`).toBe(`${rel} ${hash}`);
  });

  it("pins the five Pack #3 overlays", () => {
    for (const [rel, hash] of Object.entries(PACK3_PINS)) expect(`${rel} ${sha(rel)}`).toBe(`${rel} ${hash}`);
  });
});
