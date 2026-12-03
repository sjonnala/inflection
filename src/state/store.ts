// Headless game store: a plain external store (subscribe / getState / actions) with no React, DOM or CSS.
// Every screen reads from it through useGameStore; any UI (or a test) can drive it directly.
import { getEntry, getScenario } from "../data/registry";
import { clampPct, makeForecastEntry, MAX_FORECASTS, type ForecastEntry } from "../domain/calibration";
import { sanitizeDisplayName, type AvatarId, type PlayerProfile, type RoleId, type SimulationMode } from "../domain/character";
import type { PerkId } from "../domain/progression";
import type { QuestId, QuestResult } from "../domain/quests";
import type { Archetype, Checkpoint, Difficulty, LessonCard, Policy, Scenario, TurnRecord } from "../domain/types";
import { DIFFICULTY_BONUS } from "../domain/types";
import { advise, MAX_CONSULTS_PER_TURN, type AdvisorAnswer, type AdvisorId } from "../engine/advisors";
import { backtest, DEFAULT_SEED, type BacktestResult } from "../engine/backtest";
import type { RoleContext } from "../engine/characterModifiers";
import { createCommandLog, roleContextOf, type CommandLog, type GameCommand } from "../engine/commandLog";
import { exportDrills, type DrillFile } from "../engine/drillExport";
import { createEventBus, type EventBus, type GameEventPayloads, type GameEventType } from "../engine/eventBus";
import { REFERENCE_POLICIES } from "../engine/policies";
import { buildPostMortem, type PostMortem } from "../engine/postMortem";
import { mulberry32, type Rng } from "../engine/prng";
import { emitAward, togglePerk } from "../engine/progressionEngine";
import { assignQuests } from "../engine/questEngine";
import { lastTurnShifts } from "../engine/stakeholders";
import { canAfford, isMoveAvailable, Run } from "../engine/run";
import type { TornadoResult } from "../engine/tornado";
import {
  activeSlot, emptySave, exportActiveSlotJson, importSlotJson, loadSave, MAX_RUNS, updateActiveSlot, writeSave, type KeyValueStore, type RunSummary,
  type SaveData, type SlotData, type SlotId,
} from "./persistence";
import { achievementTitle, combineAwards, settleAchievements, settleRunQuests, slotCampaign, withFreePlay, withQuestXp } from "./campaignSlice";
import { settleReview, settleRun, settleTurnMastery, type RunXpSummary } from "./progressionSlice";
import { runTornado } from "./tornadoClient";
import { blindGate, createBlindActions, playScenarioFor, sessionFor, settleBlindRun, type BlindActions, type BlindContext } from "./blindChairSlice";
import type { BlindSession } from "../domain/blindSession";
import type { ColumnId, IndustryId } from "../domain/industryLineup";
import type { BlindReport } from "../engine/blindScoring";
import { REVEAL_STEPS } from "../domain/blindSession";
import { resolveBlindLink, type BlindLinkTarget } from "../domain/blindLink";
import { blindDossiers } from "./blindSelectors";
import { emptyPanelState, type PanelState } from "../domain/panel";
import type { AccrualEntry } from "../engine/accrualLedger";
import { localDate } from "../engine/dailyTape";
import { createBoardroomActions, type BoardroomActions } from "./boardroomSlice";
import { createDailyTapeActions, type DailyTapeActions } from "./dailyTapeSlice";

export type Screen = "lobby" | "war" | "lab" | "review" | "playbook" | "drill" | "tape";
/** Screens the Playbook, the Forensic Drill and the Daily Tape can return to. */
export type BaseScreen = Exclude<Screen, "playbook" | "drill" | "tape">;
export type TrackFilter = "all" | Archetype;
/** GS-703 Lobby view: the guided Campaign Journey (Acts I-III) or the open Archive / Free Play list (the default). */
export type LobbyView = "campaign" | "archive";
export const MAX_MOVES_PER_TURN = 3;

