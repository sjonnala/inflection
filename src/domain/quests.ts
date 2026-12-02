// GS-703 RPG Engine Pillar 3: Dynamic Quests. Pure TypeScript, no UI.
// Every run gets 1 Primary quest and 2 Bonus quests, picked by the case's mode and the player's role. Quests read the
// run; they never change it, so no fixture or parity number moves. Assignment and evaluation live in
// src/engine/questEngine.ts.

export type QuestId = "survive_kill_review" | "capital_steward" | "sponsor_shield" | "calibrated_mind" | "contrarian_conviction";
export const QUEST_IDS: readonly QuestId[] = ["survive_kill_review", "capital_steward", "sponsor_shield", "calibrated_mind", "contrarian_conviction"];

export type QuestKind = "primary" | "bonus";
export type QuestStatus = "active" | "completed" | "failed";

/** Quest XP: Primary +100 on a win, each Bonus +50. Paid once per (slot, scenarioId, questId). */
export const QUEST_XP: Record<QuestKind, number> = { primary: 100, bonus: 50 };

/** Thresholds (TASK-BOARD v3.2, GS-703 section 2). */
export const QUEST_RULES = {
  /** Capital Steward: finish a startup_ceo case with at least this many turns of runway. */
  minRunwayTurns: 2.0,
  /** Sponsor Shield: finish a corporate_gm case with Sponsor Support at or above this. */
  minSponsorSupport: 45,
  /** Calibrated Mind: forecast within this many points of the 1,000-trial survival rate. */
  calibratedWithinPts: 10,
  /** Contrarian Conviction: land at least this many radical bets in the run. */
  radicalHitsNeeded: 2,
} as const;

export interface QuestDef {
  questId: QuestId;
  kind: QuestKind;
  title: string;
  /** One line the War Room strip and Post-Mortem show. */
  goal: string;
}

export const QUEST_CATALOG: readonly QuestDef[] = [
  { questId: "survive_kill_review", kind: "primary", title: "Survive Kill Review", goal: "Finish the period without being killed." },
  { questId: "capital_steward", kind: "bonus", title: "Capital Steward", goal: "Finish with 2.0 or more turns of runway." },
  { questId: "sponsor_shield", kind: "bonus", title: "Sponsor Shield", goal: "Finish with Sponsor Support at 45 or higher." },
  { questId: "calibrated_mind", kind: "bonus", title: "Calibrated Mind", goal: "Lock a forecast within 10 points of the 1,000-trial survival rate." },
  { questId: "contrarian_conviction", kind: "bonus", title: "Contrarian Conviction", goal: "Land 2 or more radical bets." },
];

export function getQuest(id: QuestId): QuestDef {
  const q = QUEST_CATALOG.find((x) => x.questId === id);
  if (!q) throw new Error(`unknown quest ${id}`);
  return q;
}

export function isQuestId(v: unknown): v is QuestId {
  return typeof v === "string" && (QUEST_IDS as readonly string[]).includes(v);
}

export const questXp = (id: QuestId): number => QUEST_XP[getQuest(id).kind];

/** Idempotency key for one quest's XP in one slot. */
export const questKey = (scenarioId: string, questId: QuestId): string => `quest:${scenarioId}:${questId}`;

/** One quest's live or final standing. */
export interface QuestProgress {
  questId: QuestId;
  status: QuestStatus;
  /** Short live detail, e.g. "runway 2.4 turns" or "1 / 2 radical bets". */
  detail: string;
}

/** A quest as the Post-Mortem shows it: its final standing and the XP it paid (0 when failed or already paid). */
export interface QuestResult extends QuestProgress {
  xp: number;
  alreadyPaid: boolean;
}
