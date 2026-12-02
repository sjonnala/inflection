// @vitest-environment jsdom
// GS-702 UI: the top-nav Rank + XP pill, the Profile / Progression modal (slot switcher, Export / Import JSON, rank
// bar, perks selector, 5-pillar mastery tree), the Post-Mortem XP breakdown, the Screen 4 perk term and the ?dev=1
// Bug Snapshot progression block. Every run is driven through the real store.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { SCENARIO_REGISTRY } from "../data/registry";
import { CONCEPTS } from "../domain/kb";
import { STORAGE_KEY, type KeyValueStore } from "../state/persistence";
import { devJump } from "../state/playDriver";
import { hand } from "../state/selectors";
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
/** Reaches Director (405 XP) honestly: the first review of 27 concepts through the store's own action. */
const reachDirector = (store: GameStore): void => act(() => { for (const c of CONCEPTS.slice(0, 27)) store.actions.reviewConcept(c.id); });
const openProgression = (): void => {
  fireEvent.click(screen.getByTestId("nav-profile"));
  fireEvent.click(screen.getByTestId("profile-tab-progression"));
};

beforeEach(() => setUrl(""));
afterEach(() => {
  cleanup();
  setUrl("");
  vi.restoreAllMocks();
});

describe("GS-702 top-nav Rank + XP pill", () => {
  it("shows name, rank and XP, and updates when XP is earned", () => {
    const store = mountApp();
    const pill = screen.getByTestId("nav-profile");
    expect(pill.getAttribute("aria-label")).toBe("Operator · Associate · 0 XP");
    expect(screen.getByTestId("nav-rank").textContent).toBe("Associate · 0 XP");
    reachDirector(store);
    expect(screen.getByTestId("nav-rank").textContent).toBe("Director · 405 XP");
  });
});

describe("GS-702 Progression tab", () => {
  it("shows the rank bar, locked perks, and equips an unlocked perk", () => {
    const store = mountApp();
    openProgression();
    expect(screen.getByTestId("progression-panel")).toBeTruthy();
    expect(screen.getByTestId("rank-title").textContent).toBe("Associate");
    expect(screen.getByTestId("rank-next").textContent).toContain("400 XP to Director");
    const perk = screen.getByTestId("perk-stage_gate_discipline") as HTMLButtonElement;
    expect(perk.disabled).toBe(true);
    expect(perk.textContent).toContain("Unlocks at Director");
    reachDirector(store);
    expect(screen.getByTestId("rank-title").textContent).toBe("Director");
    expect(perk.disabled).toBe(false);
    fireEvent.click(perk);
    expect(perk.getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByTestId("perk-board_whisperer") as HTMLButtonElement).disabled).toBe(true);
    expect(store.getState().save.slots["slot-1"].progression.activePerkIds).toEqual(["stage_gate_discipline"]);
  });

  it("renders the 5-pillar mastery tree with 104 concepts and live counts", () => {
    const store = mountApp();
    openProgression();
    for (const p of ["P1", "P2", "P3", "P4", "P5"]) expect(screen.getByTestId(`mastery-${p}`)).toBeTruthy();
    expect(document.querySelectorAll(".mastery-cells .mastery-cell")).toHaveLength(104);
    expect(screen.getByTestId("mastery-overall").textContent).toContain("0 reviewed");
    reachDirector(store);
    expect(screen.getByTestId("mastery-overall").textContent).toContain("27 reviewed");
    expect(document.querySelectorAll(".mastery-cells .mastery-cell--reviewed")).toHaveLength(27);
  });

  it("switches between isolated slots and shows each slot's name in the pill", () => {
    const store = mountApp();
    act(() => store.actions.setDisplayName("Slot One Exec"));
    openProgression();
    fireEvent.click(screen.getByTestId("slot-slot-2"));
    expect(store.getState().save.activeSlotId).toBe("slot-2");
    expect(screen.getByTestId("slot-slot-2").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("nav-profile").textContent).toContain("Operator");
    expect(within(screen.getByTestId("slot-slot-1")).getByText("Slot One Exec")).toBeTruthy();
    expect(within(screen.getByTestId("slot-slot-3")).getByText("Empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("slot-slot-1"));
    expect(screen.getByTestId("nav-profile").textContent).toContain("Slot One Exec");
  });

  it("exports the active slot as a JSON download", () => {
    const store = mountApp();
    reachDirector(store);
    const created: Blob[] = [];
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn((b: Blob) => { created.push(b); return "blob:x"; }), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    openProgression();
    fireEvent.click(screen.getByTestId("slot-export"));
    expect(created).toHaveLength(1);
    expect(created[0].type).toBe("application/json");
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("imports a valid profile file into the active slot and rejects a bad one", async () => {
    const source = createGameStore(memStore());
    source.actions.setDisplayName("Imported Chair");
    for (const c of CONCEPTS.slice(0, 30)) source.actions.reviewConcept(c.id);
    const json = source.actions.exportSlotJson();

    const kv = memStore();
    const store = mountApp(createGameStore(kv));
    openProgression();
    fireEvent.click(screen.getByTestId("slot-slot-2"));
    const input = screen.getByTestId("slot-import") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["{oops"], "bad.json", { type: "application/json" })] } });
    await waitFor(() => expect(screen.getByTestId("slot-message").textContent).toContain("not valid JSON"));
    expect(store.getState().save.slots["slot-2"].progression.totalXp).toBe(0);
    fireEvent.change(screen.getByTestId("slot-import"), { target: { files: [new File([json], "good.json", { type: "application/json" })] } });
    await waitFor(() => expect(screen.getByTestId("slot-message").textContent).toContain("imported"));
    expect(store.getState().save.slots["slot-2"].progression.totalXp).toBe(450);
    expect(screen.getByTestId("nav-profile").textContent).toContain("Imported Chair");
    expect(JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}").slots["slot-2"].profile.displayName).toBe("Imported Chair");
  });
});