/**
 * GS-601 survival forecast for the current run. "open" shows the optional prompt; it can be locked or skipped any
 * time before the first turn resolves, and resolving a turn with it still open counts as a skip. Never blocks play.
 */
export interface ForecastState {
  status: "open" | "locked" | "skipped";
  /** Forecast in percent (0-100) once locked; a reopened forecast keeps its last value as the starting point. */
  pct: number | null;
}

export interface GameState {
  screen: Screen;
  track: TrackFilter;
  /** Lobby search text (GS-404); filters the case archive by name, years, era, lesson and concept. */
  search: string;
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
  /** Where "Return" leaves the Playbook; the run itself is never touched while the Playbook is open. */
  playbookReturn: BaseScreen;
  lab: { result: BacktestResult | null; tornado: TornadoResult | null; tornadoBusy: boolean; policyName: string };
  forecast: ForecastState;
  /** The scored forecast of the run that just finished (also prepended to the active slot's calibrationHistory). */
  forecastEntry: ForecastEntry | null;
  save: SaveData;
  notice: string | null;
  /** GS-701: the executive profile; role changes apply from the next run (a running Run keeps the role it started with). */
  profile: PlayerProfile;
  /** GS-701: the profile editor opened from the top-nav pill. */
  profileOpen: boolean;
  /** GS-702: the XP the run that just finished earned (null until a run finishes; reset by every new run). */
  runXp: RunXpSummary | null;
  /** GS-703: which Lobby view is showing (session only; the Archive stays the default landing). */
  lobbyView: LobbyView;
  /** GS-703: the Framework Codex drawer opened from the top nav. */
  codexOpen: boolean;
  /** GS-703: the current run's 1 Primary + 2 Bonus quests, assigned when the run starts. */
  runQuests: QuestId[];
  /** GS-703: final quest results of the run that just finished (null while it runs; reset by every new run). */
  questResults: QuestResult[] | null;
  /** GS-701: totals from the event bus and the current run's command log (for the dev Bug Snapshot). */
  telemetry: { eventCount: number; commandCount: number };
  /** GS-801: Lobby Blind Chair toggle (session only). On, a blind-ready case opens disguised from the next run. */
  blindMode: boolean;
  /** GS-801: the current run's Blind Chair session; null for an open (unmasked) run. */
  blind: BlindSession | null;
  /** GS-801: the scored blind run that just finished (null while it runs; reset by every new run). */
  blindReport: BlindReport | null;
  /** GS-801 Identifying Industries: the open guesses waiting for a rule-of-three check, and the last check's message. */
  lineupGuesses: Partial<Record<ColumnId, IndustryId>>;
  lineupMessage: string | null;
  /** Where "Close" leaves the Forensic Drill. */
  drillReturn: BaseScreen;
  /** GS-802: the C-Suite Panel's cross-examination answers for the turn in front of the player (run-scoped). */
  panel: PanelState;
  /** GS-802: the quarter-end closes booked this run (Blind Chair only; run-scoped). */
  accruals: AccrualEntry[];
  /** GS-802: where "Close" leaves the Daily Tape. */
  dailyReturn: BaseScreen;
  /** GS-802: the Daily Tape's local calendar date (YYYY-MM-DD) from the store clock, refreshed when the tape opens. */
  dailyDate: string;
}

export interface GameStore {
  getState(): GameState;
  subscribe(listener: () => void): () => void;
  actions: GameActions;
  /** GS-701: typed event stream (observations only; nothing in the engine reads it back). */
  events: EventBus;
  /** GS-701: the current run's serializable commands, replayable with replayRunCommands. */
  commands: CommandLog;
}

