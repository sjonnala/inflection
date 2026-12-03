// GS-802 C-Suite Panel v2: five unreliable executive seats, each with a hidden incentive card, and a three-question
// cross-examination budget per turn. Pure data and types: no React, DOM, storage or RNG. Testimony and answers are
// built in src/engine/panelEngine.ts from the run alone, so the same turn always gives the same words.

export const PANEL_SEAT_IDS = ["ceo", "cfo", "general_counsel", "audit_chair", "short_seller"] as const;
export type PanelSeatId = (typeof PANEL_SEAT_IDS)[number];
export const isPanelSeatId = (v: unknown): v is PanelSeatId => typeof v === "string" && (PANEL_SEAT_IDS as readonly string[]).includes(v);

export const CROSS_EXAM_IDS = ["downside", "accounting", "incentive"] as const;
export type CrossExamId = (typeof CROSS_EXAM_IDS)[number];
export const isCrossExamId = (v: unknown): v is CrossExamId => typeof v === "string" && (CROSS_EXAM_IDS as readonly string[]).includes(v);

/** The three questions a player may put to any seat, worded as the button reads. */
export const CROSS_EXAM_LABEL: Record<CrossExamId, string> = {
  downside: "Stress-test your downside",
  accounting: "What accounting assumption is this relying on?",
  incentive: "Where does your incentive conflict with long-term value?",
};

/** Questions per turn across the whole panel. */
export const MAX_CROSS_EXAM_PER_TURN = 3;

export interface PanelSeatDef {
  id: PanelSeatId;
  title: string;
  /** One line on what the seat is for, shown under its name. */
  remit: string;
}

export const PANEL_SEATS: Record<PanelSeatId, PanelSeatDef> = {
  ceo: { id: "ceo", title: "Chief Executive", remit: "Owns the plan and the story the market hears." },
  cfo: { id: "cfo", title: "Chief Financial Officer", remit: "Owns the cash, the forecast and the quarter." },
  general_counsel: { id: "general_counsel", title: "General Counsel", remit: "Owns disclosure, liability and what can be said in public." },
  audit_chair: { id: "audit_chair", title: "Audit Committee Chair", remit: "Owns the numbers' integrity on behalf of the board." },
  short_seller: { id: "short_seller", title: "Short Seller", remit: "An outside voice who profits if the stock falls." },
};

/**
 * What a seat is really optimizing for. Hidden while a Blind Chair run is live and until the reveal reaches step 4
 * (translation); in an open run it shows once the run is over, and the Post-Mortem Panel Scorecard can toggle it.
 */
export interface IncentiveCard {
  id: string;
  seatId: PanelSeatId;
  agenda: string;
  compensationBias: string;
  blindSpot: string;
  /** What the seat concedes under the incentive question: a direction, never the card itself. */
  tell: string;
}

