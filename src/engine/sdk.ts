// GS-704: the canonical headless SDK. createInflectionEngine() is the one entry point a non-React host (a CLI, a Node
// test, a future native shell or a model-driven tutor) needs: profile and slots, campaign, quests and the Codex, the run
// lifecycle, stakeholders and the Council, XP and mastery, the EventBus, the CommandLog and slot JSON. It wraps the real
// headless store, so every turn runs Run.step exactly as the War Room does and no engine state is faked.
// Zero React, DOM, CSS or window coupling (src/test/architecture.test.ts); storage is injected and defaults to memory.
// This is the one engine module that imports src/state: the SDK sits on top of the store, nothing below imports it.
import { SCENARIO_REGISTRY, type ScenarioMeta } from "../data/registry";
import {
  AVATAR_CATALOG, ROLE_CATALOG, type AvatarDef, type AvatarId, type PlayerProfile, type RoleDef, type RoleId, type SimulationMode,
} from "../domain/character";
import type { PerkId } from "../domain/progression";
import type { StakeholderStanding, TrustMap } from "../domain/stakeholders";
import type { Difficulty, TurnPlan, TurnRecord } from "../domain/types";
import { campaignJourney, campaignSnapshot, codexEntries, runQuestCards, type CampaignJourney, type CampaignSnapshot, type QuestCard } from "../state/campaignSelectors";
import type { KeyValueStore, SlotId } from "../state/persistence";
import { playTurn } from "../state/playDriver";
import { masteryView, perksView, rankView, slotsView, type PerksView, type RankView, type SlotView } from "../state/progressionSelectors";
import { createGameStore, type GameState, type GameStore } from "../state/store";
import type { BacktestResult } from "./backtest";
import { DEFAULT_CODEX_FILTER, filterCodex, type CodexEntry, type CodexFilter } from "./codex";
import { replayRunCommands, runFingerprint, type GameCommand } from "./commandLog";
import { askProvider, councilBrief, rulesAdvisorProvider, type AdvisorProvider, type CouncilBrief } from "./councilIntelligence";
import type { EventListener, GameEvent, GameEventType } from "./eventBus";
import type { PostMortem } from "./postMortem";
import { runStandings, trustTrack } from "./stakeholders";
import type { MasterySummary } from "../domain/mastery";

/** Injectable persistence: a synchronous key-value store such as localStorage, a file shim or a database row cache. */
export type StorageAdapter = KeyValueStore;

/** In-memory StorageAdapter (the SDK default). dump() returns a copy of what was written. */
export function createMemoryStorage(seed: Record<string, string> = {}): StorageAdapter & { dump(): Record<string, string> } {
  const data = new Map<string, string>(Object.entries(seed));
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    dump: () => Object.fromEntries(data),
  };
}

export interface InflectionEngineOptions {
  storage?: StorageAdapter;
  /** Council provider for askCouncilAsync; the deterministic rules provider by default. Output is always validated. */
  advisorProvider?: AdvisorProvider;
}

export interface StartRunOptions {
  scenarioId: string;
  /** Defaults to the scenario's first checkpoint. */
  checkpointId?: string;
  difficulty?: Difficulty;
  /** Run seed; the store default (20051007) when absent. */
  seed?: number;
}

/** A read-only view of the live run. */
export interface RunView {
  scenarioId: string;
  checkpointId: string;
  status: string;
  finished: boolean;
  nextTurn: number;
  meter: number;
  turns: readonly TurnRecord[];
  killPitchUsed: boolean;
  fingerprint: string;
}

export interface ProgressionView {
  rank: RankView;
  perks: PerksView;
  mastery: MasterySummary;
}

export interface ReplayCheck {
  fingerprint: string;
  liveFingerprint: string;
  matches: boolean;
}

export interface InflectionEngine {
  /** The wrapped headless store, for hosts that need a selector the SDK does not surface. */
  readonly store: GameStore;
  getState(): GameState;
  // Profile, Avatar, Role, simulation mode and the three save slots.
  getProfile(): PlayerProfile;
  listAvatars(): readonly AvatarDef[];
  listRoles(): readonly RoleDef[];
  selectAvatar(id: AvatarId): void;
  selectRole(id: RoleId | null): void;
  setDisplayName(name: string): void;
  setSimulationMode(mode: SimulationMode): void;
  listSlots(): SlotView[];
  switchSlot(id: SlotId): void;
  // Campaign Acts, Free Play, quests and the Framework Codex.
  listScenarios(): ScenarioMeta[];
  getCampaign(): CampaignSnapshot;
  getJourney(dev?: boolean): CampaignJourney;
  setFreePlay(on: boolean): void;
  getQuests(): QuestCard[];
  getCodex(filter?: Partial<CodexFilter>): CodexEntry[];
  reviewConcept(conceptId: string): void;
  // Run lifecycle.
  startRun(options: StartRunOptions): RunView | null;
  lockForecast(pct: number): void;
  skipForecast(): void;
  /** Plays one turn through the store (toggleMove, setTokens, resolveTurn); moves the engine refuses are refused. */
  commitTurn(plan?: TurnPlan): TurnRecord | null;
  rewindCheckpoint(checkpointId: string): RunView | null;
  /** Monte Carlo backtest of a reference policy by name, or of the player's own plan ("your plan"). */
  runBacktest(policyName?: string): BacktestResult | null;
  getRun(): RunView | null;
  getPostMortem(): PostMortem | null;
  // Stakeholders and the Council.
  getStakeholders(): StakeholderStanding[];
  getStakeholderHistory(): TrustMap[];
  askCouncil(selectedMoveIds?: readonly string[]): CouncilBrief | null;
  askCouncilAsync(selectedMoveIds?: readonly string[]): Promise<CouncilBrief | null>;
  // XP, ranks, perks and mastery.
  getProgression(): ProgressionView;
  togglePerk(id: PerkId): void;
  // Events, commands and portable JSON.
  subscribe(listener: EventListener, type?: GameEventType): () => void;
  getEvents(): readonly GameEvent[];
  getCommandLog(): GameCommand[];
  /** Replays the current run's command log (or the given one) through the real engine and compares fingerprints. */
  replayCommands(commands?: readonly GameCommand[]): ReplayCheck | null;
  exportSlotJson(): string;
  importSlotJson(jsonText: string): { ok: boolean; error: string | null };
}

