// GS-802: the store's C-Suite Panel v2 cross-examination and Accrual Reversal Ledger actions, kept apart from
// store.ts so it stays small. Both play through the same narrow context as the Blind Chair slice, so the UI, the SDK
// and the tests run one set of rules. Neither touches Run.step: cross-examination reads the run, and a quarter-end
// choice is a run-scoped record the ledger folds over afterwards.
import { getOverlay } from "../data/blindChair";
import { isCrossExamId, isPanelSeatId, MAX_CROSS_EXAM_PER_TURN, type CrossExamAnswer, type CrossExamId, type PanelSeatId } from "../domain/panel";
import { ACCRUAL_OPTIONS, isAccrualOptionId, pendingEvent, pressureEvents, type AccrualEntry, type AccrualOptionId } from "../engine/accrualLedger";
import { crossExamine } from "../engine/panelEngine";
import { blindGate, type BlindContext } from "./blindChairSlice";
import { askedThisTurn, panelFacts } from "./panelSelectors";

export interface BoardroomActions {
  /** Puts one of the three questions to one seat; three per turn across the panel, one per seat-question pair. */
  crossExamine(seatId: PanelSeatId, questionId: CrossExamId): CrossExamAnswer | null;
  /** Books the open quarter-end choice (Blind Chair only, once per event, before its turn resolves). */
  chooseAccrual(optionId: AccrualOptionId): AccrualEntry | null;
}

export function createBoardroomActions(ctx: BlindContext): BoardroomActions {
  const refuse = (notice: string): null => {
    ctx.set({ notice });
    return null;
  };
  return {
    crossExamine(seatId, questionId) {
      const s = ctx.get();
      const run = s.run;
      if (!run || run.finished || !isPanelSeatId(seatId) || !isCrossExamId(questionId)) return null;
      const wait = blindGate(s);
      if (wait) return refuse(wait);
      const asked = askedThisTurn(s);
      if (asked.length >= MAX_CROSS_EXAM_PER_TURN) return refuse(`Three cross-examination questions per turn.`);
      if (asked.some((a) => a.seatId === seatId && a.questionId === questionId)) return null;
      const caseId = s.scenarioId ?? run.scenario.id;
      const ans = crossExamine(run, caseId, panelFacts(s), seatId, questionId, s.selected);
      ctx.record({ type: "CROSS_EXAMINE", seatId, questionId, turn: run.nextTurn });
      ctx.emit("PANEL_CROSS_EXAMINED", { scenarioId: caseId, seatId, questionId, turn: run.nextTurn, left: MAX_CROSS_EXAM_PER_TURN - asked.length - 1 });
      ctx.set({ panel: { turn: run.nextTurn, asked: [...asked, ans] }, notice: null });
      return ans;
    },
    chooseAccrual(optionId) {
      const s = ctx.get();
      const run = s.run;
      const b = s.blind;
      if (!run || !b || run.finished || !isAccrualOptionId(optionId)) return null;
      const wait = blindGate(s);
      if (wait) return refuse(wait);
      const ev = pendingEvent(pressureEvents(getOverlay(b.caseId), run.checkpoint.turn, run.scenario.turns), s.accruals, run.nextTurn);
      if (!ev) return null;
      const entry: AccrualEntry = { eventIndex: ev.index, turn: ev.turn, optionId };
      ctx.record({ type: "CHOOSE_ACCRUAL", turn: ev.turn, optionId });
      ctx.emit("ACCRUAL_CHOSEN", { caseId: b.caseId, turn: ev.turn, optionId, aggressive: ACCRUAL_OPTIONS[optionId].aggressive });
      ctx.set({ accruals: [...s.accruals, entry], notice: null });
      return entry;
    },
  };
}
