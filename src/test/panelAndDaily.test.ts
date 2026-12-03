// GS-802 headless tests, through the real store via createInflectionEngine(): the C-Suite Panel v2 (sealed incentive
// cards, the three-question budget, zero tells in Blind Chair runs, KB-pinned concept IDs), the Accrual Reversal
// Ledger (two quarter-end gaps, a one-turn beat then compounding drag, the Beneish M-Score shift on later filings, no
// change to any run fingerprint), and the Daily Tape (date-seeded determinism, zero names over 400+ days, REAL Brier,
// streak, +40 XP once a day, the spoiler-free share card and an optional slot field on SAVE_SCHEMA_VERSION 3).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLIND_OVERLAYS, getOverlay } from "../data/blindChair";
import { getScenario, SCENARIO_REGISTRY } from "../data/registry";
import { BLIND_CASE_IDS, type BlindCaseId } from "../domain/blindChair";
import { DAILY_TAPE_XP, dailyTapeOf, emptyDailyTape } from "../domain/dailyTape";
import { KB_IDS } from "../domain/kb";
import { CROSS_EXAM_IDS, CROSS_EXAM_LABEL, INCENTIVE_CARDS, MAX_CROSS_EXAM_PER_TURN, PANEL_SEAT_IDS, type PanelSeatId } from "../domain/panel";
import { ACCRUAL_OPTION_IDS, ACCRUAL_OPTIONS, ledgerFilings, ledgerTrustDeltas, pressureEvents, reversalDrag, type AccrualOptionId } from "../engine/accrualLedger";
import { parseCommand } from "../engine/commandLog";
import {
  buildDaily, challengeStrings, dailyBrier, dailyShareCard, liveStreak, previousDate, recordPlay, realOutcomeOf, tapePeriods,
} from "../engine/dailyTape";
import { beneishM } from "../engine/forensics";
import { findLeaks } from "../engine/masking";
import { incentiveCardFor, PANEL_ANCHORS } from "../engine/panelEngine";
import { REFERENCE_POLICIES } from "../engine/policies";
import { createInflectionEngine, createMemoryStorage, type InflectionEngine } from "../engine/sdk";
import { referencePolicyName } from "../state/playDriver";
import { TAPE_SOURCES } from "../state/dailyTapeSlice";
import { SAVE_SCHEMA_VERSION } from "../state/persistence";

const SEED = 20051007;
const policyOf = (id: string) => REFERENCE_POLICIES[id][referencePolicyName(id)];
const clockAt = (iso: string): (() => Date) => {
  const [y, m, d] = iso.split("-").map(Number);
  return () => new Date(y, m - 1, d, 9, 30);
};
/** Every company name in the registry plus every overlay's tell inventory. */
const ALL_TELLS = [...new Set([...SCENARIO_REGISTRY.map((e) => e.meta.name), ...BLIND_CASE_IDS.flatMap((id) => BLIND_OVERLAYS[id].tellInventory)])];

function blindRun(id: BlindCaseId, storage = createMemoryStorage()): InflectionEngine {
  const eng = createInflectionEngine({ storage });
  eng.blindChair.startRun({ caseId: id, seed: SEED });
  eng.blindChair.answerRecognition("no");
  eng.blindChair.lockStance("pivot", 40);
  return eng;
}

/** Every string the panel and the pressure card show for the turn in front of the player. */
function panelStrings(eng: InflectionEngine): string[] {
  const v = eng.panel.getPanel();
  const out: string[] = [];
  for (const s of v?.seats ?? []) {
    out.push(s.title, s.remit, ...s.sentences, ...(s.recommendation ? [s.recommendation] : []));
    for (const a of s.answers) out.push(...a.sentences);
  }
  const p = eng.accruals.getPressure();
  if (p) out.push(p.prompt, ...p.options.flatMap((o) => [o.label, o.detail]));
  return out;
}

