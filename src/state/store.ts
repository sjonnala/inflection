// Headless game store: a plain external store (subscribe / getState / actions) with no React, DOM or CSS.
// Every screen reads from it through useGameStore; any UI (or a test) can drive it directly.
import { getEntry, getScenario } from "../data/registry";
import type { Archetype, Checkpoint, Difficulty, LessonCard, Policy, Scenario, TurnRecord } from "../domain/types";
import { DIFFICULTY_BONUS } from "../domain/types";
import { advise, MAX_CONSULTS_PER_TURN, type AdvisorAnswer, type AdvisorId } from "../engine/advisors";
import { backtest, DEFAULT_SEED, type BacktestResult } from "../engine/backtest";
import { exportDrills, type DrillFile } from "../engine/drillExport";
import { REFERENCE_POLICIES } from "../engine/policies";
import { buildPostMortem, type PostMortem } from "../engine/postMortem";
import { mulberry32, type Rng } from "../engine/prng";
import { canAfford, isMoveAvailable, Run } from "../engine/run";
import type { TornadoResult } from "../engine/tornado";
import { emptySave, loadSave, writeSave, type KeyValueStore, type RunSummary, type SaveData } from "./persistence";
import { runTornado } from "./tornadoClient";

export type Screen = "lobby" | "war" | "lab" | "review";
export type TrackFilter = "all" | Archetype;
export const MAX_MOVES_PER_TURN = 3;

export interface GameState {
  screen: Screen;
  track: TrackFilter;
  scenarioId: string | null;
  checkpointId: string;
  difficulty: Difficulty;
  seed: number;
  /** Bumped on every change so snapshots of the mutable Run re-render. */
  version: number;
  run: Run | null;
  policy: Policy;
  selected: string[];
  tokens: Record<string, number>;
  drawerOpen: boolean;
  consults: AdvisorAnswer[];
  lastTurn: TurnRecord | null;
  postMortem: PostMortem | null;
  pitchUsed: boolean;
  lab: { result: BacktestResult | null; tornado: TornadoResult | null; tornadoBusy: boolean; policyName: string };
  save: SaveData;
  notice: string | null;
}

export interface GameStore {
  getState(): GameState;
  subscribe(listener: () => void): () => void;
  actions: GameActions;
}

export interface GameActions {
  setTrack(t: TrackFilter): void;
  openScenario(id: string): void;
  setDifficulty(d: Difficulty): void;
  setCheckpoint(id: string): void;
  setSeed(seed: number): void;
  startRun(): void;
  toggleMove(id: string): void;
  setTokens(eventId: string, n: number): void;
  openDrawer(): void;
  closeDrawer(): void;
  consult(advisorId: AdvisorId): AdvisorAnswer | null;
  resolveTurn(): TurnRecord | null;
  dismissResolution(): void;
  openLab(policyName?: string): void;
  runBacktest(): BacktestResult | null;
  requestTornado(): Promise<TornadoResult | null>;
  openReview(): void;
  rewind(checkpointId: string): void;
  exportDrills(): DrillFile | null;
  goLobby(): void;
}

function initialState(save: SaveData): GameState {
  return {
    screen: "lobby", track: "all", scenarioId: null, checkpointId: "C1", difficulty: "standard", seed: DEFAULT_SEED,
    version: 0, run: null, policy: {}, selected: [], tokens: {}, drawerOpen: false, consults: [], lastTurn: null,
    postMortem: null, pitchUsed: false,
    lab: { result: null, tornado: null, tornadoBusy: false, policyName: "your plan" }, save, notice: null,
  };
}

