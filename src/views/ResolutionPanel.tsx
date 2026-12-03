import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Overlay";
import { maskIds, moveLabel } from "../state/blindSelectors";
import { formatSigned, pitchModifier, resolvedMoves, type OddsBand } from "../state/selectors";

/** GS-701/702: the role and perk terms appear only when they move the number (RPG Mode), each with its reason. */
function Band({ band }: { band: OddsBand }) {
  return (
    <span className="stack odds-band-wrap">
      <span className="mono muted odds-band" aria-label="Odds band">
        base {band.base} · difficulty {formatSigned(band.difficulty)} · hindsight {formatSigned(band.hindsight)} · macro {formatSigned(band.macro)}
        {band.role !== 0 && <> · <span className={band.role > 0 ? "role-mod" : "role-mod role-mod--neg"} data-testid="odds-role">role {formatSigned(band.role)}</span></>}
        {band.perk !== 0 && <> · <span className="role-mod" data-testid="odds-perk">perk {formatSigned(band.perk)}</span></>} = {band.target}
      </span>
      {band.role !== 0 && <span className="eyebrow" data-testid="odds-role-reason">{band.roleReason}</span>}
      {band.perk !== 0 && <span className="eyebrow" data-testid="odds-perk-reason">{band.perkReason}</span>}
    </span>
  );
}

/** Screen 4 (GDD Rule 4): every resolved move shows its roll, odds band, deltas, assumptions and a real comparable. */
export function ResolutionPanel() {
  const s = useGameState();
  const { dismissResolution } = useActions();
  const rec = s.lastTurn;
  const run = s.run;
  if (!rec || !run) return null;
  const sc = run.scenario;
  const period = sc.macro.find((m) => m.turn === rec.turn)?.period ?? `T${rec.turn}`;
  const evTitle = (id: string) => sc.events.find((e) => e.id === id)?.title ?? id;
  const views = resolvedMoves(s);
  const pitch = pitchModifier(s);
  return (
    <Modal label="Turn resolution" onClose={dismissResolution}>
      <span className="eyebrow">Turn <span className="num">{rec.turn}</span> · {period}</span>
      <h2>Resolution</h2>
      {views.length === 0 && <p className="muted">No moves declared. History moved on without you.</p>}
      {views.map(({ resolution: r, move, band, notes, deltas }) => (
        <article key={r.moveId} className="resolved stack" data-testid={`resolved-${r.moveId}`}>
          <div className="result-row">
            <span><span className="num muted">{moveLabel(s, r.moveId)}</span> {move?.title ?? moveLabel(s, r.moveId)}</span>
            <span className="num">d100 {r.roll} ≤ {r.target}</span>
            <Badge tone={r.success ? "ok" : "danger"}>{r.success ? "Success" : "Miss"}</Badge>
          </div>
          {band && <Band band={band} />}
          {deltas.length > 0 && (
            <span className="deltas mono" aria-label="Metric deltas">
              {deltas.map((d) => <span key={d.key} className={d.value < 0 ? "delta delta--neg" : "delta"}>{d.key} {formatSigned(d.value)}</span>)}
            </span>
          )}
          {notes && (
            <div className="counterfactual">
              <div className="stack">
                <span className="eyebrow">Assumptions</span>
                <ul className="assumptions">{notes.assumptions.map((x) => <li key={x}>{maskIds(s, x)}</li>)}</ul>
              </div>
              <div className="stack">
                <span className="eyebrow">Real comparable</span>
                <p><strong>{notes.comparable.case}.</strong> <span className="muted">{notes.comparable.note}</span></p>
                {notes.comparable.source && <span className="muted mono world-card__src" data-testid="comparable-source">{notes.comparable.source}</span>}
              </div>
            </div>
          )}
        </article>
      ))}
      {rec.skipped.length > 0 && <p className="muted">Skipped (unaffordable): <span className="num">{rec.skipped.map((id) => moveLabel(s, id)).join(", ")}</span></p>}
      {rec.firedEvents.length > 0 && (
        <div className="stack">
          <span className="eyebrow">History fired</span>
          {rec.firedEvents.map((id) => <p key={id}>{evTitle(id)}</p>)}
        </div>
      )}
      <p>Meter <span className="num">{Math.round(rec.meter)}</span> (<span className="num">{formatSigned(rec.meterDelta, 1)}</span>)</p>
      {rec.review && (
        <div className="panel panel--raised stack" aria-label="Kill review">
          <span className="eyebrow">Kill review · one pitch per run</span>
          {rec.review.pitchSpent ? (
            <p data-testid="pitch-spent">Your one kill-review pitch was already used this run. The meter breached again, so the product is terminated.</p>
          ) : (
            <>
              <p>Pitch odds <span className="num">{rec.review.pitchOdds.toFixed(0)}</span></p>
              {pitch.value !== 0 && <span className="eyebrow" data-testid="pitch-role">Includes {pitch.reason}</span>}
              <p className="d100">{rec.review.roll === null ? "No pitch" : `d100 ${rec.review.roll}`}</p>
            </>
          )}
          <Badge tone={rec.review.passed ? "ok" : "danger"}>{rec.review.passed ? "Pitch landed" : rec.review.pitchSpent ? "Terminated" : "Pitch failed"}</Badge>
        </div>
      )}
      <Button variant="primary" onClick={dismissResolution}>{run.finished ? "Open the post-mortem" : "Next turn"}</Button>
    </Modal>
  );
}
