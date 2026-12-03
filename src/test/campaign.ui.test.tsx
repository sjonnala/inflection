// @vitest-environment jsdom
// GS-703 UI: the Lobby Campaign Journey | Archive / Free Play switch, locked Acts and the Free Play toggle, the War Room
// Quests strip, Post-Mortem Quest Results and the Framework Codex drawer (filters, search, +15 XP on first open).
// Every run is driven through the real store.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { CONCEPTS } from "../domain/kb";
import { STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { devJump } from "../state/playDriver";
import { createGameStore, type GameStore } from "../state/store";

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function mountApp(store: GameStore = createGameStore(memStore())): GameStore {
  render(createElement(StoreContext.Provider, { value: store }, createElement(App)));
  return store;
}
const setUrl = (search: string): void => window.history.replaceState(null, "", `/inflection/${search}`);
const xp = (store: GameStore): number => store.getState().save.slots[store.getState().save.activeSlotId].progression.totalXp;

beforeEach(() => setUrl(""));
afterEach(() => {
  cleanup();
  setUrl("");
});

describe("GS-703 Lobby view switch", () => {
  it("lands on Archive / Free Play with all 15 cases, track filters and search intact", () => {
    mountApp();
    expect(screen.getByTestId("lobby-view-archive").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("track-all").textContent).toContain("(15)");
    expect(screen.getByTestId("lobby-result-count").textContent).toBe("15 of 15");
    expect(screen.queryByTestId("campaign-journey")).toBeNull();
    fireEvent.change(screen.getByTestId("lobby-search"), { target: { value: "Nokia" } });
    expect(screen.getByTestId("lobby-result-count").textContent).toBe("1 of 15");
  });

  it("shows Acts I-III with counters, the unlock requirement and locked cards in the Campaign Journey", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("lobby-view-campaign"));
    expect(store.getState().lobbyView).toBe("campaign");
    expect(screen.getByTestId("campaign-journey")).toBeTruthy();
    expect(screen.queryByTestId("lobby-search")).toBeNull();
    expect(screen.getByTestId("act-count-act-1").textContent).toBe("0 / 3");
    expect(screen.getByTestId("act-count-act-2").textContent).toBe("0 / 6");
    expect(screen.getByTestId("act-count-act-3").textContent).toBe("0 / 6");
    expect(screen.getByTestId("act-gate-act-2").textContent).toContain("Win 2 Act I cases or reach 400 XP");
    expect(screen.getByTestId("campaign-reader").getAttribute("aria-disabled")).toBe("false");
    const nokia = screen.getByTestId("campaign-nokia");
    expect(nokia.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(nokia);
    expect(store.getState().screen).toBe("lobby");
    expect(store.getState().run).toBeNull();
    fireEvent.click(screen.getByTestId("campaign-quibi"));
    expect(store.getState().screen).toBe("war");
    expect(store.getState().scenarioId).toBe("quibi");
  });

  it("opens every Act with one click on Unlock Free Play, and persists it for the slot", () => {
    const kv = memStore();
    const store = mountApp(createGameStore(kv));
    fireEvent.click(screen.getByTestId("lobby-view-campaign"));
    const toggle = screen.getByTestId("free-play-toggle");
    expect(toggle.textContent).toBe("Unlock Free Play");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.textContent).toBe("Free Play on");
    expect(screen.getByTestId("campaign-tesla").getAttribute("aria-disabled")).toBe("false");
    expect(within(screen.getByTestId("act-act-3")).getByText("Free Play")).toBeTruthy();
    expect(JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}").slots["slot-1"].campaign.freePlayUnlocked).toBe(true);
    fireEvent.click(screen.getByTestId("campaign-tesla"));
    expect(store.getState().scenarioId).toBe("tesla");
  });

  it("credits real wins and opens Act II once earned", () => {
    const store = mountApp();
    act(() => { devJump(store, "quibi", "postmortem"); });
    act(() => store.actions.goLobby());
    fireEvent.click(screen.getByTestId("lobby-view-campaign"));
    expect(screen.getByTestId("act-count-act-1").textContent).toBe("1 / 3");
    expect(screen.queryByTestId("act-gate-act-2")).toBeNull();
    expect(screen.getByTestId("campaign-nokia").getAttribute("aria-disabled")).toBe("false");
    expect(within(screen.getByTestId("campaign-quibi")).getByText("Won")).toBeTruthy();
  });

  it("bypasses every lock under ?dev=1", () => {
    setUrl("?dev=1");
    mountApp();
    fireEvent.click(screen.getByTestId("lobby-view-campaign"));
    expect(screen.getByTestId("campaign-apple").getAttribute("aria-disabled")).toBe("false");
    expect(screen.getByTestId("free-play-toggle").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("GS-703 War Room Quests strip and Post-Mortem Quest Results", () => {
  it("shows the run's 3 quests live, then their final results and XP", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("scenario-nokia"));
    const strip = screen.getByTestId("quest-strip");
    expect(within(strip).getByTestId("quest-survive_kill_review").getAttribute("data-status")).toBe("active");
    expect(within(strip).getByTestId("quest-sponsor_shield")).toBeTruthy();
    expect(within(strip).getByTestId("quest-calibrated_mind").textContent).toContain("lock a forecast");
    act(() => { devJump(store, "nokia", "postmortem"); });
    const results = screen.getByTestId("quest-results");
    expect(within(results).getByTestId("quest-xp-survive_kill_review").textContent).toBe("+100");
    expect(within(results).getByTestId("quest-survive_kill_review").getAttribute("data-status")).toBe("completed");
    expect(within(results).getByTestId("quest-calibrated_mind").getAttribute("data-status")).toBe("failed");
    expect(screen.getByTestId("run-xp-quest").textContent).toContain("+150");
    const total = store.getState().runXp?.awarded ?? 0;
    expect(screen.getByTestId("run-xp-total").textContent).toBe(`+${total.toLocaleString("en-US")} XP`);
  });
});

describe("GS-703 Framework Codex drawer", () => {
  it("opens from the top nav next to Playbook with all 106 concepts, filters by pillar and mastery, and searches", () => {
    mountApp();
    const nav = screen.getByTestId("nav-playbook").parentElement;
    expect(nav && within(nav).getByTestId("nav-codex")).toBeTruthy();
    fireEvent.click(screen.getByTestId("nav-codex"));
    const drawer = screen.getByRole("dialog", { name: "Framework Codex" });
    expect(within(drawer).getByTestId("codex-pillar-all").textContent).toContain("(106)");
    expect(within(drawer).getByTestId("codex-count").textContent).toBe("106 of 106");
    fireEvent.click(within(drawer).getByTestId("codex-pillar-P1"));
    const p1 = CONCEPTS.filter((c) => c.pillarId === "P1").length;
    expect(within(drawer).getByTestId("codex-count").textContent).toBe(`${p1} of 106`);
    fireEvent.click(within(drawer).getByTestId("codex-pillar-all"));
    fireEvent.change(within(drawer).getByTestId("codex-search"), { target: { value: CONCEPTS[10].title } });
    expect(within(drawer).getByTestId(`codex-${CONCEPTS[10].id}`)).toBeTruthy();
    fireEvent.change(within(drawer).getByTestId("codex-search"), { target: { value: "zzz-no-such-concept" } });
    expect(within(drawer).getByTestId("codex-empty")).toBeTruthy();
    fireEvent.change(within(drawer).getByTestId("codex-search"), { target: { value: "" } });
    fireEvent.click(within(drawer).getByTestId("codex-mastery-filter-mastered"));
    expect(within(drawer).getByTestId("codex-count").textContent).toBe("0 of 106");
  });

  it("records a review and pays +15 XP only the first time a concept is opened", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("nav-codex"));
    const c = CONCEPTS[0];
    const head = screen.getByTestId(`codex-toggle-${c.id}`);
    expect(head.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(xp(store)).toBe(15);
    expect(screen.getByTestId(`codex-mastery-${c.id}`).textContent).toBe("Reviewed");
    const link = within(screen.getByTestId(`codex-${c.id}`)).getByText("Open in MBA Business OS") as HTMLAnchorElement;
    expect(link.href).toBe(`https://sjonnala.github.io/mba-business-os/#/concept/${c.id}`);
    expect(store.events.getHistory().filter((e) => e.type === "CONCEPT_REVIEWED").map((e) => e.payload)).toEqual([{ conceptId: c.id }]);
    fireEvent.click(head);
    fireEvent.click(head);
    expect(xp(store)).toBe(15);
    expect(screen.getByTestId("nav-rank").textContent).toBe("Associate · 15 XP");
  });

  it("closes with Escape and the Close button", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("nav-codex"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(store.getState().codexOpen).toBe(false);
    fireEvent.click(screen.getByTestId("nav-codex"));
    fireEvent.click(screen.getByTestId("codex-close"));
    expect(screen.queryByRole("dialog", { name: "Framework Codex" })).toBeNull();
  });
});
