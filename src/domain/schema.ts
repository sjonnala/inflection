// ScenarioSchema validation (JSON Schema 2020-12 subset + semantic rules). Pure TypeScript, no UI.
// The schema file is the GS-202 extended ScenarioSchema (archetype required, riskTier optional).
import schemaJson from "./scenario.schema.json";
import type { Scenario } from "./types";

export interface JsonSchema {
  type?: string;
  enum?: readonly unknown[];
  required?: readonly string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
}

export const SCENARIO_SCHEMA: JsonSchema = schemaJson as JsonSchema;

export class ScenarioValidationError extends Error {
  readonly errors: string[];
  constructor(id: string, errors: string[]) {
    super(`Scenario ${id} failed validation: ${errors.slice(0, 5).join("; ")}`);
    this.name = "ScenarioValidationError";
    this.errors = errors;
  }
}

function typeOf(v: unknown): string {
  if (Array.isArray(v)) return "array";
  if (v === null) return "null";
  if (typeof v === "number" && Number.isInteger(v)) return "integer";
  return typeof v;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function resolveRef(root: JsonSchema, ref: string): JsonSchema {
  const name = ref.replace("#/$defs/", "");
  const target = root.$defs?.[name];
  if (!target) throw new Error(`unresolved $ref ${ref}`);
  return target;
}

/** Validates a value against the supported JSON Schema subset. Returns a list of errors (empty = valid). */
export function validateJson(schema: JsonSchema, value: unknown, root: JsonSchema = schema, path = "$", errs: string[] = []): string[] {
  const s = schema.$ref ? resolveRef(root, schema.$ref) : schema;
  const t = typeOf(value);
  if (s.type) {
    const ok = s.type === t || (s.type === "number" && t === "integer");
    if (!ok) {
      errs.push(`${path}: expected ${s.type}, got ${t}`);
      return errs;
    }
  }
  if (s.enum && !s.enum.includes(value)) errs.push(`${path}: ${String(value)} not in enum`);
  if (typeof value === "number") {
    if (s.minimum !== undefined && value < s.minimum) errs.push(`${path}: ${value} < ${s.minimum}`);
    if (s.maximum !== undefined && value > s.maximum) errs.push(`${path}: ${value} > ${s.maximum}`);
  }
  if (typeof value === "string" && s.pattern && !new RegExp(s.pattern).test(value)) errs.push(`${path}: "${value}" does not match ${s.pattern}`);
  if (isRecord(value)) {
    for (const k of s.required ?? []) if (!(k in value)) errs.push(`${path}: missing ${k}`);
    const props = s.properties ?? {};
    for (const [k, sub] of Object.entries(props)) if (k in value) validateJson(sub, value[k], root, `${path}.${k}`, errs);
    if (s.additionalProperties === false) {
      for (const k of Object.keys(value)) if (!(k in props)) errs.push(`${path}: unexpected ${k}`);
    } else if (isRecord(s.additionalProperties)) {
      const extra = s.additionalProperties;
      for (const k of Object.keys(value)) if (!(k in props)) validateJson(extra, value[k], root, `${path}.${k}`, errs);
    }
  }
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems) errs.push(`${path}: fewer than ${s.minItems} items`);
    if (s.items) value.forEach((item, i) => validateJson(s.items as JsonSchema, item, root, `${path}[${i}]`, errs));
  }
  return errs;
}

/** Semantic rules the JSON schema can't express (GDD section 12 invariants on reference data). */
export function semanticErrors(sc: Scenario, kbIds: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  const macroTurns = sc.macro.map((m) => m.turn);
  for (let t = 1; t <= sc.turns; t++) if (macroTurns.filter((x) => x === t).length !== 1) errs.push(`macro: turn ${t} needs exactly one MacroPeriod`);
  const cpTurns = sc.checkpoints.map((c) => c.turn);
  if (cpTurns.some((t, i) => i > 0 && t <= cpTurns[i - 1])) errs.push("checkpoints: turns must ascend");
  if (cpTurns.some((t) => t < 1 || t > sc.turns)) errs.push("checkpoints: turn out of range");
  const ids = new Set<string>();
  for (const e of sc.events) {
    if (ids.has(e.id)) errs.push(`events: duplicate id ${e.id}`);
    ids.add(e.id);
    if (e.turn < 1 || e.turn > sc.turns) errs.push(`events: ${e.id} turn out of range`);
    if (e.tier === "influenceable" && e.baseOdds === undefined) errs.push(`events: ${e.id} influenceable without baseOdds`);
  }
  const moveIds = new Set<string>();
  for (const m of sc.moves) {
    if (moveIds.has(m.id)) errs.push(`moves: duplicate id ${m.id}`);
    moveIds.add(m.id);
    for (const c of m.conceptIds) if (!kbIds.has(c)) errs.push(`moves: ${m.id} cites unknown concept ${c} (KB GAP)`);
    if (m.latestTurn !== undefined && m.latestTurn < m.earliestTurn) errs.push(`moves: ${m.id} latestTurn < earliestTurn`);
  }
  if (sc.mode === "corporate_gm" && !sc.killMeter.eva) errs.push("killMeter: corporate_gm needs eva config");
  if (sc.mode === "startup_ceo" && !sc.killMeter.runway) errs.push("killMeter: startup_ceo needs runway config");
  if (sc.killMeter.kind !== sc.mode) errs.push("killMeter: kind must equal mode");
  return errs;
}

/** Validates unknown JSON as a Scenario. Throws ScenarioValidationError with every error found. */
export function parseScenario(raw: unknown, kbIds: ReadonlySet<string>): Scenario {
  const errs = validateJson(SCENARIO_SCHEMA, raw);
  const id = isRecord(raw) && typeof raw.id === "string" ? raw.id : "(unknown)";
  if (errs.length) throw new ScenarioValidationError(id, errs);
  const sc = raw as Scenario; // shape proven by the schema above
  const sem = semanticErrors(sc, kbIds);
  if (sem.length) throw new ScenarioValidationError(id, sem);
  return { ...sc, moves: sc.moves.map((m) => ({ ...m, riskTier: m.riskTier ?? "standard" })) };
}
