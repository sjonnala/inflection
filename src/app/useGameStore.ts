// The only React touchpoint for the headless store (src/state stays React-free).
import { createContext, useContext, useSyncExternalStore } from "react";
import { createGameStore, type GameActions, type GameState, type GameStore } from "../state/store";

export const defaultStore: GameStore = createGameStore();
export const StoreContext = createContext<GameStore>(defaultStore);

export function useGameState(): GameState {
  const store = useContext(StoreContext);
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useActions(): GameActions {
  return useContext(StoreContext).actions;
}
