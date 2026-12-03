// Headless play driver (GS-501): plays turns through the store's own actions (toggleMove, setTokens, resolveTurn), so
// every turn runs the real Run.step. Used by the ?dev=1 Jump Bar and by the playtest smoke bot; never fakes state.
import { getEntry, SCENARIO_REGISTRY } from "../data/registry";
import { summarize, type CalibrationSummary, type ForecastEntry } from "../domain/calibration";
import type { PlayerProfile, SimulationMode } from "../domain/character";
import type { Metrics, TurnPlan } from "../domain/types";
import type { RoleContext } from "../engine/characterModifiers";
import { CONCEPTS } from "../domain/kb";
import { summarizeMastery, type MasteryCounts } from "../domain/mastery";
import { rankForXp, type PerkId, type RankId } from "../domain/progression";
import { REFERENCE_POLICIES } from "../engine/policies";
import { campaignSnapshot, type CampaignSnapshot } from "./campaignSelectors";
import { stakeholderSnapshot, type StakeholderSnapshot } from "./intelligenceSelectors";
import { activeSlot, type SlotId } from "./persistence";
import type { ForecastState, GameState, GameStore, Screen } from "./store";

/** One turn through the store. Moves the engine would refuse are refused by toggleMove, exactly as for a player. */
export function playTurn(store: GameStore, plan: TurnPlan | undefined): void {
  const { actions } = store;
  for (const id of plan?.moves ?? []) actions.toggleMove(id);
  for (const [eventId, n] of Object.entries(plan?.tokensAgainst ?? {})) actions.setTokens(eventId, n);
  actions.resolveTurn();
  actions.dismissResolution();
}

/** The disciplined reference plan for a scenario: the sourced strategy every approved dossier ships. */
export function referencePolicyName(scenarioId: string): string {
  const sets = REFERENCE_POLICIES[scenarioId] ?? {};
  if (sets.sourcedStrategy) return "sourcedStrategy";
  return Object.keys(sets)[0] ?? "historical";
}

// ---------- ?dev=1 gate ----------

/** True only when the query string carries dev=1. Pure: the caller passes location.search. */
export function isDevMode(search: string): boolean {
  return new URLSearchParams(search).get("dev") === "1";
}

// ---------- Jump ----------

export type JumpTarget = "turn1" | "C1" | "C2" | "C3" | "C4" | "postmortem" | "lab";
export const JUMP_TARGETS: readonly { id: JumpTarget; label: string }[] = [
  { id: "turn1", label: "Turn 1" },
  { id: "C1", label: "Checkpoint C1" },
  { id: "C2", label: "Checkpoint C2" },
  { id: "C3", label: "Checkpoint C3" },
  { id: "C4", label: "Checkpoint C4" },
  { id: "postmortem", label: "Post-Mortem" },
  { id: "lab", label: "Backtest Lab" },
];

export interface JumpResult {
  scenarioId: string;
  target: JumpTarget;
  policyName: string;
  /** The turn the run is waiting on (or its last turn when finished). */
  turn: number;
  /** False when the run ended before the requested checkpoint; the state is still the genuine run. */
  reached: boolean;
  screen: Screen;
}

const MAX_TURNS = 64;

/**
 * Opens a scenario with a fresh run at its first checkpoint, at the store's current seed and difficulty, then steps
 * the reference plan through playTurn until the target turn (or the end of the run for Post-Mortem and Backtest Lab).
 */
export function devJump(store: GameStore, scenarioId: string, target: JumpTarget): JumpResult {
  const entry = getEntry(scenarioId);
  const sc = entry.scenario;
  if (!sc) throw new Error(`scenario ${scenarioId} is not playable`);
  const policyName = referencePolicyName(scenarioId);
  const policy = REFERENCE_POLICIES[scenarioId]?.[policyName] ?? {};
  const { actions } = store;
  // Dev jumps play the open case: the reference plan steps straight through, with no Recognition Gate or stance.
  actions.setBlindMode(false);
  actions.quickStart(scenarioId, sc.checkpoints[0].id, store.getState().difficulty);
  const toEnd = target === "postmortem" || target === "lab";
  const stopTurn = target === "turn1" ? sc.checkpoints[0].turn : toEnd ? Infinity : (sc.checkpoints.find((c) => c.id === target)?.turn ?? sc.checkpoints[0].turn);
  let guard = 0;
  for (;;) {
    const run = store.getState().run;
    if (!run || run.finished || run.nextTurn >= stopTurn || guard++ > MAX_TURNS) break;
    playTurn(store, policy[run.nextTurn]);
  }
  const run = store.getState().run;
  if (target === "lab") actions.openLab(policyName);
  const finished = run?.finished ?? false;
  const reached = toEnd ? finished : !!run && !finished && run.nextTurn === stopTurn;
  const turn = run ? (finished ? (run.turns[run.turns.length - 1]?.turn ?? run.nextTurn) : run.nextTurn) : 0;
  return { scenarioId, target, policyName, turn, reached, screen: store.getState().screen };
}

