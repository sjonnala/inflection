// GS-701 RPG Engine Pillar 1: executive Roles, Avatars and the player profile. Pure TypeScript, no UI.
// Roles carry a 5-stat profile with explicit trade-offs; avatars carry a forward-compatible asset-slot manifest so
// future 2D/3D art, animation and voice drop in without a schema change. Modifier math lives in
// src/engine/characterModifiers.ts.

export type StatKey = "capitalDiscipline" | "politicalSavvy" | "executionSpeed" | "productVision" | "analyticalRigor";
export const STAT_KEYS: readonly StatKey[] = ["capitalDiscipline", "politicalSavvy", "executionSpeed", "productVision", "analyticalRigor"];
export const STAT_LABEL: Record<StatKey, string> = {
  capitalDiscipline: "Capital discipline",
  politicalSavvy: "Political savvy",
  executionSpeed: "Execution speed",
  productVision: "Product vision",
  analyticalRigor: "Analytical rigor",
};
export const STAT_MIN = 1;
export const STAT_MAX = 10;

/** Each stat is an integer on a 1..10 scale. */
export type StatBlock = Record<StatKey, number>;

export type RoleId = "turnaround_cfo" | "product_founder" | "corporate_gm" | "contrarian_operator" | "growth_strategist";
export const ROLE_IDS: readonly RoleId[] = ["turnaround_cfo", "product_founder", "corporate_gm", "contrarian_operator", "growth_strategist"];

export interface RoleDef {
  roleId: RoleId;
  title: string;
  /** Short label used in modifier reasons, e.g. "Turnaround CFO · Finance +4". */
  shortTitle: string;
  stats: StatBlock;
  strength: string;
  tradeOff: string;
  /** One line on what the role changes in RPG Mode. */
  mechanics: string;
}

export const ROLE_CATALOG: readonly RoleDef[] = [
  {
    roleId: "turnaround_cfo", title: "Turnaround CFO", shortTitle: "Turnaround CFO",
    stats: { capitalDiscipline: 9, politicalSavvy: 6, executionSpeed: 6, productVision: 5, analyticalRigor: 8 },
    strength: "Capital discipline and analytical rigor: finance and accounting moves land more often.",
    tradeOff: "Product vision: speculative radical bets on product growth land less often.",
    mechanics: "+4 on moves citing P1 Accounting or P2 Finance; -2 on radical bets citing P4 Product.",
  },
  {
    roleId: "product_founder", title: "Product-Led Founder", shortTitle: "Product Founder",
    stats: { capitalDiscipline: 5, politicalSavvy: 5, executionSpeed: 8, productVision: 9, analyticalRigor: 6 },
    strength: "Product vision and execution speed: product and innovation moves land more often.",
    tradeOff: "Capital discipline: capital-structure and financing moves land less often.",
    mechanics: "+4 on moves citing P4 Product; -2 on other moves citing P2 Finance.",
  },
  {
    roleId: "corporate_gm", title: "Corporate GM", shortTitle: "Corporate GM",
    stats: { capitalDiscipline: 7, politicalSavvy: 9, executionSpeed: 5, productVision: 6, analyticalRigor: 6 },
    strength: "Political savvy: better kill-review pitches and stronger leadership and board moves.",
    tradeOff: "Execution speed: rapid radical pivots land less often.",
    mechanics: "+6 on kill-review pitch odds; +3 on standard moves citing P5 Leadership; -2 on radical bets.",
  },
  {
    roleId: "contrarian_operator", title: "Contrarian Operator", shortTitle: "Contrarian Operator",
    stats: { capitalDiscipline: 6, politicalSavvy: 4, executionSpeed: 9, productVision: 7, analyticalRigor: 8 },
    strength: "Execution speed and rigor: radical contrarian bets land more often.",
    tradeOff: "Political savvy: safe, incremental defensive moves land less often.",
    mechanics: "+5 on radical bets; -3 on defensive standard moves (base odds 60 or more).",
  },
  {
    roleId: "growth_strategist", title: "Growth Strategist", shortTitle: "Growth Strategist",
    stats: { capitalDiscipline: 6, politicalSavvy: 7, executionSpeed: 6, productVision: 8, analyticalRigor: 6 },
    strength: "Product vision and political savvy: strategy, pricing and platform moves land more often.",
    tradeOff: "Capital discipline: balance-sheet retrenchment moves land less often.",
    mechanics: "+4 on moves citing P3 Strategy or P4 Product; -2 on other moves citing P1 or P2.",
  },
];

const ROLE_BY_ID = new Map<RoleId, RoleDef>(ROLE_CATALOG.map((r) => [r.roleId, r]));
export function getRole(id: RoleId): RoleDef {
  const r = ROLE_BY_ID.get(id);
  if (!r) throw new Error(`unknown role ${id}`);
  return r;
}
export function isRoleId(v: unknown): v is RoleId {
  return typeof v === "string" && (ROLE_IDS as readonly string[]).includes(v);
}

// ---------- Avatars ----------

/** Forward-compatible manifest for future art drops; every slot is null until a UX pass supplies the asset. */
export interface AvatarAssetSlots {
  portrait2d: string | null;
  spriteSheet2d: string | null;
  model3dGlb: string | null;
  voiceProfile: string | null;
  idleAnim: string;
}

