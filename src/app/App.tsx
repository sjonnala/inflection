import { useEffect, useState } from "react";
import type { GameActions } from "../state/store";
import { useActions, useGameState } from "./useGameStore";
import { Playbook } from "../views/Playbook";
import { BacktestLab } from "../views/BacktestLab";
import { Lobby } from "../views/Lobby";
import { PostMortem } from "../views/PostMortem";
import { WarRoom } from "../views/WarRoom";
import { PRODUCT_NAME } from "../data/registry";
import { isDevMode } from "../state/playDriver";
import { DevJumpBar } from "../views/DevJumpBar";
import { ProfilePill } from "../views/ProfilePicker";
import { CodexDrawer } from "../views/CodexDrawer";
import { IndustryLineup } from "../views/IndustryLineup";
import { DailyTape } from "../views/DailyTape";
import { dailyBadge } from "../state/dailyTapeSlice";

/** GS-501: the Dev Jump Bar exists only when the URL carries ?dev=1; read per mount, never stored. */
function devEnabled(): boolean {
  return typeof window !== "undefined" && isDevMode(window.location.search);
}

/**
 * GS-805: a ?blind=<alias>&role=<roleId> invite boots straight into Blind Chair once per store, so StrictMode's second
 * effect run (and any remount) never reopens the dossier over a run already in progress.
 */
const launchedStores = new WeakSet<GameActions>();
function useBlindLinkLaunch(a: GameActions): void {
  useEffect(() => {
    if (typeof window === "undefined" || launchedStores.has(a)) return;
    launchedStores.add(a);
    a.launchBlindLink(window.location.search);
  }, [a]);
}

export function App() {
  const s = useGameState();
  const a = useActions();
  useBlindLinkLaunch(a);
  const inPlaybook = s.screen === "playbook";
  const inDrill = s.screen === "drill";
  const inTape = s.screen === "tape";
  const tape = dailyBadge(s);
  const [dev] = useState(devEnabled);
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><strong>{PRODUCT_NAME}</strong><span className="eyebrow">Executive Backtesting Simulator</span></div>
        <nav className="nav" aria-label="Primary">
          <span className="eyebrow num">seed {s.seed}</span>
          <ProfilePill />
          <button type="button" className="chip" aria-pressed={inPlaybook} onClick={inPlaybook ? a.closePlaybook : a.openPlaybook} data-testid="nav-playbook">
            {inPlaybook ? "Close Playbook" : "Playbook"}
          </button>
          <button type="button" className="chip" aria-pressed={inTape} onClick={inTape ? a.closeDailyTape : a.openDailyTape} data-testid="nav-daily">
            Daily Tape{tape.streak > 0 && <span className="num chip__count">{tape.streak}</span>}
          </button>
          <button type="button" className="chip" aria-pressed={inDrill} onClick={inDrill ? a.closeDrill : a.openDrill} data-testid="nav-drill">
            Forensic Drill
          </button>
          <button type="button" className="chip" aria-pressed={s.codexOpen} onClick={s.codexOpen ? a.closeCodex : a.openCodex} data-testid="nav-codex">
            Framework Codex
          </button>
        </nav>
      </header>
      {s.screen === "lobby" && <Lobby />}
      {s.screen === "war" && <WarRoom />}
      {s.screen === "lab" && <BacktestLab />}
      {s.screen === "review" && <PostMortem />}
      {inPlaybook && <Playbook />}
      {inDrill && <IndustryLineup />}
      {inTape && <DailyTape />}
      {s.codexOpen && <CodexDrawer />}
      {dev && <DevJumpBar />}
    </div>
  );
}
