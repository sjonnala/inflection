// Knowledge-base skill tree (104 MBA Business OS concepts). Pure data access, no UI.
import kbData from "../data/kb-skill-tree.json";

export type PillarId = "P1" | "P2" | "P3" | "P4" | "P5";
export type AdvisorName = "CFO" | "Strategist" | "Head of Product" | "People, Brand & Board";

export interface Concept {
  id: string;
  pillarId: PillarId;
  pillarName: string;
  advisor: AdvisorName;
  courseCode: string;
  title: string;
  lever: string;
  ruleOfThumb: string;
}

const PILLARS: readonly string[] = ["P1", "P2", "P3", "P4", "P5"];
const ADVISORS: readonly string[] = ["CFO", "Strategist", "Head of Product", "People, Brand & Board"];

function isPillar(v: string): v is PillarId {
  return PILLARS.includes(v);
}
function isAdvisor(v: string): v is AdvisorName {
  return ADVISORS.includes(v);
}

function load(): Concept[] {
  return kbData.concepts.map((c) => {
    if (!isPillar(c.pillarId) || !isAdvisor(c.advisor)) throw new Error(`bad skill-tree row ${c.id}`);
    return { ...c, pillarId: c.pillarId, advisor: c.advisor };
  });
}

export const CONCEPTS: readonly Concept[] = load();
export const KB_SITE_URL: string = kbData.siteUrl;
const BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
export const KB_IDS: ReadonlySet<string> = new Set(BY_ID.keys());

export function getConcept(id: string): Concept | undefined {
  return BY_ID.get(id);
}
export function requireConcept(id: string): Concept {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`KB GAP: unknown concept id ${id}`);
  return c;
}
export function conceptUrl(id: string): string {
  return `${KB_SITE_URL}#/concept/${id}`;
}
