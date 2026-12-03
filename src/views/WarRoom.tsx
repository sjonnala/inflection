import { useActions, useGameState } from "../app/useGameStore";
import { Badge, RadicalBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { TrajectoryChart, Ecg } from "../components/ui/Charts";
import { ConceptPills } from "../components/ui/ConceptPill";
import { LockIcon, SignalIcon } from "../components/ui/Icons";
import { caseTitle, moneyLabel, moveLabel } from "../state/blindSelectors";
import {
  advanceLabel, currentMacro, hand, liveLine, pressures, realHistoryLine, telemetry, tokensLeft, worldTape,
  type HandCard, type WorldTape,
} from "../state/selectors";
import { MAX_MOVES_PER_TURN } from "../state/store";
import { AdvisorDrawer } from "./AdvisorDrawer";
import { BlindDesk } from "./BlindChairPanels";
import { ForensicBench } from "./ForensicBench";
import { ForecastPrompt } from "./ForecastPrompt";
import { QuestStrip } from "./QuestPanels";
import { ResolutionPanel } from "./ResolutionPanel";
import { StakeholderStrip } from "./StakeholderStrip";

/** QA fix 6: a semantic container with one distinct select control; concept pills sit beside it, never inside it. */
function MoveCard({ card, index, onToggle }: { card: HandCard; index: number; onToggle: () => void }) {
  const s = useGameState();
  const m = card.move;
  return (
    <article
      className={`move enter${card.radical ? " move--radical" : ""}${card.selected ? " move--selected" : ""}`}
      style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${index})` }}
      aria-label={m.title}
    >
      <button
        type="button"
        className="move__select"
        aria-pressed={card.selected}
        disabled={!card.affordable && !card.selected}
        onClick={onToggle}
        data-testid={`move-${m.id}`}
      >
        <span className="row"><span className="num muted">{moveLabel(s, m.id)}</span>{card.radical && <RadicalBadge />}</span>
        <strong>{m.title}</strong>
        <span className="muted">
          Odds <span className="num">{m.baseOdds}</span> · PC <span className="num">{m.cost.politicalCapital}</span>
          {m.cost.cashM ? <> · <span className="num">{moneyLabel(s, m.cost.cashM)}</span></> : null} · lands in <span className="num">{m.timeToEffect}</span>
        </span>
      </button>
      <ConceptPills ids={m.conceptIds} />
    </article>
  );
}

/** QA fix 3: period briefing, locked world events, weak signals and inbox crises on every turn. */
function Tape({ tape, blind }: { tape: WorldTape; blind: boolean }) {
  const n = tape.narrative;
  return (
    <section className="tape stack" aria-label="World tape">
      <div className="panel stack briefing" aria-label="Period briefing">
        <span className="eyebrow">Period briefing · T<span className="num">{tape.turn}</span> · {tape.period}</span>
        {n && <h3>{n.title}</h3>}
        <p className="prose">{n ? n.briefing : "No briefing filed for this period."}</p>
      </div>
      {tape.locked.length > 0 && (
        <div className="stack" aria-label="Locked world events">
          <span className="eyebrow">Locked world · history fires this period</span>
          {tape.locked.map((e, i) => (
            <div key={e.id} className="world-card" data-testid={`locked-${blind ? `e${i + 1}` : e.id}`}>
              <span className="world-card__lock"><LockIcon /></span>
              <span className="stack world-card__body">
                <span>{e.title}</span>
                <span className="muted mono world-card__src">{e.source}</span>
              </span>
              <Badge>[{e.sourceTag}]</Badge>
            </div>
          ))}
        </div>
      )}
      {n && n.weakSignals.length > 0 && (
        <div className={`signals signals--${tape.weakSignalsEmphasis}`} aria-label="Weak signals" data-testid="weak-signals">
          <span className="eyebrow"><SignalIcon /> Weak signal</span>
          {n.weakSignals.map((w) => <p key={w}>{w}</p>)}
        </div>
      )}
      {n && n.inbox.map((m) => (
        <div key={m.subject} className="inbox" aria-label="Inbox crisis">
          <span className="eyebrow">Inbox · {m.from}</span>
          <strong>{m.subject}</strong>
          <p className="muted">{m.prompt}</p>
        </div>
      ))}
    </section>
  );
}

export function WarRoom() {
  const s = useGameState();
  const a = useActions();
  const run = s.run;
  const tel = telemetry(s);
  const tape = worldTape(s);
  if (!run || !tel || !s.scenarioId) return null;
  const sc = run.scenario;
  const blind = s.blind !== null;
  const meta = caseTitle(s);
  const macro = currentMacro(s);
  // GS-801: a blind run never draws the real-history line, which would hint at how the company actually fared.
  const history = blind ? [] : realHistoryLine(sc, run.checkpoint.id, s.seed);
  const labels = [run.checkpoint.id, ...Array.from({ length: sc.turns - run.checkpoint.turn + 1 }, (_, i) => `T${run.checkpoint.turn + i}`)];
  const left = tokensLeft(s);
  const cards = hand(s);
  return (
    <main aria-label="War Room">
      <div className="telemetry" role="status" aria-label="Telemetry">
        <div className="metric"><span className="eyebrow">{tel.label}</span><span className="row"><span className="num" data-testid="meter">{tel.meter}</span><Ecg tone={tel.tone} /></span></div>
        <div className="metric"><span className="eyebrow">Kill line</span><span className="num">{tel.threshold}</span></div>
        <div className="metric"><span className="eyebrow">Turn</span><span className="num">{tel.turn}/{tel.turns}</span></div>
        <div className="metric"><span className="eyebrow">Period</span><span className="num">{tel.period}</span></div>
        {tel.runway !== null && <div className="metric"><span className="eyebrow">Runway</span><span className="num" data-testid="runway">{tel.runway} turns</span></div>}
        <div className="metric"><span className="eyebrow">Cash</span><span className="num">{moneyLabel(s, run.state.cashM)}</span></div>
        <div className="metric"><span className="eyebrow">Political capital</span><span className="num">{left}/{run.state.politicalCapital}</span></div>
        {s.forecast.status === "locked" && <div className="metric"><span className="eyebrow">Forecast</span><span className="num" data-testid="forecast-metric">{s.forecast.pct}%</span></div>}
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
          {macro && blind && (
            <p className="muted" data-testid="macro-blind">
              Competitor pulse <span className="num">{macro.competitorPulse}</span> · capital climate <span className="num">{macro.adVcClimate}</span>
            </p>
          )}
          {macro && !blind && (
            <p className="muted">
              Fed funds <span className="num">{macro.fedFundsPct.toFixed(2)}%</span> · market <span className="num">{macro.marketIndex}</span> · competitor pulse <span className="num">{macro.competitorPulse}</span> · capital climate <span className="num">{macro.adVcClimate}</span>
            </p>
          )}
          {blind ? <BlindDesk /> : <ForecastPrompt />}
          {tape && <Tape tape={tape} blind={blind} />}
          <span className="eyebrow">Your hand · up to three moves</span>
          {cards.length === 0 && (
            <p className="panel muted" data-testid="empty-hand">
              No moves open yet this period. Read the briefing, lean on pressures or ask the council, then use {advanceLabel(s)} to move to the next window.
            </p>
          )}
          <div className="hand">
            {cards.map((c, i) => <MoveCard key={c.move.id} card={c} index={i} onToggle={() => a.toggleMove(c.move.id)} />)}
          </div>
          {s.notice && <p className="notice" role="status">{s.notice}</p>}
        </section>
        <aside className="stack">
          <ForensicBench />
          <QuestStrip />
          <StakeholderStrip />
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
            <span className="eyebrow">Halo checkpoints · solid = your run{blind ? "" : ", dashed = real history"}</span>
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
            <Button variant="primary" onClick={() => a.resolveTurn()} disabled={run.finished} data-testid="resolve">{advanceLabel(s)}</Button>
          </div>
          {run.finished && <Button onClick={a.openReview}>Open the post-mortem</Button>}
        </aside>
      </div>
      {s.drawerOpen && <AdvisorDrawer />}
      {s.lastTurn && <ResolutionPanel />}
    </main>
  );
}