export const DEV_SCENARIOS: readonly { id: string; name: string }[] = SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => ({ id: e.meta.id, name: e.meta.name }));

// ---------- Bug snapshot ----------

export interface SnapshotEnv {
  appVersion: string;
  viewport: { width: number; height: number };
  url: string;
}

export interface BugSnapshot {
  appVersion: string;
  scenarioId: string | null;
  screen: Screen;
  turn: number | null;
  seed: number;
  difficulty: string;
  checkpointId: string;
  runStatus: string | null;
  meter: number | null;
  meters: Metrics | null;
  movesTaken: { turn: number; moves: string[] }[];
  killPitchUsed: boolean | null;
  /** GS-601: the current run's forecast, the last scored forecast and the saved track record. */
  calibration: CalibrationSnapshot;
  /** GS-701: executive profile, and totals from the event bus and the current run's command log. */
  profile: PlayerProfile;
  simulationMode: SimulationMode;
  runRole: RoleContext | null;
  eventCount: number;
  commandCount: number;
  /** GS-702: the active slot's progression. */
  progression: ProgressionSnapshot;
  /** GS-703: Lobby view, Free Play, Acts earned, paid quests and the current run's quests. */
  campaign: CampaignSnapshot;
  /** GS-704: the run's four stakeholder trust scores and stances (null with no run). */
  stakeholders: StakeholderSnapshot | null;
  viewport: { width: number; height: number };
  url: string;
}

export interface CalibrationSnapshot {
  forecast: ForecastState;
  lastEntry: ForecastEntry | null;
  history: CalibrationSummary | null;
}

export interface ProgressionSnapshot {
  activeSlotId: SlotId;
  totalXp: number;
  rankId: RankId;
  activePerkIds: PerkId[];
  masteryCounts: MasteryCounts;
}

export function progressionSnapshot(state: GameState): ProgressionSnapshot {
  const slot = activeSlot(state.save);
  const { pct: _pct, ...masteryCounts } = summarizeMastery(slot.conceptMastery, CONCEPTS).overall;
  return {
    activeSlotId: state.save.activeSlotId, totalXp: slot.progression.totalXp, rankId: rankForXp(slot.progression.totalXp).rankId,
    activePerkIds: [...slot.progression.activePerkIds], masteryCounts,
  };
}

export function calibrationSnapshot(state: GameState): CalibrationSnapshot {
  return { forecast: { ...state.forecast }, lastEntry: state.forecastEntry, history: summarize(activeSlot(state.save).calibrationHistory) };
}

/** Structured diagnostic payload for a bug report. Pure: the view supplies the version, viewport and URL. */
export function bugSnapshot(state: GameState, env: SnapshotEnv): BugSnapshot {
  const run = state.run;
  return {
    appVersion: env.appVersion,
    scenarioId: state.scenarioId,
    screen: state.screen,
    turn: run ? run.nextTurn : null,
    seed: state.seed,
    difficulty: state.difficulty,
    checkpointId: state.checkpointId,
    runStatus: run ? run.status : null,
    meter: run ? run.meter() : null,
    meters: run ? { ...run.state } : null,
    movesTaken: run ? run.turns.map((t) => ({ turn: t.turn, moves: [...t.declared] })) : [],
    killPitchUsed: run ? run.killPitchUsed : null,
    calibration: calibrationSnapshot(state),
    profile: { ...state.profile },
    simulationMode: state.profile.simulationMode,
    runRole: run ? run.role : null,
    eventCount: state.telemetry.eventCount,
    commandCount: state.telemetry.commandCount,
    progression: progressionSnapshot(state),
    campaign: campaignSnapshot(state),
    stakeholders: stakeholderSnapshot(state),
    viewport: env.viewport,
    url: env.url,
  };
}
