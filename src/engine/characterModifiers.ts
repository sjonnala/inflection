// GS-701: bounded, transparent role modifiers. Pure and deterministic.
// Parity guarantee: in "pure_benchmark" mode, with no role, or with no role context at all, every modifier is exactly 0,
// so the engine's arithmetic (and every locked fingerprint) is unchanged bit for bit.
import { getRole, type RoleId, type SimulationMode } from "../domain/character";
import { getConcept, type PillarId } from "../domain/kb";
import type { PerkId } from "../domain/progression";
import type { MoveDef } from "../domain/types";

/** Serializable role context a Run carries; plain data so it can cross the tornado Web Worker boundary. */
export interface RoleContext {
  roleId: RoleId | null;
  mode: SimulationMode;
  /** GS-702: perks equipped when the run started (absent or empty means none; ignored outside RPG Mode). */
  perkIds?: readonly PerkId[];
}

export const MOVE_MODIFIER_MIN = -4;
export const MOVE_MODIFIER_MAX = 6;
export const PITCH_MODIFIER_MIN = 0;
export const PITCH_MODIFIER_MAX = 6;
/** A standard move at or above this base odds counts as defensive or incremental (Contrarian Operator trade-off). */
export const DEFENSIVE_BASE_ODDS = 60;

export interface ModifierBreakdown {
  value: number;
  /** Human-readable reason, e.g. "Turnaround CFO · Finance +4"; empty when value is 0. */
  reason: string;
}

const NONE: ModifierBreakdown = { value: 0, reason: "" };
const clampTo = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** True when this context can change any number: RPG Mode with a chosen role. */
export function modifiersActive(ctx: RoleContext | null | undefined): ctx is { roleId: RoleId; mode: "rpg" } {
  return !!ctx && ctx.mode === "rpg" && ctx.roleId !== null;
}

/** The set of KB pillars a move cites (unknown ids are ignored; fixtures are validated against the KB elsewhere). */
export function movePillars(move: MoveDef): ReadonlySet<PillarId> {
  const out = new Set<PillarId>();
  for (const id of move.conceptIds) {
    const c = getConcept(id);
    if (c) out.add(c.pillarId);
  }
  return out;
}

function rule(roleId: RoleId, move: MoveDef): { value: number; tag: string } | null {
  const p = movePillars(move);
  const radical = move.riskTier === "radical";
  switch (roleId) {
    case "turnaround_cfo":
      if (radical && p.has("P4")) return { value: -2, tag: "Speculative growth bet" };
      if (p.has("P1") || p.has("P2")) return { value: 4, tag: "Finance" };
      return null;
    case "product_founder":
      if (p.has("P4")) return { value: 4, tag: "Product" };
      if (p.has("P2")) return { value: -2, tag: "Capital structure" };
      return null;
    case "corporate_gm":
      if (radical) return { value: -2, tag: "Radical pivot" };
      if (p.has("P5")) return { value: 3, tag: "Leadership" };
      return null;
    case "contrarian_operator":
      if (radical) return { value: 5, tag: "Radical bet" };
      if (move.baseOdds >= DEFENSIVE_BASE_ODDS) return { value: -3, tag: "Defensive move" };
      return null;
    case "growth_strategist":
      if (p.has("P3") || p.has("P4")) return { value: 4, tag: "Strategy" };
      if (p.has("P1") || p.has("P2")) return { value: -2, tag: "Retrenchment" };
      return null;
  }
}

const signed = (v: number): string => `${v > 0 ? "+" : ""}${v}`;

/** Role modifier on a move's d100 success target, with its reason. Exactly 0 outside RPG Mode or with no role. */
export function roleMoveBreakdown(ctx: RoleContext | null | undefined, move: MoveDef): ModifierBreakdown {
  if (!modifiersActive(ctx)) return NONE;
  const r = rule(ctx.roleId, move);
  if (!r) return NONE;
  const value = clampTo(r.value, MOVE_MODIFIER_MIN, MOVE_MODIFIER_MAX);
  return value === 0 ? NONE : { value, reason: `${getRole(ctx.roleId).shortTitle} · ${r.tag} ${signed(value)}` };
}

/** Role modifier on kill-review pitch odds, with its reason. Exactly 0 outside RPG Mode or with no role. */
export function rolePitchBreakdown(ctx: RoleContext | null | undefined): ModifierBreakdown {
  if (!modifiersActive(ctx)) return NONE;
  const raw = ctx.roleId === "corporate_gm" ? 6 : 0;
  const value = clampTo(raw, PITCH_MODIFIER_MIN, PITCH_MODIFIER_MAX);
  return value === 0 ? NONE : { value, reason: `${getRole(ctx.roleId).shortTitle} · Pitch ${signed(value)}` };
}

/** Spec signature: computeRoleMoveModifier(roleId, move, mode). Returns exactly 0 in pure_benchmark mode or with no role. */
export function computeRoleMoveModifier(roleId: RoleId | null | undefined, move: MoveDef, mode: SimulationMode | null | undefined): number {
  return roleMoveBreakdown(roleId && mode ? { roleId, mode } : null, move).value;
}

/** Spec signature: computeRolePitchModifier(roleId, mode). Returns exactly 0 in pure_benchmark mode or with no role. */
export function computeRolePitchModifier(roleId: RoleId | null | undefined, mode: SimulationMode | null | undefined): number {
  return rolePitchBreakdown(roleId && mode ? { roleId, mode } : null).value;
}

/** Stable key for caches keyed on role and perk rules ("" when no modifier can apply, so benchmark keys are unchanged). */
export function roleKey(ctx: RoleContext | null | undefined): string {
  const role = modifiersActive(ctx) ? `role:${ctx.roleId}` : "";
  const perks = ctx && ctx.mode === "rpg" && ctx.perkIds && ctx.perkIds.length > 0 ? `perks:${[...ctx.perkIds].sort().join(",")}` : "";
  return role && perks ? `${role}|${perks}` : role || perks;
}
