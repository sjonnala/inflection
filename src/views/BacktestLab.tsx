import { useMemo } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { FanChart, Histogram, TornadoChart } from "../components/ui/Charts";
import { getEntry } from "../data/registry";
import { DIFFICULTY_BONUS } from "../domain/types";
import { backtest, histogram } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { realHistoryLine } from "../state/selectors";

export function BacktestLab() {
  const s = useGameState();
  const a = useActions();
  const sc = s.run?.scenario;
  const historical = useMemo(
    () => (sc ? backtest(sc, s.checkpointId, REFERENCE_POLICIES[sc.id]?.historical ?? {}, undefined, s.seed, DIFFICULTY_BONUS[s.difficulty]).survivalPct : 0),
    [sc, s.checkpointId, s.seed, s.difficulty],
  );
  if (!sc || !s.scenarioId) return null;
  const names = ["your plan", ...Object.keys(REFERENCE_POLICIES[sc.id] ?? {})];
  const r = s.lab.result;
  return (
    <main className="stack" aria-label="Backtest Lab">
      <div className="row">
        <h2>Backtest Lab · {getEntry(s.scenarioId).meta.name}</h2>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={a.startRun}>New run</Button>
        <Button variant="ghost" size="sm" onClick={a.goLobby}>Lobby</Button>
      </div>
      <div className="lab">
        <section className="panel stack">
          <div className="row" role="group" aria-label="Plan">
            {names.map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={s.lab.policyName === n} onClick={() => a.openLab(n)}>{n}</button>
            ))}
          </div>
          {r ? <FanChart fan={r.fan} threshold={sc.killMeter.threshold} history={realHistoryLine(sc, s.checkpointId, s.seed)} /> : <p className="muted">Run 1,000 histories from {s.checkpointId} to draw the P10 to P90 fan.</p>}
          {r && <Histogram bins={histogram(r.finals)} />}
        </section>
        <aside className="panel stack">
          <span className="eyebrow">Survival</span>
          <p className="big num" data-testid="survival">{r ? `${r.survivalPct.toFixed(1)}%` : "—"}</p>
          <p className="muted">Real history: <span className="num">{historical.toFixed(1)}%</span></p>
          {r && <p className="muted mono">fp {r.fingerprint} · {r.elapsedMs.toFixed(1)} ms · violations {r.violations}</p>}
          <label className="stack">
            <span className="eyebrow">Seed</span>
            <input className="btn mono" type="number" value={s.seed} onChange={(e) => a.setSeed(Number(e.target.value))} />
          </label>
          <Button variant="primary" onClick={a.runBacktest} data-testid="run-backtest">Run 1,000 trials</Button>
          <Button onClick={() => void a.requestTornado()} disabled={s.lab.tornadoBusy}>{s.lab.tornadoBusy ? "Running sensitivity…" : "Run sensitivity tornado"}</Button>
          {s.lab.tornado && <TornadoChart bars={s.lab.tornado.bars} />}
        </aside>
      </div>
    </main>
  );
}
