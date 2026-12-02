// Case Gym drill exporter: the exact 11-field gym-gs- format from 2026-11-29-handoff-to-mba-knowledge-bank.md.
// Every relatedConceptId must exist in the skill tree and pillarId/courseCode must match it; unknown IDs throw (KB GAP).
import { getConcept, KB_IDS } from "../domain/kb";
import type { Difficulty, LessonCard, Scenario } from "../domain/types";

export type DrillDifficulty = "foundation" | "intermediate" | "advanced";

export interface GymDrill {
  id: string;
  pillarId: string;
  courseCode: string;
  title: string;
  difficulty: DrillDifficulty;
  scenario: string;
  question: string;
  cfoFounderAnswer: string;
  antiPatternTrap: string;
  relatedConceptId: string;
  sourceConceptSlug: string;
}

export const DRILL_FIELDS: readonly (keyof GymDrill)[] = [
  "id", "pillarId", "courseCode", "title", "difficulty", "scenario", "question",
  "cfoFounderAnswer", "antiPatternTrap", "relatedConceptId", "sourceConceptSlug",
];

export const DRILL_SOURCE = "Inflection (Executive Backtesting Simulator)";

export interface DrillFile {
  schemaVersion: number;
  source: string;
  title: string;
  drillCount: number;
  minutesPerDrill: number;
  notes: string;
  drills: GymDrill[];
}

const DIFF: Record<Difficulty, DrillDifficulty> = { tutorial: "foundation", standard: "intermediate", historian: "advanced" };

export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}
export function sentenceCount(s: string): number {
  return (s.match(/[.!?](?=\s|$)/g) ?? []).length;
}

function shortTitle(conceptTitle: string): string[] {
  return conceptTitle.replace(/\(.*?\)/g, "").split(/[:]/)[0].replace(/[^A-Za-z0-9&' -]/g, " ").split(/\s+/).filter(Boolean);
}

function fitTitle(scenarioName: string, conceptTitle: string): string {
  const core = shortTitle(conceptTitle).slice(0, 6);
  const words = [...scenarioName.split(/\s+/).slice(0, 2), "drill:", ...core];
  const fillers = ["under", "real", "pressure"];
  while (words.length < 5) words.push(fillers[words.length % fillers.length]);
  return words.slice(0, 9).join(" ");
}

export function drillSlug(scenarioId: string, checkpointId: string, turn: number): string {
  return `gs-${scenarioId}-${checkpointId.toLowerCase()}-t${turn}`;
}

export function buildDrill(sc: Scenario, scenarioName: string, card: LessonCard, nn: number, difficulty: Difficulty): GymDrill {
  if (!KB_IDS.has(card.conceptId)) throw new Error(`KB GAP: unknown concept id ${card.conceptId}`);
  const concept = getConcept(card.conceptId);
  if (!concept) throw new Error(`KB GAP: unknown concept id ${card.conceptId}`);
  const period = sc.macro.find((m) => m.turn === card.turn)?.period ?? `turn ${card.turn}`;
  const role = sc.mode === "corporate_gm" ? "the general manager of a product inside a large company" : "the chief executive of a venture-backed company";
  const trigger = card.triggerSignal.replace(/[.?!]+$/, "");
  return {
    id: `gym-gs-${sc.id}-${String(nn).padStart(2, "0")}`,
    pillarId: concept.pillarId,
    courseCode: concept.courseCode,
    title: fitTitle(scenarioName, concept.title),
    difficulty: DIFF[difficulty],
    scenario: `You are ${role} in the ${scenarioName} case during ${period} (public record). The signal on your desk: ${trigger} (public record). Your kill meter and resources come from a simulated run (illustrative).`,
    question: `Facing ${trigger.charAt(0).toLowerCase()}${trigger.slice(1)}, what do you do next and what evidence do you bring?`,
    cfoFounderAnswer: `${card.lesson.replace(/[.?!]*$/, ".")} Apply ${concept.title.replace(/\(.*?\)/g, "").trim()} before the next review, using only what was knowable in ${period}. Put the miss and the plan in the first sentence, then the ask.`,
    antiPatternTrap: `Defending the plan with hindsight or affection instead of evidence leadership can check. A decision judged only by its outcome teaches the wrong lesson.`,
    relatedConceptId: concept.id,
    sourceConceptSlug: drillSlug(sc.id, card.checkpointId, card.turn),
  };
}

/** Returns every rule violation for one drill (empty = valid). */
export function validateDrill(d: GymDrill): string[] {
  const errs: string[] = [];
  const keys = Object.keys(d);
  if (keys.length !== 11) errs.push(`expected 11 fields, got ${keys.length}`);
  for (const f of DRILL_FIELDS) if (typeof d[f] !== "string" || d[f].trim() === "") errs.push(`${f} empty`);
  if (!/^gym-gs-[a-z0-9]+-\d{2}$/.test(d.id)) errs.push("id must be gym-gs-<scenario>-<nn>");
  const c = getConcept(d.relatedConceptId);
  if (!c) errs.push(`relatedConceptId ${d.relatedConceptId} not in skill tree`);
  else {
    if (c.pillarId !== d.pillarId) errs.push("pillarId must match concept pillar");
    if (c.courseCode !== d.courseCode) errs.push("courseCode must match concept course");
  }
  const tw = wordCount(d.title);
  if (tw < 5 || tw > 9) errs.push(`title has ${tw} words (5-9)`);
  if (!["foundation", "intermediate", "advanced"].includes(d.difficulty)) errs.push("bad difficulty");
  const ss = sentenceCount(d.scenario);
  if (ss < 2 || ss > 4) errs.push(`scenario has ${ss} sentences (2-4)`);
  if (!d.scenario.includes("(illustrative)") && !d.scenario.includes("(public record)")) errs.push("scenario needs markers");
  if (!d.question.trim().endsWith("?") || (d.question.match(/\?/g) ?? []).length !== 1) errs.push("question must be one question ending in ?");
  const as = sentenceCount(d.cfoFounderAnswer);
  if (as < 3 || as > 5) errs.push(`cfoFounderAnswer has ${as} sentences (3-5)`);
  const ts = sentenceCount(d.antiPatternTrap);
  if (ts < 1 || ts > 2) errs.push(`antiPatternTrap has ${ts} sentences (1-2)`);
  if (!/^gs-[a-z0-9]+-c\d+-t\d+$/.test(d.sourceConceptSlug)) errs.push("sourceConceptSlug must be gs-<scenario>-<checkpoint>-t<turn>");
  return errs;
}

export function exportDrills(sc: Scenario, scenarioName: string, cards: readonly LessonCard[], difficulty: Difficulty, startAt = 1): DrillFile {
  const drills = cards.map((c, i) => buildDrill(sc, scenarioName, c, startAt + i, difficulty));
  for (const d of drills) {
    const errs = validateDrill(d);
    if (errs.length) throw new Error(`drill ${d.id} invalid: ${errs.join("; ")}`);
  }
  return {
    schemaVersion: 1, source: DRILL_SOURCE, title: `Inflection drills: ${scenarioName}`, drillCount: drills.length, minutesPerDrill: 10,
    notes: "Figures marked (illustrative) come from a simulated run; (public record) facts: verify before reuse.", drills,
  };
}
