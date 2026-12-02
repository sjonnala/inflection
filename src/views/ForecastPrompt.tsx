import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { forecastPrompt } from "../state/selectors";

/**
 * GS-601 Executive Forecasting Loop: an optional survival forecast before the first turn. One click on a preset locks
 * it, the slider covers anything in between, and Skip (or just resolving the turn) keeps speedruns unblocked.
 */
export function ForecastPrompt() {
  const s = useGameState();
  const a = useActions();
  const view = forecastPrompt(s);
  const [draft, setDraft] = useState<number>(view.pct ?? 50);
  if (!view.visible) return null;

  if (view.status !== "open") {
    return (
      <section className="forecast forecast--done" aria-label="Survival forecast" data-testid="forecast">
        <span className="eyebrow">Survival forecast</span>
        <span data-testid="forecast-state">
          {view.status === "locked" ? <>Locked at <span className="num">{view.pct}%</span>. Scored when the run ends.</> : "Skipped this run."}
        </span>
        <span className="spacer" />
        <Button size="sm" variant="ghost" onClick={a.reopenForecast} data-testid="forecast-change">Change</Button>
      </section>
    );
  }

  return (
    <section className="forecast enter" aria-label="Survival forecast" data-testid="forecast">
      <div className="stack forecast__lead">
        <span className="eyebrow">Survival forecast · optional</span>
        <span className="prose">Before you play, how likely is your plan to survive from {s.checkpointId}? We score it against 1,000 simulated histories.</span>
      </div>
      <div className="row" role="group" aria-label="Forecast presets">
        {view.presets.map((p) => (
          <button key={p} type="button" className="chip num" aria-pressed={view.pct === p} onClick={() => a.lockForecast(p)} data-testid={`forecast-preset-${p}`}>
            {p}%
          </button>
        ))}
      </div>
      <div className="row forecast__custom">
        <input
          type="range"
          className="forecast__slider"
          min={0}
          max={100}
          step={1}
          value={draft}
          aria-label="Custom survival forecast"
          aria-valuetext={`${draft}%`}
          onChange={(e) => setDraft(Number(e.target.value))}
          data-testid="forecast-slider"
        />
        <Button size="sm" onClick={() => a.lockForecast(draft)} data-testid="forecast-lock">Lock <span className="num">{draft}%</span></Button>
        <Button size="sm" variant="ghost" onClick={a.skipForecast} data-testid="forecast-skip">Skip forecast</Button>
      </div>
    </section>
  );
}
