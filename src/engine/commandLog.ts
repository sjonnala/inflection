// GS-701: serializable command log and deterministic replay. Pure TypeScript: no React, DOM or storage.
// Every player intent the store acts on is recorded as a plain-JSON GameCommand. replayRunCommands feeds the same
// commands through a real Run (same seed, same mulberry32 stream, same role context) and reproduces the live run's
// final state, so runFingerprint(replay) equals runFingerprint(live run) bit for bit.
import { profileOf, isAvatarId, isRoleId, isSimulationMode, defaultProfile, type AvatarId, type PlayerProfile, type RoleId, type SimulationMode } from "../domain/character";
import { isPerkId, type PerkId } from "../domain/progression";
import { DIFFICULTY_BONUS, type Difficulty, type Policy, type Scenario } from "../domain/types";
import { BLIND_COMMAND_TYPES, parseBlindCommand, type BlindCommand } from "./blindCommands";
import type { RoleContext } from "./characterModifiers";
import { fnv1a, FNV_OFFSET, mulberry32, type Rng } from "./prng";
import { Run } from "./run";

export type GameCommand =
  | { type: "SELECT_PROFILE"; displayName: string; avatarId: AvatarId | null; roleId: RoleId | null }
  | { type: "SET_SIMULATION_MODE"; mode: SimulationMode }
  /** GS-702: the equipped Executive Perks the next run starts with (recorded only when a perk is equipped or changed). */
  | { type: "SET_ACTIVE_PERKS"; perkIds: PerkId[] }
  | { type: "START_RUN"; scenarioId: string; checkpointId: string; seed: number; difficulty: Difficulty }
  | { type: "LOCK_FORECAST"; pct: number }
  | { type: "SKIP_FORECAST" }
  | { type: "COMMIT_TURN"; turn: number; moves: string[]; tokensAgainst: Record<string, number> }
  /**
   * The engine pitches automatically when the meter breaches (one pitch per run), so this records that the pitch was
   * attempted on that turn. Replay checks it against the replayed turn's kill review and changes nothing.
   */
  | { type: "ATTEMPT_KILL_PITCH"; turn: number }
  | { type: "REWIND_CHECKPOINT"; checkpointId: string }
  /** Learning telemetry (popover opened); never changes the run. */
  | { type: "REVIEW_CONCEPT"; conceptId: string }
  /** GS-801 Blind Chair and drill telemetry (src/engine/blindCommands.ts); replay accepts and ignores them. */
  | BlindCommand;

export type GameCommandType = GameCommand["type"];
export const GAME_COMMAND_TYPES: readonly GameCommandType[] = [
  "SELECT_PROFILE", "SET_SIMULATION_MODE", "SET_ACTIVE_PERKS", "START_RUN", "LOCK_FORECAST", "SKIP_FORECAST", "COMMIT_TURN", "ATTEMPT_KILL_PITCH",
  "REWIND_CHECKPOINT", "REVIEW_CONCEPT", ...BLIND_COMMAND_TYPES,
];