export interface GameActions extends BlindActions, BoardroomActions, DailyTapeActions {
  setTrack(t: TrackFilter): void;
  setSearch(q: string): void;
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
  /** Full clean reset of the run at the current scenario and checkpoint (Backtest Lab "New run"). */
  newRun(): void;
  openPlaybook(): void;
  closePlaybook(): void;
  dismissPlaybookNudge(): void;
  /** Playbook quick-start: open a scenario at a checkpoint and difficulty with a fresh run. */
  quickStart(scenarioId: string, checkpointId: string, difficulty: Difficulty): void;
  /** GS-805: boots a ?blind=<alias>&role=<roleId> invite straight into Blind Chair; null (and no change) when it names no dossier. */
  launchBlindLink(search: string): BlindLinkTarget | null;
  /** GS-601: lock a 0-100% survival forecast before the first turn of the run resolves. */
  lockForecast(pct: number): void;
  skipForecast(): void;
  /** Reopens a locked or skipped forecast, only while no turn has resolved yet. */
  reopenForecast(): void;
  /** GS-701 profile actions. Each persists the profile and emits its event. */
  selectAvatar(id: AvatarId): void;
  selectRole(id: RoleId | null): void;
  setDisplayName(name: string): void;
  setSimulationMode(mode: SimulationMode): void;
  openProfile(): void;
  closeProfile(): void;
  dismissOnboarding(): void;
  /** GS-701: a concept popover opened (emits CONCEPT_REVIEWED, records REVIEW_CONCEPT); GS-702 pays first-review XP. */
  reviewConcept(conceptId: string): void;
  /** GS-702: equip or unequip a perk (takes effect from the next run; an active run keeps the perks it started with). */
  togglePerk(id: PerkId): void;
  /** GS-702: switch profile slot. Ends the session (no run, back to the Lobby) and loads that slot's profile. */
  switchSlot(id: SlotId): void;
  /** GS-702: the active slot as portable JSON text. */
  exportSlotJson(): string;
  /** GS-702: strict import into the active slot; on success the session resets like a slot switch. */
  importSlotJson(jsonText: string): { ok: boolean; error: string | null };
  /** GS-703: switch the Lobby between Campaign Journey and Archive / Free Play. */
  setLobbyView(view: LobbyView): void;
  /** GS-703: per-slot Free Play flag; on opens every Act in the Campaign Journey. */
  setFreePlay(on: boolean): void;
  openCodex(): void;
  closeCodex(): void;
}

function initialState(save: SaveData, dailyDate = ""): GameState {
  return {
    screen: "lobby", track: "all", search: "", scenarioId: null, checkpointId: "C1", difficulty: "standard", seed: DEFAULT_SEED,
    version: 0, run: null, policy: {}, selected: [], tokens: {}, drawerOpen: false, consults: [], lastTurn: null,
    postMortem: null, playbookReturn: "lobby",
    lab: { result: null, tornado: null, tornadoBusy: false, policyName: "your plan" },
    forecast: { status: "open", pct: null }, forecastEntry: null, save, notice: null,
    profile: { ...activeSlot(save).profile }, profileOpen: false, runXp: null, lobbyView: "archive", codexOpen: false, runQuests: [],
    questResults: null, telemetry: { eventCount: 0, commandCount: 0 },
    blindMode: false, blind: null, blindReport: null, lineupGuesses: {}, lineupMessage: null, drillReturn: "lobby",
    panel: emptyPanelState(), accruals: [], dailyReturn: "lobby", dailyDate,
  };
}

/** Run-scoped fields every new run starts from; nothing from a previous run, lab or checkpoint survives. */
function freshRunState(prev: GameState, run: Run): Partial<GameState> {
  const base = initialState(prev.save);
  return {
    screen: "war", run, policy: base.policy, selected: base.selected, tokens: base.tokens, drawerOpen: false,
    consults: base.consults, lastTurn: null, postMortem: null, playbookReturn: base.playbookReturn, lab: base.lab,
    forecast: base.forecast, forecastEntry: base.forecastEntry, notice: null, runXp: null, codexOpen: false, questResults: null,
    blind: null, blindReport: null, panel: base.panel, accruals: base.accruals,
  };
}

