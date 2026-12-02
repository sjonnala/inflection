import { useActions, useGameState } from "../app/useGameStore";
import { RadicalBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TrajectoryChart, Ecg } from "../components/ui/Charts";
import { ConceptPills } from "../components/ui/ConceptPill";
import { getEntry } from "../data/registry";
import { currentMacro, hand, liveLine, pressures, realHistoryLine, telemetry, tokensLeft } from "../state/selectors";
import { MAX_MOVES_PER_TURN } from "../state/store";
import { AdvisorDrawer } from "./AdvisorDrawer";
import { ResolutionPanel } from "./ResolutionPanel";

export function WarRoom() {
  const s = useGameState();
  const a = useActions();
  const run = s.run;
  const tel = telemetry(s);
  if (!run || !tel || !s.scenarioId) return null;
  const sc = run.scenario;
  const meta = getEntry(s.scenarioId).meta;
  const macro = currentMacro(s);
  const history = realHistoryLine(sc, run.checkpoint.id, s.seed);
  const labels = [run.checkpoint.id, ...Array.from({ length: sc.turns - run.checkpoint.turn + 1 }, (_, i) => `T${run.checkpoint.turn + i}`)];
  const left = tokensLeft(s);
  return (
    <main aria-label="War Room">
      <div className="telemetry" role="status" aria-label="Telemetry">
        <div className="metric"><span className="eyebrow">{tel.label}</span><span className="row"><span className="num" data-testid="meter">{tel.meter}</span><Ecg tone={tel.tone} /></span></div>
        <div className="metric"><span className="eyebrow">Kill line</span><span className="num">{tel.threshold}</span></div>
        <div className="metric"><span className="eyebrow">Turn</span><span className="num">{tel.turn}/{tel.turns}</span></div>
        <div className="metric"><span className="eyebrow">Period</span><span className="num">{tel.period}</span></div>
        {tel.runway !== null && <div className="metric"><span className="eyebrow">Runway</span><span className="num">{tel.runway} turns</span></div>}
        <div className="metric"><span className="eyebrow">Cash</span><span className="num">${run.state.cashM.toFixed(0)}M</span></div>
        <div className="metric"><span className="eyebrow">Political capital</span><span className="num">{left}/{run.state.politicalCapital}</span></div>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={a.goLobby}>Lobby</Button>
      </div>
      <div className="war">
        <section className="stack" aria-label="Your hand">
          <div className="row">
            <h2>{meta.name}</h2>
            <span className="num muted">{meta.years}</span>
            <span className="spacer" />
            <span className="muted"><span className="num">{s.selected.length}/{MAX_MOVES_PER_TURN}</span> moves</span>
          </div>
          {macro && (
            <p className="muted">
              Fed funds <span className="num">{macro.fedFundsPct.toFixed(2)}%</span> · market <span className="num">{macro.marketIndex}</span> · competitor pulse <span className="num">{macro.competitorPulse}</span> · capital climate <span className="num">{macro.adVcClimate}</span>
            </p>
          )}
          {hand(s).length === 0 && <p className="muted">No moves are open in this period. Spend political capital where you can, then resolve the turn.</p>}
          <div className="hand">
            {hand(s).map((c, i) => (
              <button
                key={c.move.id}
                type="button"
                className={`move enter${c.radical ? " move--radical" : ""}`}
                style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${i})` }}
                aria-pressed={c.selected}
                disabled={!c.affordable && !c.selected}
                onClick={() => a.toggleMove(c.move.id)}
                data-testid={`move-${c.move.id}`}
              >
                <span className="row"><span className="num muted">{c.move.id}</span>{c.radical && <RadicalBadge />}</span>
                <strong>{c.move.title}</strong>
                <span className="muted">
                  Odds <span className="num">{c.move.baseOdds}</span> · PC <span className="num">{c.move.cost.politicalCapital}</span>
                  {c.move.cost.cashM ? <> · <span className="num">${c.move.cost.cashM}M</span></> : null} · lands in <span className="num">{c.move.timeToEffect}</span>
                </span>
                <ConceptPills ids={c.move.conceptIds} />
              </button>
            ))}
          </div>
          {s.notice && <p className="notice" role="status">{s.notice}</p>}
        </section>
        <aside className="stack">
          <section className="panel stack" aria-label="Pressures">
            <span className="eyebrow">Influenceable pressures · spend political capital</span>
            {pressures(s).length === 0 && <p className="muted">Nothing you can lean on this turn.</p>}
            {pressures(s).map((e) => {
              const n = s.tokens[e.id] ?? 0;
              return (
                <div key={e.id} className="pressure">
                  <span>{e.title} <span className="num muted">{e.baseOdds ?? 50}%</span></span>
                  <span className="row">
                    <span className="tokens" aria-label={`${n} tokens`}>{Array.from({ length: n }, (_, i) => <span key={i} className="token token--on" />)}</span>
                    <Button size="sm" aria-label={`Remove token from ${e.title}`} onClick={() => a.setTokens(e.id, n - 1)} disabled={n <= 0}>−</Button>
                    <Button size="sm" aria-label={`Add token to ${e.title}`} onClick={() => a.setTokens(e.id, n + 1)} disabled={left <= 0}>+</Button>
                  </span>
                </div>
              );
            })}
          </section>
          <section className="panel stack" aria-label="Checkpoint scrubber">
            <span className="eyebrow">Halo checkpoints · solid = your run, dashed = real history</span>
            <TrajectoryChart live={liveLine(s)} history={history} threshold={tel.threshold} labels={labels} />
            <div className="scrubber" role="group" aria-label="Rewind to checkpoint">
              {sc.checkpoints.map((c) => (
                <button key={c.id} type="button" className="chip" aria-pressed={c.id === run.checkpoint.id} onClick={() => a.rewind(c.id)}>
                  {c.id} · T{c.turn}
                </button>
              ))}
            </div>
          </section>
          <div className="row">
            <Button onClick={a.openDrawer}>Ask the council</Button>
            <Button variant="ghost" onClick={() => a.openLab()}>Backtest Lab</Button>
            <span className="spacer" />
            <Button variant="primary" onClick={() => a.resolveTurn()} disabled={run.finished} data-testid="resolve">Resolve Turn (d100)</Button>
          </div>
          {run.finished && <Button onClick={a.openReview}>Open the post-mortem</Button>}
        </aside>
      </div>
      {s.drawerOpen && <AdvisorDrawer />}
      {s.lastTurn && <ResolutionPanel />}
    </main>
  );
}
