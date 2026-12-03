// GS-801: which narrative a screen reads. A blind run reads the overlay's masked narrative (relative periods, unnamed
// comparables); every other run reads the fixture's. Kept tiny so selectors.ts and blindSelectors.ts both import it.
import { getOverlay } from "../data/blindChair";
import { getNarrative } from "../data/registry";
import type { BlindCaseId } from "../domain/blindChair";
import type { ScenarioNarrative } from "../domain/narrative";
import { maskNarrative } from "../engine/masking";
import type { GameState } from "./store";

const cache = new Map<BlindCaseId, ScenarioNarrative>();

export function maskedNarrative(caseId: BlindCaseId): ScenarioNarrative {
  const hit = cache.get(caseId);
  if (hit) return hit;
  const n = maskNarrative(getOverlay(caseId));
  cache.set(caseId, n);
  return n;
}

/** The narrative the current run shows: masked in a blind run, the fixture's otherwise. */
export function narrativeOf(s: Pick<GameState, "blind" | "scenarioId">): ScenarioNarrative | null {
  if (s.blind) return maskedNarrative(s.blind.caseId);
  return s.scenarioId ? getNarrative(s.scenarioId) : null;
}