const DIFFICULTIES: readonly Difficulty[] = ["tutorial", "standard", "historian"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
function isTokenMap(v: unknown): v is Record<string, number> {
  return isObj(v) && Object.values(v).every((n) => typeof n === "number" && Number.isFinite(n));
}

/** Never-throwing parser: a well-formed command (a fresh copy) or null. */
export function parseCommand(v: unknown): GameCommand | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case "SELECT_PROFILE": {
      const avatarOk = v.avatarId === null || isAvatarId(v.avatarId);
      const roleOk = v.roleId === null || isRoleId(v.roleId);
      if (!avatarOk || !roleOk || typeof v.displayName !== "string") return null;
      const p = profileOf({ displayName: v.displayName, avatarId: v.avatarId, roleId: v.roleId });
      return { type: "SELECT_PROFILE", displayName: p.displayName, avatarId: p.avatarId, roleId: p.roleId };
    }
    case "SET_SIMULATION_MODE":
      return isSimulationMode(v.mode) ? { type: "SET_SIMULATION_MODE", mode: v.mode } : null;
    case "SET_ACTIVE_PERKS":
      return Array.isArray(v.perkIds) && v.perkIds.every(isPerkId) && v.perkIds.length <= 2 ? { type: "SET_ACTIVE_PERKS", perkIds: [...new Set(v.perkIds)] } : null;
    case "START_RUN":
      if (!isStr(v.scenarioId) || !isStr(v.checkpointId) || !isInt(v.seed) || !DIFFICULTIES.includes(v.difficulty as Difficulty)) return null;
      return { type: "START_RUN", scenarioId: v.scenarioId, checkpointId: v.checkpointId, seed: v.seed, difficulty: v.difficulty as Difficulty };
    case "LOCK_FORECAST":
      return typeof v.pct === "number" && Number.isFinite(v.pct) ? { type: "LOCK_FORECAST", pct: v.pct } : null;
    case "SKIP_FORECAST":
      return { type: "SKIP_FORECAST" };
    case "COMMIT_TURN":
      if (!isInt(v.turn) || !isStrArray(v.moves) || !isTokenMap(v.tokensAgainst)) return null;
      return { type: "COMMIT_TURN", turn: v.turn, moves: [...v.moves], tokensAgainst: { ...v.tokensAgainst } };
    case "ATTEMPT_KILL_PITCH":
      return isInt(v.turn) ? { type: "ATTEMPT_KILL_PITCH", turn: v.turn } : null;
    case "REWIND_CHECKPOINT":
      return isStr(v.checkpointId) ? { type: "REWIND_CHECKPOINT", checkpointId: v.checkpointId } : null;
    case "REVIEW_CONCEPT":
      return isStr(v.conceptId) ? { type: "REVIEW_CONCEPT", conceptId: v.conceptId } : null;
    default:
      return parseBlindCommand(v);
  }
}

export interface CommandLog {
  record(command: GameCommand): void;
  getCommands(): readonly GameCommand[];
  /** Plain JSON copy, safe to stringify, persist or attach to a bug report. */
  toJSON(): GameCommand[];
  clear(): void;
  readonly size: number;
}

export const DEFAULT_MAX_COMMANDS = 5000;

export function createCommandLog(maxCommands = DEFAULT_MAX_COMMANDS): CommandLog {
  let commands: GameCommand[] = [];
  const cap = Math.max(1, maxCommands);
  return {
    record(command) {
      const parsed = parseCommand(command);
      if (!parsed) return;
      commands.push(parsed);
      if (commands.length > cap) commands = commands.slice(commands.length - cap);
    },
    getCommands: () => commands,
    toJSON: () => commands.map((c) => JSON.parse(JSON.stringify(c)) as GameCommand),
    clear() {
      commands = [];
    },
    get size() {
      return commands.length;
    },
  };
}

/**
 * The role context a run starts under, from a profile and (GS-702) the equipped perks. Perks are carried only in RPG
 * Mode and only when some are equipped, so a Pure Benchmark run's context is exactly the GS-701 shape.
 */
export function roleContextOf(profile: PlayerProfile, perkIds: readonly PerkId[] = []): RoleContext {
  return perkIds.length > 0 && profile.simulationMode === "rpg" ? { roleId: profile.roleId, mode: profile.simulationMode, perkIds: [...perkIds] } : { roleId: profile.roleId, mode: profile.simulationMode };
}

/**
 * FNV-1a fingerprint of a run's final state: status, meter, metrics, kill-pitch flag and every turn's rolls, targets,
 * outcomes, fired events and reviews. Two runs with the same fingerprint played identically.
 */
export function runFingerprint(run: Run | null): string {
  if (!run) return "none";
  const shape = {
    scenarioId: run.scenario.id, checkpointId: run.checkpoint.id, status: run.status, meter: run.meter(), state: run.state,
    killPitchUsed: run.killPitchUsed,
    turns: run.turns.map((t) => ({
      turn: t.turn, declared: t.declared, skipped: t.skipped, fired: t.firedEvents, meter: t.meter, review: t.review ?? null,
      res: t.resolutions.map((r) => [r.moveId, r.target, r.roll, r.success]),
    })),
  };
  const text = JSON.stringify(shape);
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) h = fnv1a(h, text.charCodeAt(i));
  return h.toString(16).padStart(8, "0");
}

export class ReplayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplayError";
  }
}

