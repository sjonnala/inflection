// Narrative layer (GDD Rules 2 and 4): period briefings, weak signals, inbox crises, and per-move
// assumptions + real comparables. Kept apart from the approved engine fixtures so engine numbers never move.
import type { Scenario } from "./types";

export interface InboxCrisis {
  from: string;
  subject: string;
  prompt: string;
}

export interface TurnNarrative {
  turn: number;
  title: string;
  briefing: string;
  weakSignals: string[];
  inbox: InboxCrisis[];
  /** Optional provenance for the briefing and weak signals (GS-303 sourced dossiers). */
  sources?: string[];
}

export interface Comparable {
  case: string;
  note: string;
  /** Optional citation for a sourced comparable (GS-303). */
  source?: string;
}

export interface MoveNarrative {
  assumptions: string[];
  comparable: Comparable;
}

export interface ScenarioNarrative {
  turns: TurnNarrative[];
  moves: Record<string, MoveNarrative>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);

function parseTurn(v: unknown, where: string): TurnNarrative {
  if (!isObj(v) || typeof v.turn !== "number" || !isStr(v.title) || !isStr(v.briefing) || !isStrArr(v.weakSignals) || !Array.isArray(v.inbox)) {
    throw new Error(`${where}: bad turn narrative`);
  }
  const inbox = v.inbox.map((m, i) => {
    if (!isObj(m) || !isStr(m.from) || !isStr(m.subject) || !isStr(m.prompt)) throw new Error(`${where}: bad inbox item ${i}`);
    return { from: m.from, subject: m.subject, prompt: m.prompt };
  });
  const turn: TurnNarrative = { turn: v.turn, title: v.title, briefing: v.briefing, weakSignals: v.weakSignals, inbox };
  if (v.sources !== undefined) {
    if (!isStrArr(v.sources) || v.sources.length < 1) throw new Error(`${where}: sources must be a non-empty list of strings`);
    turn.sources = v.sources;
  }
  return turn;
}

function parseMove(v: unknown, where: string): MoveNarrative {
  if (!isObj(v) || !isStrArr(v.assumptions) || v.assumptions.length < 1 || v.assumptions.length > 2) throw new Error(`${where}: needs 1-2 assumptions`);
  const c = v.comparable;
  if (!isObj(c) || !isStr(c.case) || !isStr(c.note)) throw new Error(`${where}: needs a real comparable`);
  const comparable: Comparable = { case: c.case, note: c.note };
  if (c.source !== undefined) {
    if (!isStr(c.source)) throw new Error(`${where}: comparable source must be text`);
    comparable.source = c.source;
  }
  return { assumptions: v.assumptions, comparable };
}

/** Validates one scenario's narrative and proves full coverage: a briefing for every turn, notes for every move. */
export function parseNarrative(raw: unknown, sc: Scenario): ScenarioNarrative {
  if (!isObj(raw) || !Array.isArray(raw.turns) || !isObj(raw.moves)) throw new Error(`narrative ${sc.id}: missing turns or moves`);
  const turns = raw.turns.map((t, i) => parseTurn(t, `narrative ${sc.id} turn[${i}]`));
  for (let t = 1; t <= sc.turns; t++) if (!turns.some((n) => n.turn === t)) throw new Error(`narrative ${sc.id}: no briefing for T${t}`);
  const moves: Record<string, MoveNarrative> = {};
  for (const m of sc.moves) moves[m.id] = parseMove(raw.moves[m.id], `narrative ${sc.id} ${m.id}`);
  return { turns, moves };
}