/** Plays a blind run to the end: all three questions every turn, and the given close at each quarter-end. */
function playBlind(eng: InflectionEngine, id: BlindCaseId, close: AccrualOptionId | null, collect?: string[]): void {
  const policy = policyOf(id);
  let guard = 0;
  while (!eng.getRun()?.finished && guard++ < 40) {
    eng.panel.crossExamine("cfo", "accounting");
    eng.panel.crossExamine("short_seller", "downside");
    eng.panel.crossExamine("ceo", "incentive");
    const p = eng.accruals.getPressure();
    if (p && !p.booked && close) eng.accruals.choose(close);
    if (collect) collect.push(...panelStrings(eng));
    eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
  }
}

describe("GS-802 C-Suite Panel v2", () => {
  it("seats the five executives, each with three hidden incentive cards picked deterministically per case", () => {
    expect(PANEL_SEAT_IDS).toEqual(["ceo", "cfo", "general_counsel", "audit_chair", "short_seller"]);
    for (const seat of PANEL_SEAT_IDS) expect(INCENTIVE_CARDS[seat]).toHaveLength(3);
    for (const id of SCENARIO_REGISTRY.map((e) => e.meta.id)) {
      for (const seat of PANEL_SEAT_IDS) {
        const card = incentiveCardFor(id, seat);
        expect(card).toEqual(incentiveCardFor(id, seat));
        expect(card.seatId).toBe(seat);
        expect(card.agenda.length * card.compensationBias.length * card.blindSpot.length).toBeGreaterThan(0);
      }
    }
    const picks = new Set(SCENARIO_REGISTRY.map((e) => incentiveCardFor(e.meta.id, "cfo").id));
    expect(picks.size).toBeGreaterThan(1);
  });

  it("asks exactly the three cross-examination questions", () => {
    expect(CROSS_EXAM_IDS.map((q) => CROSS_EXAM_LABEL[q])).toEqual([
      "Stress-test your downside", "What accounting assumption is this relying on?", "Where does your incentive conflict with long-term value?",
    ]);
  });

  it("keeps the cards sealed through a live open run and opens them once it ends", () => {
    const eng = createInflectionEngine();
    eng.startRun({ scenarioId: "quibi", seed: SEED });
    expect(eng.panel.getPanel()?.seats.map((s) => s.seatId)).toEqual(PANEL_SEAT_IDS);
    expect(eng.panel.getPanel()?.seats.every((s) => s.card === null)).toBe(true);
    expect(eng.panel.getIncentiveCards()).toBeNull();
    const policy = policyOf("quibi");
    while (!eng.getRun()?.finished) eng.commitTurn(policy[eng.getRun()?.nextTurn ?? 0]);
    expect(eng.panel.getIncentiveCards()).toHaveLength(5);
    expect(eng.panel.getScorecard()?.rows.every((r) => r.card !== null)).toBe(true);
  });

  it("caps cross-examination at three per turn, never charges a repeat, and refills on the next turn", () => {
    const eng = createInflectionEngine();
    eng.startRun({ scenarioId: "nokia", seed: SEED });
    expect(eng.panel.questionsLeft()).toBe(MAX_CROSS_EXAM_PER_TURN);
    const a = eng.panel.crossExamine("cfo", "downside");
    expect(a?.sentences.length).toBeGreaterThanOrEqual(2);
    expect(eng.panel.crossExamine("cfo", "downside")).toBeNull();
    expect(eng.panel.questionsLeft()).toBe(2);
    eng.panel.crossExamine("ceo", "accounting");
    eng.panel.crossExamine("general_counsel", "incentive");
    expect(eng.panel.questionsLeft()).toBe(0);
    expect(eng.panel.crossExamine("audit_chair", "downside")).toBeNull();
    expect(eng.getState().notice).toMatch(/Three cross-examination questions per turn/);
    expect(eng.panel.getPanel()?.seats.find((s) => s.seatId === "cfo")?.answers).toHaveLength(1);
    eng.commitTurn(policyOf("nokia")[eng.getRun()?.nextTurn ?? 0]);
    expect(eng.panel.questionsLeft()).toBe(3);
    expect(eng.panel.getPanel()?.seats.every((s) => s.answers.length === 0)).toBe(true);
    const evs = eng.getEvents().filter((e) => e.type === "PANEL_CROSS_EXAMINED");
    expect(evs.map((e) => (e.payload as { left: number }).left)).toEqual([2, 1, 0]);
  });

  it("stays silent in a Blind Chair run until the stance is sealed", () => {
    const eng = createInflectionEngine();
    eng.blindChair.startRun({ caseId: "fedex", seed: SEED });
    expect(eng.panel.getPanel()?.seats).toEqual([]);
    expect(eng.panel.getPanel()?.blocked).toBeTruthy();
    expect(eng.panel.crossExamine("ceo", "downside")).toBeNull();
    eng.blindChair.answerRecognition("no");
    eng.blindChair.lockStance("pivot", 50);
    expect(eng.panel.getPanel()?.seats).toHaveLength(5);
  });

  it.each(BLIND_CASE_IDS)("%s: zero tells or real years in any panel or quarter-end line across a full blind run", (id) => {
    const eng = blindRun(id);
    const strings: string[] = [];
    playBlind(eng, id, "pull_forward", strings);
    expect(strings.length).toBeGreaterThan(40);
    expect(findLeaks(strings, ALL_TELLS)).toEqual([]);
    const realIds = getScenario(id).moves.map((m) => m.id).filter((x) => !/^M\d+$/.test(x));
    const idLeak = strings.filter((t) => realIds.some((r) => new RegExp(`\\b${r}\\b`).test(t)));
    expect(idLeak).toEqual([]);
  });

  it("opens the cards at reveal step 4, never at step 3", () => {
    const eng = blindRun("apple");
    playBlind(eng, "apple", null);
    expect(eng.getRun()?.finished).toBe(true);
    expect(eng.panel.getIncentiveCards()).toBeNull();
    expect(eng.panel.getScorecard()?.rows.every((r) => r.card === null)).toBe(true);
    eng.blindChair.advanceReveal();
    eng.blindChair.advanceReveal();
    expect(eng.getState().blind?.revealStep).toBe(3);
    expect(eng.panel.getIncentiveCards()).toBeNull();
    expect(eng.accruals.getReveal()).toBeNull();
    eng.blindChair.advanceReveal();
    expect(eng.getState().blind?.revealStep).toBe(4);
    expect(eng.panel.getIncentiveCards()).toHaveLength(5);
    expect(eng.accruals.getReveal()?.cards).toHaveLength(5);
  });

  it("cites only concept IDs from the pinned 106-concept tree and gives the same testimony twice", () => {
    for (const id of Object.values(PANEL_ANCHORS)) expect(KB_IDS.has(id)).toBe(true);
    for (const o of ACCRUAL_OPTION_IDS) for (const c of ACCRUAL_OPTIONS[o].conceptIds) expect(KB_IDS.has(c)).toBe(true);
    const run = (): string => {
      const eng = createInflectionEngine();
      eng.startRun({ scenarioId: "amazon", seed: SEED });
      const out: string[] = [];
      for (let t = 0; t < 3; t++) {
        for (const q of CROSS_EXAM_IDS) eng.panel.crossExamine(PANEL_SEAT_IDS[t] as PanelSeatId, q);
        const v = eng.panel.getPanel();
        for (const s of v?.seats ?? []) {
          for (const c of [...s.conceptIds, ...s.answers.flatMap((a) => a.conceptIds)]) expect(KB_IDS.has(c)).toBe(true);
          out.push(JSON.stringify(s));
        }
        eng.commitTurn(policyOf("amazon")[eng.getRun()?.nextTurn ?? 0]);
      }
      return out.join("\n");
    };
    expect(run()).toBe(run());
  });
});

