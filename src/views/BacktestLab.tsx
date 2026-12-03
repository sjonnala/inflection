import { useMemo } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { FanChart, Histogram, TornadoChart } from "../components/ui/Charts";
import { caseTitle, identityHidden, labPolicyNames, tornadoView } from "../state/blindSelectors";
import { DIFFICULTY_BONUS } from "../domain/types";
import { backtest, histogram } from "../engine/backtest";
import { REFERENCE_POLICIES } from "../engine/policies";
import { formatPct, policyLabel, realHistoryLine } from "../state/selectors";
import { CalibrationScorecard } from "./CalibrationScorecard";

/** Screen 5. QA fix 5: full-width hero fan, then a 42/58 diagnostics grid (survival + histogram + controls | tornado). */
export function BacktestLab() {
  const s = useGameState();
  const a = useActions();
  const sc = s.run?.scenario;
  const historical = useMemo(
    () => (sc ? backtest(sc, s.checkpointId, REFERENCE_POLICIES[sc.id]?.historical ?? {}, undefined, s.seed, DIFFICULTY_BONUS[s.difficulty]).survivalPct : 0),
    [sc, s.checkpointId, s.seed, s.difficulty],
  );
  if (!sc || !s.scenarioId) return null;
  const hidden = identityHidden(s);
  const names = labPolicyNames(s, ["your plan", ...Object.keys(REFERENCE_POLICIES[sc.id] ?? {})]);
  const r = s.lab.result;
  return (
    <main className="stack" aria-label="Backtest Lab">
      <div className="row">
        <h2>Backtest Lab · {caseTitle(s).name}</h2>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={a.newRun} data-testid="new-run">New run</Button>
        <Button variant="ghost" size="sm" onClick={a.goLobby}>Lobby</Button>
      </div>
      <section className="panel stack lab-hero" aria-label="Outcome fan">
        <div className="row" role="group" aria-label="Plan">
          {names.map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={s.lab.policyName === n} onClick={() => a.openLab(n)}>{policyLabel(n)}</button>
          ))}
        </div>
        {r ? <FanChart fan={r.fan} threshold={sc.killMeter.threshold} history={hidden ? undefined : realHistoryLine(sc, s.checkpointId, s.seed)} /> : <p className="muted">Run 1,000 histories from {s.checkpointId} to draw the P10 to P90 fan.</p>}
      </section>
      <div className="lab-diag">
        <section className="panel stack" aria-label="Survival">
          <span className="eyebrow">Survival</span>
          <p className="big num" data-testid="survival">{r ? formatPct(r.survivalPct) : "—"}</p>
          {!hidden && <p className="muted">Real history: <span className="num">{formatPct(historical)}</span></p>}
          {r && <Histogram bins={histogram(r.finals)} />}
          {r && <p className="muted mono">fp {r.fingerprint} · {r.elapsedMs.toFixed(1)} ms · violations {r.violations}</p>}
          <label className="stack">
            <span className="eyebrow">Seed</span>
            <input className="btn mono" type="number" value={s.seed} onChange={(e) => a.setSeed(Number(e.target.value))} />
          </label>
          <div className="row">
            <Button variant="primary" onClick={a.runBacktest} data-testid="run-backtest">Run 1,000 trials</Button>
            <Button onClick={() => void a.requestTornado()} disabled={s.lab.tornadoBusy}>{s.lab.tornadoBusy ? "Running sensitivity…" : "Run sensitivity tornado"}</Button>
          </div>
        </section>
        <section className="panel stack" aria-label="Sensitivity">
          <span className="eyebrow">Sensitivity tornado · survival points per factor</span>
          {s.lab.tornado ? <TornadoChart bars={tornadoView(s, s.lab.tornado.bars)} /> : <p className="muted">Run the tornado to see which moves and events swing survival most.</p>}
        </section>
      </div>
      {s.run?.finished && <CalibrationScorecard compact />}
    </main>
  );
}
