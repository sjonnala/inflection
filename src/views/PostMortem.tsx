import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { ConceptPill } from "../components/ui/ConceptPill";
import type { DrillFile } from "../engine/drillExport";
import { REVEAL_STEPS } from "../domain/blindSession";
import { revealedText } from "../state/blindSelectors";
import { BlindReveal } from "./BlindReveal";
import { CalibrationScorecard } from "./CalibrationScorecard";
import { PanelScorecard } from "./BoardroomPanels";
import { QuestResults } from "./QuestPanels";
import { RunXpCard } from "./RunXpCard";

function download(file: DrillFile, name: string): void {
  try {
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  } catch {
    /* downloads blocked */
  }
}

export function PostMortem() {
  const s = useGameState();
  const a = useActions();
  const [drills, setDrills] = useState<DrillFile | null>(null);
  const [copied, setCopied] = useState(false);
  const pm = s.postMortem;
  const sc = s.run?.scenario;
  if (!pm || !sc) return null;
  // GS-801: a blind run shows the outcome-first reveal; the full debrief opens only at its last step.
  const blindHold = s.blind !== null && s.blind.revealStep < REVEAL_STEPS.length;
  const exportNow = (): DrillFile | null => {
    const f = drills ?? a.exportDrills();
    if (f) setDrills(f);
    return f;
  };
  return (
    <main className="stack" aria-label="Kill review">
      <div className="row">
        <span className={pm.terminated ? "stamp" : "stamp stamp--ok"} data-testid="stamp">{pm.stamp}</span>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={() => a.openLab()}>Backtest Lab</Button>
        <Button variant="ghost" size="sm" onClick={a.goLobby}>Lobby</Button>
      </div>
      {s.blind && <BlindReveal />}
      {!blindHold && <>
      <section className="scores">
        <div className="panel stack">
          <span className="eyebrow">Outcome</span>
          <p className="big num">{pm.scores.outcome}</p>
          <p className="muted">{pm.scores.outcomeLabel}</p>
        </div>
        <div className="panel stack">
          <span className="eyebrow">Decision quality</span>
          <p className="big num">{pm.scores.decisionQuality}</p>
          <p className="muted">{pm.scores.decisionLabel} · your plan <span className="num">{pm.scores.policySurvivalPct.toFixed(1)}%</span> vs do-nothing <span className="num">{pm.scores.baselineSurvivalPct.toFixed(1)}%</span></p>
        </div>
      </section>
      <QuestResults />
      <RunXpCard />
      <CalibrationScorecard />
      <PanelScorecard />
      {pm.pointOfNoReturn && (
        <section className="panel stack">
          <span className="eyebrow">Point of no return · T<span className="num">{pm.pointOfNoReturn.turn}</span> · {pm.pointOfNoReturn.period}</span>
          <p>{revealedText(s, pm.pointOfNoReturn.reason)}</p>
        </section>
      )}
      <section className="panel">
        <span className="eyebrow">Eight lenses</span>
        {pm.lenses.map((l) => (
          <details key={l.lens}>
            <summary>{l.lens}{l.skipped ? " · skipped" : ""}</summary>
            <p className="muted">{revealedText(s, l.text)}</p>
          </details>
        ))}
        <details>
          <summary>Anti-pattern and better path</summary>
          <p>{revealedText(s, pm.antiPattern)}</p>
          <ul>{pm.betterPath.map((b) => <li key={b}>{revealedText(s, b)}</li>)}</ul>
        </details>
      </section>
      <section className="panel stack">
        <span className="eyebrow">Rewind (keep lessons)</span>
        <div className="row">{pm.rewindOptions.map((id) => <Button key={id} onClick={() => a.rewind(id)}>Rewind to {id}</Button>)}</div>
      </section>
      <section className="panel stack" aria-label="Lesson cards">
        <span className="eyebrow">Lesson cards · Case Gym export</span>
        {pm.lessons.map((l) => (
          <div key={l.id} className="row"><ConceptPill id={l.conceptId} /><span>{revealedText(s, l.lesson)}</span></div>
        ))}
        <div className="row">
          <Button onClick={() => { const f = exportNow(); if (f) { void navigator.clipboard?.writeText(JSON.stringify(f, null, 2)).then(() => setCopied(true), () => setCopied(false)); } }} disabled={pm.lessons.length === 0}>
            {copied ? "Copied" : "Copy gym-gs- JSON"}
          </Button>
          <Button onClick={() => { const f = exportNow(); if (f) download(f, `gym-gs-${sc.id}.json`); }} disabled={pm.lessons.length === 0}>Download JSON</Button>
        </div>
        {drills && <pre className="json" data-testid="drill-json">{JSON.stringify(drills, null, 2)}</pre>}
      </section>
      </>}
    </main>
  );
}
