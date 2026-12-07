// GS-704: the canonical headless SDK. createInflectionEngine() is the one entry point a non-React host (a CLI, a Node
// test, a future native shell or a model-driven tutor) needs: profile and slots, campaign, quests and the Codex, the run
// lifecycle, stakeholders and the Council, XP and mastery, the EventBus, the CommandLog and slot JSON. It wraps the real
// headless store, so every turn runs Run.step exactly as the War Room does and no engine state is faked.
// Zero React, DOM, CSS or window coupling (src/test/architecture.test.ts); storage is injected and defaults to memory.
// This is the one engine module that imports src/state: the SDK sits on top of the store, nothing below imports it.
// GS-801 adds three namespaces on the same store: blindChair, forensics and industries. GS-802 adds panel (C-Suite
// Panel v2 cross-examination), accruals (the Accrual Reversal Ledger) and dailyTape, plus an injectable clock. GS-805 adds
// cohort (share-card parsing and Brier ranking) and blindChair.openLink / inviteUrl for ?blind= invites. GS-806 adds
// cohort.exportCsv / csvFromText and blindChair.studentHandout / facultyDebrief (Professor Pilot Kit print sheets).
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
import type { BlindCaseId, EthicsReason, FilingLines, Posture, Recognition } from "../domain/blindChair";
import type { BlindSession } from "../domain/blindSession";
import { blindInviteUrl, type BlindLinkTarget } from "../domain/blindLink";
import { cohortCsvFromText, compareCohort, exportCohortCsv, parseShareCards, SAMPLE_COHORT_TEXT, type CohortEntry, type CohortParse, type CohortSummary } from "../domain/cohortCompare";
import { facultyDebrief, studentHandout, type FacultyDebrief, type StudentHandout } from "../state/pilotKit";
import { COLUMN_IDS, type ColumnId, type IndustryId } from "../domain/industryLineup";
import {
  blindAliasOfCase, blindDossiers, blindStatsOf, filingsView, hoursView, lineupView, revealView, toolCards,
  type BlindDossier, type HoursView, type LineupView, type RevealView, type ToolCard,
} from "../state/blindSelectors";
import type { BlindReport, BlindStats } from "./blindScoring";
import { FORENSIC_TOOLS, runTool, type ForensicOutput, type ForensicToolDef, type ForensicToolId } from "./forensics";
import type { LineupCheck } from "./industryLineup";
import type { FilingView } from "./masking";
import { blindGate } from "../state/blindChairSlice";
import type { CrossExamAnswer, CrossExamId, IncentiveCard, PanelSeatId } from "../domain/panel";
import type { DailyTapePlay, DailyTapeProgress } from "../domain/dailyTape";
import type { AccrualEntry, AccrualOptionId, ResolvedChoice } from "./accrualLedger";
import { incentiveCards } from "./panelEngine";
import { dailyView, slotDailyTape, type DailyView } from "../state/dailyTapeSlice";
import { ledgerChoices, ledgerTrustOf } from "../state/ledgerSelectors";
import {
  incentivesVisible, ledgerRevealView, panelView, pressureView, questionsLeft, scorecardView,
  type LedgerRevealView, type PanelView, type PressureView, type ScorecardView,
} from "../state/panelSelectors";
import { activeSlot } from "../state/persistence";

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
  /** GS-802: the clock the Daily Tape reads its local calendar date from; the system time by default. */
  clock?: () => Date;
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

export interface StartBlindRunOptions extends Omit<StartRunOptions, "scenarioId"> {
  caseId: BlindCaseId;
}

/** GS-801 Blind Chair: a disguised run, the Recognition Gate, the sealed stance, re-forecasts and the 7-step reveal. */
export interface BlindChairApi {
  listDossiers(): BlindDossier[];
  /** Starts a masked run of a blind-ready case (Blind Chair mode on). Play waits for the gate, then the stance. */
  startRun(options: StartBlindRunOptions): RunView | null;
  answerRecognition(answer: Recognition): void;
  lockStance(posture: Posture, pct: number): void;
  reforecast(pct: number): void;
  flagEthics(reason: EthicsReason): void;
  placeIdentityBet(scenarioId: string | null): void;
  getSession(): BlindSession | null;
  getReport(): BlindReport | null;
  getReveal(): RevealView | null;
  /** Moves the reveal one step (the company is named at step 3) and returns the new view. */
  advanceReveal(): RevealView | null;
  getStats(): BlindStats;
  /** GS-805: boots a ?blind=<alias>&role=<roleId> query string straight into a disguised run; null when it names no dossier. */
  openLink(search: string): BlindLinkTarget | null;
  /** GS-805: the spoiler-free invite for a blind-ready case: pageUrl with ?blind=<codename slug>[&role=<roleId>]. */
  inviteUrl(caseId: BlindCaseId, pageUrl: string, roleId?: RoleId | null): string;
  /** GS-806: the spoiler-free Student Handout for the live blind run (null once the company is named or with no run). */
  studentHandout(): StudentHandout | null;
  /** GS-806: the Faculty Debrief answer key, from reveal step 4 (sealed incentives open) onward; null before. */
  facultyDebrief(): FacultyDebrief | null;
}

