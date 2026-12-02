// @vitest-environment jsdom
// GS-701 UI: the Lobby onboarding panel and Executive Profile picker, the top-nav profile pill, the RPG / Pure
// Benchmark toggle, the Screen 4 role odds breakdown, CONCEPT_REVIEWED on popover open and the ?dev=1 Bug Snapshot
// profile block. Every run is driven through the real store.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { StoreContext } from "../app/useGameStore";
import { ROLE_IDS, type RoleId } from "../domain/character";
import { computeRoleMoveModifier } from "../engine/characterModifiers";
import { STORAGE_KEY, type KeyValueStore } from "../state/persistence";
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

beforeEach(() => setUrl(""));
afterEach(() => {
  cleanup();
  setUrl("");
});

describe("GS-701 Lobby onboarding and profile picker", () => {
  it("shows a compact onboarding panel that never blocks quick play", () => {
    const store = mountApp();
    expect(screen.getByTestId("onboarding")).toBeTruthy();
    expect(screen.queryByTestId("profile-picker")).toBeNull();
    // A case card behind the panel still starts a run straight away.
    fireEvent.click(screen.getByTestId("scenario-netflix"));
    expect(store.getState().screen).toBe("war");
    expect(store.getState().run?.role).toEqual({ roleId: null, mode: "rpg" });
  });

  it("picks an avatar and a role, then hides the panel once both are chosen", () => {
    const kv = memStore();
    const store = mountApp(createGameStore(kv));
    fireEvent.click(screen.getByTestId("onboarding-toggle"));
    const picker = screen.getByTestId("profile-picker");
    expect(within(picker).getAllByRole("button", { name: /./ }).length).toBeGreaterThanOrEqual(6 + 5 + 2);
    fireEvent.click(screen.getByTestId("avatar-noor"));
    expect(screen.getByTestId("avatar-noor").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Turnaround CFO stats").children).toHaveLength(5);
    fireEvent.click(screen.getByTestId("role-contrarian_operator"));
    expect(store.getState().profile).toMatchObject({ avatarId: "noor", roleId: "contrarian_operator" });
    expect(screen.queryByTestId("onboarding")).toBeNull();
    expect(JSON.parse(kv.data.get(STORAGE_KEY) ?? "{}").slots["slot-1"].profile.roleId).toBe("contrarian_operator");
    const types = store.events.getHistory().map((e) => e.type);
    expect(types).toEqual(["AVATAR_SELECTED", "ROLE_CHANGED"]);
  });

  it("dismisses the panel for good", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("onboarding-dismiss"));
    expect(screen.queryByTestId("onboarding")).toBeNull();
    expect(store.getState().save.onboardingDismissed).toBe(true);
  });
});

describe("GS-701 top-nav profile pill and mode toggle", () => {
  it("opens the selector from any screen and toggles RPG / Pure Benchmark", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("amazon"));
    fireEvent.click(screen.getByTestId("nav-profile"));
    expect(screen.getByRole("dialog", { name: "Executive profile" })).toBeTruthy();
    expect(screen.getByTestId("mode-rpg").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("mode-pure_benchmark"));
    expect(store.getState().profile.simulationMode).toBe("pure_benchmark");
    expect(screen.getByTestId("mode-hint").textContent).toContain("exactly 0");
    expect(screen.getByTestId("profile-pending")).toBeTruthy();
    expect(store.events.getHistory().some((e) => e.type === "MODE_CHANGED")).toBe(true);
    fireEvent.click(screen.getByTestId("profile-done"));
    expect(screen.queryByRole("dialog", { name: "Executive profile" })).toBeNull();
    expect(screen.getByTestId("nav-profile").textContent).toContain("Pure Benchmark");
  });

  it("renames the executive from the pill", () => {
    const store = mountApp();
    fireEvent.click(screen.getByTestId("nav-profile"));
    const input = screen.getByTestId("profile-name");
    fireEvent.change(input, { target: { value: "  Chair  of  Record " } });
    fireEvent.blur(input);
    expect(store.getState().profile.displayName).toBe("Chair of Record");
  });
});

