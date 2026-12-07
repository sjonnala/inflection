// GS-801: the Blind Chair overlays (five in GS-801, five more in GS-805 Pack #2, the last five in GS-806 Pack #3), parsed strictly at import time. Each sits beside its real fixture
// (src/data/<id>.json), which it never edits.
import { parseBlindOverlay, type BlindCaseId, type BlindOverlay } from "../../domain/blindChair";
import amazon from "./amazon.json";
import airbnb from "./airbnb.json";
import apple from "./apple.json";
import blockbuster from "./blockbuster.json";
import chegg from "./chegg.json";
import duolingo from "./duolingo.json";
import fedex from "./fedex.json";
import glass from "./glass.json";
import netflix from "./netflix.json";
import nokia from "./nokia.json";
import quibi from "./quibi.json";
import reader from "./reader.json";
import stadia from "./stadia.json";
import tesla from "./tesla.json";
import uber from "./uber.json";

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
  reader: parseBlindOverlay(reader),
  glass: parseBlindOverlay(glass),
  stadia: parseBlindOverlay(stadia),
  quibi: parseBlindOverlay(quibi),
  uber: parseBlindOverlay(uber),
};

export const getOverlay = (id: BlindCaseId): BlindOverlay => BLIND_OVERLAYS[id];
