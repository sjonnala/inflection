// GS-704 selectors for stakeholder trust and the Council brief. Pure reads of GameState; no React or DOM.
import { stanceOf, type StakeholderId, type StakeholderStanding, type StanceId, type TrustMap } from "../domain/stakeholders";
import { councilBrief, type CouncilBrief } from "../engine/councilIntelligence";
import { currentTrust, diffTrust, runStandings, trustTrack } from "../engine/stakeholders";
import type { GameState } from "./store";

export interface StakeholderRow extends StakeholderStanding {
  /** Change on the most recent resolved turn (0 before the first turn). */
  lastDelta: number;
}

export function stakeholderRows(s: GameState): StakeholderRow[] {
  const run = s.run;
  if (!run) return [];
  const track = trustTrack(run);
  const shifts = track.length < 2 ? [] : diffTrust(track[track.length - 2], track[track.length - 1]);
  return runStandings(run).map((st) => ({ ...st, lastDelta: shifts.find((x) => x.stakeholderId === st.id)?.delta ?? 0 }));
}

/** The council's three memos for the turn in front of the player, given the moves selected so far. */
export function councilView(s: GameState): CouncilBrief | null {
  const run = s.run;
  if (!run || run.finished) return null;
  return councilBrief(run, s.selected);
}

/** ?dev=1 Bug Snapshot block: the four trust scores and stances of the current run (null with no run). */
export interface StakeholderSnapshot {
  trust: TrustMap;
  stances: Record<StakeholderId, StanceId>;
}

export function stakeholderSnapshot(s: GameState): StakeholderSnapshot | null {
  if (!s.run) return null;
  const trust = currentTrust(s.run);
  const stances = { board_chair: stanceOf(trust.board_chair), cfo: stanceOf(trust.cfo), product_lead: stanceOf(trust.product_lead), market_investors: stanceOf(trust.market_investors) };
  return { trust: { ...trust }, stances };
}