/** GS-801 Forensic Bench: the live run's masked filings and the five tools, paid in Analyst Hours. */
export interface ForensicsApi {
  listTools(): ForensicToolDef[];
  getHours(): HoursView | null;
  listFilings(): FilingView[];
  /** Each tool with why it cannot run right now (null when it can). */
  getToolCards(): ToolCard[];
  runTool(toolId: ForensicToolId): ForensicOutput | null;
  /** Pure analysis of any statement pair, outside a run: no hours, no XP, no events. */
  analyze(toolId: ForensicToolId, current: FilingLines, prior?: FilingLines | null): ForensicOutput | null;
}

/** GS-801 Identifying Industries drill: picks are checked three at a time and a miss never names the wrong column. */
export interface IndustriesApi {
  getLineup(): LineupView;
  setGuess(column: ColumnId, industry: IndustryId | null): void;
  clearGuesses(): void;
  /** Checks the pending picks, or replaces them with the given three first. */
  check(guesses?: Partial<Record<ColumnId, IndustryId>>): LineupCheck | null;
}

/** GS-802 C-Suite Panel v2: five seats with sealed incentive cards and three cross-examination questions per turn. */
export interface PanelApi {
  /** The five seats' testimony for the turn in front of the player (masked in a Blind Chair run). */
  getPanel(): PanelView | null;
  crossExamine(seatId: PanelSeatId, questionId: CrossExamId): CrossExamAnswer | null;
  questionsLeft(): number;
  /** Post-Mortem Panel Scorecard (finished runs only). */
  getScorecard(): ScorecardView | null;
  /** The run's incentive cards once they are visible (Blind Chair reveal step 4, or a finished open run); else null. */
  getIncentiveCards(): IncentiveCard[] | null;
}

/** GS-802 Accrual Reversal Ledger: two quarter-end consensus gaps per Blind Chair run. */
export interface AccrualsApi {
  /** The quarter-end choice on the turn about to resolve, open or booked. */
  getPressure(): PressureView | null;
  choose(optionId: AccrualOptionId): AccrualEntry | null;
  /** Booked closes plus clean reports for events that resolved unanswered. */
  getChoices(): ResolvedChoice[];
  /** Trust after each resolved turn with the ledger folded in (null outside a Blind Chair run). */
  getTrustHistory(): TrustMap[] | null;
  /** Reveal step 4 ledger summary (beat, drag, M-Score shift). */
  getReveal(): LedgerRevealView | null;
}

/** GS-805 Static Cohort Brier Compare: pasted Blind Chair and Daily Tape share cards, ranked by REAL Brier. Pure, no store. */
export interface CohortApi {
  parse(text: string): CohortParse;
  compare(text: string): CohortSummary;
  /** The fictional four-student classroom paste behind the drawer's sample button. */
  sampleText(): string;
  /** GS-806 Professor Pilot Kit: the cohort as an RFC 4180, formula-safe CSV (header plus one row per valid card). */
  exportCsv(entries: readonly CohortEntry[], summary: CohortSummary): string;
  /** Parse, rank and export a paste in one call. */
  csvFromText(text: string): string;
}

/** GS-802 Daily Tape: one date-seeded weak-signal call per local calendar day. */
export interface DailyTapeApi {
  today(): DailyView | null;
  play(pct: number): DailyTapePlay | null;
  getProgress(): DailyTapeProgress;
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
  // GS-801.
  readonly blindChair: BlindChairApi;
  readonly forensics: ForensicsApi;
  readonly industries: IndustriesApi;
  // GS-802.
  readonly panel: PanelApi;
  readonly accruals: AccrualsApi;
  readonly dailyTape: DailyTapeApi;
  // GS-805.
  readonly cohort: CohortApi;
}

