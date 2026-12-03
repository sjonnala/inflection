// GS-801 gates for the Blind Chair overlays and the Forensic Bench: scale invariance within 1e-9, the zero-tell leak
// gate, masked play identical to real play, and the bench math and Analyst Hours budget.
import { describe, expect, it } from "vitest";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { getNarrative, getScenario } from "../data/registry";
import { BLIND_CASE_IDS, type FilingLines } from "../domain/blindChair";
import { backtest } from "../engine/backtest";
import { runFingerprint } from "../engine/commandLog";
import {
  altmanZ, altmanZone, beneishM, dupont, FORENSIC_TOOLS, headline, hoursEarned, piotroskiF, runTool, workingCapital,
} from "../engine/forensics";
import { commonSize, findLeaks, formatCu, maskedStrings, maskNarrative, maskScenario, renderMasked, revealText, scaleLines } from "../engine/masking";
import { REFERENCE_POLICIES } from "../engine/policies";
import { mulberry32 } from "../engine/prng";
import { Run } from "../engine/run";
import { KB_IDS } from "../domain/kb";

const pairs = (f: { lines: FilingLines }[]): [FilingLines, FilingLines][] => f.slice(1).map((x, i) => [x.lines, f[i].lines]);
const close = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(a)));

describe("Blind Chair overlays: scale invariance (unscaled vs scaleK-scaled, within 1e-9)", () => {
  it.each(BLIND_CASE_IDS)("%s keeps DuPont, Altman Z, Piotroski F and Beneish M identical under scaleK", (id) => {
    const o = BLIND_OVERLAYS[id];
    const k = o.scaleK;
    expect(Math.abs(k - Math.round(k))).toBeGreaterThan(1e-3);
    expect(o.filings.length).toBeGreaterThanOrEqual(3);
    expect(o.filings.length).toBeLessThanOrEqual(4);
    for (const f of o.filings) {
      const s = scaleLines(f.lines, k);
      expect(s.shares).toBe(f.lines.shares);
      expect(s.revenue).toBeCloseTo(f.lines.revenue * k, 9);
      const [a, b] = [dupont(f.lines), dupont(s)];
      close(a.roe, b.roe);
      close(a.roa, b.roa);
      close(a.netMargin, b.netMargin);
      close(a.assetTurnover, b.assetTurnover);
      close(a.leverage, b.leverage);
      const [za, zb] = [altmanZ(f.lines), altmanZ(s)];
      close(za.z, zb.z);
      expect(za.zone).toBe(zb.zone);
      const [wa, wb] = [workingCapital(f.lines), workingCapital(s)];
      close(wa.ccc, wb.ccc);
      const [ca, cb] = [commonSize(f.lines), commonSize(s)];
      ca.balance.forEach((x, i) => close(x.pct, cb.balance[i].pct));
      ca.income.forEach((x, i) => close(x.pct, cb.income[i].pct));
    }
    for (const [cur, prev] of pairs(o.filings)) {
      const [sc, sp] = [scaleLines(cur, k), scaleLines(prev, k)];
      const [pa, pb] = [piotroskiF(cur, prev), piotroskiF(sc, sp)];
      expect(pa.score).toBe(pb.score);
      expect(pa.signals.map((x) => x.pass)).toEqual(pb.signals.map((x) => x.pass));
      const [ma, mb] = [beneishM(cur, prev), beneishM(sc, sp)];
      close(ma.m, mb.m);
      for (const key of ["dsri", "gmi", "aqi", "sgi", "depi", "sgai", "lvgi", "tata"] as const) close(ma[key], mb[key]);
      expect(ma.elevated).toBe(mb.elevated);
    }
  });

  it("every filing balances: EBIT ties to the income statement lines (impairments aside) and liabilities plus equity never exceed assets wildly", () => {
    for (const id of BLIND_CASE_IDS) {
      for (const f of BLIND_OVERLAYS[id].filings) {
        const l = f.lines;
        expect(l.currentAssets).toBeGreaterThanOrEqual(l.receivables + l.inventory);
        expect(l.totalLiabilities).toBeGreaterThanOrEqual(l.currentLiabilities + l.longTermDebt - 1e-6);
        expect(Math.abs(l.totalLiabilities + l.equity - l.totalAssets) / l.totalAssets).toBeLessThan(0.1);
        expect(l.ebit).toBeLessThanOrEqual(l.revenue - l.cogs - l.sga - l.depreciation + 1e-6);
      }
    }
  });
});

