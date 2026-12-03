// GS-701: typed, headless game event bus. Pure TypeScript: no React, DOM or timers.
// Every event carries a monotonic seq (1, 2, 3...) and a timestamp from an injectable clock, so tests and replays are
// deterministic. Listeners are called synchronously in subscription order; a throwing listener never stops the others
// or the history. Events are observations only: nothing in the engine reads them back, so parity numbers never move.
import type { AvatarId, RoleId, SimulationMode } from "../domain/character";
import type { RankId } from "../domain/progression";
import type { RunStatus } from "../domain/types";

export type GameEventType =
  | "RUN_STARTED"
  | "TURN_RESOLVED"
  | "FORECAST_LOCKED"
  | "CONCEPT_REVIEWED"
  | "AVATAR_SELECTED"
  | "ROLE_CHANGED"
  | "MODE_CHANGED"
  | "XP_EARNED"
  | "QUEST_COMPLETED"
  | "LEVEL_UP"
  | "STAKEHOLDER_SHIFT"
  | "KILL_REVIEW_TRIGGERED"
  | "RUN_COMPLETED"
  | "ACHIEVEMENT_UNLOCKED"
  | "BLIND_RECOGNITION"
  | "STANCE_LOCKED"
  | "REFORECAST_LOCKED"
  | "FORENSIC_TOOL_RUN"
  | "ETHICS_FLAGGED"
  | "IDENTITY_REVEALED"
  | "LINEUP_CHECKED"
  | "PANEL_CROSS_EXAMINED"
  | "ACCRUAL_CHOSEN"
  | "DAILY_TAPE_PLAYED";

export const GAME_EVENT_TYPES: readonly GameEventType[] = [
  "RUN_STARTED", "TURN_RESOLVED", "FORECAST_LOCKED", "CONCEPT_REVIEWED", "AVATAR_SELECTED", "ROLE_CHANGED", "MODE_CHANGED",
  "XP_EARNED", "QUEST_COMPLETED", "LEVEL_UP", "STAKEHOLDER_SHIFT", "KILL_REVIEW_TRIGGERED", "RUN_COMPLETED", "ACHIEVEMENT_UNLOCKED",
  "BLIND_RECOGNITION", "STANCE_LOCKED", "REFORECAST_LOCKED", "FORENSIC_TOOL_RUN", "ETHICS_FLAGGED", "IDENTITY_REVEALED", "LINEUP_CHECKED",
  "PANEL_CROSS_EXAMINED", "ACCRUAL_CHOSEN", "DAILY_TAPE_PLAYED",
];

/**
 * Payload per event type. Pillar 1 emits the first block, Pillar 2 (GS-702) XP_EARNED and LEVEL_UP, Pillar 3 (GS-703)
 * QUEST_COMPLETED and ACHIEVEMENT_UNLOCKED, Pillar 4 (GS-704) STAKEHOLDER_SHIFT.
 */
