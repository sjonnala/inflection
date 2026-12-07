// GS-801: the Blind Chair overlays (five in GS-801, five more in GS-805 Pack #2), parsed strictly at import time. Each sits beside its real fixture
// (src/data/<id>.json), which it never edits.
import { parseBlindOverlay, type BlindCaseId, type BlindOverlay } from "../../domain/blindChair";
import amazon from "./amazon.json";
import airbnb from "./airbnb.json";
import apple from "./apple.json";
import blockbuster from "./blockbuster.json";
import chegg from "./chegg.json";
import duolingo from "./duolingo.json";
import fedex from "./fedex.json";
import netflix from "./netflix.json";
import nokia from "./nokia.json";
import tesla from "./tesla.json";

export const BLIND_OVERLAYS: Record<BlindCaseId, BlindOverlay> = {
  blockbuster: parseBlindOverlay(blockbuster),
  nokia: parseBlindOverlay(nokia),
  fedex: parseBlindOverlay(fedex),
  amazon: parseBlindOverlay(amazon),
  apple: parseBlindOverlay(apple),
  chegg: parseBlindOverlay(chegg),
  duolingo: parseBlindOverlay(duolingo),
  netflix: parseBlindOverlay(netflix),
  tesla: parseBlindOverlay(tesla),
  airbnb: parseBlindOverlay(airbnb),
};

export const getOverlay = (id: BlindCaseId): BlindOverlay => BLIND_OVERLAYS[id];
