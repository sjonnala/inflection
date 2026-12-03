// GS-801: the five Blind Chair overlays, parsed strictly at import time. Each sits beside its real fixture
// (src/data/<id>.json), which it never edits.
import { parseBlindOverlay, type BlindCaseId, type BlindOverlay } from "../../domain/blindChair";
import amazon from "./amazon.json";
import apple from "./apple.json";
import blockbuster from "./blockbuster.json";
import fedex from "./fedex.json";
import nokia from "./nokia.json";

export const BLIND_OVERLAYS: Record<BlindCaseId, BlindOverlay> = {
  blockbuster: parseBlindOverlay(blockbuster),
  nokia: parseBlindOverlay(nokia),
  fedex: parseBlindOverlay(fedex),
  amazon: parseBlindOverlay(amazon),
  apple: parseBlindOverlay(apple),
};

export const getOverlay = (id: BlindCaseId): BlindOverlay => BLIND_OVERLAYS[id];