export type AvatarId = "aria" | "marcus" | "noor" | "kenji" | "sofia" | "theo";
export const AVATAR_IDS: readonly AvatarId[] = ["aria", "marcus", "noor", "kenji", "sofia", "theo"];

/** Semantic accent token names defined in src/styles/tokens.css; never a raw color. */
export type AccentToken = "--gs-avatar-sage" | "--gs-avatar-bone" | "--gs-avatar-amber" | "--gs-avatar-steel" | "--gs-avatar-vermilion" | "--gs-avatar-paper";

export interface AvatarDef {
  avatarId: AvatarId;
  name: string;
  archetype: string;
  /** Two-letter editorial monogram rendered as text inside a geometric emblem. */
  monogram: string;
  accentToken: AccentToken;
  assetSlots: AvatarAssetSlots;
}

const slots = (idleAnim: string): AvatarAssetSlots => ({ portrait2d: null, spriteSheet2d: null, model3dGlb: null, voiceProfile: null, idleAnim });

export const AVATAR_CATALOG: readonly AvatarDef[] = [
  { avatarId: "aria", name: "Aria", archetype: "The Steady Hand", monogram: "AR", accentToken: "--gs-avatar-sage", assetSlots: slots("idle_boardroom") },
  { avatarId: "marcus", name: "Marcus", archetype: "The Closer", monogram: "MC", accentToken: "--gs-avatar-bone", assetSlots: slots("idle_negotiation") },
  { avatarId: "noor", name: "Noor", archetype: "The Builder", monogram: "NR", accentToken: "--gs-avatar-amber", assetSlots: slots("idle_whiteboard") },
  { avatarId: "kenji", name: "Kenji", archetype: "The Analyst", monogram: "KJ", accentToken: "--gs-avatar-steel", assetSlots: slots("idle_dashboard") },
  { avatarId: "sofia", name: "Sofia", archetype: "The Contrarian", monogram: "SF", accentToken: "--gs-avatar-vermilion", assetSlots: slots("idle_window") },
  { avatarId: "theo", name: "Theo", archetype: "The Diplomat", monogram: "TH", accentToken: "--gs-avatar-paper", assetSlots: slots("idle_handshake") },
];

const AVATAR_BY_ID = new Map<AvatarId, AvatarDef>(AVATAR_CATALOG.map((a) => [a.avatarId, a]));
export function getAvatar(id: AvatarId): AvatarDef {
  const a = AVATAR_BY_ID.get(id);
  if (!a) throw new Error(`unknown avatar ${id}`);
  return a;
}
export function isAvatarId(v: unknown): v is AvatarId {
  return typeof v === "string" && (AVATAR_IDS as readonly string[]).includes(v);
}

// ---------- Player profile ----------

/** "rpg" applies bounded role modifiers; "pure_benchmark" forces every modifier to exactly 0 (historical parity). */
export type SimulationMode = "rpg" | "pure_benchmark";
export const SIMULATION_MODES: readonly SimulationMode[] = ["rpg", "pure_benchmark"];
export const SIMULATION_MODE_LABEL: Record<SimulationMode, string> = { rpg: "RPG Mode", pure_benchmark: "Pure Benchmark" };
export function isSimulationMode(v: unknown): v is SimulationMode {
  return v === "rpg" || v === "pure_benchmark";
}

export const DISPLAY_NAME_MAX = 32;
export const DEFAULT_DISPLAY_NAME = "Operator";

export interface PlayerProfile {
  displayName: string;
  /** null until the player picks one; the Lobby shows the onboarding panel while either pick is missing. */
  avatarId: AvatarId | null;
  /** null means no role: every modifier is 0 even in RPG Mode. */
  roleId: RoleId | null;
  simulationMode: SimulationMode;
}

export function defaultProfile(): PlayerProfile {
  return { displayName: DEFAULT_DISPLAY_NAME, avatarId: null, roleId: null, simulationMode: "rpg" };
}

/** Trims, collapses whitespace, drops control characters and caps the length; empty falls back to the default. */
export function sanitizeDisplayName(v: unknown): string {
  if (typeof v !== "string") return DEFAULT_DISPLAY_NAME;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, DISPLAY_NAME_MAX);
  return s.length > 0 ? s : DEFAULT_DISPLAY_NAME;
}

/** Pure, never-throwing parser for a persisted profile; anything malformed falls back field by field. */
export function profileOf(v: unknown): PlayerProfile {
  const base = defaultProfile();
  if (typeof v !== "object" || v === null || Array.isArray(v)) return base;
  const o = v as Record<string, unknown>;
  return {
    displayName: o.displayName === undefined ? base.displayName : sanitizeDisplayName(o.displayName),
    avatarId: isAvatarId(o.avatarId) ? o.avatarId : null,
    roleId: isRoleId(o.roleId) ? o.roleId : null,
    simulationMode: isSimulationMode(o.simulationMode) ? o.simulationMode : base.simulationMode,
  };
}

/** True once both an avatar and a role are chosen; drives the Lobby's first-visit onboarding panel. */
export function profileComplete(p: PlayerProfile): boolean {
  return p.avatarId !== null && p.roleId !== null;
}
