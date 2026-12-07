import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import {
  BRACKET_LABEL, BRACKET_OF, ETHICS_REASON_LABEL, ETHICS_REASONS, POSTURE_LABEL, POSTURES, type EthicsReason, type Posture, type Recognition,
} from "../domain/blindChair";
import { ethicsPrompt, reforecastOpen, trajectoryOf } from "../state/blindSelectors";
import { QuarterEndPressure } from "./BoardroomPanels";
import { PrintHandoutButton } from "./PilotKit";

const GATE: readonly { id: Recognition; label: string; note: string }[] = [
  { id: "no", label: "No, it is new to me", note: "Scored in the Blind Bracket." },
  { id: "suspect", label: "I suspect I know it", note: "Kept apart in the Suspect Bracket." },
  { id: "yes", label: "Yes, I recognize it", note: "Scored in the Historian Bracket." },
];

/** Asked once, before any play: an honest answer keeps recognized runs out of the Blind Bracket. */
function RecognitionGate() {
  const { answerRecognition } = useActions();
  return (
    <section className="panel panel--raised stack blind-gate" aria-label="Recognition Gate" data-testid="recognition-gate">
      <span className="eyebrow">Recognition Gate</span>
      <h3>Before you sit down: do you recognize this company?</h3>
      <p className="muted">Answer honestly. Nothing about your play changes; only which bracket your forecast is scored in.</p>
      <div className="blind-gate__choices">
        {GATE.map((g) => (
          <button key={g.id} type="button" className="chip blind-gate__choice" onClick={() => answerRecognition(g.id)} data-testid={`gate-${g.id}`}>
            <strong>{g.label}</strong>
            <span className="muted">{g.note}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function PctInput({ value, onChange, label, testId }: { value: number; onChange: (v: number) => void; label: string; testId: string }) {
  return (
    <label className="row blind-pct">
      <span className="eyebrow">{label}</span>
      <input type="range" min={0} max={100} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={`${label} slider`} />
      <input className="btn mono blind-pct__num" type="number" min={0} max={100} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} data-testid={testId} />
      <span className="num">%</span>
    </label>
  );
}

/** Stage one of the commitment: posture and survival p, sealed by a hash before the Council speaks. */
function StancePanel() {
  const s = useGameState();
  const { lockStance } = useActions();
  const [posture, setPosture] = useState<Posture>("defend_core");
  const [pct, setPct] = useState(50);
  const b = s.blind;
  if (!b) return null;
  if (b.stance) {
    return (
      <section className="panel stack" aria-label="Private stance" data-testid="stance-sealed">
        <span className="eyebrow">Private stance · sealed</span>
        <span>{POSTURE_LABEL[b.stance.posture]} · survival <span className="num">{b.stance.pct}%</span></span>
        <span className="muted mono">seal {b.stance.hash} · {b.recognition ? BRACKET_LABEL[BRACKET_OF[b.recognition]] : ""}</span>
      </section>
    );
  }
  return (
    <section className="panel panel--raised stack" aria-label="Private stance" data-testid="stance-panel">
      <span className="eyebrow">Private stance · sealed before the Council speaks</span>
      <p className="muted">Pick the posture you would take and the chance this company comes through the period as a going concern.</p>
      <div className="row" role="group" aria-label="Posture">
        {POSTURES.map((p) => (
          <button key={p} type="button" className="chip" aria-pressed={posture === p} onClick={() => setPosture(p)} data-testid={`posture-${p}`}>{POSTURE_LABEL[p]}</button>
        ))}
      </div>
      <PctInput value={pct} onChange={setPct} label="Survival" testId="stance-pct" />
      <Button variant="primary" onClick={() => lockStance(posture, pct)} data-testid="stance-lock">Seal my stance</Button>
    </section>
  );
}

/** Stage two: at C2 to C4 the player may re-forecast; the trajectory is kept, and only the sealed stance is scored. */
function ReforecastPanel() {
  const s = useGameState();
  const { reforecast } = useActions();
  const cp = reforecastOpen(s);
  const traj = trajectoryOf(s);
  const [pct, setPct] = useState(s.blind?.stance?.pct ?? 50);
  if (!s.blind?.stance) return null;
  return (
    <section className="panel stack" aria-label="Belief trajectory" data-testid="belief-trajectory">
      <span className="eyebrow">Belief trajectory</span>
      <ol className="row blind-trajectory">
        {traj.map((t) => <li key={t.label} className="badge"><span className="num">{t.label} {t.pct}%</span></li>)}
      </ol>
      {cp && (
        <>
          <PctInput value={pct} onChange={setPct} label={`Re-forecast at ${cp.id}`} testId="reforecast-pct" />
          <Button size="sm" onClick={() => reforecast(pct)} data-testid="reforecast-lock">Lock re-forecast</Button>
        </>
      )}
    </section>
  );
}

/** A neutral place to put a risk on the record. Flags are summarized at the reveal and never scored. */
function EthicsRadar() {
  const s = useGameState();
  const { flagEthics } = useActions();
  const [reason, setReason] = useState<EthicsReason>("revenue_quality");
  const prompt = ethicsPrompt(s);
  const flags = s.blind?.ethicsFlags ?? [];
  return (
    <section className="panel stack" aria-label="Ethics Radar" data-testid="ethics-radar">
      <span className="eyebrow">Ethics Radar · recorded, not scored</span>
      {prompt && <p className="prose" data-testid="ethics-prompt">{prompt}</p>}
      <div className="row">
        <select className="btn" value={reason} onChange={(e) => setReason(e.target.value as EthicsReason)} aria-label="Risk to flag" data-testid="ethics-reason">
          {ETHICS_REASONS.map((r) => <option key={r} value={r}>{ETHICS_REASON_LABEL[r]}</option>)}
        </select>
        <Button size="sm" onClick={() => flagEthics(reason)} data-testid="ethics-flag">Flag for the record</Button>
      </div>
      {flags.length > 0 && (
        <span className="row">{flags.map((f) => <Badge key={`${f.turn}-${f.reason}`}>T{f.turn} · {ETHICS_REASON_LABEL[f.reason]}</Badge>)}</span>
      )}
    </section>
  );
}

/** The Blind Chair desk at the top of the War Room: gate first, then the stance, then trajectory and radar. */
export function BlindDesk() {
  const s = useGameState();
  const b = s.blind;
  if (!b || !s.run) return null;
  if (!b.recognition) return <RecognitionGate />;
  return (
    <div className="stack" data-testid="blind-desk">
      <div className="row blind-desk__print"><PrintHandoutButton /></div>
      <StancePanel />
      <ReforecastPanel />
      {b.stance && <QuarterEndPressure />}
      {b.stance && <EthicsRadar />}
    </div>
  );
}