/** Three cards per seat; a case and seat always draw the same one (see incentiveCardFor). */
export const INCENTIVE_CARDS: Record<PanelSeatId, readonly IncentiveCard[]> = {
  ceo: [
    { id: "ceo-legacy", seatId: "ceo", agenda: "Be remembered for the bold pivot.", compensationBias: "Equity grants vest on a share-price target three years out.", blindSpot: "Treats every setback as a messaging problem.", tell: "I will admit a bold story pays me more than a quiet fix does." },
    { id: "ceo-tenure", seatId: "ceo", agenda: "Keep the job through the next board cycle.", compensationBias: "Bonus pays on hitting the plan the board approved.", blindSpot: "Defends the plan long after the evidence turns.", tell: "I am paid on the plan we promised, so changing course costs me first." },
    { id: "ceo-empire", seatId: "ceo", agenda: "Grow the scope of the business, whatever the return.", compensationBias: "Pay scales with revenue and headcount, not with return on capital.", blindSpot: "Counts growth as value even when it earns below its cost of capital.", tell: "Bigger is rewarded where I sit, I won't pretend otherwise." },
  ],
  cfo: [
    { id: "cfo-quarter", seatId: "cfo", agenda: "Never miss consensus on my watch.", compensationBias: "Bonus pays on quarterly earnings per share against guidance.", blindSpot: "Underweights anything that pays off after this fiscal year.", tell: "The quarter is how I am scored, so I lean toward what lands inside it." },
    { id: "cfo-rating", seatId: "cfo", agenda: "Protect the balance sheet and the credit line.", compensationBias: "Scored on liquidity and the cost of debt.", blindSpot: "Would rather starve a winner than fund a loser.", tell: "I am judged on cash in the bank, so I discount upside I cannot bank." },
    { id: "cfo-exit", seatId: "cfo", agenda: "Position the company for a sale.", compensationBias: "A change-of-control payout triggers on an acquisition.", blindSpot: "Prizes clean-looking numbers over durable ones.", tell: "A tidy income statement helps me in ways that are not all about this company's next decade." },
  ],
  general_counsel: [
    { id: "gc-liability", seatId: "general_counsel", agenda: "Keep the company out of court and out of the press.", compensationBias: "Reviewed on litigation and regulatory exposure avoided.", blindSpot: "Reads every bold move as legal risk first.", tell: "Nobody ever rewarded me for a risk that paid off, only blamed me for one that did not." },
    { id: "gc-ceo", seatId: "general_counsel", agenda: "Stay close to the chief executive.", compensationBias: "Reports to the CEO, who sets the bonus.", blindSpot: "Softens bad news on its way up.", tell: "My reviewer is the person whose plan you are testing, take that as you will." },
    { id: "gc-process", seatId: "general_counsel", agenda: "Make every decision defensible on paper.", compensationBias: "Scored on clean audits of the decision record.", blindSpot: "Confuses a documented process with a good decision.", tell: "I care more that the decision is defensible than that it is right." },
  ],
  audit_chair: [
    { id: "ac-reputation", seatId: "audit_chair", agenda: "Protect a reputation that sits on several boards.", compensationBias: "Paid a flat fee; the downside is a scandal with their name on it.", blindSpot: "Catches accounting risk, misses strategic drift.", tell: "My exposure is to a restatement, not to a missed opportunity." },
    { id: "ac-collegial", seatId: "audit_chair", agenda: "Keep the board collegial.", compensationBias: "Re-nominated by the same board they would have to challenge.", blindSpot: "Waits for certainty before pressing management.", tell: "Pressing management too hard has a cost for me around this table." },
    { id: "ac-rules", seatId: "audit_chair", agenda: "Hold the line on accounting policy.", compensationBias: "Judged by the auditor's opinion and the regulator's letters.", blindSpot: "Treats compliant numbers as true numbers.", tell: "If it passes the audit I tend to stop asking." },
  ],
  short_seller: [
    { id: "ss-position", seatId: "short_seller", agenda: "Make the short position pay.", compensationBias: "Profits only when the share price falls.", blindSpot: "Every fact reads as a crack in the story.", tell: "I make money if you fail, and nobody here knows how big my position is." },
    { id: "ss-catalyst", seatId: "short_seller", agenda: "Force a catalyst before the borrow cost bites.", compensationBias: "Pays a daily fee to stay short; time is the enemy.", blindSpot: "Overstates how soon bad news will land.", tell: "I need this to break soon, which colors how close I say the edge is." },
    { id: "ss-reputation", seatId: "short_seller", agenda: "Build a name for calling frauds early.", compensationBias: "Fund inflows follow a public win.", blindSpot: "Sees concealment where there is only bad luck.", tell: "A loud call helps my fund raise, right or wrong." },
  ],
};

/** One seat's testimony for the turn in front of the player. Sentences cite only run facts; concepts are validated. */
export interface SeatTestimony {
  seatId: PanelSeatId;
  title: string;
  position: "press" | "hold" | "cut";
  recommendedMoveId: string | null;
  sentences: string[];
  conceptIds: string[];
}

export interface CrossExamAnswer {
  seatId: PanelSeatId;
  questionId: CrossExamId;
  turn: number;
  sentences: string[];
  conceptIds: string[];
}

/** Run-scoped cross-examination state: the turn it belongs to and the answers given on it. */
export interface PanelState {
  turn: number;
  asked: CrossExamAnswer[];
}

export const emptyPanelState = (): PanelState => ({ turn: 0, asked: [] });
