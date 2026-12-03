// GS-801: Blind Chair and Identifying Industries commands for the GS-701 command log. Every one is telemetry for the
// replay: replayRunCommands accepts them and changes nothing, because none of them touches Run.step (masking is
// presentation only, and the bench, stance, flags and drill never feed the engine). Pure, never throws.
import { isBlindCaseId, type BlindCaseId, type EthicsReason, type Posture, type Recognition } from "../domain/blindChair";
import { isEthicsReason, isPosture, isRecognition } from "../domain/blindSession";
import { isCrossExamId, isPanelSeatId, type CrossExamId, type PanelSeatId } from "../domain/panel";
import { isAccrualOptionId, type AccrualOptionId } from "./accrualLedger";
import { isForensicToolId, type ForensicToolId } from "./forensics";

export type BlindCommand =
  | { type: "START_BLIND_RUN"; caseId: BlindCaseId }
  | { type: "ANSWER_RECOGNITION"; recognition: Recognition }
  | { type: "LOCK_STANCE"; posture: Posture; pct: number; hash: string }
  | { type: "REFORECAST"; checkpointId: string; pct: number }
  | { type: "RUN_FORENSIC_TOOL"; toolId: ForensicToolId; turn: number }
  | { type: "FLAG_ETHICS"; turn: number; reason: EthicsReason }
  | { type: "PLACE_IDENTITY_BET"; guess: string }
  | { type: "CHECK_LINEUP"; guesses: Record<string, string> }
  // GS-802: C-Suite Panel cross-examination and the Accrual Reversal Ledger's quarter-end close. Both read or annotate
  // the run and never feed Run.step, so replay accepts them and changes nothing.
  | { type: "CROSS_EXAMINE"; seatId: PanelSeatId; questionId: CrossExamId; turn: number }
  | { type: "CHOOSE_ACCRUAL"; turn: number; optionId: AccrualOptionId };

export type BlindCommandType = BlindCommand["type"];
export const BLIND_COMMAND_TYPES: readonly BlindCommandType[] = [
  "START_BLIND_RUN", "ANSWER_RECOGNITION", "LOCK_STANCE", "REFORECAST", "RUN_FORENSIC_TOOL", "FLAG_ETHICS", "PLACE_IDENTITY_BET", "CHECK_LINEUP",
  "CROSS_EXAMINE", "CHOOSE_ACCRUAL",
];

const isPct = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Parses one Blind Chair command (a fresh copy) or returns null. */
export function parseBlindCommand(v: Record<string, unknown>): BlindCommand | null {
  switch (v.type) {
    case "START_BLIND_RUN":
      return typeof v.caseId === "string" && isBlindCaseId(v.caseId) ? { type: "START_BLIND_RUN", caseId: v.caseId } : null;
    case "ANSWER_RECOGNITION":
      return isRecognition(v.recognition) ? { type: "ANSWER_RECOGNITION", recognition: v.recognition } : null;
    case "LOCK_STANCE":
      return isPosture(v.posture) && isPct(v.pct) && isStr(v.hash) ? { type: "LOCK_STANCE", posture: v.posture, pct: v.pct, hash: v.hash } : null;
    case "REFORECAST":
      return isStr(v.checkpointId) && isPct(v.pct) ? { type: "REFORECAST", checkpointId: v.checkpointId, pct: v.pct } : null;
    case "RUN_FORENSIC_TOOL":
      return isForensicToolId(v.toolId) && isInt(v.turn) ? { type: "RUN_FORENSIC_TOOL", toolId: v.toolId, turn: v.turn } : null;
    case "FLAG_ETHICS":
      return isInt(v.turn) && isEthicsReason(v.reason) ? { type: "FLAG_ETHICS", turn: v.turn, reason: v.reason } : null;
    case "PLACE_IDENTITY_BET":
      return isStr(v.guess) ? { type: "PLACE_IDENTITY_BET", guess: v.guess } : null;
    case "CHECK_LINEUP": {
      const g = v.guesses;
      if (typeof g !== "object" || g === null || Array.isArray(g)) return null;
      const entries = Object.entries(g as Record<string, unknown>);
      if (!entries.every(([, x]) => typeof x === "string")) return null;
      return { type: "CHECK_LINEUP", guesses: Object.fromEntries(entries) as Record<string, string> };
    }
    case "CROSS_EXAMINE":
      return isPanelSeatId(v.seatId) && isCrossExamId(v.questionId) && isInt(v.turn) ? { type: "CROSS_EXAMINE", seatId: v.seatId, questionId: v.questionId, turn: v.turn } : null;
    case "CHOOSE_ACCRUAL":
      return isInt(v.turn) && isAccrualOptionId(v.optionId) ? { type: "CHOOSE_ACCRUAL", turn: v.turn, optionId: v.optionId } : null;
    default:
      return null;
  }
}
