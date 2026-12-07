// GS-802 Daily Tape screen: one anonymized period a day, a weak signal and two financial clues, a 0-100% call on the
// REAL outcome, then an instant REAL Brier, a two-sentence reveal, the framework link and a spoiler-free share card.
// Reads dailyView only; the store owns the date, the streak and the once-a-day XP.
import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ConceptPill } from "../components/ui/ConceptPill";
import { dailyView } from "../state/dailyTapeSlice";
import { PctInput } from "./BlindChairPanels";
import { CohortCompareButton } from "./CohortCompareModal";

export function DailyTape() {
  const s = useGameState();
  const { playDailyTape, closeDailyTape } = useActions();
  const [pct, setPct] = useState(50);
  const [copied, setCopied] = useState(false);
  const v = dailyView(s);
  if (!v) return null;
  const c = v.challenge;
  return (
    <main className="stack daily" aria-label="Daily Tape" data-testid="daily-tape">
      <div className="row">
        <span className="eyebrow">Daily Tape · <span className="num">{v.date}</span></span>
        <span className="spacer" />
        <Badge tone={v.streak > 0 ? "ok" : undefined}>Streak <span className="num" data-testid="daily-streak">{v.streak}</span></Badge>
        <Button variant="ghost" size="sm" onClick={closeDailyTape} data-testid="daily-close">Close</Button>
      </div>
      <section className="panel stack">
        <span className="eyebrow">{c.header} · company withheld</span>
        <p className="prose" data-testid="daily-briefing">{c.briefing}</p>
        <div className="signals signals--highlight">
          <span className="eyebrow">Weak signal</span>
          <p className="prose" data-testid="daily-signal">{c.weakSignal}</p>
        </div>
        <ul className="daily__clues" aria-label="Financial clues">
          {c.clues.map((x) => <li key={x} className="bench__result">{x}</li>)}
        </ul>
        <h2 className="daily__question" data-testid="daily-question">{c.question}</h2>
        {!v.play ? (
          <div className="stack">
            <PctInput value={pct} onChange={setPct} label="Your probability, REAL outcome" testId="daily-pct" />
            <div className="row">
              <Button variant="primary" onClick={() => playDailyTape(pct)} data-testid="daily-submit">Lock my call</Button>
              <span className="muted">First play today earns <span className="num">+{v.xp}</span> XP.</span>
            </div>
          </div>
        ) : (
          <div className="stack enter" data-testid="daily-result">
            <span className="row">
              <span className="eyebrow">REAL Brier</span>
              <span className="d100" data-testid="daily-brier">{v.play.brier.toFixed(2)}</span>
              <span className="muted">You said <span className="num">{v.play.pct}%</span>; it {v.play.outcome ? "happened" : "did not happen"}.</span>
            </span>
            {v.reveal && (
              <>
                {v.reveal.sentences.map((t) => <p key={t} className="prose" data-testid="daily-reveal">{t}</p>)}
                <span className="row"><span className="eyebrow">MBA framework</span><ConceptPill id={v.reveal.conceptId} /></span>
              </>
            )}
            {v.shareCard && (
              <>
                <pre className="json share-card" data-testid="daily-share">{v.shareCard}</pre>
                <div className="row">
                  <Button size="sm" onClick={() => { const t = v.shareCard ?? ""; void navigator.clipboard?.writeText(t).then(() => setCopied(true), () => setCopied(false)); }} data-testid="daily-copy">
                    {copied ? "Copied" : "Copy share card"}
                  </Button>
                  <CohortCompareButton testId="daily-cohort" />
                  <span className="muted">Best streak <span className="num">{v.bestStreak}</span> · next tape tomorrow.</span>
                </div>
              </>
            )}
          </div>
        )}
        {s.notice && <p className="notice" role="status">{s.notice}</p>}
      </section>
    </main>
  );
}