export function createInflectionEngine(options: InflectionEngineOptions = {}): InflectionEngine {
  const store = createGameStore(options.storage ?? createMemoryStorage(), options.clock);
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
  const blindChair: BlindChairApi = {
    studentHandout: () => studentHandout(s()),
    facultyDebrief: () => facultyDebrief(s()),
    listDossiers: () => blindDossiers(),
    startRun(o) {
      if (o.seed !== undefined) actions.setSeed(o.seed);
      const sc = SCENARIO_REGISTRY.find((e) => e.meta.id === o.caseId)?.scenario;
      if (!sc) return null;
      actions.setBlindMode(true);
      actions.quickStart(sc.id, o.checkpointId ?? sc.checkpoints[0].id, o.difficulty ?? "standard");
      return runView();
    },
    answerRecognition: (r) => actions.answerRecognition(r),
    lockStance: (posture, pct) => actions.lockStance(posture, pct),
    reforecast: (pct) => actions.reforecast(pct),
    flagEthics: (reason) => actions.flagEthics(reason),
    placeIdentityBet: (id) => actions.placeIdentityBet(id),
    getSession: () => s().blind,
    getReport: () => s().blindReport,
    getReveal: () => revealView(s()),
    advanceReveal() {
      actions.advanceReveal();
      return revealView(s());
    },
    getStats: () => blindStatsOf(s()),
    openLink: (search) => actions.launchBlindLink(search),
    inviteUrl: (caseId, pageUrl, roleId = null) => blindInviteUrl(pageUrl, blindAliasOfCase(caseId), roleId),
  };
  const forensics: ForensicsApi = {
    listTools: () => Object.values(FORENSIC_TOOLS),
    getHours: () => hoursView(s()),
    listFilings: () => filingsView(s()),
    getToolCards: () => toolCards(s()),
    runTool: (id) => actions.runForensicTool(id),
    analyze: (id, cur, prior = null) => runTool(id, cur, prior),
  };
  const industries: IndustriesApi = {
    getLineup: () => lineupView(s()),
    setGuess: (col, ind) => actions.setLineupGuess(col, ind),
    clearGuesses: () => actions.clearLineupGuesses(),
    check(guesses) {
      if (guesses) {
        actions.clearLineupGuesses();
        for (const c of COLUMN_IDS) { const g = guesses[c]; if (g) actions.setLineupGuess(c, g); }
      }
      return actions.checkLineup();
    },
  };
  const panel: PanelApi = {
    getPanel: () => panelView(s()),
    crossExamine: (seat, q) => actions.crossExamine(seat, q),
    questionsLeft: () => questionsLeft(s()),
    getScorecard: () => scorecardView(s()),
    getIncentiveCards() {
      const st = s();
      const id = st.scenarioId ?? st.run?.scenario.id;
      return id && incentivesVisible(st) ? incentiveCards(id) : null;
    },
  };
  const accruals: AccrualsApi = {
    getPressure: () => pressureView(s()),
    choose: (id) => actions.chooseAccrual(id),
    getChoices: () => ledgerChoices(s()),
    getTrustHistory: () => ledgerTrustOf(s()),
    getReveal: () => ledgerRevealView(s()),
  };
  const dailyTape: DailyTapeApi = {
    today() {
      actions.syncDailyDate();
      return dailyView(s());
    },
    play(pct) {
      actions.syncDailyDate();
      return actions.playDailyTape(pct);
    },
    getProgress: () => slotDailyTape(activeSlot(s().save)),
  };
  const cohort: CohortApi = {
    parse: (text) => parseShareCards(text),
    compare: (text) => compareCohort(text),
    sampleText: () => SAMPLE_COHORT_TEXT,
    exportCsv: (entries, summary) => exportCohortCsv(entries, summary),
    csvFromText: (text) => cohortCsvFromText(text),
  };
  return {
    store,
    getState: s,
    blindChair,
    forensics,
    industries,
    panel,
    accruals,
    dailyTape,
    cohort,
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
      actions.setBlindMode(false);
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
    // A blind run seals its stance before the Council speaks, exactly as the drawer does.
    askCouncil(selected) {
      const run = s().run;
      return run && !blindGate(s()) ? councilBrief(run, selected ?? s().selected) : null;
    },
    async askCouncilAsync(selected) {
      const run = s().run;
      return run && !blindGate(s()) ? askProvider(provider, run, selected ?? s().selected) : null;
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
