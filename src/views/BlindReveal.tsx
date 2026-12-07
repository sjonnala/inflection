import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { BRACKET_LABEL } from "../domain/blindChair";
import { postureLabel, type BlindReport } from "../engine/blindScoring";
import { blindDossiers, currentBlindAlias, identityOptions, revealView, type RevealView } from "../state/blindSelectors";
import { CopyInviteButton } from "./BlindInvite";
import { LedgerReveal } from "./BoardroomPanels";
import { CohortCompareButton } from "./CohortCompareModal";
import { PrintDebriefButton } from "./PilotKit";

const b3 = (v: number): string => v.toFixed(3);

/** Optional and scored only in Detective stats: open until the company step. */
function IdentityBet() {
  const s = useGameState();
  const { placeIdentityBet } = useActions();
  const guess = s.blind?.identityGuess ?? "";
  return (
    <label className="row identity-bet">
      <span className="eyebrow">Identity bet (optional, Detective stats only)</span>
      <select className="btn" value={guess} onChange={(e) => placeIdentityBet(e.target.value === "" ? null : e.target.value)} aria-label="Identity bet" data-testid="identity-bet">
        <option value="">No bet</option>
        {identityOptions().map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

function Receipt({ r }: { r: BlindReport }) {
  const s = useGameState();
  const b = s.blind;
  return (
    <div className="stack" data-testid="reveal-receipt">
      <h3>{r.codename} <span className="num muted">{r.relativeSpan}</span></h3>
      <span>{BRACKET_LABEL[r.bracket]} · {postureLabel(r.posture)}</span>
      <span>Sealed stance <span className="num">{Math.round(r.stancePct)}%</span>{b?.stance ? <> · seal <span className="mono">{b.stance.hash}</span></> : null}</span>
      <span>Belief <span className="num">{Math.round(r.stancePct)}% to {Math.round(r.finalPct)}%</span></span>
      <span className="muted">Bench: {r.toolNames.length ? r.toolNames.join(", ") : "no tools run"} · ethics flags <span className="num">{r.ethics.count}</span></span>
      <IdentityBet />
    </div>
  );
}

function RealOutcome({ r, v }: { r: BlindReport; v: RevealView }) {
  return (
    <div className="stack" data-testid="reveal-outcome">
      <div className="scores">
        <div className="panel stack">
          <span className="eyebrow">REAL outcome · what history did</span>
          <p className="big num" data-testid="real-brier">{b3(r.realBrier)}</p>
          <Badge tone={r.realOutcome ? "ok" : "danger"}>{r.realOutcome ? "Came through as a going concern" : "Did not come through"}</Badge>
          <p className="muted">Brier of your sealed {Math.round(r.stancePct)}% against the real outcome ({r.realOutcome}).</p>
        </div>
        <div className="panel stack">
          <span className="eyebrow">MODEL · your plan over 1,000 trials</span>
          <p className="big num" data-testid="model-brier">{b3(r.modelBrier)}</p>
          <p className="muted">Plan survival <span className="num">{r.modelSurvivalPct.toFixed(1)}%</span>. A simulation score, kept apart from the real one.</p>
        </div>
      </div>
      {v.outcomeNote && <p className="prose">{v.outcomeNote}</p>}
      <IdentityBet />
    </div>
  );
}

function Company({ r, v }: { r: BlindReport; v: RevealView }) {
  return (
    <div className="stack" data-testid="reveal-company">
      <h3 data-testid="reveal-name">{v.realName} <span className="num muted">{v.realYears}</span></h3>
      <span className="muted">{r.codename} was {v.realName}.</span>
      {r.identity.guess !== null && <Badge tone={r.identity.correct ? "ok" : "danger"}>{r.identity.correct ? "Identity bet correct" : "Identity bet missed"}</Badge>}
      <ul className="muted mono reveal-sources">{v.sources.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function Translation({ v }: { v: RevealView }) {
  return (
    <div className="table-wrap" data-testid="reveal-translation">
      <table className="translation">
        <thead><tr><th>Section</th><th>What you saw</th><th>What it was</th><th>Kind</th></tr></thead>
        <tbody>
          {(v.translation ?? []).map((row, i) => (
            <tr key={`${row.section}-${i}`}><td>{row.section}</td><td>{row.masked}</td><td>{row.real}</td><td>{row.kind === "fact" ? "Fact" : "Disguise (fictional)"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Percentile({ r, v }: { r: BlindReport; v: RevealView }) {
  const s = useGameState();
  return (
    <div className="stack" data-testid="reveal-percentile">
      <p className="big num">{r.historyPercentile.toFixed(1)}</p>
      <p className="muted">Your final meter beat this share of 1,000 simulated histories of your plan.</p>
      <span className="eyebrow">Ethics Radar</span>
      <p>{v.ethics}</p>
      <span className="eyebrow">Forensic Bench</span>
      {(s.blind?.toolRuns.length ?? 0) === 0 ? <p className="muted">No tools run.</p> : (
        <ul className="mono">{s.blind?.toolRuns.map((t) => <li key={`${t.toolId}-${t.filingLabel}`}>{t.filingLabel}: {t.headline}</li>)}</ul>
      )}
    </div>
  );
}

function Share({ v }: { v: RevealView }) {
  const s = useGameState();
  const [copied, setCopied] = useState(false);
  const alias = currentBlindAlias(s);
  const codename = blindDossiers().find((d) => d.caseId === s.blind?.caseId)?.codename ?? "this dossier";
  return (
    <div className="stack" data-testid="reveal-share">
      <pre className="json share-card" data-testid="share-card">{v.shareText}</pre>
      <div className="row reveal-share__actions">
        <Button size="sm" onClick={() => { void navigator.clipboard?.writeText(v.shareText).then(() => setCopied(true), () => setCopied(false)); }}>
          {copied ? "Copied" : "Copy share card"}
        </Button>
        {alias && <CopyInviteButton alias={alias} roleId={s.profile.roleId} codename={codename} testId="reveal-invite" />}
        <CohortCompareButton testId="reveal-cohort" />
      </div>
      <p className="muted">The invite link and the share card name only the codename, so a classmate can play the same case blind.</p>
    </div>
  );
}

/** GS-801: the outcome-first reveal. The real result and its Brier come before the company is named. */
export function BlindReveal() {
  const s = useGameState();
  const { advanceReveal } = useActions();
  const v = revealView(s);
  const r = s.blindReport;
  if (!v || !r) return null;
  const last = v.step >= v.steps.length;
  return (
    <section className="panel stack reveal" aria-label="Blind Chair reveal" data-testid="blind-reveal" data-step={v.step}>
      <div className="row reveal__print"><PrintDebriefButton /></div>
      <ol className="reveal__steps" aria-label="Reveal steps">
        {v.steps.map((st, i) => (
          <li key={st.key} className={st.done ? "reveal__step reveal__step--done" : "reveal__step"} aria-current={i + 1 === v.step ? "step" : undefined}>
            <span className="num">{i + 1}</span> {st.label}
          </li>
        ))}
      </ol>
      <span className="eyebrow">Step <span className="num">{v.step}</span> of <span className="num">{v.steps.length}</span> · {v.label}</span>
      {v.key === "receipt" && <Receipt r={r} />}
      {v.key === "real_outcome" && <RealOutcome r={r} v={v} />}
      {v.key === "company" && <Company r={r} v={v} />}
      {v.key === "translation" && <><Translation v={v} /><LedgerReveal /></>}
      {v.key === "percentile" && <Percentile r={r} v={v} />}
      {v.key === "share" && <Share v={v} />}
      {v.key === "debrief" && <p className="muted" data-testid="reveal-debrief">{v.realName} · the eight lenses and the Case Gym export follow below.</p>}
      {!last && <Button variant="primary" onClick={advanceReveal} data-testid="reveal-next">Next: {v.steps[v.step].label}</Button>}
    </section>
  );
}
