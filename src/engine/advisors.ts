// Advisor Council: four pillar-mapped boardroom advisors that obey the GM rulebook (section 4 and 6):
// 3-5 sentences (recommendation, key risk, concept IDs), knowledge limited to the current period,
// no flattery, fictional roles only. Pure functions over reference data and current state.
import { getConcept, type PillarId } from "../domain/kb";
import type { Metrics, MoveDef, Scenario } from "../domain/types";
import { canAfford, isMoveAvailable, meterOf, runwayTurns } from "./run";

export type AdvisorId = "cfo" | "strategist" | "product" | "people";

export interface AdvisorDef {
  id: AdvisorId;
  name: string;
  pillars: PillarId[];
  voice: string;
}

export const ADVISORS: readonly AdvisorDef[] = [
  { id: "cfo", name: "CFO", pillars: ["P1", "P2"], voice: "Numbers first, skeptical, cares about value and cost." },
  { id: "strategist", name: "Strategist", pillars: ["P3"], voice: "Industry structure, competitors, platforms, timing." },
  { id: "product", name: "Head of Product", pillars: ["P4"], voice: "Users, discovery, experiments, pricing, unit economics." },
  { id: "people", name: "People & Board", pillars: ["P5"], voice: "Team, culture, brand, trust, managing up." },
];

export const MAX_CONSULTS_PER_TURN = 2;

export interface AdvisorAnswer {
  advisorId: AdvisorId;
  advisorName: string;
  turn: number;
  period: string;
  seal: string;
  sentences: string[];
  conceptIds: string[];
  recommendedMoveId: string | null;
}

export interface AdviceContext {
  scenario: Scenario;
  turn: number;
  state: Metrics;
  selectedMoveIds: readonly string[];
}

function pillarHits(move: MoveDef, pillars: readonly PillarId[]): string[] {
  return move.conceptIds.filter((id) => {
    const c = getConcept(id);
    return c !== undefined && pillars.includes(c.pillarId);
  });
}

/** Events the organisation can know about at this turn: everything up to now, plus influenceable pressures announced one turn ahead. */
export function knowableEventIds(sc: Scenario, turn: number): Set<string> {
  return new Set(sc.events.filter((e) => e.turn <= turn || (e.tier === "influenceable" && e.turn === turn + 1)).map((e) => e.id));
}

function riskSentence(def: AdvisorDef, ctx: AdviceContext): string {
  const { scenario: sc, state: s, turn } = ctx;
  const macro = sc.macro.find((m) => m.turn === turn);
  switch (def.id) {
    case "cfo": {
      if (sc.mode === "startup_ceo") {
        const rw = runwayTurns(sc, s) ?? 0;
        return `Key risk: you hold about ${rw.toFixed(1)} turns of runway at the current burn, and the board reads that before it reads your vision.`;
      }
      const eva = sc.killMeter.eva;
      const residual = eva ? s.strategicValue - eva.capitalChargePerHead * s.team : s.strategicValue;
      return `Key risk: residual value after the capital charge on your team is ${residual.toFixed(0)}, and a number below zero is how leadership justifies pulling people.`;
    }
    case "strategist": {
      const pressure = sc.events.find((e) => e.tier === "influenceable" && (e.turn === turn || e.turn === turn + 1));
      if (pressure) return `Key risk: pressure is building above you (${pressure.title}); decide now whether political capital is worth spending against it.`;
      return `Key risk: competitor pressure reads ${macro?.competitorPulse ?? 50}/100 this period, so a move that only matches rivals buys you nothing.`;
    }
    case "product":
      return `Key risk: users sit at ${s.users.toFixed(0)} and engagement at ${s.engagement.toFixed(0)}; the next ask upward needs evidence, not affection.`;
    case "people":
      return `Key risk: morale is ${s.morale.toFixed(0)}, trust ${s.trust.toFixed(0)} and you hold ${s.politicalCapital} political capital, so pick the one fight worth spending it on.`;
  }
}

export function advise(advisorId: AdvisorId, ctx: AdviceContext): AdvisorAnswer {
  const def = ADVISORS.find((a) => a.id === advisorId);
  if (!def) throw new Error(`unknown advisor ${advisorId}`);
  const { scenario: sc, turn, state } = ctx;
  const period = sc.macro.find((m) => m.turn === turn)?.period ?? `T${turn}`;
  const options = sc.moves
    .filter((m) => isMoveAvailable(m, turn))
    .map((m) => ({ m, hits: pillarHits(m, def.pillars), affordable: canAfford(m, state) }))
    .sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.hits.length - a.hits.length || Number(a.m.hindsight) - Number(b.m.hindsight) || b.m.baseOdds - a.m.baseOdds);
  const best = options.find((o) => o.hits.length > 0) ?? options[0];
  const sentences: string[] = [];
  const conceptIds: string[] = [];
  if (best) {
    const cid = best.hits[0] ?? best.m.conceptIds[0];
    conceptIds.push(cid);
    const concept = getConcept(cid);
    sentences.push(`My recommendation: ${best.m.title} (${best.m.id})${best.affordable ? "" : ", once you can fund it"}.`);
    if (concept) sentences.push(`${concept.ruleOfThumb} (${cid})`);
  } else {
    const anchor = sc.mode === "corporate_gm" ? "a501-08-eva-residual-income" : "e557-13-runway-bridge";
    conceptIds.push(anchor);
    sentences.push(`My recommendation: no move is open in ${period}, so hold your resources and protect the cushion (${anchor}).`);
  }
  sentences.push(riskSentence(def, ctx));
  const selected = sc.moves.filter((m) => ctx.selectedMoveIds.includes(m.id));
  const hind = selected.find((m) => m.hindsight);
  const radical = selected.find((m) => m.riskTier === "radical");
  if (hind) {
    sentences.push(`Push back on ${hind.id}: name a signal available in ${period} that supports it, or it costs you odds and decision-quality credit.`);
  } else if (radical) {
    sentences.push(`${radical.id} is a radical bet: expect skepticism up front, so size it so a miss does not end the run.`);
  } else if (def.id === "cfo" || def.id === "people") {
    const m = meterOf(sc, state);
    const thr = sc.killMeter.threshold;
    sentences.push(m < thr + 10 ? `Your kill meter is ${m.toFixed(0)} against a review line of ${thr}; lead your next update with the miss and the plan (m510-01-executive-communication-bottom-line-up-front).` : `Your kill meter is ${m.toFixed(0)}, above the review line of ${thr}; spend that cushion on evidence, not comfort.`);
    if (sentences[sentences.length - 1].includes("m510-01")) conceptIds.push("m510-01-executive-communication-bottom-line-up-front");
  }
  if (sentences.length < 3) {
    sentences.push("Set your own kill switch before leadership sets one for you (mk554-03-experiment-design-evidence-ladder).");
    conceptIds.push("mk554-03-experiment-design-evidence-ladder");
  }
  return {
    advisorId: def.id, advisorName: def.name, turn, period, seal: `No Look-Ahead — ${period} Knowledge Only`,
    sentences: sentences.slice(0, 5), conceptIds: [...new Set(conceptIds)], recommendedMoveId: best?.m.id ?? null,
  };
}
