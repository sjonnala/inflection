// GS-702: bounded, transparent Executive Perk modifiers. Pure and deterministic.
// Parity guarantee: outside RPG Mode, with no perks, or with no context at all, every perk term is exactly 0, so the
// engine's arithmetic (and every locked fingerprint) is unchanged. Perks travel inside the run's RoleContext, fixed
// when the run starts, so equipping a perk mid-run never changes an active run.
import { BRIDGE_ARCHITECT_RUNWAY_TURNS, getPerk, PERK_MOVE_BONUS, PERK_PITCH_BONUS, type PerkId } from "../domain/progression";
import type { MoveDef, Scenario } from "../domain/types";
import type { ModifierBreakdown, RoleContext } from "./characterModifiers";

const NONE: ModifierBreakdown = { value: 0, reason: "" };

/** The perks that can change a number: RPG Mode only. */
export function activePerks(ctx: RoleContext | null | undefined): readonly PerkId[] {
  if (!ctx || ctx.mode !== "rpg" || !ctx.perkIds) return [];
  return ctx.perkIds;
}

export function perkActive(ctx: RoleContext | null | undefined, id: PerkId): boolean {
  return activePerks(ctx).includes(id);
}

const signed = (v: number): string => `${v > 0 ? "+" : ""}${v}`;

/** Perk modifier on a move's d100 target (Stage-Gate Discipline, Ecosystem Builder), with its reason. */
export function perkMoveBreakdown(ctx: RoleContext | null | undefined, move: MoveDef): ModifierBreakdown {
  let value = 0;
  const parts: string[] = [];
  for (const id of ["stage_gate_discipline", "ecosystem_builder"] as const) {
    if (!perkActive(ctx, id)) continue;
    const perk = getPerk(id);
    if (!move.conceptIds.some((c) => perk.conceptIds.includes(c))) continue;
    value += PERK_MOVE_BONUS[id];
    parts.push(`${perk.title} ${signed(PERK_MOVE_BONUS[id])}`);
  }
  return value === 0 ? NONE : { value, reason: parts.join(" · ") };
}

/** Perk modifier on kill-review pitch odds (Board Whisperer). */
export function perkPitchBreakdown(ctx: RoleContext | null | undefined): ModifierBreakdown {
  return perkActive(ctx, "board_whisperer") ? { value: PERK_PITCH_BONUS, reason: `${getPerk("board_whisperer").title} ${signed(PERK_PITCH_BONUS)}` } : NONE;
}

/** Bridge Architect: extra starting cash (millions) on startup_ceo cases, 0 everywhere else. */
export function perkStartingCashM(ctx: RoleContext | null | undefined, scenario: Scenario): number {
  const rw = scenario.killMeter.runway;
  if (!perkActive(ctx, "bridge_architect") || scenario.mode !== "startup_ceo" || !rw) return 0;
  return BRIDGE_ARCHITECT_RUNWAY_TURNS * rw.burnPerTurnM;
}

/** True when this run gets Calibrated Forecaster's XP bonus. */
export function calibratedForecasterActive(ctx: RoleContext | null | undefined): boolean {
  return perkActive(ctx, "calibrated_forecaster");
}
