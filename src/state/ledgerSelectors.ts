// GS-802: the Accrual Reversal Ledger as read from GameState. Pure selectors, no React. Kept apart from
// blindSelectors so the bench, the stakeholder strip and the panel can all read the ledger-adjusted filings and trust
// without an import cycle.
import { getOverlay } from "../data/blindChair";
import type { MaskedFiling } from "../domain/blindChair";
import type { TrustMap } from "../domain/stakeholders";
import { ledgerFilings, ledgerTrustTrack, pressureEvents, resolvedChoices, type PressureEvent, type ResolvedChoice } from "../engine/accrualLedger";
import type { GameState } from "./store";

/** The run's two quarter-end pressure events (Blind Chair only; empty for an open run). */
export function ledgerEvents(s: GameState): PressureEvent[] {
  if (!s.blind || !s.run) return [];
  return pressureEvents(getOverlay(s.blind.caseId), s.run.checkpoint.turn, s.run.scenario.turns);
}

/** Booked choices plus clean reports for any event whose turn resolved unanswered. */
export function ledgerChoices(s: GameState): ResolvedChoice[] {
  if (!s.blind || !s.run) return [];
  return resolvedChoices(ledgerEvents(s), s.accruals, s.run.nextTurn);
}

/** The overlay's filings as the run sees them: every aggressive close carried into the filings that land after it. */
export function ledgerFilingsOf(s: GameState): MaskedFiling[] {
  if (!s.blind) return [];
  return ledgerFilings(getOverlay(s.blind.caseId), ledgerChoices(s));
}

/** Trust after each resolved turn with the ledger folded in (Blind Chair only; null for an open run). */
export function ledgerTrustOf(s: GameState): TrustMap[] | null {
  if (!s.blind || !s.run) return null;
  return ledgerTrustTrack(s.run, ledgerChoices(s));
}
