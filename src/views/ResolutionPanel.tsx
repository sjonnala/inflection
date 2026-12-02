import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Overlay";

export function ResolutionPanel() {
  const s = useGameState();
  const { dismissResolution } = useActions();
  const rec = s.lastTurn;
  const run = s.run;
  if (!rec || !run) return null;
  const sc = run.scenario;
  const period = sc.macro.find((m) => m.turn === rec.turn)?.period ?? `T${rec.turn}`;
  const title = (id: string) => sc.moves.find((m) => m.id === id)?.title ?? id;
  const evTitle = (id: string) => sc.events.find((e) => e.id === id)?.title ?? id;
  return (
    <Modal label="Turn resolution" onClose={dismissResolution}>
      <span className="eyebrow">Turn <span className="num">{rec.turn}</span> · {period}</span>
      <h2>Resolution</h2>
      {rec.resolutions.length === 0 && <p className="muted">No moves declared. History moved on without you.</p>}
      {rec.resolutions.map((r) => (
        <div key={r.moveId} className="result-row">
          <span><span className="num muted">{r.moveId}</span> {title(r.moveId)}</span>
          <span className="num">d100 {r.roll} ≤ {r.target}</span>
          <Badge tone={r.success ? "ok" : "danger"}>{r.success ? "Success" : "Miss"}</Badge>
        </div>
      ))}
      {rec.skipped.length > 0 && <p className="muted">Skipped (unaffordable): <span className="num">{rec.skipped.join(", ")}</span></p>}
      {rec.firedEvents.length > 0 && (
        <div className="stack">
          <span className="eyebrow">History fired</span>
          {rec.firedEvents.map((id) => <p key={id}>{evTitle(id)}</p>)}
        </div>
      )}
      <p>Meter <span className="num">{Math.round(rec.meter)}</span> (<span className="num">{rec.meterDelta >= 0 ? "+" : ""}{rec.meterDelta.toFixed(1)}</span>)</p>
      {rec.review && (
        <div className="panel panel--raised stack" aria-label="Kill review">
          <span className="eyebrow">Kill review · one pitch</span>
          <p>Pitch odds <span className="num">{rec.review.pitchOdds.toFixed(0)}</span></p>
          <p className="d100">{rec.review.roll === null ? "No pitch" : `d100 ${rec.review.roll}`}</p>
          <Badge tone={rec.review.passed ? "ok" : "danger"}>{rec.review.passed ? "Pitch landed" : "Pitch failed"}</Badge>
        </div>
      )}
      <Button variant="primary" onClick={dismissResolution}>{run.finished ? "Open the post-mortem" : "Next turn"}</Button>
    </Modal>
  );
}