describe("GS-702 Post-Mortem XP breakdown", () => {
  it("itemizes the run's XP with a rank-up callout, and pays nothing for the identical run again", () => {
    const store = mountApp();
    act(() => { devJump(store, "nokia", "postmortem"); });
    const card = screen.getByTestId("run-xp");
    expect(within(card).getByTestId("run-xp-turns")).toBeTruthy();
    expect(within(card).getByTestId("run-xp-decision_quality")).toBeTruthy();
    expect(within(card).getByTestId("run-xp-survival").textContent).toContain("+150");
    expect(within(card).getByTestId("run-xp-first_completion").textContent).toContain("+75");
    const total = store.getState().runXp?.awarded ?? 0;
    expect(screen.getByTestId("run-xp-total").textContent).toBe(`+${total.toLocaleString("en-US")} XP`);
    expect(screen.getByTestId("run-xp-rankup").textContent).toContain("Director");
    act(() => { devJump(store, "nokia", "postmortem"); });
    expect(screen.getByTestId("run-xp-total").textContent).toBe("+0 XP");
    expect(screen.getByTestId("run-xp-repeat")).toBeTruthy();
  });
});

describe("GS-702 Screen 4 perk term", () => {
  it("shows the Stage-Gate perk term and reason in the odds band of a run that started with the perk", () => {
    const store = mountApp();
    reachDirector(store);
    act(() => store.actions.togglePerk("stage_gate_discipline"));
    let moveId: string | null = null;
    for (const e of SCENARIO_REGISTRY.filter((x) => x.meta.playable)) {
      act(() => store.actions.openScenario(e.meta.id));
      const m = hand(store.getState()).find((h) => h.affordable && h.move.conceptIds.includes("f502-08-real-options-stage-gate"));
      if (m) {
        moveId = m.move.id;
        break;
      }
    }
    if (!moveId) throw new Error("no affordable turn-1 Stage-Gate move");
    const id = moveId;
    act(() => store.actions.toggleMove(id));
    act(() => { store.actions.resolveTurn(); });
    const card = screen.getByTestId(`resolved-${id}`);
    expect(within(card).getByTestId("odds-perk").textContent).toBe("perk +3");
    expect(within(card).getByTestId("odds-perk-reason").textContent).toContain("Stage-Gate Discipline");
  });
});

describe("GS-702 ?dev=1 Bug Snapshot", () => {
  it("adds the active slot, XP, rank, perks and mastery counts", async () => {
    setUrl("?dev=1");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const store = mountApp();
    reachDirector(store);
    act(() => store.actions.togglePerk("board_whisperer"));
    fireEvent.click(screen.getByTestId("dev-toggle"));
    await act(async () => { fireEvent.click(screen.getByTestId("dev-copy")); });
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as { progression: unknown };
    expect(payload.progression).toEqual({
      activeSlotId: "slot-1", totalXp: 405, rankId: "director", activePerkIds: ["board_whisperer"], masteryCounts: { total: 104, reviewed: 27, applied: 0, mastered: 0 },
    });
    Reflect.deleteProperty(navigator, "clipboard");
  });
});
