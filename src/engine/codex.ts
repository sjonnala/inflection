// GS-703 RPG Engine Pillar 3: the Framework Codex index. Pure and deterministic: no React, DOM, storage or clock.
// One entry per knowledge-base concept (106 at the pinned commit) with its mastery stage in the active slot, the
// scenarios whose moves cite it, and its MBA Business OS deep link. Reading the Codex never changes the skill tree.
import { conceptUrl, type Concept, type PillarId } from "../domain/kb";
import { stageOf, type MasteryMap, type MasteryStage } from "../domain/mastery";

/** The slice of a scenario the Codex needs: its id, display name and the concepts its moves cite. */
export interface CodexScenario {
  id: string;
  name: string;
  moves: readonly { conceptIds: readonly string[] }[];
}

export interface CodexEntry {
  id: string;
  title: string;
  pillarId: PillarId;
  pillarName: string;
  courseCode: string;
  lever: string;
  ruleOfThumb: string;
  mastery: MasteryStage;
  /** Scenarios whose moves cite this concept, in the order given. */
  citedIn: { id: string; name: string }[];
  /** MBA Business OS deep link. */
  url: string;
}

/** Builds the Codex: every concept in skill-tree order, with mastery, citing scenarios and a deep link. */
export function buildCodexIndex(
  skillTree: readonly Concept[], scenarios: readonly CodexScenario[], mastery: MasteryMap, linkFor: (id: string) => string = conceptUrl,
): CodexEntry[] {
  const cited = new Map<string, { id: string; name: string }[]>();
  for (const sc of scenarios) {
    const ids = new Set(sc.moves.flatMap((m) => m.conceptIds));
    for (const c of ids) {
      const list = cited.get(c) ?? [];
      list.push({ id: sc.id, name: sc.name });
      cited.set(c, list);
    }
  }
  return skillTree.map((c) => ({
    id: c.id, title: c.title, pillarId: c.pillarId, pillarName: c.pillarName, courseCode: c.courseCode, lever: c.lever,
    ruleOfThumb: c.ruleOfThumb, mastery: stageOf(mastery, c.id), citedIn: cited.get(c.id) ?? [], url: linkFor(c.id),
  }));
}

export type CodexPillarFilter = "all" | PillarId;
export type CodexMasteryFilter = "all" | MasteryStage;

export interface CodexFilter {
  pillar: CodexPillarFilter;
  mastery: CodexMasteryFilter;
  query: string;
}

export const DEFAULT_CODEX_FILTER: CodexFilter = { pillar: "all", mastery: "all", query: "" };

/** Filters by pillar, mastery stage and a case-insensitive search over id, title, course, lever, rule and cited cases. */
export function filterCodex(entries: readonly CodexEntry[], f: CodexFilter): CodexEntry[] {
  const q = f.query.trim().toLowerCase();
  return entries.filter((e) => {
    if (f.pillar !== "all" && e.pillarId !== f.pillar) return false;
    if (f.mastery !== "all" && e.mastery !== f.mastery) return false;
    if (!q) return true;
    const hay = [e.id, e.title, e.courseCode, e.lever, e.ruleOfThumb, e.pillarName, ...e.citedIn.map((s) => s.name)].join(" ").toLowerCase();
    return hay.includes(q);
  });
}
