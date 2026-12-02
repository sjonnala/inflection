// SCENARIO_REGISTRY: one table that maps registry.json metadata to validated scenario JSON.
// Adding a scenario = drop a JSON fixture in src/data/, add one import below and one row in registry.json.
// No UI changes are needed: every screen renders from this table.
import { KB_IDS } from "../domain/kb";
import { parseScenario } from "../domain/schema";
import type { Archetype, KillMeterKind, Scenario } from "../domain/types";
import amazon from "./amazon.json";
import fedex from "./fedex.json";
import quibi from "./quibi.json";
import reader from "./reader.json";
import registryJson from "./registry.json";

export interface ScenarioMeta {
  id: string;
  playable: boolean;
  name: string;
  years: string;
  archetype: Archetype;
  mode: KillMeterKind;
  era: string;
  format: string;
  lesson: string;
  lessonConceptId: string | null;
  featured: boolean;
}

export interface RegistryEntry {
  meta: ScenarioMeta;
  scenario: Scenario | null;
}

const FIXTURES: Record<string, unknown> = { reader, quibi, amazon, fedex };

const ARCHETYPES: readonly string[] = ["graveyard_reversal", "contrarian_gauntlet"];
const MODES: readonly string[] = ["corporate_gm", "startup_ceo"];

function toMeta(row: (typeof registryJson.scenarios)[number]): ScenarioMeta {
  if (!ARCHETYPES.includes(row.archetype) || !MODES.includes(row.mode)) throw new Error(`registry row ${row.id} has a bad archetype or mode`);
  return { ...row, archetype: row.archetype as Archetype, mode: row.mode as KillMeterKind };
}

function build(): RegistryEntry[] {
  return registryJson.scenarios.map((row) => {
    const meta = toMeta(row);
    if (!meta.playable) return { meta, scenario: null };
    const raw = FIXTURES[meta.id];
    if (raw === undefined) throw new Error(`registry row ${meta.id} has no fixture`);
    const scenario = parseScenario(raw, KB_IDS);
    if (scenario.archetype !== meta.archetype || scenario.mode !== meta.mode) throw new Error(`registry row ${meta.id} disagrees with its fixture`);
    return { meta, scenario };
  });
}

export const SCENARIO_REGISTRY: readonly RegistryEntry[] = build();
export const PRODUCT_NAME: string = registryJson.product;
export const PRODUCT_TAGLINE: string = registryJson.tagline;

export function getEntry(id: string): RegistryEntry {
  const e = SCENARIO_REGISTRY.find((r) => r.meta.id === id);
  if (!e) throw new Error(`unknown scenario ${id}`);
  return e;
}
export function getScenario(id: string): Scenario {
  const s = getEntry(id).scenario;
  if (!s) throw new Error(`scenario ${id} is not playable yet`);
  return s;
}
