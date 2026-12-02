// GS-702: 104-concept mastery skill tree (P1-P5). Pure TypeScript, no UI.
// Each concept moves one way only: unseen -> reviewed (Concept Reference Popover opened) -> applied (a committed move
// cited it) -> mastered (a move citing it succeeded). The map is sparse: a concept not in it is unseen.
import type { Concept, PillarId } from "./kb";

export type MasteryStage = "unseen" | "reviewed" | "applied" | "mastered";
export const MASTERY_STAGES: readonly MasteryStage[] = ["unseen", "reviewed", "applied", "mastered"];
const RANK: Record<MasteryStage, number> = { unseen: 0, reviewed: 1, applied: 2, mastered: 3 };

/** conceptId -> stage above unseen. */
export type MasteryMap = Record<string, Exclude<MasteryStage, "unseen">>;

export const PILLAR_IDS: readonly PillarId[] = ["P1", "P2", "P3", "P4", "P5"];
/** Short pillar labels for the skill tree (the KB carries the long course-group names). */
export const PILLAR_SHORT_LABEL: Record<PillarId, string> = {
  P1: "Accounting",
  P2: "Finance & VC",
  P3: "Strategy & Ops",
  P4: "AI Founder & PM",
  P5: "Leadership & Boards",
};

export function isMasteryStage(v: unknown): v is MasteryStage {
  return typeof v === "string" && (MASTERY_STAGES as readonly string[]).includes(v);
}

export function stageOf(map: MasteryMap, conceptId: string): MasteryStage {
  return map[conceptId] ?? "unseen";
}

/** Monotonic upgrade: returns the same map object when nothing changes (cheap equality checks for callers). */
export function upgradeMastery(map: MasteryMap, conceptId: string, stage: MasteryStage): MasteryMap {
  if (stage === "unseen") return map;
  if (RANK[stageOf(map, conceptId)] >= RANK[stage]) return map;
  return { ...map, [conceptId]: stage };
}

/** Pure, never-throwing parser: keeps only known concept ids with a valid stage above unseen. */
export function masteryOf(v: unknown, knownIds: ReadonlySet<string>): MasteryMap {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
  const out: MasteryMap = {};
  for (const [id, stage] of Object.entries(v)) {
    if (!knownIds.has(id) || !isMasteryStage(stage) || stage === "unseen") continue;
    out[id] = stage;
  }
  return out;
}

export interface MasteryCounts {
  total: number;
  /** At least reviewed (reviewed, applied or mastered). */
  reviewed: number;
  /** At least applied. */
  applied: number;
  mastered: number;
}

export interface PillarMastery extends MasteryCounts {
  pillarId: PillarId;
  label: string;
  /** Weighted completion 0-100: reviewed 1, applied 2, mastered 3 points out of 3 per concept. */
  pct: number;
}

export interface MasterySummary {
  overall: MasteryCounts & { pct: number };
  pillars: PillarMastery[];
}

function count(concepts: readonly Concept[], map: MasteryMap): MasteryCounts & { pct: number } {
  let reviewed = 0;
  let applied = 0;
  let mastered = 0;
  let points = 0;
  for (const c of concepts) {
    const r = RANK[stageOf(map, c.id)];
    points += r;
    if (r >= 1) reviewed += 1;
    if (r >= 2) applied += 1;
    if (r >= 3) mastered += 1;
  }
  const total = concepts.length;
  return { total, reviewed, applied, mastered, pct: total === 0 ? 0 : Math.round((points / (3 * total)) * 100) };
}

/** Overall counts out of the whole tree and per-pillar completion for P1-P5. */
export function summarizeMastery(map: MasteryMap, skillTree: readonly Concept[]): MasterySummary {
  return {
    overall: count(skillTree, map),
    pillars: PILLAR_IDS.map((pillarId) => ({ pillarId, label: PILLAR_SHORT_LABEL[pillarId], ...count(skillTree.filter((c) => c.pillarId === pillarId), map) })),
  };
}