export interface GameEventPayloads {
  RUN_STARTED: { scenarioId: string; checkpointId: string; seed: number; difficultyBonus: number; roleId: RoleId | null; mode: SimulationMode };
  TURN_RESOLVED: { scenarioId: string; turn: number; moveIds: string[]; successes: number; meter: number; status: RunStatus };
  FORECAST_LOCKED: { scenarioId: string; pct: number };
  CONCEPT_REVIEWED: { conceptId: string };
  AVATAR_SELECTED: { avatarId: AvatarId };
  ROLE_CHANGED: { roleId: RoleId | null };
  MODE_CHANGED: { mode: SimulationMode };
  KILL_REVIEW_TRIGGERED: { scenarioId: string; turn: number; pitchOdds: number; passed: boolean; pitchSpent: boolean };
  RUN_COMPLETED: { scenarioId: string; status: RunStatus; turns: number; finalMeter: number };
  /** GS-702: reason is an XpReason from src/engine/progressionEngine.ts; totalXp is the slot's total after this award. */
  XP_EARNED: { amount: number; reason: string; totalXp: number };
  /** GS-703: a run's quest completed; xp is what it paid now (0 when that quest already paid in this slot). */
  QUEST_COMPLETED: { questId: string; scenarioId: string; xp: number };
  /** GS-702: level is the rank's 1-based level (Associate 1 to Board Legend 6). */
  LEVEL_UP: { level: number; rankId: RankId; title: string; totalXp: number };
  /**
   * GS-704: one stakeholder's trust moved after a resolved turn (emitted only when delta is not 0, before RUN_COMPLETED).
   * stakeholderId is a StakeholderId, stance a StanceId from src/domain/stakeholders.ts; trust is the new value in 0..100.
   */
  STAKEHOLDER_SHIFT: { stakeholderId: string; delta: number; trust: number; stance: string; turn: number; scenarioId: string };
  /** GS-703: an Act clear or the Board Legend Capstone, announced once per slot. */
  ACHIEVEMENT_UNLOCKED: { achievementId: string; title: string };
  /**
   * GS-801 Blind Chair. Payloads carry the case id and codes only, never a display name. recognition is a Recognition,
   * bracket a Bracket (src/domain/blindChair.ts); hash is the stance's commitment hash.
   */
  BLIND_RECOGNITION: { caseId: string; recognition: string; bracket: string };
  STANCE_LOCKED: { caseId: string; posture: string; pct: number; hash: string; checkpointId: string };
  REFORECAST_LOCKED: { caseId: string; checkpointId: string; pct: number };
  FORENSIC_TOOL_RUN: { caseId: string; toolId: string; turn: number; hours: number; hoursLeft: number };
  ETHICS_FLAGGED: { caseId: string; turn: number; reason: string };
  /** The reveal reached the company step; identityCorrect is null when no identity bet was placed. */
  IDENTITY_REVEALED: { caseId: string; bracket: string; realBrier: number; identityCorrect: boolean | null };
  /** GS-801 Identifying Industries: one rule-of-three check. lockedCount is out of 9. */
  LINEUP_CHECKED: { outcome: string; lockedCount: number; attempts: number };
  /** GS-802: one cross-examination question put to a C-Suite Panel seat; left is the turn's remaining budget. */
  PANEL_CROSS_EXAMINED: { scenarioId: string; seatId: string; questionId: string; turn: number; left: number };
  /** GS-802 Accrual Reversal Ledger: a quarter-end close booked in a Blind Chair run (case id only, never a name). */
  ACCRUAL_CHOSEN: { caseId: string; turn: number; optionId: string; aggressive: boolean };
  /** GS-802 Daily Tape: the day's play. xp is what it paid now (0 on a repeat play the same day). */
  DAILY_TAPE_PLAYED: { date: string; brier: number; streak: number; xp: number };
}

export type GameEvent = {
  [K in GameEventType]: { type: K; seq: number; timestamp: number; payload: GameEventPayloads[K] };
}[GameEventType];

export type GameEventOf<K extends GameEventType> = Extract<GameEvent, { type: K }>;
export type EventListener = (event: GameEvent) => void;

export interface EventBus {
  emit<K extends GameEventType>(type: K, payload: GameEventPayloads[K]): GameEventOf<K>;
  /** Subscribes to every event, or to one type; returns the unsubscribe function. */
  subscribe(listener: EventListener, type?: GameEventType): () => void;
  getHistory(): readonly GameEvent[];
  /** Drops the history and restarts seq at 1; subscriptions stay. */
  clear(): void;
}

export interface EventBusOptions {
  /** Injectable clock; defaults to Date.now. */
  now?: () => number;
  /** Oldest events are dropped past this many (seq keeps counting). Default 2000. */
  maxHistory?: number;
}

export const DEFAULT_MAX_HISTORY = 2000;

export function createEventBus(options: EventBusOptions = {}): EventBus {
  const now = options.now ?? (() => Date.now());
  const maxHistory = Math.max(1, options.maxHistory ?? DEFAULT_MAX_HISTORY);
  const subs: { listener: EventListener; type: GameEventType | undefined }[] = [];
  let history: GameEvent[] = [];
  let seq = 0;

  return {
    emit(type, payload) {
      seq += 1;
      const event = { type, seq, timestamp: now(), payload } as GameEventOf<typeof type>;
      history.push(event);
      if (history.length > maxHistory) history = history.slice(history.length - maxHistory);
      for (const s of [...subs]) {
        if (s.type !== undefined && s.type !== type) continue;
        try {
          s.listener(event);
        } catch {
          // A listener's failure is its own; the bus and other listeners carry on.
        }
      }
      return event;
    },
    subscribe(listener, type) {
      const entry = { listener, type };
      subs.push(entry);
      return () => {
        const i = subs.indexOf(entry);
        if (i >= 0) subs.splice(i, 1);
      };
    },
    getHistory: () => history,
    clear() {
      history = [];
      seq = 0;
    },
  };
}
