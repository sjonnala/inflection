// GS-702 selectors: rank and XP, perks, the 104-concept mastery tree and profile slots. Pure, no React.
import { CONCEPTS } from "../domain/kb";
import { PILLAR_IDS, stageOf, summarizeMastery, type MasteryStage, type MasterySummary, type PillarMastery } from "../domain/mastery";
import {
  MAX_ACTIVE_PERKS, nextRank, PERK_CATALOG, perkUnlocked, rankForXp, getRank, type PerkDef, type RankDef,
} from "../domain/progression";
import { activeSlot, SLOT_IDS, slotIsEmpty, type RunSummary, type SlotData, type SlotId } from "./persistence";
import type { GameState } from "./store";

export function currentSlot(s: GameState): SlotData {
  return activeSlot(s.save);
}

export const recentRuns = (s: GameState): RunSummary[] => currentSlot(s).recentRuns;
export const lessonCardCount = (s: GameState): number => currentSlot(s).lessonCards.length;

export interface RankView {
  rank: RankDef;
  next: RankDef | null;
  totalXp: number;
  /** XP still needed for the next rank (0 at Board Legend). */
  xpToNext: number;
  /** Progress from this rank's floor to the next rank, 0-100 (100 at Board Legend). */
  pctToNext: number;
  /** Top-nav pill text, e.g. "Satish · Director · 450 XP". */
  pillLabel: string;
}

export function rankView(s: GameState): RankView {
  const totalXp = currentSlot(s).progression.totalXp;
  const rank = rankForXp(totalXp);
  const next = nextRank(totalXp);
  const span = next ? next.minXp - rank.minXp : 0;
  const pctToNext = next ? Math.round(((totalXp - rank.minXp) / span) * 100) : 100;
  return {
    rank, next, totalXp, xpToNext: next ? next.minXp - totalXp : 0, pctToNext,
    pillLabel: `${s.profile.displayName} · ${rank.title} · ${totalXp.toLocaleString("en-US")} XP`,
  };
}

export interface PerkView {
  perk: PerkDef;
  unlockTitle: string;
  unlocked: boolean;
  equipped: boolean;
  /** Can be toggled now: equipped ones can always be removed; locked ones never; others need a free slot. */
  canToggle: boolean;
}

export interface PerksView {
  perks: PerkView[];
  slotsUsed: number;
  slotsAvailable: number;
  /** Perks change numbers only in RPG Mode; in Pure Benchmark every perk term is exactly 0. */
  modeOn: boolean;
}

export function perksView(s: GameState): PerksView {
  const p = currentSlot(s).progression;
  const slotsAvailable = Math.min(MAX_ACTIVE_PERKS, rankForXp(p.totalXp).perkSlots);
  const free = p.activePerkIds.length < slotsAvailable;
  return {
    perks: PERK_CATALOG.map((perk) => {
      const unlocked = perkUnlocked(perk.perkId, p.totalXp);
      const equipped = p.activePerkIds.includes(perk.perkId);
      return { perk, unlockTitle: getRank(perk.unlockRank).title, unlocked, equipped, canToggle: equipped || (unlocked && free) };
    }),
    slotsUsed: p.activePerkIds.length,
    slotsAvailable,
    modeOn: s.profile.simulationMode === "rpg",
  };
}

export function masteryView(s: GameState): MasterySummary {
  return summarizeMastery(currentSlot(s).conceptMastery, CONCEPTS);
}

export interface MasteryNode {
  conceptId: string;
  title: string;
  stage: MasteryStage;
}

export interface MasteryBranch extends PillarMastery {
  concepts: MasteryNode[];
}

/** The 5-pillar skill tree: each pillar's completion plus every concept's stage, in KB order. */
export function masteryTree(s: GameState): MasteryBranch[] {
  const map = currentSlot(s).conceptMastery;
  const pillars = summarizeMastery(map, CONCEPTS).pillars;
  return PILLAR_IDS.map((pid, i) => ({
    ...pillars[i],
    concepts: CONCEPTS.filter((c) => c.pillarId === pid).map((c) => ({ conceptId: c.id, title: c.title, stage: stageOf(map, c.id) })),
  }));
}

export interface SlotView {
  slotId: SlotId;
  label: string;
  active: boolean;
  empty: boolean;
  displayName: string;
  rankTitle: string;
  totalXp: number;
}

export function slotsView(s: GameState): SlotView[] {
  return SLOT_IDS.map((slotId, i) => {
    const slot = s.save.slots[slotId];
    return {
      slotId, label: `Slot ${i + 1}`, active: slotId === s.save.activeSlotId, empty: slotIsEmpty(slot),
      displayName: slot.profile.displayName, rankTitle: rankForXp(slot.progression.totalXp).title, totalXp: slot.progression.totalXp,
    };
  });
}
