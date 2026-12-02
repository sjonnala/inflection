// Reference plans from the Director-approved dossiers (GS-102 proof.ts, GS-202 policies.ts).
// "historical" is the do-nothing baseline that draws the Real History line.
import type { Policy } from "../domain/types";

export const REFERENCE_POLICIES: Record<string, Record<string, Policy>> = {
  reader: {
    historical: {},
    sourcedStrategy: {
      1: { moves: ["M4"] }, 2: { moves: ["M1"] }, 3: { moves: ["M11"] }, 4: { moves: ["M2"] }, 5: { moves: ["M3", "M12"] },
      6: { moves: ["M5"] }, 7: { moves: ["M7"], tokensAgainst: { "I-opensocial": 1 } }, 8: { moves: ["M8"] },
      9: { moves: ["M9"], tokensAgainst: { "I-buzz": 1 } }, 11: { moves: ["M5"], tokensAgainst: { "I-gplus-pull": 2 } },
      13: { moves: ["M10"], tokensAgainst: { "I-sharing": 1 } }, 15: { moves: ["M12"] },
    },
  },
  quibi: {
    historical: {},
    sourcedStrategy: {
      1: { moves: ["Q5", "Q2", "Q13"] }, 2: { moves: ["Q3", "Q1", "Q10"] }, 3: { moves: ["Q4", "Q8"] },
      4: { moves: ["Q6", "Q11"] }, 5: { moves: ["Q9", "Q7"] }, 6: { moves: ["Q14"] },
    },
  },
  amazon: {
    historical: {},
    timid: { 2: { moves: ["A9", "A10"] }, 3: { moves: ["A11"] }, 4: { moves: ["A6"] }, 5: { moves: ["A5", "A11"] }, 6: { moves: ["A6"] } },
    reckless: { 2: { moves: ["A1", "A12", "A13"] }, 3: { moves: ["A12", "A13"] }, 4: { moves: ["A13"] }, 5: { moves: ["A12"] } },
    sourcedStrategy: {
      2: { moves: ["A1"] }, 3: { moves: ["A3", "A8"] }, 4: { moves: ["A2", "A7"], tokensAgainst: { "I-shrink-fulfillment": 2 } },
      5: { moves: ["A5", "A3"] }, 6: { moves: ["A4", "A6"] }, 7: { moves: ["A4", "A3"] }, 8: { moves: ["A6"] },
    },
  },
  fedex: {
    historical: {},
    timid: { 2: { moves: ["F11", "F6"] }, 3: { moves: ["F12", "F5"] }, 4: { moves: ["F11"] }, 5: { moves: ["F12"] }, 6: { moves: ["F10"] } },
    reckless: { 1: { moves: ["F1"] }, 2: { moves: ["F13", "F14"] }, 3: { moves: ["F13", "F14"] }, 4: { moves: ["F14"] } },
    sourcedStrategy: {
      1: { moves: ["F1", "F7"] }, 2: { moves: ["F2", "F8", "F6"] }, 3: { moves: ["F2", "F5"] },
      4: { moves: ["F3", "F10"] }, 5: { moves: ["F4", "F6"], tokensAgainst: { "I-payload-enforcement": 1 } }, 6: { moves: ["F9", "F10"] }, 7: { moves: ["F8"] },
    },
  },
};

export function historicalPolicy(): Policy {
  return {};
}