export interface ReplayResult {
  run: Run | null;
  profile: PlayerProfile;
  /** GS-702: perks equipped at the end of the log. */
  perkIds: PerkId[];
  forecast: { status: "open" | "locked" | "skipped"; pct: number | null };
  reviewedConcepts: string[];
  fingerprint: string;
}

/**
 * Deterministic replay through the real engine. START_RUN and REWIND_CHECKPOINT restart the run (and its RNG) exactly
 * as the store does; COMMIT_TURN steps it; profile commands change the role context the next run starts under.
 * Throws ReplayError on a command that could not have happened live (wrong scenario, turn out of order, no run).
 */
export function replayRunCommands(
  scenario: Scenario, commands: readonly GameCommand[], initialProfile: PlayerProfile = defaultProfile(), initialPerkIds: readonly PerkId[] = [],
): ReplayResult {
  let profile: PlayerProfile = { ...initialProfile };
  let perkIds: PerkId[] = [...initialPerkIds];
  let run: Run | null = null;
  let rng: Rng = mulberry32(1);
  let policy: Policy = {};
  let seed = 1;
  let difficulty: Difficulty = "standard";
  let forecast: ReplayResult["forecast"] = { status: "open", pct: null };
  const reviewedConcepts: string[] = [];

  const start = (checkpointId: string): Run => {
    const cp = scenario.checkpoints.find((c) => c.id === checkpointId) ?? scenario.checkpoints[0];
    rng = mulberry32(seed);
    policy = {};
    forecast = { status: "open", pct: null };
    return new Run(scenario, cp, undefined, DIFFICULTY_BONUS[difficulty], roleContextOf(profile, perkIds));
  };

  for (const raw of commands) {
    const cmd = parseCommand(raw);
    if (!cmd) throw new ReplayError("malformed command");
    switch (cmd.type) {
      case "SELECT_PROFILE":
        profile = { ...profile, displayName: cmd.displayName, avatarId: cmd.avatarId, roleId: cmd.roleId };
        break;
      case "SET_SIMULATION_MODE":
        profile = { ...profile, simulationMode: cmd.mode };
        break;
      case "SET_ACTIVE_PERKS":
        perkIds = [...cmd.perkIds];
        break;
      case "START_RUN":
        if (cmd.scenarioId !== scenario.id) throw new ReplayError(`START_RUN for ${cmd.scenarioId}, replaying ${scenario.id}`);
        seed = cmd.seed;
        difficulty = cmd.difficulty;
        run = start(cmd.checkpointId);
        break;
      case "REWIND_CHECKPOINT":
        if (!run) throw new ReplayError("REWIND_CHECKPOINT before START_RUN");
        run = start(cmd.checkpointId);
        break;
      case "LOCK_FORECAST":
        forecast = { status: "locked", pct: Math.round(Math.max(0, Math.min(100, cmd.pct))) };
        break;
      case "SKIP_FORECAST":
        forecast = { status: "skipped", pct: null };
        break;
      case "COMMIT_TURN": {
        const r = run;
        if (!r || r.finished) throw new ReplayError("COMMIT_TURN with no running run");
        if (cmd.turn !== r.nextTurn) throw new ReplayError(`COMMIT_TURN ${cmd.turn}, expected ${r.nextTurn}`);
        policy = { ...policy, [cmd.turn]: { moves: [...cmd.moves], tokensAgainst: { ...cmd.tokensAgainst } } };
        r.step(cmd.turn, policy, rng);
        if (forecast.status === "open") forecast = { status: "skipped", pct: null };
        break;
      }
      case "ATTEMPT_KILL_PITCH": {
        const t = run?.turns.find((x) => x.turn === cmd.turn);
        if (!t?.review) throw new ReplayError(`ATTEMPT_KILL_PITCH on turn ${cmd.turn} with no kill review`);
        break;
      }
      case "REVIEW_CONCEPT":
        reviewedConcepts.push(cmd.conceptId);
        break;
      default:
        // GS-801 Blind Chair commands never change the run: masking is presentation only.
        break;
    }
  }
  return { run, profile, perkIds, forecast, reviewedConcepts, fingerprint: runFingerprint(run) };
}