/** The clock defaults to the system time; tests and SDK hosts pass their own so the Daily Tape date is deterministic. */
export function createGameStore(storage?: KeyValueStore, clock: () => Date = () => new Date()): GameStore {
  let state = initialState(storage ? loadSave(storage) : loadSave(), localDate(clock()));
  let rng: Rng = mulberry32(state.seed);
  const listeners = new Set<() => void>();
  const events = createEventBus();
  const commands = createCommandLog();
  let eventCount = 0;
  /** Seed and difficulty the current command log's START_RUN recorded; a rewind under other values starts a new log. */
  let logStart: { seed: number; difficulty: Difficulty } | null = null;

  const set = (patch: Partial<GameState>): void => {
    state = { ...state, ...patch, version: state.version + 1, telemetry: { eventCount, commandCount: commands.size } };
    for (const l of listeners) l();
  };
  const emit = <K extends GameEventType>(type: K, payload: GameEventPayloads[K]): void => {
    events.emit(type, payload);
    eventCount += 1;
  };
  const record = (cmd: GameCommand): void => commands.record(cmd);
  const slot = (): SlotData => activeSlot(state.save);
  const perkIds = (): PerkId[] => slot().progression.activePerkIds;
  /** Role context for anything simulated from the player's own plan: the running run's, else the profile's (with perks). */
  const roleContext = (): RoleContext => state.run?.role ?? roleContextOf(state.profile, perkIds());
  const saveSlot = (fn: (s: SlotData) => SlotData, patch: Partial<GameState> = {}): void => {
    const save = updateActiveSlot(state.save, fn);
    persist(save);
    set({ ...patch, save });
  };
  const saveProfile = (profile: PlayerProfile): void => saveSlot((s) => ({ ...s, profile: { ...profile } }), { profile });
  /** Clears the session for a different slot's data: no run, Lobby, a fresh command log. The profile modal stays as it was. */
  const resetSession = (save: SaveData): void => {
    commands.clear();
    logStart = null;
    const base = initialState(save);
    set({
      ...base, version: state.version, track: state.track, search: state.search, seed: state.seed, difficulty: state.difficulty,
      profileOpen: state.profileOpen, lobbyView: state.lobbyView, blindMode: state.blindMode, dailyDate: state.dailyDate,
    });
  };
  const persist = (save: SaveData): void => (storage ? writeSave(save, storage) : writeSave(save));

  /** A forecast can change only before the first turn of an unfinished run resolves. */
  const forecastEditable = (): boolean => !!state.run && !state.run.finished && state.run.turns.length === 0;
  const scenario = (): Scenario | null => (state.scenarioId ? getScenario(state.scenarioId) : null);
  /** The Lab simulates what the player is playing: the masked copy in a blind run (identical numbers, masked labels). */
  const labScenario = (): Scenario | null => (state.blind && state.run ? state.run.scenario : scenario());
  // GS-801: the "historical" reference plan replays what the company really did, so a blind run hides it until the reveal.
  const labName = (name: string): string => (name === "historical" && state.blind && state.blind.revealStep < REVEAL_STEPS.indexOf("company") + 1 ? "your plan" : name);
  const checkpoint = (sc: Scenario): Checkpoint => sc.checkpoints.find((c) => c.id === state.checkpointId) ?? sc.checkpoints[0];

  const finishRun = (run: Run, sc: Scenario): void => {
    const pm = buildPostMortem({
      scenario: sc, checkpoint: run.checkpoint, status: run.status, turns: run.turns, policy: state.policy,
      difficultyBonus: run.difficultyBonus, seed: state.seed, role: run.role,
    });
    const cur = slot();
    const known = new Set(cur.lessonCards.map((l) => l.id));
    const lessonCards: LessonCard[] = [...cur.lessonCards, ...pm.lessons.filter((l) => !known.has(l.id))];
    const summary: RunSummary = {
      id: `${sc.id}-${Date.now().toString(36)}`, scenarioId: sc.id, checkpointId: run.checkpoint.id, difficulty: state.difficulty,
      status: run.status, finalMeter: run.meter(), outcome: pm.scores.outcome, decisionQuality: pm.scores.decisionQuality,
      at: new Date().toISOString(),
    };
    const f = state.forecast;
    const entry = f.status === "locked" && f.pct !== null
      ? makeForecastEntry({
        scenarioId: sc.id, checkpointId: run.checkpoint.id, turn: run.checkpoint.turn, predictedSurvivalPct: f.pct,
        actualSurvivalRatePct: pm.scores.policySurvivalPct, survived: run.status === "won", recordedAt: summary.at,
      })
      : null;
    const calibrationHistory = entry ? [entry, ...cur.calibrationHistory].slice(0, MAX_FORECASTS) : cur.calibrationHistory;
    const settled = settleRun(cur, { scenario: sc, run, decisionQuality: pm.scores.decisionQuality, forecast: entry, seed: state.seed, difficulty: state.difficulty });
    const quests = settleRunQuests(settled.slot, state.runQuests, {
      scenario: sc, status: run.status, finished: run.finished, turns: run.turns, state: run.state, forecast: state.forecast,
      policySurvivalPct: pm.scores.policySurvivalPct,
    });
    const recorded: SlotData = { ...quests.slot, lessonCards, recentRuns: [summary, ...cur.recentRuns].slice(0, MAX_RUNS), calibrationHistory };
    const achieved = settleAchievements(recorded);
    const before = cur.progression.totalXp;
    emit("RUN_COMPLETED", { scenarioId: sc.id, status: run.status, turns: run.turns.length, finalMeter: run.meter() });
    for (const q of quests.results) if (q.status === "completed") emit("QUEST_COMPLETED", { questId: q.questId, scenarioId: sc.id, xp: q.xp });
    emitAward(events, before, combineAwards(settled.award, quests.award), () => (eventCount += 1));
    for (const id of achieved.unlocked) emit("ACHIEVEMENT_UNLOCKED", { achievementId: id, title: achievementTitle(id) });
    const blind = state.blind ? settleBlindRun(achieved.slot, state.blind, run, pm, state.policy, state.seed, summary.at) : null;
    saveSlot(() => blind?.slot ?? achieved.slot, {
      postMortem: pm, forecastEntry: entry, runXp: withQuestXp(settled.summary, settled.award, quests.award), questResults: quests.results,
      ...(blind && state.blind ? { blindReport: blind.report, blind: { ...state.blind, revealStep: 1 } } : {}),
    });
  };

  /** Starts (or restarts) the run; a rewind under the same seed and difficulty extends the log, anything else starts it fresh. */
  const beginRun = (sc: Scenario, rewindTo: string | null): void => {
    rng = mulberry32(state.seed);
    const cp = checkpoint(sc);
    const perks = perkIds();
    const role = roleContextOf(state.profile, perks);
    // GS-801: a blind run plays the masked copy (same ids and numbers, disguised strings), so the engine is untouched.
    const play = playScenarioFor(sc, state.blindMode);
    const run = new Run(play.scenario, cp, undefined, DIFFICULTY_BONUS[state.difficulty], role);
    const blind = sessionFor(play.caseId, state.blind, rewindTo !== null);
    const sameLog = rewindTo !== null && logStart !== null && logStart.seed === state.seed && logStart.difficulty === state.difficulty && commands.size > 0;
    if (sameLog) {
      record({ type: "REWIND_CHECKPOINT", checkpointId: cp.id });
    } else {
      commands.clear();
      const p = state.profile;
      record({ type: "SELECT_PROFILE", displayName: p.displayName, avatarId: p.avatarId, roleId: p.roleId });
      record({ type: "SET_SIMULATION_MODE", mode: p.simulationMode });
      if (perks.length > 0) record({ type: "SET_ACTIVE_PERKS", perkIds: [...perks] });
      record({ type: "START_RUN", scenarioId: sc.id, checkpointId: cp.id, seed: state.seed, difficulty: state.difficulty });
      logStart = { seed: state.seed, difficulty: state.difficulty };
    }
    if (play.caseId) record({ type: "START_BLIND_RUN", caseId: play.caseId });
    emit("RUN_STARTED", { scenarioId: sc.id, checkpointId: cp.id, seed: state.seed, difficultyBonus: run.difficultyBonus, roleId: role.roleId, mode: role.mode });
    set({ ...freshRunState(state, run), runQuests: assignQuests(sc, cp.turn, state.profile.roleId), blind });
  };

  const ctx: BlindContext = {
    get: () => state, set, saveSlot, slot, emit, record,
    emitAward: (before, award) => emitAward(events, before, award, () => (eventCount += 1)),
    lockForecast: (pct) => actions.lockForecast(pct),
  };
  const actions: GameActions = {
    setTrack: (track) => set({ track }),
    setSearch: (search) => set({ search }),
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
      if (state.run) actions.rewind(id);
      else set({ checkpointId: id });
    },
    setSeed(seed) {
      const s = Math.max(1, Math.floor(Math.abs(seed))) >>> 0;
      set({ seed: s, lab: { ...state.lab, result: null, tornado: null } });
    },
    startRun() {
      const sc = scenario();
      if (!sc) return;
      beginRun(sc, null);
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
    openDrawer() {
      const wait = blindGate(state);
      if (wait) set({ notice: wait });
      else set({ drawerOpen: true });
    },
    closeDrawer: () => set({ drawerOpen: false }),
    consult(advisorId) {
      const run = state.run;
      if (!run || run.finished) return null;
      const wait = blindGate(state);
      if (wait) {
        set({ notice: wait });
        return null;
      }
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
      const wait = blindGate(state);
      if (wait) {
        set({ notice: wait });
        return null;
      }
      const turn = run.nextTurn;
      const plan = { moves: [...state.selected], tokensAgainst: { ...state.tokens } };
      const policy: Policy = { ...state.policy, [turn]: plan };
      record({ type: "COMMIT_TURN", turn, moves: [...plan.moves], tokensAgainst: { ...plan.tokensAgainst } });
      const rec = run.step(turn, policy, rng) ?? null;
      const forecast: ForecastState = state.forecast.status === "open" ? { status: "skipped", pct: null } : state.forecast;
      if (rec) {
        emit("TURN_RESOLVED", {
          scenarioId: run.scenario.id, turn: rec.turn, moveIds: [...rec.declared], successes: rec.resolutions.filter((r) => r.success).length,
          meter: rec.meter, status: run.status,
        });
        if (rec.review) {
          if (rec.review.roll !== null && !rec.review.pitchSpent) record({ type: "ATTEMPT_KILL_PITCH", turn: rec.turn });
          emit("KILL_REVIEW_TRIGGERED", { scenarioId: run.scenario.id, turn: rec.turn, pitchOdds: rec.review.pitchOdds, passed: rec.review.passed, pitchSpent: rec.review.pitchSpent });
        }
        // GS-704: trust is derived from the run's turn records, so it reads the run and never feeds back into Run.step.
        for (const sh of lastTurnShifts(run)) emit("STAKEHOLDER_SHIFT", { ...sh, turn: rec.turn, scenarioId: run.scenario.id });
      }
      const patch: Partial<GameState> = { policy, selected: [], tokens: {}, consults: [], drawerOpen: false, lastTurn: rec, forecast };
      const mastered = rec ? settleTurnMastery(slot(), run.scenario, rec) : slot();
      if (mastered !== slot()) saveSlot(() => mastered, patch);
      else set(patch);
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
      set({ screen: "lab", lab: { ...state.lab, policyName: labName(policyName ?? state.lab.policyName), result: null, tornado: null } });
    },
    runBacktest() {
      const sc = labScenario();
      if (!sc) return null;
      const policy = labPolicy(sc.id, labName(state.lab.policyName), state.policy);
      const result = backtest(sc, state.checkpointId, policy, undefined, state.seed, DIFFICULTY_BONUS[state.difficulty], roleContext());
      set({ lab: { ...state.lab, result } });
      return result;
    },
    async requestTornado() {
      const sc = labScenario();
      if (!sc || state.lab.tornadoBusy) return null;
      set({ lab: { ...state.lab, tornadoBusy: true } });
      const policy = labPolicy(sc.id, labName(state.lab.policyName), state.policy);
      const res = await runTornado({ scenario: sc, checkpointId: state.checkpointId, policy, seed: state.seed, difficultyBonus: DIFFICULTY_BONUS[state.difficulty], role: roleContext() });
      set({ lab: { ...state.lab, tornado: res, tornadoBusy: false } });
      return res;
    },
    openReview: () => set({ screen: "review" }),
    rewind(checkpointId) {
      // Rewind keeps Lesson Cards (they live in the save, not the run).
      const sc = scenario();
      if (!sc || !sc.checkpoints.some((c) => c.id === checkpointId)) return;
      state = { ...state, checkpointId };
      beginRun(sc, checkpointId);
    },
    exportDrills() {
      const sc = scenario();
      if (!sc || !state.scenarioId) return null;
      // GS-801: the Case Gym export names the real company, so a blind run unlocks it only at the debrief step.
      if (state.blind && state.blind.revealStep < REVEAL_STEPS.length) return null;
      const name = getEntry(state.scenarioId).meta.name;
      const cards = state.postMortem?.lessons ?? slot().lessonCards.filter((l) => l.scenarioId === sc.id);
      if (cards.length === 0) return null;
      const start = (slot().drillCounters[sc.id] ?? 0) + 1;
      const file = exportDrills(sc, name, cards, state.difficulty, start);
      saveSlot((s) => ({ ...s, drillCounters: { ...s.drillCounters, [sc.id]: start - 1 + file.drillCount } }));
      return file;
    },
    goLobby: () => set({ screen: "lobby", drawerOpen: false, lastTurn: null, notice: null }),
    newRun: () => actions.startRun(),
    openPlaybook() {
      if (state.screen === "playbook") return;
      const from = state.screen === "drill" ? state.drillReturn : state.screen === "tape" ? state.dailyReturn : state.screen;
      set({ playbookReturn: from, screen: "playbook", drawerOpen: false });
    },
    closePlaybook() {
      if (state.screen !== "playbook") return;
      const back = state.playbookReturn;
      set({ screen: back !== "lobby" && !state.run ? "lobby" : back });
    },
    dismissPlaybookNudge() {
      const save: SaveData = { ...state.save, playbookNudgeDismissed: true };
      persist(save);
      set({ save });
    },
    quickStart(scenarioId, checkpointId, difficulty) {
      const entry = getEntry(scenarioId);
      if (!entry.scenario || !entry.scenario.checkpoints.some((c) => c.id === checkpointId)) return;
      state = { ...state, scenarioId, checkpointId, difficulty };
      actions.startRun();
    },
    launchBlindLink(search) {
      const target = resolveBlindLink(search, blindDossiers());
      if (!target) return null;
      actions.setBlindMode(true);
      if (target.roleId) actions.selectRole(target.roleId);
      actions.openScenario(target.caseId);
      return target;
    },
    lockForecast(pct) {
      const v = clampPct(pct);
      if (!forecastEditable() || v === null) return;
      const locked = Math.round(v);
      record({ type: "LOCK_FORECAST", pct: locked });
      set({ forecast: { status: "locked", pct: locked } });
      emit("FORECAST_LOCKED", { scenarioId: state.run?.scenario.id ?? "", pct: locked });
    },
    skipForecast() {
      if (!forecastEditable()) return;
      record({ type: "SKIP_FORECAST" });
      set({ forecast: { status: "skipped", pct: null } });
    },
    reopenForecast() {
      if (!forecastEditable() || state.forecast.status === "open") return;
      set({ forecast: { status: "open", pct: state.forecast.pct } });
    },
    selectAvatar(id) {
      if (state.profile.avatarId === id) return;
      const profile: PlayerProfile = { ...state.profile, avatarId: id };
      record({ type: "SELECT_PROFILE", displayName: profile.displayName, avatarId: id, roleId: profile.roleId });
      saveProfile(profile);
      emit("AVATAR_SELECTED", { avatarId: id });
    },
    selectRole(id) {
      if (state.profile.roleId === id) return;
      const profile: PlayerProfile = { ...state.profile, roleId: id };
      record({ type: "SELECT_PROFILE", displayName: profile.displayName, avatarId: profile.avatarId, roleId: id });
      saveProfile(profile);
      emit("ROLE_CHANGED", { roleId: id });
    },
    setDisplayName(name) {
      const displayName = sanitizeDisplayName(name);
      if (displayName === state.profile.displayName) return;
      const profile: PlayerProfile = { ...state.profile, displayName };
      record({ type: "SELECT_PROFILE", displayName, avatarId: profile.avatarId, roleId: profile.roleId });
      saveProfile(profile);
    },
    setSimulationMode(mode) {
      if (state.profile.simulationMode === mode) return;
      record({ type: "SET_SIMULATION_MODE", mode });
      saveProfile({ ...state.profile, simulationMode: mode });
      emit("MODE_CHANGED", { mode });
    },
    openProfile: () => set({ profileOpen: true }),
    closeProfile: () => set({ profileOpen: false }),
    dismissOnboarding() {
      if (state.save.onboardingDismissed) return;
      const save: SaveData = { ...state.save, onboardingDismissed: true };
      persist(save);
      set({ save });
    },
    reviewConcept(conceptId) {
      if (!conceptId) return;
      record({ type: "REVIEW_CONCEPT", conceptId });
      emit("CONCEPT_REVIEWED", { conceptId });
      const cur = slot();
      const { slot: next, award } = settleReview(cur, conceptId);
      emitAward(events, cur.progression.totalXp, award, () => (eventCount += 1));
      if (next.progression !== cur.progression || next.conceptMastery !== cur.conceptMastery) saveSlot(() => next);
      else set({});
    },
    togglePerk(id) {
      const cur = slot().progression;
      const next = togglePerk(cur, id);
      if (next.activePerkIds.join() === cur.activePerkIds.join()) return;
      record({ type: "SET_ACTIVE_PERKS", perkIds: [...next.activePerkIds] });
      saveSlot((s) => ({ ...s, progression: next }));
    },
    switchSlot(id) {
      if (id === state.save.activeSlotId) return;
      const save: SaveData = { ...state.save, activeSlotId: id };
      persist(save);
      resetSession(save);
    },
    exportSlotJson: () => exportActiveSlotJson(state.save, new Date().toISOString()),
    importSlotJson(jsonText) {
      const res = importSlotJson(state.save, jsonText);
      if (!res.ok) return { ok: false, error: res.error };
      persist(res.save);
      resetSession(res.save);
      return { ok: true, error: null };
    },
    setLobbyView(lobbyView) {
      if (lobbyView !== state.lobbyView) set({ lobbyView });
    },
    setFreePlay(on) {
      if (slotCampaign(slot()).freePlayUnlocked === on) return;
      saveSlot((s) => withFreePlay(s, on));
    },
    openCodex: () => set({ codexOpen: true, drawerOpen: false }),
    closeCodex: () => set({ codexOpen: false }),
    ...createBlindActions(ctx),
    ...createBoardroomActions(ctx),
    ...createDailyTapeActions(ctx, clock),
  };

  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    actions,
    events,
    commands,
  };
}

/** Lab policies: the player's plan so far, or a Director-approved reference plan. */
export function labPolicy(scenarioId: string, name: string, playerPolicy: Policy): Policy {
  if (name === "your plan") return playerPolicy;
  return REFERENCE_POLICIES[scenarioId]?.[name] ?? playerPolicy;
}

export const resetSaveForTests = emptySave;
