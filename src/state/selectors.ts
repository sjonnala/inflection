// Pure selectors over GameState + reference data. No React.
import { SCENARIO_REGISTRY, type RegistryEntry } from "../data/registry";
import { getConcept } from "../domain/kb";
import type { EventCard, MacroPeriod, MoveDef, Scenario } from "../domain/types";
import { REFERENCE_POLICIES } from "../engine/policies";
import { mulberry32 } from "../engine/prng";
import { canAfford, isMoveAvailable, meterOf, Run, runwayTurns } from "../engine/run";
import type { GameState, TrackFilter } from "./store";

export const TRACKS: readonly { id: TrackFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "graveyard_reversal", label: "Turnaround Cases" },
  { id: "contrarian_gauntlet", label: "Contrarian Gauntlets" },
];

export function lobbyEntries(track: TrackFilter): RegistryEntry[] {
  return SCENARIO_REGISTRY.filter((e) => track === "all" || e.meta.archetype === track);
}

export type MeterTone = "calm" | "watch" | "tense";
export function meterTone(meter: number, threshold: number): MeterTone {
  if (meter > 40 && meter >= threshold) return "calm";
  if (meter < 30 || meter < threshold) return "tense";
  return "watch";
}

export function currentMacro(s: GameState): MacroPeriod | null {
  const run = s.run;
  if (!run) return null;
  const t = Math.min(run.nextTurn, run.scenario.turns);
  return run.scenario.macro.find((m) => m.turn === t) ?? null;
}

export interface HandCard {
  move: MoveDef;
  available: boolean;
  affordable: boolean;
  selected: boolean;
  radical: boolean;
}

/** The 3-move hand: currently available moves, radical bets first, then by odds. */
export function hand(s: GameState): HandCard[] {
  const run = s.run;
  if (!run) return [];
  const turn = run.nextTurn;
  return run.scenario.moves
    .filter((m) => isMoveAvailable(m, turn))
    .map((m) => ({ move: m, available: true, affordable: canAfford(m, run.state), selected: s.selected.includes(m.id), radical: m.riskTier === "radical" }))
    .sort((a, b) => Number(b.radical) - Number(a.radical) || b.move.baseOdds - a.move.baseOdds);
}

export function pressures(s: GameState): EventCard[] {
  const run = s.run;
  if (!run) return [];
  return run.scenario.events.filter((e) => e.turn === run.nextTurn && e.tier === "influenceable");
}

export function tokensLeft(s: GameState): number {
  const run = s.run;
  if (!run) return 0;
  return run.state.politicalCapital - Object.values(s.tokens).reduce((a, b) => a + b, 0);
}

export interface Telemetry {
  meter: number;
  threshold: number;
  tone: MeterTone;
  label: string;
  runway: number | null;
  turn: number;
  turns: number;
  period: string;
}

export function telemetry(s: GameState): Telemetry | null {
  const run = s.run;
  if (!run) return null;
  const sc = run.scenario;
  const meter = Math.round(run.meter());
  return {
    meter, threshold: sc.killMeter.threshold, tone: meterTone(meter, sc.killMeter.threshold),
    label: sc.mode === "corporate_gm" ? "Sponsor support" : "Board confidence",
    runway: runwayTurns(sc, run.state), turn: Math.min(run.nextTurn, sc.turns), turns: sc.turns,
    period: currentMacro(s)?.period ?? "",
  };
}

const historyCache = new Map<string, number[]>();
/** Dashed "real history" line: the do-nothing reference plan from the checkpoint, fixed seed. */
export function realHistoryLine(sc: Scenario, checkpointId: string, seed: number): number[] {
  const key = `${sc.id}:${checkpointId}:${seed}`;
  const hit = historyCache.get(key);
  if (hit) return hit;
  const cp = sc.checkpoints.find((c) => c.id === checkpointId) ?? sc.checkpoints[0];
  const run = new Run(sc, cp);
  const pts = [meterOf(sc, cp.state)];
  run.play(REFERENCE_POLICIES[sc.id]?.historical ?? {}, mulberry32(seed));
  for (const t of run.turns) pts.push(t.meter);
  historyCache.set(key, pts);
  return pts;
}

export function liveLine(s: GameState): number[] {
  const run = s.run;
  if (!run) return [];
  return [meterOf(run.scenario, run.checkpoint.state), ...run.turns.map((t) => t.meter)];
}

export function conceptTitle(id: string): string {
  return getConcept(id)?.title ?? id;
}
