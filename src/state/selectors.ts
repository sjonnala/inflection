// Pure selectors over GameState + reference data. No React.
import { SCENARIO_REGISTRY, type RegistryEntry } from "../data/registry";
import type { MoveNarrative, TurnNarrative } from "../domain/narrative";
import { getConcept } from "../domain/kb";
import { COIN_FLIP_BRIER, FORECAST_PRESETS, summarize, type BiasLabel, type ForecastEntry } from "../domain/calibration";
import { ARCHETYPE_LABEL, MODE_LABEL, type Difficulty, type EventCard, type MacroPeriod, type MoveDef, type Resolution, type Scenario } from "../domain/types";
import { AVATAR_CATALOG, getAvatar, getRole, profileComplete, ROLE_CATALOG, SIMULATION_MODE_LABEL, STAT_KEYS, STAT_LABEL, STAT_MAX, type AvatarDef, type RoleDef, type StatKey } from "../domain/character";
import { modifiersActive, roleMoveBreakdown, rolePitchBreakdown, type RoleContext } from "../engine/characterModifiers";
import { perkMoveBreakdown, perkPitchBreakdown } from "../engine/perkModifiers";
import { REFERENCE_POLICIES } from "../engine/policies";
import { mulberry32 } from "../engine/prng";
import { canAfford, isMoveAvailable, meterOf, moveTarget, Run, runwayTurns } from "../engine/run";
import { narrativeOf } from "./blindNarrative";
import { activeSlot } from "./persistence";
import type { GameState, TrackFilter } from "./store";

export const TRACKS: readonly { id: TrackFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "graveyard_reversal", label: "Turnaround Cases" },
  { id: "contrarian_gauntlet", label: "Contrarian Gauntlets" },
];

/** Lower-case, dash-folded text so "2011-2014" finds "2011–2014" and case never matters. */
function fold(s: string): string {
  return s.toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").trim();
}

/** Everything a Lobby search can hit for one case: name, years, era, format, lesson, track, mode and lesson concept. */
export function searchText(e: RegistryEntry): string {
  const m = e.meta;
  const concept = m.lessonConceptId ? getConcept(m.lessonConceptId) : undefined;
  return fold([m.name, m.years, m.era, m.format, m.lesson, ARCHETYPE_LABEL[m.archetype], MODE_LABEL[m.mode], m.lessonConceptId ?? "", concept?.title ?? ""].join(" "));
}

/** Every whitespace-separated term of the query must appear somewhere in the case's search text. */
export function matchesSearch(e: RegistryEntry, query: string): boolean {
  const terms = fold(query).split(" ").filter((x) => x.length > 0);
  if (terms.length === 0) return true;
  const hay = searchText(e);
  return terms.every((t) => hay.includes(t));
}

export function lobbyEntries(track: TrackFilter, query = ""): RegistryEntry[] {
  return SCENARIO_REGISTRY.filter((e) => (track === "all" || e.meta.archetype === track) && matchesSearch(e, query));
}

