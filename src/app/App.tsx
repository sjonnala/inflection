import { useGameState } from "./useGameStore";
import { BacktestLab } from "../views/BacktestLab";
import { Lobby } from "../views/Lobby";
import { PostMortem } from "../views/PostMortem";
import { WarRoom } from "../views/WarRoom";
import { PRODUCT_NAME } from "../data/registry";

export function App() {
  const s = useGameState();
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><strong>{PRODUCT_NAME}</strong><span className="eyebrow">Executive Backtesting Simulator</span></div>
        <span className="eyebrow num">seed {s.seed}</span>
      </header>
      {s.screen === "lobby" && <Lobby />}
      {s.screen === "war" && <WarRoom />}
      {s.screen === "lab" && <BacktestLab />}
      {s.screen === "review" && <PostMortem />}
    </div>
  );
}
