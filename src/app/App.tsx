import { useActions, useGameState } from "./useGameStore";
import { Playbook } from "../views/Playbook";
import { BacktestLab } from "../views/BacktestLab";
import { Lobby } from "../views/Lobby";
import { PostMortem } from "../views/PostMortem";
import { WarRoom } from "../views/WarRoom";
import { PRODUCT_NAME } from "../data/registry";

export function App() {
  const s = useGameState();
  const a = useActions();
  const inPlaybook = s.screen === "playbook";
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><strong>{PRODUCT_NAME}</strong><span className="eyebrow">Executive Backtesting Simulator</span></div>
        <nav className="nav" aria-label="Primary">
          <span className="eyebrow num">seed {s.seed}</span>
          <button type="button" className="chip" aria-pressed={inPlaybook} onClick={inPlaybook ? a.closePlaybook : a.openPlaybook} data-testid="nav-playbook">
            {inPlaybook ? "Close Playbook" : "Playbook"}
          </button>
        </nav>
      </header>
      {s.screen === "lobby" && <Lobby />}
      {s.screen === "war" && <WarRoom />}
      {s.screen === "lab" && <BacktestLab />}
      {s.screen === "review" && <PostMortem />}
      {inPlaybook && <Playbook />}
    </div>
  );
}
