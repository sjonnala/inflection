// GS-704 Pillar 4: the four core stakeholders every run tracks. Pure data and rules, no UI.
// Stakeholders are an intelligence and narrative layer over a run: they read the run, never feed back into Run.step,
// so no locked Monte Carlo number or parity fingerprint can move because of them.
import type { KillMeterKind } from "./types";

export type StakeholderId = "board_chair" | "cfo" | "product_lead" | "market_investors";
export const STAKEHOLDER_IDS: readonly StakeholderId[] = ["board_chair", "cfo", "product_lead", "market_investors"];

export type StanceId = "allied" | "supportive" | "skeptical" | "hostile";
export const STANCE_IDS: readonly StanceId[] = ["allied", "supportive", "skeptical", "hostile"];
export const STANCE_LABEL: Record<StanceId, string> = { allied: "Allied", supportive: "Supportive", skeptical: "Skeptical", hostile: "Hostile" };

export const TRUST_MIN = 0;
export const TRUST_MAX = 100;
/** Pure Benchmark Mode starts every stakeholder here, with no role or meter tilt. */
export const NEUTRAL_TRUST = 60;
/** Lower bound of each stance: Allied 70+, Supportive 50-69, Skeptical 30-49, Hostile below 30. */
export const STANCE_FLOOR = { allied: 70, supportive: 50, skeptical: 30 } as const;
/** Board or sponsor trust under this reads as a live kill-review risk in the Council and the War Room. */
export const KILL_RISK_TRUST = 40;

export interface StakeholderDef {
  id: StakeholderId;
  /** Title per kill-meter mode: Startup CEO cases answer to a board and investors, Corporate GM cases to a sponsor and customers. */
  title: Record<KillMeterKind, string>;
  /** What this stakeholder watches, in one line. */
  watches: string;
}

export const STAKEHOLDER_CATALOG: readonly StakeholderDef[] = [
  { id: "board_chair", title: { startup_ceo: "Board Chair", corporate_gm: "Executive Sponsor" }, watches: "The kill meter, governance and whether you manage up." },
  { id: "cfo", title: { startup_ceo: "Chief Financial Officer", corporate_gm: "Finance Partner" }, watches: "Cash, runway, capital charge and spend discipline." },
  { id: "product_lead", title: { startup_ceo: "Head of Product & Engineering", corporate_gm: "Head of Product & Engineering" }, watches: "Product bets, shipping cadence and the team's conviction." },
  { id: "market_investors", title: { startup_ceo: "Public Market & Investors", corporate_gm: "Customers & Ecosystem" }, watches: "Traction, momentum and whether the strategy reads as credible." },
];

export function getStakeholder(id: StakeholderId): StakeholderDef {
  const d = STAKEHOLDER_CATALOG.find((s) => s.id === id);
  if (!d) throw new Error(`unknown stakeholder ${id}`);
  return d;
}

export function isStakeholderId(v: unknown): v is StakeholderId {
  return typeof v === "string" && (STAKEHOLDER_IDS as readonly string[]).includes(v);
}

export const clampTrust = (v: number): number => Math.max(TRUST_MIN, Math.min(TRUST_MAX, Math.round(v)));

export function stanceOf(trust: number): StanceId {
  if (trust >= STANCE_FLOOR.allied) return "allied";
  if (trust >= STANCE_FLOOR.supportive) return "supportive";
  if (trust >= STANCE_FLOOR.skeptical) return "skeptical";
  return "hostile";
}

/** One stakeholder's live standing in a run. Trust is an integer in 0..100. */
export interface StakeholderStanding {
  id: StakeholderId;
  title: string;
  trust: number;
  stance: StanceId;
}

/** Trust per stakeholder, always all four keys. */
export type TrustMap = Record<StakeholderId, number>;

export function standingsOf(trust: TrustMap, mode: KillMeterKind): StakeholderStanding[] {
  return STAKEHOLDER_IDS.map((id) => ({ id, title: getStakeholder(id).title[mode], trust: trust[id], stance: stanceOf(trust[id]) }));
}

export function neutralTrust(): TrustMap {
  return { board_chair: NEUTRAL_TRUST, cfo: NEUTRAL_TRUST, product_lead: NEUTRAL_TRUST, market_investors: NEUTRAL_TRUST };
}