export function createGameStore(storage?: KeyValueStore): GameStore {
  let state = initialState(storage ? loadSave(storage) : loadSave());
  let rng: Rng = mulberry32(state.seed);
  const listeners = new Set<() => void>();

  const set = (patch: Partial<GameState>): void => {
    state = { ...state, ...patch, version: state.version + 1 };
    for (const l of listeners) l();
  };
  const persist = (save: SaveData): void => (storage ? writeSave(save, storage) : writeSave(save));

  const scenario = (): Scenario | null => (state.scenarioId ? getScenario(state.scenarioId) : null);
  const checkpoint = (sc: Scenario): Checkpoint => sc.checkpoints.find((c) => c.id === state.checkpointId) ?? sc.checkpoints[0];

  const finishRun = (run: Run, sc: Scenario): void => {
    const pm = buildPostMortem({
      scenario: sc, checkpoint: run.checkpoint, status: run.status, turns: run.turns, policy: state.policy,
      difficultyBonus: run.difficultyBonus, seed: state.seed,
    });
    const known = new Set(state.save.lessons.map((l) => l.id));
    const lessons: LessonCard[] = [...state.save.lessons, ...pm.lessons.filter((l) => !known.has(l.id))];
    const summary: RunSummary = {
      id: `${sc.id}-${Date.now().toString(36)}`, scenarioId: sc.id, checkpointId: run.checkpoint.id, difficulty: state.difficulty,
      status: run.status, finalMeter: run.meter(), outcome: pm.scores.outcome, decisionQuality: pm.scores.decisionQuality,
      at: new Date().toISOString(),
    };
    const save: SaveData = { ...state.save, lessons, runs: [summary, ...state.save.runs].slice(0, 50) };
    persist(save);
    set({ postMortem: pm, save });
  };

  const actions: GameActions = {
    setTrack: (track) => set({ track }),
    openScenario(id) {
      const entry = getEntry(id);
      if (!entry.meta.playable || !entry.scenario) {
        set({ notice: `${entry.meta.name} is not playable yet.` });
        return;
      }
      set({ scenarioId: id, checkpointId: entry.scenario.checkpoints[0].id, notice: null });
      actions.startRun();
    },
    setDifficulty: (difficulty) => set({ difficulty }),
    setCheckpoint(id) {
      const sc = scenario();
      if (!sc || !sc.checkpoints.some((c) => c.id === id)) return;
      set({ checkpointId: id });
    },
    setSeed(seed) {
      const s = Math.max(1, Math.floor(Math.abs(seed))) >>> 0;
      set({ seed: s, lab: { ...state.lab, result: null, tornado: null } });
    },
    startRun() {
      const sc = scenario();
      if (!sc) return;
      rng = mulberry32(state.seed);
      const run = new Run(sc, checkpoint(sc), undefined, DIFFICULTY_BONUS[state.difficulty]);
      set({
        screen: "war", run, policy: {}, selected: [], tokens: {}, consults: [], drawerOpen: false, lastTurn: null,
        postMortem: null, pitchUsed: false, lab: { result: null, tornado: null, tornadoBusy: false, policyName: "your plan" },
      });
    },
    toggleMove(id) {
      const run = state.run;
      if (!run || run.finished) return;
      if (state.selected.includes(id)) {
        set({ selected: state.selected.filter((m) => m !== id) });
        return;
      }
      const mv = run.scenario.moves.find((m) => m.id === id);
      if (!mv || !isMoveAvailable(mv, run.nextTurn) || !canAfford(mv, run.state)) return;
      if (state.selected.length >= MAX_MOVES_PER_TURN) {
        set({ notice: "Three moves per turn. Drop one to add another." });
        return;
      }
      set({ selected: [...state.selected, id], notice: null });
    },
    setTokens(eventId, n) {
      const run = state.run;
      if (!run) return;
      const others = Object.entries(state.tokens).reduce((a, [k, v]) => (k === eventId ? a : a + v), 0);
      const cap = Math.max(0, run.state.politicalCapital - others);
      set({ tokens: { ...state.tokens, [eventId]: Math.max(0, Math.min(cap, Math.floor(n))) } });
    },
    openDrawer: () => set({ drawerOpen: true }),
    closeDrawer: () => set({ drawerOpen: false }),
    consult(advisorId) {
      const run = state.run;
      if (!run || run.finished) return null;
      if (state.consults.length >= MAX_CONSULTS_PER_TURN) {
        set({ notice: "Two consults per turn." });
        return null;
      }
      if (state.consults.some((c) => c.advisorId === advisorId)) return null;
      const ans = advise(advisorId, { scenario: run.scenario, turn: run.nextTurn, state: run.state, selectedMoveIds: state.selected });
      set({ consults: [...state.consults, ans] });
      return ans;
    },
    resolveTurn() {
      const run = state.run;
      if (!run || run.finished) return null;
      const turn = run.nextTurn;
      const plan = { moves: [...state.selected], tokensAgainst: { ...state.tokens } };
      const policy: Policy = { ...state.policy, [turn]: plan };
      const rec = run.step(turn, policy, rng) ?? null;
      set({ policy, selected: [], tokens: {}, consults: [], drawerOpen: false, lastTurn: rec, pitchUsed: state.pitchUsed || rec?.review !== undefined });
      if (run.finished) finishRun(run, run.scenario);
      return rec;
    },
    dismissResolution() {
      const run = state.run;
      set({ lastTurn: null, screen: run && run.finished ? "review" : state.screen });
    },
    openLab(policyName) {
      const sc = scenario();
      if (!sc) return;
      set({ screen: "lab", lab: { ...state.lab, policyName: policyName ?? state.lab.policyName, result: null, tornado: null } });
    },
    runBacktest() {
      const sc = scenario();
      if (!sc) return null;
      const policy = labPolicy(sc.id, state.lab.policyName, state.policy);
      const result = backtest(sc, state.checkpointId, policy, undefined, state.seed, DIFFICULTY_BONUS[state.difficulty]);
      set({ lab: { ...state.lab, result } });
      return result;
    },
    async requestTornado() {
      const sc = scenario();
      if (!sc || state.lab.tornadoBusy) return null;
      set({ lab: { ...state.lab, tornadoBusy: true } });
      const policy = labPolicy(sc.id, state.lab.policyName, state.policy);
      const res = await runTornado({ scenario: sc, checkpointId: state.checkpointId, policy, seed: state.seed, difficultyBonus: DIFFICULTY_BONUS[state.difficulty] });
      set({ lab: { ...state.lab, tornado: res, tornadoBusy: false } });
      return res;
    },
    openReview: () => set({ screen: "review" }),
    rewind(checkpointId) {
      // Rewind keeps Lesson Cards (they live in the save, not the run).
      const sc = scenario();
      if (!sc || !sc.checkpoints.some((c) => c.id === checkpointId)) return;
      state = { ...state, checkpointId };
      actions.startRun();
    },
    exportDrills() {
      const sc = scenario();
      if (!sc || !state.scenarioId) return null;
      const name = getEntry(state.scenarioId).meta.name;
      const cards = state.postMortem?.lessons ?? state.save.lessons.filter((l) => l.scenarioId === sc.id);
      if (cards.length === 0) return null;
      const start = (state.save.drillCounters[sc.id] ?? 0) + 1;
      const file = exportDrills(sc, name, cards, state.difficulty, start);
      const save: SaveData = { ...state.save, drillCounters: { ...state.save.drillCounters, [sc.id]: start - 1 + file.drillCount } };
      persist(save);
      set({ save });
      return file;
    },
    goLobby: () => set({ screen: "lobby", drawerOpen: false, lastTurn: null, notice: null }),
  };

  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    actions,
  };
}

/** Lab policies: the player's plan so far, or a Director-approved reference plan. */
export function labPolicy(scenarioId: string, name: string, playerPolicy: Policy): Policy {
  if (name === "your plan") return playerPolicy;
  return REFERENCE_POLICIES[scenarioId]?.[name] ?? playerPolicy;
}

export const resetSaveForTests = emptySave;