/** Case counts per track pill (the whole archive, independent of the search box). */
export function trackCounts(): Record<TrackFilter, number> {
  const counts: Record<TrackFilter, number> = { all: 0, graveyard_reversal: 0, contrarian_gauntlet: 0 };
  for (const e of SCENARIO_REGISTRY) {
    counts.all += 1;
    counts[e.meta.archetype] += 1;
  }
  return counts;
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
  /** Runway in turns, already formatted to one decimal (QA fix 1), or null for corporate_gm. */
  runway: string | null;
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
    runway: formatTurns(runwayTurns(sc, run.state)), turn: Math.min(run.nextTurn, sc.turns), turns: sc.turns,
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

// ---------- Formatting (QA fix 1): every telemetry number is rounded once, here, never in a view. ----------
export function formatTurns(v: number | null): string | null {
  return v === null || !Number.isFinite(v) ? null : v.toFixed(1);
}
export function formatMoney(m: number): string {
  return `$${Math.round(m).toLocaleString("en-US")}M`;
}
export function formatPct(v: number, digits = 1): string {
  return `${v.toFixed(digits)}%`;
}
export function formatSigned(v: number, digits = 0): string {
  const r = Number(v.toFixed(digits));
  return `${r > 0 ? "+" : ""}${r.toFixed(digits)}`;
}

// ---------- Narrative tape (QA fix 3) ----------
export interface WorldTape {
  turn: number;
  period: string;
  narrative: TurnNarrative | null;
  locked: EventCard[];
  weakSignalsEmphasis: "highlight" | "subtle";
}

export function weakSignalEmphasis(d: Difficulty): "highlight" | "subtle" {
  return d === "tutorial" ? "highlight" : "subtle";
}

export function worldTape(s: GameState): WorldTape | null {
  const run = s.run;
  if (!run || !s.scenarioId) return null;
  const turn = Math.min(run.nextTurn, run.scenario.turns);
  const narrative = narrativeOf(s)?.turns.find((t) => t.turn === turn) ?? null;
  return {
    turn,
    period: run.scenario.macro.find((m) => m.turn === turn)?.period ?? `T${turn}`,
    narrative,
    locked: run.scenario.events.filter((e) => e.turn === turn && e.tier === "locked"),
    weakSignalsEmphasis: weakSignalEmphasis(s.difficulty),
  };
}

/** Label for the resolve button: an empty opening hand advances to the next named window instead of looking broken. */
export function advanceLabel(s: GameState): string {
  const run = s.run;
  if (!run || !s.scenarioId) return "Resolve Turn (d100)";
  if (hand(s).length > 0 || run.nextTurn >= run.scenario.turns) return "Resolve Turn (d100)";
  const next = run.nextTurn + 1;
  const title = narrativeOf(s)?.turns.find((t) => t.turn === next)?.title;
  return `Advance to T${next}${title ? ` · ${title}` : ""}`;
}

// ---------- Transparent counterfactuals (QA fix 4) ----------
export interface OddsBand {
  base: number;
  difficulty: number;
  hindsight: number;
  macro: number;
  /** GS-701 role modifier (0 in Pure Benchmark Mode or with no role) and its reason. */
  role: number;
  roleReason: string;
  /** GS-702 perk modifier (0 in Pure Benchmark Mode or with no matching perk) and its reason. */
  perk: number;
  perkReason: string;
  target: number;
}

export function oddsBand(move: MoveDef, macro: MacroPeriod, difficultyBonus: number, role: RoleContext | null = null): OddsBand {
  const r = roleMoveBreakdown(role, move);
  const k = perkMoveBreakdown(role, move);
  return {
    base: move.baseOdds,
    difficulty: difficultyBonus,
    hindsight: move.hindsight ? -15 : 0,
    macro: Math.round((macro.marketIndex - 50) / 10),
    role: r.value,
    roleReason: r.reason,
    perk: k.value,
    perkReason: k.reason,
    target: moveTarget(move, macro, difficultyBonus, r.value + k.value),
  };
}

export interface ResolvedMoveView {
  resolution: Resolution;
  move: MoveDef | null;
  band: OddsBand | null;
  notes: MoveNarrative | null;
  deltas: { key: string; value: number }[];
}

export function resolvedMoves(s: GameState): ResolvedMoveView[] {
  const run = s.run;
  const rec = s.lastTurn;
  if (!run || !rec || !s.scenarioId) return [];
  const notes = narrativeOf(s)?.moves ?? {};
  const macro = run.scenario.macro.find((m) => m.turn === rec.turn);
  return rec.resolutions.map((r) => {
    const move = run.scenario.moves.find((m) => m.id === r.moveId) ?? null;
    return {
      resolution: r,
      move,
      band: move && macro ? oddsBand(move, macro, run.difficultyBonus, run.role) : null,
      notes: notes[r.moveId] ?? null,
      deltas: Object.entries(r.deltas).map(([key, value]) => ({ key, value: value ?? 0 })).filter((d) => d.value !== 0),
    };
  });
}

// ---------- Backtest Lab labels (QA fix 5) ----------
const POLICY_LABELS: Record<string, string> = {
  "your plan": "Your plan",
  historical: "Real history",
  sourcedStrategy: "Sourced strategy",
  timid: "Timid defense",
  reckless: "Reckless burn",
  doNothing: "Do nothing",
};
export function policyLabel(name: string): string {
  return POLICY_LABELS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}

// ---------- Playbook ----------
export function activeRunInProgress(s: GameState): boolean {
  return s.run !== null && !s.run.finished;
}

// ---------- Calibration (GS-601): every calibration number is formatted here, never in a view. ----------
export function formatBrier(v: number): string {
  return v.toFixed(3);
}

export interface ForecastPromptView {
  /** Shown only before the first turn of an unfinished run resolves. */
  visible: boolean;
  status: GameState["forecast"]["status"];
  pct: number | null;
  presets: readonly number[];
}

export function forecastPrompt(s: GameState): ForecastPromptView {
  const run = s.run;
  return {
    visible: !!run && !run.finished && run.turns.length === 0,
    status: s.forecast.status,
    pct: s.forecast.pct,
    presets: FORECAST_PRESETS,
  };
}

export interface ScorecardView {
  forecast: string;
  engine: string;
  outcome: "Survived" | "Killed";
  brier: string;
  brierVsEngine: string;
  coinFlip: string;
  accuracy: number;
  bias: BiasLabel;
  /** Signed gap between forecast and the engine, in percentage points, e.g. "+12.3 pts". */
  gap: string;
}

export function scorecardOf(e: ForecastEntry): ScorecardView {
  const sum = summarize([e]);
  if (!sum) throw new Error("a single forecast always summarizes");
  return {
    forecast: formatPct(e.predictedSurvivalPct, 0),
    engine: formatPct(e.actualSurvivalRatePct),
    outcome: e.survivedBinary === 1 ? "Survived" : "Killed",
    brier: formatBrier(sum.brierBinary),
    brierVsEngine: formatBrier(sum.brierExpected),
    coinFlip: formatBrier(COIN_FLIP_BRIER),
    accuracy: sum.calibrationScore,
    bias: sum.bias,
    gap: `${formatSigned(e.predictedSurvivalPct - e.actualSurvivalRatePct, 1)} pts`,
  };
}

/** Scorecard for the run that just finished, or null when the player skipped the forecast. */
export function calibrationScorecard(s: GameState): ScorecardView | null {
  return s.forecastEntry ? scorecardOf(s.forecastEntry) : null;
}

export interface TrackRecordView {
  count: number;
  survived: number;
  avgBrier: string;
  accuracy: number;
  bias: BiasLabel;
}

/** Lobby strip: cumulative forecasts, average Brier score and bias tendency, or null before the first forecast. */
export function trackRecord(s: GameState): TrackRecordView | null {
  const sum = summarize(activeSlot(s.save).calibrationHistory);
  if (!sum) return null;
  return { count: sum.count, survived: sum.survived, avgBrier: formatBrier(sum.brierBinary), accuracy: sum.calibrationScore, bias: sum.bias };
}

// ---------- GS-701 executive profile ----------

export interface StatBar {
  key: StatKey;
  label: string;
  value: number;
  /** 0-100 fill for the bar. */
  pct: number;
}

export function statBars(role: RoleDef): StatBar[] {
  return STAT_KEYS.map((key) => ({ key, label: STAT_LABEL[key], value: role.stats[key], pct: Math.round((role.stats[key] / STAT_MAX) * 100) }));
}

export interface ProfileView {
  displayName: string;
  avatar: AvatarDef | null;
  role: RoleDef | null;
  modeLabel: string;
  /** True when role modifiers can move any number (RPG Mode with a role). */
  modifiersOn: boolean;
  complete: boolean;
  /** The running run started under a different role or mode than the profile now holds (applies from the next run). */
  pendingForNextRun: boolean;
}

export function profileView(s: GameState): ProfileView {
  const p = s.profile;
  const run = s.run;
  const perks = activeSlot(s.save).progression.activePerkIds;
  const runPerks = run?.role?.perkIds ?? [];
  const perksChanged = p.simulationMode === "rpg" && perks.join() !== [...runPerks].join();
  const pending = !!run && !run.finished && !!run.role && (run.role.roleId !== p.roleId || run.role.mode !== p.simulationMode || perksChanged);
  return {
    displayName: p.displayName,
    avatar: p.avatarId ? getAvatar(p.avatarId) : null,
    role: p.roleId ? getRole(p.roleId) : null,
    modeLabel: SIMULATION_MODE_LABEL[p.simulationMode],
    modifiersOn: modifiersActive({ roleId: p.roleId, mode: p.simulationMode }),
    complete: profileComplete(p),
    pendingForNextRun: pending,
  };
}

/** The Lobby's compact first-visit panel: shown until dismissed or until both an avatar and a role are picked. */
export function showOnboarding(s: GameState): boolean {
  return !s.save.onboardingDismissed && !profileComplete(s.profile);
}

export const AVATARS = AVATAR_CATALOG;
export const ROLES = ROLE_CATALOG;

/** Kill-review pitch modifier of the current run (Screen 4): role plus GS-702 perk, with both reasons. */
export function pitchModifier(s: GameState): { value: number; reason: string } {
  const r = rolePitchBreakdown(s.run?.role ?? null);
  const k = perkPitchBreakdown(s.run?.role ?? null);
  return { value: r.value + k.value, reason: [r.reason, k.reason].filter((x) => x !== "").join(" · ") };
}
