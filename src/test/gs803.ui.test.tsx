// @vitest-environment jsdom
// GS-803 UI: the Lobby hero's Daily Tape 60-second entry, the widened pre-lock probability input, the two new cases on
// the Lobby, and the live a500-16 chip on the Forensic Bench concept list. Layout checks here are jsdom-only (class
// and CSS-rule level); the 1440x900 and 390x844 no-clip checks need a browser pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { BLIND_OVERLAYS } from "../data/blindChair";
import { FORENSIC_SCORES_CONCEPT_ID } from "../engine/forensics";
import type { KeyValueStore } from "../state/persistence";
import { createGameStore, type GameStore } from "../state/store";

function memStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(): GameStore {
  const store = createGameStore(memStore(), () => new Date(2026, 11, 3, 9, 30));
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const css = readFileSync(join(__dirname, "..", "styles", "app.css"), "utf8");
const rule = (selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

afterEach(() => cleanup());

describe("GS-803 Lobby hero Daily Tape entry", () => {
  it("leads with the 60-second blind forecast and says what the call is before it is played", () => {
    mountApp();
    expect(screen.getByTestId("lobby-daily").textContent).toBe("Daily Tape · 60-second blind forecast");
    expect(screen.getByTestId("lobby-daily-note").textContent).toMatch(/sealed call, scored by REAL Brier/);
  });
  it("shows both AI-era cases on the Archive with their track labels", () => {
    mountApp();
    expect(within(screen.getByTestId("scenario-chegg")).getByText(/Turnaround Case/)).toBeTruthy();
    expect(within(screen.getByTestId("scenario-duolingo")).getByText(/Contrarian Gauntlet/)).toBeTruthy();
  });
});

describe("GS-803 Daily Tape probability input", () => {
  it("accepts 0 to 100 in a number input that keeps its own width beside the slider", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("lobby-daily"));
    expect(store.getState().screen).toBe("tape");
    const input = screen.getByTestId("daily-pct") as HTMLInputElement;
    expect(input.classList.contains("blind-pct__num")).toBe(true);
    expect([input.min, input.max, input.type]).toEqual(["0", "100", "number"]);
    fireEvent.change(input, { target: { value: "100" } });
    expect(input.value).toBe("100");
  });
  it("reserves three digits plus the spinbutton in the stylesheet, with tokens only", () => {
    const r = rule(".blind-pct__num");
    expect(r).toMatch(/flex: 0 0 auto/);
    expect(r).toMatch(/width: calc\(4ch \+ var\(--gs-space-6\)/);
    expect(r).toMatch(/min-width: calc\(4ch/);
    expect(r).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
});

describe("GS-803 Forensic Bench concept chip", () => {
  it("shows the live a500-16 chip on the bench once the stance is sealed", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("lobby-view-archive"));
    fireEvent.click(screen.getByTestId("blind-toggle"));
    const slug = BLIND_OVERLAYS.blockbuster.codename.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    fireEvent.click(screen.getByTestId(`blind-dossier-${slug}`));
    fireEvent.click(screen.getByTestId("gate-no"));
    fireEvent.click(screen.getByTestId("posture-pivot"));
    fireEvent.click(screen.getByTestId("stance-lock"));
    expect(store.getState().blind?.stance).toBeTruthy();
    expect(screen.getByRole("button", { name: FORENSIC_SCORES_CONCEPT_ID })).toBeTruthy();
  });
});