describe("GS-802 Accrual Reversal Ledger", () => {
  it("puts exactly two quarter-end gaps in every blind case and none in an open run", () => {
    for (const id of BLIND_CASE_IDS) {
      const sc = getScenario(id);
      const evs = pressureEvents(getOverlay(id), sc.checkpoints[0].turn, sc.turns);
      expect(evs).toHaveLength(2);
      expect(evs[0].turn).toBeLessThan(evs[1].turn);
      for (const e of evs) expect(e.gapPct).toBeGreaterThanOrEqual(0.02);
    }
    const eng = createInflectionEngine();
    eng.startRun({ scenarioId: "blockbuster", seed: SEED });
    expect(eng.accruals.getPressure()).toBeNull();
    expect(eng.accruals.choose("pull_forward")).toBeNull();
  });

  it("words the options as plain business choices, with no verdict or moral language", () => {
    const words = ACCRUAL_OPTION_IDS.flatMap((o) => [ACCRUAL_OPTIONS[o].label, ACCRUAL_OPTIONS[o].detail]).join(" ").toLowerCase();
    for (const w of ["fraud", "cheat", "unethical", "wrong", "illegal", "manipulat", "honest", "dishonest", "cook"]) expect(words).not.toContain(w);
  });

  it("gives a one-turn beat, then reverses it with drag that compounds; a clean miss costs heat once", () => {
    const aggressive = [{ eventIndex: 0, turn: 3, optionId: "release_reserves" as const, aggressive: true, gapUsdM: 10, defaulted: false }];
    expect([3, 4, 5, 6, 7].map((t) => ledgerTrustDeltas(aggressive, t).market_investors)).toEqual([6, -8, -3, -5, -7]);
    expect(ledgerTrustDeltas(aggressive, 2).market_investors).toBe(0);
    expect([1, 2, 3, 4, 5, 6].map(reversalDrag)).toEqual([2, 3, 5, 7, 8, 8]);
    const clean = [{ ...aggressive[0], optionId: "report_clean" as const, aggressive: false }];
    expect(ledgerTrustDeltas(clean, 3).market_investors).toBeLessThan(0);
    expect(ledgerTrustDeltas(clean, 4).market_investors).toBeGreaterThanOrEqual(0);
    expect(ledgerTrustDeltas(clean, 6).market_investors).toBe(0);
  });

  it("raises the Beneish M-Score on a later filing for every aggressive lever and leaves a clean report's filings alone", () => {
    const o = getOverlay("blockbuster");
    const sc = getScenario("blockbuster");
    const ev = pressureEvents(o, sc.checkpoints[0].turn, sc.turns)[0];
    const later = o.filings.findIndex((f) => f.availableFromTurn > ev.turn);
    expect(later).toBeGreaterThan(0);
    const m = (files: typeof o.filings): number => beneishM(files[later].lines, files[later - 1].lines).m;
    const base = m(o.filings);
    for (const id of ACCRUAL_OPTION_IDS) {
      const files = ledgerFilings(o, [{ eventIndex: 0, turn: ev.turn, optionId: id, aggressive: ACCRUAL_OPTIONS[id].aggressive, gapUsdM: ev.gapUsdM, defaulted: false }]);
      if (id === "report_clean") expect(files).toBe(o.filings);
      else expect(m(files)).toBeGreaterThan(base);
    }
  });

  it("moves trust and the bench filings but never the run itself: the fingerprint matches a clean run bit for bit", () => {
    const clean = blindRun("blockbuster");
    playBlind(clean, "blockbuster", "report_clean");
    const pushed = blindRun("blockbuster");
    playBlind(pushed, "blockbuster", "pull_forward");
    expect(pushed.getRun()?.fingerprint).toBe(clean.getRun()?.fingerprint);
    expect(pushed.accruals.getChoices().filter((c) => c.aggressive)).toHaveLength(2);
    const ht = pushed.accruals.getTrustHistory() ?? [];
    const hc = clean.accruals.getTrustHistory() ?? [];
    expect(ht[ht.length - 1].market_investors).toBeLessThan(hc[hc.length - 1].market_investors);
    for (let i = 0; i < 4; i++) pushed.blindChair.advanceReveal();
    const r = pushed.accruals.getReveal();
    expect(r?.summary.aggressiveCount).toBe(2);
    expect(r?.summary.mShift ?? 0).toBeGreaterThan(0);
    expect(r?.summary.marketCost).toBeLessThan(0);
  });

  it("counts an unanswered quarter-end as a clean report, and books at most one close per event", () => {
    const eng = blindRun("nokia");
    let guard = 0;
    let booked = 0;
    while (!eng.getRun()?.finished && guard++ < 40) {
      const p = eng.accruals.getPressure();
      if (p && !p.booked && booked === 0) {
        expect(eng.accruals.choose("trim_rd")).not.toBeNull();
        expect(eng.accruals.choose("release_reserves")).toBeNull();
        booked += 1;
      }
      eng.commitTurn(policyOf("nokia")[eng.getRun()?.nextTurn ?? 0]);
    }
    const choices = eng.accruals.getChoices();
    expect(choices.map((c) => c.optionId)).toEqual(["trim_rd", "report_clean"]);
    expect(choices[1].defaulted).toBe(true);
  });

  it("records CROSS_EXAMINE and CHOOSE_ACCRUAL as replay-safe telemetry", () => {
    const eng = blindRun("fedex");
    playBlind(eng, "fedex", "release_reserves");
    const log = eng.getCommandLog();
    const ce = log.filter((c) => c.type === "CROSS_EXAMINE");
    const ca = log.filter((c) => c.type === "CHOOSE_ACCRUAL");
    expect(ce.length).toBeGreaterThan(3);
    expect(ca).toHaveLength(2);
    for (const c of [...ce, ...ca]) expect(parseCommand(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(parseCommand({ type: "CHOOSE_ACCRUAL", turn: 2, optionId: "shred" })).toBeNull();
    expect(eng.replayCommands()?.matches).toBe(true);
  });
});

describe("GS-802 Daily Tape", () => {
  it("builds the same challenge for the same date and draws from every scenario's checkpoints", () => {
    expect(TAPE_SOURCES).toHaveLength(15);
    expect(tapePeriods(TAPE_SOURCES).length).toBeGreaterThanOrEqual(40);
    expect(buildDaily("2026-12-03", TAPE_SOURCES)).toEqual(buildDaily("2026-12-03", TAPE_SOURCES));
    const seen = new Set<string>();
    let d = "2026-12-03";
    for (let i = 0; i < 420; i++) {
      const { challenge, reveal } = buildDaily(d, TAPE_SOURCES);
      seen.add(reveal.caseId);
      expect(challenge.clues).toHaveLength(2);
      expect(KB_IDS.has(reveal.conceptId)).toBe(true);
      expect(findLeaks(challengeStrings(challenge), ALL_TELLS)).toEqual([]);
      expect(challengeStrings(challenge).join(" ")).not.toMatch(/\$|USD|CU \d|\bQ[1-4]\b/);
      d = previousDate(d);
    }
    expect(seen.size).toBe(15);
  });

  it("answers by track, in agreement with every Blind Chair overlay's real outcome", () => {
    for (const id of BLIND_CASE_IDS) expect(realOutcomeOf(id, getScenario(id).archetype)).toBe(BLIND_OVERLAYS[id].reveal.realOutcome);
  });

  it("scores a REAL Brier and shares a spoiler-free card", () => {
    expect(dailyBrier(30, 0)).toBeCloseTo(0.09, 10);
    expect(dailyBrier(100, 1)).toBe(0);
    const card = dailyShareCard("2026-12-03", 0.09, 1);
    expect(card.split("\n")[0]).toBe("Inflection · Daily Tape #2026-12-03 · Brier 0.09 · Streak 1");
    expect(findLeaks([card.replace("2026-12-03", "")], ALL_TELLS)).toEqual([]);
  });

  it("grows the streak on consecutive days, restarts it after a gap, and keeps one play per day", () => {
    const play = (date: string) => ({ date, pct: 50, outcome: 1 as const, brier: 0.25, caseId: "netflix", checkpointId: "C1" });
    let p = recordPlay(undefined, play("2026-12-01")).progress;
    p = recordPlay(p, play("2026-12-02")).progress;
    const again = recordPlay(p, play("2026-12-02"));
    expect(again.isNew).toBe(false);
    expect(again.progress).toBe(p);
    p = recordPlay(p, play("2026-12-03")).progress;
    expect(p.streak).toBe(3);
    expect(liveStreak(p, "2026-12-04")).toBe(3);
    expect(liveStreak(p, "2026-12-05")).toBe(0);
    p = recordPlay(p, play("2026-12-06")).progress;
    expect(p.streak).toBe(1);
    expect(p.bestStreak).toBe(3);
    expect(previousDate("2027-01-01")).toBe("2026-12-31");
    expect(previousDate("2028-03-01")).toBe("2028-02-29");
  });

  it("pays +40 XP once per calendar day through the store and persists the streak per slot on schema 3", () => {
    const storage = createMemoryStorage();
    let day = "2026-12-03";
    const eng = createInflectionEngine({ storage, clock: () => clockAt(day)() });
    const xp0 = eng.getProgression().rank.totalXp;
    const first = eng.dailyTape.play(70);
    expect(first?.streak).toBe(1);
    expect(eng.dailyTape.play(10)).toEqual(first);
    expect(eng.getProgression().rank.totalXp - xp0).toBe(DAILY_TAPE_XP);
    const evs = eng.getEvents().filter((e) => e.type === "DAILY_TAPE_PLAYED");
    expect(evs).toHaveLength(1);
    expect(eng.getEvents().filter((e) => e.type === "XP_EARNED").at(-1)?.payload).toMatchObject({ reason: "daily_tape", amount: DAILY_TAPE_XP });
    day = "2026-12-04";
    expect(eng.dailyTape.play(55)?.streak).toBe(2);
    expect(eng.getProgression().rank.totalXp - xp0).toBe(2 * DAILY_TAPE_XP);
    const saved = JSON.parse(storage.dump()[Object.keys(storage.dump())[0]]) as { schemaVersion: number; activeSlotId: string; slots: Record<string, { dailyTape?: unknown }> };
    expect(saved.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBe(3);
    expect(dailyTapeOf(saved.slots[saved.activeSlotId].dailyTape).streak).toBe(2);
    const reload = createInflectionEngine({ storage, clock: clockAt("2026-12-04") });
    expect(reload.dailyTape.getProgress().plays).toHaveLength(2);
    expect(reload.dailyTape.today()?.play?.pct).toBe(55);
    expect(reload.dailyTape.play(1)?.pct).toBe(55);
    reload.switchSlot("slot-2" as never);
    expect(reload.dailyTape.getProgress()).toEqual(emptyDailyTape());
  });

  it("hides the answer until the day is played", () => {
    const eng = createInflectionEngine({ clock: clockAt("2026-12-03") });
    const v = eng.dailyTape.today();
    expect(v?.play).toBeNull();
    expect(v?.reveal).toBeNull();
    expect(v?.shareCard).toBeNull();
    eng.dailyTape.play(40);
    expect(eng.dailyTape.today()?.reveal?.sentences).toHaveLength(2);
  });

  it("parses a saved record strictly and drops anything malformed", () => {
    expect(dailyTapeOf(null)).toEqual(emptyDailyTape());
    const p = dailyTapeOf({
      lastDate: "2026-02-30", streak: -1, bestStreak: 2,
      plays: [{ date: "2026-12-01", pct: 40, outcome: 1, brier: 0.36, caseId: "fedex", checkpointId: "C1", streak: 1 }, { date: "nope" }, { date: "2026-12-01", pct: 1, outcome: 1, brier: 0.9, caseId: "fedex", checkpointId: "C1", streak: 1 }],
    });
    expect(p.lastDate).toBeNull();
    expect(p.streak).toBe(0);
    expect(p.plays).toHaveLength(1);
  });

  it("leaves all four golden saves loadable with no dailyTape field until the first play", () => {
    const dir = join(__dirname, "fixtures");
    for (const f of ["save-v0-legacy.json", "save-v1.json", "save-v2.json", "save-v3.json"]) {
      const raw = readFileSync(join(dir, f), "utf8");
      expect(raw).not.toContain("dailyTape");
      const storage = createMemoryStorage({ "inflection-save": raw });
      const eng = createInflectionEngine({ storage, clock: clockAt("2026-12-03") });
      expect(eng.dailyTape.getProgress()).toEqual(emptyDailyTape());
    }
  });
});
