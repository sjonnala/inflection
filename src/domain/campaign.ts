// GS-703 RPG Engine Pillar 3: the guided 3-Act Executive Campaign. Pure TypeScript, no UI.
// The campaign is a layer over the 15 playable scenarios: it never changes a fixture, it only groups them into three Acts
// with unlock gates. Gates guide the Campaign Journey view; Free Play (a per-slot flag), the Archive view and ?dev=1
// always open every case. Unlock math lives in src/engine/campaignEngine.ts.

export type ActId = "act-1" | "act-2" | "act-3";
export const ACT_IDS: readonly ActId[] = ["act-1", "act-2", "act-3"];

/** How an Act opens in Campaign Mode: win enough cases of the previous Act, or reach a total XP. */
export interface ActGate {
  previousAct: ActId;
  winsNeeded: number;
  xpNeeded: number;
}

export interface ActDef {
  actId: ActId;
  numeral: "I" | "II" | "III";
  title: string;
  theme: string;
  /** Scenario ids in journey order (registry ids, every one of the 15 exactly once across the three Acts). */
  scenarioIds: readonly string[];
  /** null for Act I, which is open from the start. */
  gate: ActGate | null;
}

export const ACTS: readonly ActDef[] = [
  {
    actId: "act-1", numeral: "I", title: "Survival Foundations", theme: "Cash runway, sponsorship and crisis triage",
    scenarioIds: ["reader", "quibi", "airbnb"], gate: null,
  },
  {
    actId: "act-2", numeral: "II", title: "Platform & Disruption Wars", theme: "Architectural pivots, incumbents and hardware risk",
    scenarioIds: ["netflix", "nokia", "blockbuster", "glass", "stadia", "chegg"], gate: { previousAct: "act-1", winsNeeded: 2, xpNeeded: 400 },
  },
  {
    actId: "act-3", numeral: "III", title: "Contrarian Legends", theme: "Extreme convexity and capital-market gauntlets",
    scenarioIds: ["amazon", "fedex", "uber", "apple", "tesla", "duolingo"], gate: { previousAct: "act-2", winsNeeded: 2, xpNeeded: 1400 },
  },
];

/** Board Legend Capstone: win 3 Act III cases and hold an average Brier score of 0.20 or better over 3+ forecasts. */
export const CAPSTONE = { act: "act-3" as ActId, winsNeeded: 3, maxAvgBrier: 0.2, minForecasts: 3 } as const;

export function getAct(id: ActId): ActDef {
  const a = ACTS.find((x) => x.actId === id);
  if (!a) throw new Error(`unknown act ${id}`);
  return a;
}

/** The Act a scenario belongs to, or null for an id outside the campaign. */
export function actOf(scenarioId: string): ActDef | null {
  return ACTS.find((a) => a.scenarioIds.includes(scenarioId)) ?? null;
}

export function isActId(v: unknown): v is ActId {
  return typeof v === "string" && (ACT_IDS as readonly string[]).includes(v);
}

// ---------- Achievements ----------

export type AchievementId = "act-1-cleared" | "act-2-cleared" | "act-3-cleared" | "board-legend-capstone";
export const ACHIEVEMENT_IDS: readonly AchievementId[] = ["act-1-cleared", "act-2-cleared", "act-3-cleared", "board-legend-capstone"];

export interface AchievementDef {
  achievementId: AchievementId;
  title: string;
  /** One line on how it is earned. */
  rule: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { achievementId: "act-1-cleared", title: "Act I Cleared", rule: "Win 2 Act I cases." },
  { achievementId: "act-2-cleared", title: "Act II Cleared", rule: "Win 2 Act II cases." },
  { achievementId: "act-3-cleared", title: "Act III Cleared", rule: "Win 3 Act III cases." },
  { achievementId: "board-legend-capstone", title: "Board Legend Capstone", rule: "Win 3 Act III cases with an average Brier of 0.20 or better over 3+ forecasts." },
];

export function getAchievement(id: AchievementId): AchievementDef {
  const a = ACHIEVEMENTS.find((x) => x.achievementId === id);
  if (!a) throw new Error(`unknown achievement ${id}`);
  return a;
}

export function isAchievementId(v: unknown): v is AchievementId {
  return typeof v === "string" && (ACHIEVEMENT_IDS as readonly string[]).includes(v);
}

// ---------- Per-slot campaign progress (persisted inside a v3 slot, optional for backward compatibility) ----------

/** Quest reward keys kept per slot; the oldest roll off (13 scenarios x 5 quests is far below this). */
export const MAX_QUEST_KEYS = 500;

export interface CampaignProgress {
  /** Free Play opens every Act in the Campaign Journey view. Default false. */
  freePlayUnlocked: boolean;
  /** One key per (scenarioId, questId) whose quest XP was paid in this slot. */
  completedQuestKeys: string[];
  /** Achievements already unlocked (ACHIEVEMENT_UNLOCKED is emitted once each). */
  achievements: AchievementId[];
}

export function emptyCampaign(): CampaignProgress {
  return { freePlayUnlocked: false, completedQuestKeys: [], achievements: [] };
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;

/** Pure, never-throwing parser for a stored or imported campaign record. */
export function campaignOf(v: unknown): CampaignProgress {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return emptyCampaign();
  const o = v as Record<string, unknown>;
  const keys = Array.isArray(o.completedQuestKeys) ? [...new Set(o.completedQuestKeys.filter(isStr))].slice(-MAX_QUEST_KEYS) : [];
  const achievements = Array.isArray(o.achievements) ? ACHIEVEMENT_IDS.filter((id) => (o.achievements as unknown[]).includes(id)) : [];
  return { freePlayUnlocked: o.freePlayUnlocked === true, completedQuestKeys: keys, achievements };
}
