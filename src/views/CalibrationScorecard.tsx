import { useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import type { BiasLabel } from "../domain/calibration";
import { calibrationScorecard, trackRecord } from "../state/selectors";

function BiasTag({ bias }: { bias: BiasLabel }) {
  return <Badge tone={bias === "Well-Calibrated" ? "ok" : undefined}>{bias}</Badge>;
}

/** GS-601 Calibration Scorecard (Post-Mortem and Backtest Lab): the forecast against the engine and the run's outcome. */
export function CalibrationScorecard({ compact }: { compact?: boolean }) {
  const s = useGameState();
  const card = calibrationScorecard(s);
  if (!card) {
    if (compact) return null;
    return (
      <p className="panel muted" data-testid="calibration-none">
        No survival forecast this run. Lock one before the first turn next time to get a Brier score.
      </p>
    );
  }
  return (
    <section className="panel stack" aria-label="Calibration scorecard" data-testid="calibration-scorecard">
      <div className="row">
        <span className="eyebrow">Calibration scorecard</span>
        <span className="spacer" />
        <BiasTag bias={card.bias} />
      </div>
      <div className="calib">
        <div className="stack">
          <span className="eyebrow">Your forecast</span>
          <span className="calib__value num" data-testid="calib-forecast">{card.forecast}</span>
          <span className="muted">Run {card.outcome.toLowerCase()}</span>
        </div>
        <div className="stack">
          <span className="eyebrow">1,000-trial survival</span>
          <span className="calib__value num" data-testid="calib-engine">{card.engine}</span>
          <span className="muted num">{card.gap}</span>
        </div>
        <div className="stack">
          <span className="eyebrow">Brier score</span>
          <span className="calib__value num" data-testid="calib-brier">{card.brier}</span>
          <span className="muted">Lower is better · coin flip <span className="num">{card.coinFlip}</span></span>
        </div>
        <div className="stack">
          <span className="eyebrow">Calibration accuracy</span>
          <span className="calib__value num" data-testid="calib-accuracy">{card.accuracy}</span>
          <span className="muted">vs engine Brier <span className="num">{card.brierVsEngine}</span></span>
        </div>
      </div>
    </section>
  );
}

/** GS-601 Executive Calibration Track Record (Lobby), shown once at least one forecast has been scored. */
export function TrackRecord() {
  const s = useGameState();
  const tr = trackRecord(s);
  if (!tr) return null;
  return (
    <section className="track-record" aria-label="Calibration track record" data-testid="track-record">
      <span className="eyebrow">Executive calibration track record</span>
      <span><span className="num">{tr.count}</span> {tr.count === 1 ? "forecast" : "forecasts"} · <span className="num">{tr.survived}</span> survived</span>
      <span>Avg Brier <span className="num" data-testid="track-brier">{tr.avgBrier}</span></span>
      <span>Accuracy <span className="num">{tr.accuracy}</span></span>
      <span className="spacer" />
      <BiasTag bias={tr.bias} />
    </section>
  );
}