describe("Blind Chair overlays: zero-tell leak gate", () => {
  it.each(BLIND_CASE_IDS)("%s shows no tellInventory term and no real calendar year in any masked string", (id) => {
    const o = BLIND_OVERLAYS[id];
    expect(o.tellInventory.length).toBeGreaterThanOrEqual(5);
    const tells = o.tellInventory.map((t) => t.toLowerCase());
    expect(tells.some((t) => o.reveal.realName.toLowerCase().startsWith(t))).toBe(true);
    const strings = maskedStrings(getScenario(id), o);
    expect(strings.length).toBeGreaterThan(50);
    expect(findLeaks(strings, o.tellInventory)).toEqual([]);
  });

  it("no overlay's masked copy names any other blind case either", () => {
    const allTells = BLIND_CASE_IDS.map((id) => BLIND_OVERLAYS[id].reveal.realName.split(" ")[0]);
    for (const id of BLIND_CASE_IDS) expect(findLeaks(maskedStrings(getScenario(id), BLIND_OVERLAYS[id]), allTells)).toEqual([]);
  });

  it("the gate itself catches a planted tell, case-insensitively and as a whole word", () => {
    expect(findLeaks(["the BLOCKBUSTER store"], ["Blockbuster"])).toHaveLength(1);
    expect(findLeaks(["machines in the warehouse"], ["Mac"])).toHaveLength(0);
    expect(findLeaks(["a new mac line"], ["Mac"])).toHaveLength(1);
    expect(findLeaks(["back in 2004"], [])).toHaveLength(1);
  });

  it("covers every event, move, turn and move note of the real fixture", () => {
    for (const id of BLIND_CASE_IDS) {
      const o = BLIND_OVERLAYS[id];
      const sc = getScenario(id);
      expect(Object.keys(o.events).sort()).toEqual(sc.events.map((e) => e.id).sort());
      expect(Object.keys(o.moves).sort()).toEqual(sc.moves.map((m) => m.id).sort());
      expect(Object.keys(o.moveNotes).sort()).toEqual(sc.moves.map((m) => m.id).sort());
      expect(o.turns.map((t) => t.turn)).toEqual(getNarrative(id).turns.map((t) => t.turn));
      expect(o.relativeCalendar.map((c) => c.real)).toEqual(sc.macro.map((m) => m.period));
      for (const t of o.turns) expect(t.inbox.length).toBe(getNarrative(id).turns.find((x) => x.turn === t.turn)?.inbox.length);
      expect(o.disguiseLedger.some((l) => l.kind === "fact")).toBe(true);
      expect(o.disguiseLedger.some((l) => l.kind === "disguised")).toBe(true);
      expect(o.disguiseLedger.some((l) => l.masked.includes(String(o.scaleK)))).toBe(true);
    }
  });
});

describe("Blind Chair masking engine", () => {
  it.each(BLIND_CASE_IDS)("%s: a masked run plays identically to the real run (same fingerprint and backtest)", (id) => {
    const real = getScenario(id);
    const masked = maskScenario(real, BLIND_OVERLAYS[id]);
    expect(masked.title).not.toBe(real.title);
    expect(masked.macro.map((m) => m.fedFundsPct)).toEqual(real.macro.map((m) => m.fedFundsPct));
    const policy = REFERENCE_POLICIES[id]?.sourcedStrategy ?? {};
    const play = (sc: typeof real) => {
      const run = new Run(sc, sc.checkpoints[0]);
      const rng = mulberry32(20051007);
      while (!run.finished) run.step(run.nextTurn, policy, rng);
      return runFingerprint(run);
    };
    expect(play(masked)).toBe(play(real));
    expect(backtest(masked, "C1", policy).fingerprint).toBe(backtest(real, "C1", policy).fingerprint);
  });

  it("keeps the real fixtures untouched in memory", () => {
    const real = getScenario("blockbuster");
    const before = JSON.stringify(real);
    maskScenario(real, BLIND_OVERLAYS.blockbuster);
    maskNarrative(BLIND_OVERLAYS.blockbuster);
    expect(JSON.stringify(real)).toBe(before);
  });

  it("renders money placeholders in CU and reveals real titles after the reveal", () => {
    expect(formatCu(50, 0.3719)).toBe("CU 18.6M");
    expect(formatCu(1504.4, 0.3719)).toBe("CU 559M");
    expect(formatCu(0.005, 7.137)).toBe("CU 36K");
    expect(renderMasked("about {{usd:50}}", 0.3719)).toBe("about CU 18.6M");
    const real = getScenario("blockbuster");
    const masked = maskScenario(real, BLIND_OVERLAYS.blockbuster);
    const b5 = masked.moves.find((m) => m.id === "B5");
    expect(revealText(`Better path: ${b5?.title}.`, real, BLIND_OVERLAYS.blockbuster)).toContain("Total Access");
  });
});

