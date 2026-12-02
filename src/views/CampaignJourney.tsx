import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { CAPSTONE } from "../domain/campaign";
import { ARCHETYPE_LABEL, MODE_LABEL } from "../domain/types";
import { campaignJourney, type JourneyAct, type JourneyCase } from "../state/campaignSelectors";

const OPENED_BY: Record<string, string> = { wins: "Opened by wins", xp: "Opened by XP", free_play: "Free Play", dev: "Dev bypass" };

function JourneyCard({ c, index, lockHint }: { c: JourneyCase; index: number; lockHint: string }) {
  const { openScenario } = useActions();
  const m = c.meta;
  const locked = !c.unlocked || !m.playable;
  return (
    <button
      type="button"
      className="card card--journey enter"
      style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${index})` }}
      aria-disabled={locked}
      aria-label={locked ? `${m.name}, locked. ${lockHint}` : `${m.name}${c.won ? ", won" : ""}`}
      data-testid={`campaign-${m.id}`}
      onClick={() => { if (!locked) openScenario(m.id); }}
    >
      <span className="row">
        <Badge>{ARCHETYPE_LABEL[m.archetype]}</Badge>
        <Badge>{MODE_LABEL[m.mode]}</Badge>
        {c.won && <Badge tone="ok">Won</Badge>}
        {locked && <Badge>Locked</Badge>}
      </span>
      <h3>{m.name} <span className="num muted">{m.years}</span></h3>
      <span className="lesson">{m.lesson}</span>
    </button>
  );
}

function ActSection({ a, offset }: { a: JourneyAct; offset: number }) {
  const id = a.act.actId;
  return (
    <section className="panel stack act" aria-label={`Act ${a.act.numeral}: ${a.act.title}`} data-testid={`act-${id}`} data-unlocked={a.unlocked}>
      <div className="row">
        <span className="eyebrow">Act {a.act.numeral}</span>
        <h2>{a.act.title}</h2>
        <span className="spacer" />
        {a.openedBy && a.openedBy !== "start" && <Badge tone={a.openedBy === "wins" || a.openedBy === "xp" ? "ok" : undefined}>{OPENED_BY[a.openedBy]}</Badge>}
        {!a.unlocked && <Badge>Locked</Badge>}
        <span className="num" data-testid={`act-count-${id}`}>{a.wins} / {a.total}</span>
      </div>
      <p className="muted prose">{a.act.theme}</p>
      {!a.earned && (
        <div className="stack act__gate" data-testid={`act-gate-${id}`}>
          <span className="muted">{a.requirement}.</span>
          <span className="xp-bar xp-bar--thin" role="progressbar" aria-label={`Progress to unlock Act ${a.act.numeral}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(a.gateProgress * 100)}>
            <span className="xp-bar__fill" style={{ width: `${Math.round(a.gateProgress * 100)}%` }} />
          </span>
        </div>
      )}
      <div className="lobby-grid">
        {a.cases.map((c, i) => <JourneyCard key={c.meta.id} c={c} index={offset + i} lockHint={`${a.requirement}, or turn on Free Play.`} />)}
      </div>
    </section>
  );
}

/** GS-703 Lobby: the guided Executive Campaign, Acts I-III and the Board Legend Capstone. */
export function CampaignJourney({ dev }: { dev: boolean }) {
  const s = useGameState();
  const j = campaignJourney(s, dev);
  const cap = j.capstone;
  let offset = 0;
  return (
    <section className="stack journey" aria-label="Campaign Journey" data-testid="campaign-journey">
      {j.acts.map((a) => {
        const el = <ActSection key={a.act.actId} a={a} offset={offset} />;
        offset += a.cases.length;
        return el;
      })}
      <section className="panel stack" aria-label="Board Legend Capstone" data-testid="campaign-capstone" data-met={cap.met}>
        <div className="row">
          <span className="eyebrow">Capstone</span>
          <h2>Board Legend</h2>
          <span className="spacer" />
          <Badge tone={cap.met ? "ok" : undefined}>{cap.met ? "Earned" : "In progress"}</Badge>
        </div>
        <p className="muted prose">Win {CAPSTONE.winsNeeded} Act III cases and keep an average Brier score of {CAPSTONE.maxAvgBrier.toFixed(2)} or better over at least {CAPSTONE.minForecasts} scored forecasts.</p>
        <div className="row">
          <span className="muted">Act III wins <span className="num">{Math.min(cap.actWins, CAPSTONE.winsNeeded)} / {CAPSTONE.winsNeeded}</span></span>
          <span className="muted">Forecasts <span className="num">{Math.min(cap.forecasts, CAPSTONE.minForecasts)} / {CAPSTONE.minForecasts}</span></span>
          <span className="muted">Average Brier <span className="num" data-testid="capstone-brier">{cap.avgBrier === null ? "none yet" : cap.avgBrier.toFixed(3)}</span></span>
        </div>
      </section>
    </section>
  );
}