/** First affordable turn-1 move of the scenario and a role that moves its odds. */
function moveWithRole(store: GameStore): { moveId: string; roleId: RoleId } {
  for (const card of hand(store.getState()).filter((h) => h.affordable)) {
    const roleId = ROLE_IDS.find((r) => computeRoleMoveModifier(r, card.move, "rpg") !== 0);
    if (roleId) return { moveId: card.move.id, roleId };
  }
  throw new Error("no affordable move with a role modifier");
}

describe("GS-701 Screen 4 role odds breakdown", () => {
  it("adds the role term and its reason in RPG Mode, and shows none in Pure Benchmark", () => {
    const probe = createGameStore(memStore());
    probe.actions.openScenario("netflix");
    const { moveId, roleId } = moveWithRole(probe);

    const store = mountApp();
    act(() => store.actions.selectRole(roleId));
    act(() => store.actions.openScenario("netflix"));
    act(() => store.actions.toggleMove(moveId));
    act(() => { store.actions.resolveTurn(); });
    const card = screen.getByTestId(`resolved-${moveId}`);
    expect(within(card).getByTestId("odds-role").textContent).toMatch(/^role [+-]\d$/);
    expect(within(card).getByTestId("odds-role-reason").textContent).toMatch(/·/);
    cleanup();

    const pure = mountApp();
    act(() => pure.actions.selectRole(roleId));
    act(() => pure.actions.setSimulationMode("pure_benchmark"));
    act(() => pure.actions.openScenario("netflix"));
    act(() => pure.actions.toggleMove(moveId));
    act(() => { pure.actions.resolveTurn(); });
    expect(within(screen.getByTestId(`resolved-${moveId}`)).queryByTestId("odds-role")).toBeNull();
  });
});

describe("GS-701 concept review telemetry", () => {
  it("emits CONCEPT_REVIEWED and records REVIEW_CONCEPT when a concept popover opens (not when it closes)", () => {
    const store = mountApp();
    act(() => store.actions.openScenario("netflix"));
    const pill = document.querySelector(".pill button");
    expect(pill).not.toBeNull();
    if (!pill) return;
    const id = pill.textContent ?? "";
    fireEvent.click(pill);
    expect(screen.getByTestId("concept-popover")).toBeTruthy();
    fireEvent.click(pill);
    const reviewed = store.events.getHistory().filter((e) => e.type === "CONCEPT_REVIEWED");
    expect(reviewed).toHaveLength(1);
    expect(reviewed[0].payload).toEqual({ conceptId: id });
    expect(store.commands.getCommands().filter((c) => c.type === "REVIEW_CONCEPT")).toEqual([{ type: "REVIEW_CONCEPT", conceptId: id }]);
  });
});

describe("GS-701 ?dev=1 Bug Snapshot", () => {
  it("includes the profile, simulation mode, event count and command count", async () => {
    setUrl("?dev=1");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const store = mountApp();
    act(() => store.actions.selectAvatar("marcus"));
    act(() => store.actions.selectRole("corporate_gm"));
    act(() => store.actions.openScenario("tesla"));
    fireEvent.click(screen.getByTestId("dev-toggle"));
    await act(async () => { fireEvent.click(screen.getByTestId("dev-copy")); });
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as {
      profile: { avatarId: string; roleId: string }; simulationMode: string; runRole: unknown; eventCount: number; commandCount: number;
    };
    expect(payload.profile).toMatchObject({ avatarId: "marcus", roleId: "corporate_gm" });
    expect(payload.simulationMode).toBe("rpg");
    expect(payload.runRole).toEqual({ roleId: "corporate_gm", mode: "rpg" });
    expect(payload.eventCount).toBe(store.events.getHistory().length);
    expect(payload.commandCount).toBe(store.commands.size);
    expect(payload.commandCount).toBeGreaterThanOrEqual(3);
    Reflect.deleteProperty(navigator, "clipboard");
  });
});