describe("Forensic Bench", () => {
  const f: FilingLines = {
    revenue: 1000, cogs: 600, sga: 250, depreciation: 50, ebit: 100, netIncome: 60, cfo: 90, receivables: 100, inventory: 120, currentAssets: 400,
    ppe: 500, securities: 20, totalAssets: 1000, payables: 80, currentLiabilities: 250, longTermDebt: 300, totalLiabilities: 600, equity: 400,
    retainedEarnings: 200, marketValueEquity: 900, shares: 100,
  };

  it("DuPont multiplies out to ROE and ROA", () => {
    const d = dupont(f);
    expect(d.roe).toBeCloseTo(0.15, 12);
    expect(d.roa).toBeCloseTo(0.06, 12);
    expect(d.netMargin * d.assetTurnover * d.leverage).toBeCloseTo(d.roe, 12);
  });

  it("Working Capital Pulse gives DSO + DIO - DPO", () => {
    const w = workingCapital(f);
    expect(w.dso).toBeCloseTo(36.5, 9);
    expect(w.dio).toBeCloseTo(73, 9);
    expect(w.dpo).toBeCloseTo(48.6667, 3);
    expect(w.ccc).toBeCloseTo(w.dso + w.dio - w.dpo, 12);
  });

  it("Altman Z uses the five published weights and zones", () => {
    const z = altmanZ(f);
    expect(z.z).toBeCloseTo(1.2 * 0.15 + 1.4 * 0.2 + 3.3 * 0.1 + 0.6 * 1.5 + 0.999 * 1, 12);
    expect(altmanZone(3)).toBe("safe");
    expect(altmanZone(2.99)).toBe("grey");
    expect(altmanZone(1.8)).toBe("grey");
    expect(altmanZone(1.79)).toBe("distressed");
  });

  it("Piotroski scores 0..9 and Beneish flags above -1.78", () => {
    const better: FilingLines = { ...f, revenue: 1200, cogs: 680, netIncome: 90, cfo: 140, longTermDebt: 250, currentAssets: 460, receivables: 110 };
    expect(piotroskiF(better, f).score).toBe(9);
    expect(piotroskiF(f, better).score).toBe(4);
    const same = beneishM(f, f);
    expect(same.m).toBeCloseTo(-4.84 + 0.92 + 0.528 + 0.404 + 0.892 + 0.115 - 0.172 + 4.679 * (-30 / 1000) - 0.327, 12);
    expect(same.elevated).toBe(false);
    const stuffed: FilingLines = { ...f, revenue: 1500, receivables: 400, netIncome: 200, cfo: 20 };
    expect(beneishM(stuffed, f).elevated).toBe(true);
  });

  it("two-period tools need a prior filing; every tool cites pinned KB concepts and costs 1 or 2 hours", () => {
    expect(runTool("piotroski_f", f, null)).toBeNull();
    expect(runTool("beneish_m", f, null)).toBeNull();
    expect(runTool("dupont", f, null)?.toolId).toBe("dupont");
    for (const t of Object.values(FORENSIC_TOOLS)) {
      expect([1, 2]).toContain(t.hours);
      for (const c of t.conceptIds) expect(KB_IDS.has(c)).toBe(true);
      const out = runTool(t.id, f, f);
      expect(out && headline(out).length).toBeGreaterThan(5);
    }
    expect(FORENSIC_TOOLS.dupont.hours + FORENSIC_TOOLS.working_capital.hours).toBe(2);
  });

  it("Analyst Hours: 4 at the start, +2 at each later checkpoint reached", () => {
    const cps = [1, 4, 6, 8];
    expect(hoursEarned(cps, 1, 1)).toBe(4);
    expect(hoursEarned(cps, 1, 3)).toBe(4);
    expect(hoursEarned(cps, 1, 4)).toBe(6);
    expect(hoursEarned(cps, 1, 8)).toBe(10);
    expect(hoursEarned(cps, 6, 6)).toBe(4);
    expect(hoursEarned(cps, 6, 8)).toBe(6);
  });
});
