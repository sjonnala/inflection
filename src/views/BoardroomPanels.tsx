// GS-802 boardroom views: the C-Suite Panel v2 section of the advisor drawer, the quarter-end consensus-gap card on
// the Blind Chair desk, the incentive cards and ledger at reveal step 4, and the Post-Mortem Panel Scorecard.
// Each reads state through selectors; nothing here computes game rules.
import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { SeatPortrait } from "../components/ExecutivePortraits";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ConceptPills } from "../components/ui/ConceptPill";
import { ACCRUAL_LEDGER_CONCEPT_ID } from "../engine/accrualLedger";
import { FORENSIC_SCORES_CONCEPT_ID } from "../engine/forensics";
import { CROSS_EXAM_IDS, CROSS_EXAM_LABEL, MAX_CROSS_EXAM_PER_TURN, PANEL_SEAT_IDS, PANEL_SEATS, type CrossExamId, type IncentiveCard, type PanelSeatId } from "../domain/panel";
import { ledgerRevealView, panelView, pressureView, scorecardView, type SeatView } from "../state/panelSelectors";

const POSITION_LABEL: Record<SeatView["position"], string> = { press: "Press", hold: "Hold", cut: "Cut" };

function CardFace({ card, title }: { card: IncentiveCard; title: string }) {
  return (
    <dl className="incentive" data-testid={`incentive-${card.seatId}`}>
      <dt className="eyebrow">{title} · incentive card</dt>
      <dd><strong>Agenda:</strong> {card.agenda}</dd>
      <dd><strong>Paid on:</strong> {card.compensationBias}</dd>
      <dd><strong>Blind spot:</strong> {card.blindSpot}</dd>
    </dl>
  );
}

function SeatCard({ seat }: { seat: SeatView }) {
  return (
    <article className="memo enter" data-testid={`panel-seat-${seat.seatId}`}>
      <span className="row seat-head">
        <SeatPortrait seatId={seat.seatId} />
        <span className="eyebrow">{seat.title}</span>
        <span className="spacer" />
        <span className="muted">{seat.card ? "Card open" : "Card sealed"}</span>
      </span>
      <strong className="memo__call">{POSITION_LABEL[seat.position]}{seat.recommendation ? ` · ${seat.recommendation}` : ""}</strong>
      {seat.sentences.map((t, i) => <p key={i}>{t}</p>)}
      <ConceptPills ids={seat.conceptIds} />
      {seat.answers.map((a) => (
        <div key={a.questionId} className="answer" data-testid={`panel-answer-${seat.seatId}-${a.questionId}`}>
          <span className="eyebrow">{CROSS_EXAM_LABEL[a.questionId]}</span>
          {a.sentences.map((t, i) => <p key={i}>{t}</p>)}
          <ConceptPills ids={a.conceptIds} />
        </div>
      ))}
      {seat.card && <CardFace card={seat.card} title={seat.title} />}
    </article>
  );
}

/** Advisor drawer section: five seats, each with an angle, and three cross-examination questions per turn. */
export function PanelSection() {
  const s = useGameState();
  const { crossExamine } = useActions();
  const [seat, setSeat] = useState<PanelSeatId>("ceo");
  const [question, setQuestion] = useState<CrossExamId>("downside");
  const v = panelView(s);
  if (!v) return null;
  const asked = v.seats.find((x) => x.seatId === seat)?.answers.some((a) => a.questionId === question) ?? false;
  return (
    <section className="stack" aria-label="C-Suite Panel" data-testid="panel">
      <span className="row">
        <h3 className="panel-title">C-Suite Panel</h3>
        <span className="spacer" />
        <span className="muted" data-testid="panel-left"><span className="num">{v.questionsLeft}</span> of <span className="num">{MAX_CROSS_EXAM_PER_TURN}</span> questions left</span>
      </span>
      <p className="muted prose">Every seat argues from its own incentive card, sealed until the reveal. Testimony uses only the dossier and the tape.</p>
      {v.blocked ? <p className="muted" data-testid="panel-blocked">{v.blocked}</p> : (
        <>
          <div className="cross-exam" role="group" aria-label="Cross-examine a seat">
            <select className="btn" value={seat} onChange={(e) => setSeat(e.target.value as PanelSeatId)} aria-label="Seat" data-testid="panel-seat-select">
              {PANEL_SEAT_IDS.map((id) => <option key={id} value={id}>{PANEL_SEATS[id].title}</option>)}
            </select>
            <select className="btn" value={question} onChange={(e) => setQuestion(e.target.value as CrossExamId)} aria-label="Question" data-testid="panel-question-select">
              {CROSS_EXAM_IDS.map((id) => <option key={id} value={id}>{CROSS_EXAM_LABEL[id]}</option>)}
            </select>
            <Button size="sm" onClick={() => crossExamine(seat, question)} disabled={v.questionsLeft <= 0 || asked} data-testid="panel-ask">
              {asked ? "Asked" : "Ask"}
            </Button>
          </div>
          {v.seats.map((x) => <SeatCard key={x.seatId} seat={x} />)}
        </>
      )}
    </section>
  );
}