export function createInflectionEngine(options: InflectionEngineOptions = {}): InflectionEngine {
  const store = createGameStore(options.storage ?? createMemoryStorage());
  const provider = options.advisorProvider ?? rulesAdvisorProvider;
  const { actions } = store;
  const s = (): GameState => store.getState();

  const runView = (): RunView | null => {
    const run = s().run;
    if (!run) return null;
    return {
      scenarioId: run.scenario.id, checkpointId: run.checkpoint.id, status: run.status, finished: run.finished, nextTurn: run.nextTurn,
      meter: run.meter(), turns: run.turns, killPitchUsed: run.killPitchUsed, fingerprint: runFingerprint(run),
    };
  };
  return {
    store,
    getState: s,
    getProfile: () => ({ ...s().profile }),
    listAvatars: () => AVATAR_CATALOG,
    listRoles: () => ROLE_CATALOG,
    selectAvatar: (id) => actions.selectAvatar(id),
    selectRole: (id) => actions.selectRole(id),
    setDisplayName: (name) => actions.setDisplayName(name),
    setSimulationMode: (mode) => actions.setSimulationMode(mode),
    listSlots: () => slotsView(s()),
    switchSlot: (id) => actions.switchSlot(id),

    listScenarios: () => SCENARIO_REGISTRY.filter((e) => e.meta.playable).map((e) => ({ ...e.meta })),
    getCampaign: () => campaignSnapshot(s()),
    getJourney: (dev = false) => campaignJourney(s(), dev),
    setFreePlay: (on) => actions.setFreePlay(on),
    getQuests: () => runQuestCards(s()),
    getCodex: (filter = {}) => filterCodex(codexEntries(s()), { ...DEFAULT_CODEX_FILTER, ...filter }),
    reviewConcept: (id) => actions.reviewConcept(id),

    startRun(o) {
      if (o.seed !== undefined) actions.setSeed(o.seed);
      const entry = SCENARIO_REGISTRY.find((e) => e.meta.id === o.scenarioId);
      const sc = entry?.scenario;
      if (!sc) return null;
      actions.quickStart(sc.id, o.checkpointId ?? sc.checkpoints[0].id, o.difficulty ?? "standard");
      return runView();
    },
    lockForecast: (pct) => actions.lockForecast(pct),
    skipForecast: () => actions.skipForecast(),
    commitTurn(plan) {
      const run = s().run;
      if (!run || run.finished) return null;
      const before = run.turns.length;
      playTurn(store, plan);
      return run.turns.length > before ? run.turns[run.turns.length - 1] : null;
    },
    rewindCheckpoint(id) {
      actions.rewind(id);
      return runView();
    },
    runBacktest(policyName) {
      if (!s().scenarioId) return null;
      if (policyName !== undefined) actions.openLab(policyName);
      return actions.runBacktest();
    },
    getRun: runView,
    getPostMortem: () => s().postMortem,

    getStakeholders() {
      const run = s().run;
      return run ? runStandings(run) : [];
    },
    getStakeholderHistory() {
      const run = s().run;
      return run ? trustTrack(run) : [];
    },
    askCouncil(selected) {
      const run = s().run;
      return run ? councilBrief(run, selected ?? s().selected) : null;
    },
    async askCouncilAsync(selected) {
      const run = s().run;
      return run ? askProvider(provider, run, selected ?? s().selected) : null;
    },

    getProgression: () => ({ rank: rankView(s()), perks: perksView(s()), mastery: masteryView(s()) }),
    togglePerk: (id) => actions.togglePerk(id),

    subscribe: (listener, type) => store.events.subscribe(listener, type),
    getEvents: () => store.events.getHistory(),
    getCommandLog: () => [...store.commands.getCommands()],
    replayCommands(commands) {
      const run = s().run;
      if (!run) return null;
      // The store's log opens with SELECT_PROFILE, SET_SIMULATION_MODE, SET_ACTIVE_PERKS (when any) and START_RUN, so the
      // replay rebuilds the run's own role context from the log alone.
      const replay = replayRunCommands(run.scenario, commands ?? store.commands.getCommands());
      const liveFingerprint = runFingerprint(run);
      return { fingerprint: replay.fingerprint, liveFingerprint, matches: replay.fingerprint === liveFingerprint };
    },
    exportSlotJson: () => actions.exportSlotJson(),
    importSlotJson: (text) => actions.importSlotJson(text),
  };
}