/** Blind Chair desk: the quarter-end consensus gap, put as a plain business choice with no verdict attached. */
export function QuarterEndPressure() {
  const s = useGameState();
  const { chooseAccrual } = useActions();
  const v = pressureView(s);
  if (!v) return null;
  return (
    <section className="panel stack" aria-label="Quarter-end close" data-testid="quarter-end">
      <span className="eyebrow">Quarter-end close · turn <span className="num">{v.turn}</span></span>
      <p className="prose">{v.prompt}</p>
      {v.booked ? (
        <p data-testid="quarter-end-booked"><Badge>Booked</Badge> {v.booked.label}</p>
      ) : (
        <div className="quarter-end__options">
          {v.options.map((o) => (
            <button key={o.id} type="button" className="btn quarter-end__option" onClick={() => chooseAccrual(o.id)} data-testid={`quarter-end-${o.id}`}>
              <strong>{o.label}</strong>
              <span className="muted">{o.detail}</span>
            </button>
          ))}
        </div>
      )}
      <p className="muted bench__note">Left open, the quarter is reported as it stands when the turn resolves.</p>
    </section>
  );
}

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

/** Reveal step 4: the five incentive cards and what the quarter-end closes did to trust and the Beneish M-Score. */
export function LedgerReveal() {
  const s = useGameState();
  const v = ledgerRevealView(s);
  if (!v) return null;
  const m = v.summary.mShift;
  return (
    <section className="stack" aria-label="Incentives and ledger" data-testid="ledger-reveal">
      <span className="eyebrow">The panel's incentive cards</span>
      <div className="incentive-grid">
        {v.cards.map((c) => <CardFace key={c.seatId} card={c} title={PANEL_SEATS[c.seatId].title} />)}
      </div>
      <span className="eyebrow">Accrual Reversal Ledger</span>
      {v.lines.length === 0 ? <p className="muted">No quarter-end close came due in this run.</p> : (
        <ul className="bench__results" data-testid="ledger-lines">{v.lines.map((l) => <li key={l} className="bench__result">{l}</li>)}</ul>
      )}
      <p className="prose" data-testid="ledger-cost">
        Market trust <span className="num">{signed(v.summary.marketCost)}</span>, board trust <span className="num">{signed(v.summary.boardCost)}</span> against the
        same run reported clean{m !== null ? <>; latest Beneish M <span className="num">{m >= 0 ? "+" : ""}{m.toFixed(2)}</span></> : ""}.
      </p>
      <ConceptPills ids={[ACCRUAL_LEDGER_CONCEPT_ID, FORENSIC_SCORES_CONCEPT_ID]} />
    </section>
  );
}

/** Post-Mortem: how each seat's calls fared, with the incentive cards behind a toggle (sealed in a blind run until step 4). */
export function PanelScorecard() {
  const s = useGameState();
  const [show, setShow] = useState(false);
  const v = scorecardView(s);
  if (!v) return null;
  return (
    <section className="panel stack" aria-label="Panel Scorecard" data-testid="panel-scorecard">
      <span className="row">
        <h3 className="panel-title">Panel Scorecard</h3>
        <span className="spacer" />
        <Button size="sm" variant="ghost" onClick={() => setShow(!show)} disabled={!v.cardsVisible} aria-pressed={show && v.cardsVisible} data-testid="scorecard-toggle">
          {!v.cardsVisible ? "Cards sealed until reveal step 4" : show ? "Hide incentive cards" : "Show incentive cards"}
        </Button>
      </span>
      <div className="table-wrap">
        <table className="translation">
          <thead><tr><th scope="col">Seat</th><th scope="col">Calls</th><th scope="col">Followed</th><th scope="col">Hits</th></tr></thead>
          <tbody>
            {v.rows.map((r) => (
              <tr key={r.seatId} data-testid={`scorecard-${r.seatId}`}>
                <th scope="row"><span className="seat-cell"><SeatPortrait seatId={r.seatId} size="sm" />{r.title}</span></th>
                <td className="num">{r.calls}</td>
                <td className="num">{r.seatId === "short_seller" ? "n/a" : r.followed}</td>
                <td className="num">{r.hits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {show && v.cardsVisible && (
        <div className="incentive-grid">{v.rows.map((r) => (r.card ? <CardFace key={r.seatId} card={r.card} title={r.title} /> : null))}</div>
      )}
    </section>
  );
}
