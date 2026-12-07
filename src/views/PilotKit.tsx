// GS-806 Professor Pilot Kit: the printable Student Handout (live Blind Chair run, spoiler-free) and Faculty Debrief
// (reveal step 4 onward, the answer key). Content comes from the pure view models in src/state/pilotKit.ts; layout is
// @media print only (src/styles/print.css), so nothing here changes the screen.
import { useGameState } from "../app/useGameStore";
import { PrintAction } from "../components/ui/PrintSheet";
import { debriefOpen, facultyDebrief, studentHandout, type FacultyDebrief, type StudentHandout } from "../state/pilotKit";
import { stepNo } from "../state/blindSelectors";

const b3 = (v: number): string => v.toFixed(3);
const z2 = (v: number | null): string => (v === null || !Number.isFinite(v) ? "n/a" : v.toFixed(2));

export function StudentHandoutSheet({ h }: { h: StudentHandout }) {
  return (
    <div data-testid="handout-sheet">
      <p className="print-sheet__meta">Inflection · Blind Chair · Student case brief</p>
      <h1>{h.codename} <span className="num">({h.span})</span></h1>
      <p>{h.industry}. {h.subtitle}.</p>
      <p className="print-sheet__meta">You play against the {h.modeLabel} kill meter. Periods: {h.calendar.join(", ")}.</p>
      <section className="print-sheet__keep">
        <h2>Where the case stands</h2>
        <p><strong>{h.period}</strong></p>
        <p>{h.briefing}</p>
        {h.weakSignals.length > 0 && <ul>{h.weakSignals.map((w) => <li key={w}>Weak signal: {w}</li>)}</ul>}
      </section>
      <section className="print-sheet__keep">
        <h2>Masked financials (CU)</h2>
        {h.filingLabels.length === 0 ? <p className="print-sheet__note">No filing is readable yet.</p> : (
          <table aria-label="Masked CU financial table">
            <thead><tr><th scope="col">Line</th>{h.filingLabels.map((l) => <th scope="col" key={l} className="num">{l}</th>)}</tr></thead>
            <tbody>{h.table.map((r) => <tr key={r.label}><th scope="row">{r.label}</th>{r.cells.map((c, i) => <td key={`${r.label}-${h.filingLabels[i]}`} className="num">{c}</td>)}</tr>)}</tbody>
          </table>
        )}
      </section>
      <section>
        <h2>The move hand</h2>
        <ol>{h.moves.map((m) => <li key={m.id}><span className="num">{m.id}</span> {m.title}</li>)}</ol>
      </section>
      <section>
        <h2>Prepare for discussion</h2>
        <ol>{h.questions.map((q) => <li key={q}>{q}<div className="print-sheet__answer" /></li>)}</ol>
      </section>
      <p className="print-sheet__note">{h.footnote}</p>
    </div>
  );
}

export function FacultyDebriefSheet({ d }: { d: FacultyDebrief }) {
  const r = d.result;
  return (
    <div data-testid="debrief-sheet">
      <p className="print-sheet__meta">Inflection · Blind Chair · Faculty debrief · answer key, do not hand out before the reveal</p>
      <h1>{d.realName} <span className="num">({d.realYears})</span></h1>
      <p className="print-sheet__meta">Played as {d.codename} ({d.span}).</p>
      <section className="print-sheet__keep">
        <h2>Historical outcome</h2>
        <p><strong>{d.outcomeLabel}</strong> (real outcome <span className="num">{d.realOutcome}</span>). {d.outcomeNote}</p>
        <ul className="print-sheet__note">{d.sources.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <section className="print-sheet__keep">
        <h2>This run</h2>
        <table aria-label="Run result">
          <tbody>
            <tr><th scope="row">Bracket and posture</th><td>{r.bracket} · {r.posture}</td></tr>
            <tr><th scope="row">Sealed stance, final belief</th><td className="num">{Math.round(r.stancePct)}% to {Math.round(r.finalPct)}%</td></tr>
            <tr><th scope="row">REAL Brier</th><td className="num">{b3(r.realBrier)}</td></tr>
            <tr><th scope="row">MODEL Brier, plan survival</th><td className="num">{b3(r.modelBrier)} · {r.modelSurvivalPct.toFixed(1)}%</td></tr>
            <tr><th scope="row">Identity bet, ethics flags</th><td>{r.identity} · <span className="num">{r.ethicsFlags}</span></td></tr>
          </tbody>
        </table>
      </section>
      <section className="print-sheet__keep">
        <h2>Forensic summary (Z, F, M on the ledger-adjusted filings)</h2>
        <table aria-label="Forensic summary">
          <thead><tr><th scope="col">Filing</th><th scope="col">Real period</th><th scope="col" className="num">Altman Z</th><th scope="col">Zone</th><th scope="col" className="num">Piotroski F</th><th scope="col" className="num">Beneish M</th></tr></thead>
          <tbody>
            {d.forensics.map((f) => (
              <tr key={f.label}>
                <td>{f.label}</td><td>{f.realLabel}</td><td className="num">{z2(f.altmanZ)}</td><td>{f.altmanZone}</td>
                <td className="num">{f.piotroskiF === null ? "n/a" : `${f.piotroskiF} of 9`}</td>
                <td className="num">{z2(f.beneishM)}{f.beneishElevated ? <span className="print-sheet__flag"> elevated</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="print-sheet__keep">
        <h2>Sealed C-Suite Panel incentives</h2>
        <table aria-label="Incentive cards">
          <thead><tr><th scope="col">Seat</th><th scope="col">Agenda</th><th scope="col">Pay bias</th><th scope="col">Blind spot</th></tr></thead>
          <tbody>{d.incentives.map((c) => <tr key={c.seat}><td>{c.seat}</td><td>{c.agenda}</td><td>{c.compensationBias}</td><td>{c.blindSpot}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="print-sheet__keep">
        <h2>Moves played and MBA concepts cited</h2>
        {d.movesPlayed.length === 0 ? <p className="print-sheet__note">No moves were committed in this run.</p> : <ul>{d.movesPlayed.map((m) => <li key={m.id}>{m.title}</li>)}</ul>}
        <ul>{d.concepts.map((c) => <li key={c.id}>{c.title} <span className="print-sheet__note">({c.id})</span></li>)}</ul>
      </section>
      <section className="print-sheet__keep">
        <h2>Discussion prompts</h2>
        <ul>{d.ethicsPrompts.map((p) => <li key={p}>{p}</li>)}</ul>
      </section>
      <section>
        <h2>Disguise ledger</h2>
        <table aria-label="Disguise ledger">
          <thead><tr><th scope="col">What students saw</th><th scope="col">What it was</th><th scope="col">Kind</th></tr></thead>
          <tbody>{d.translation.map((t, i) => <tr key={`${t.section}-${i}`}><td>{t.masked}</td><td>{t.real}</td><td>{t.kind === "fact" ? "Fact" : "Disguise (fictional)"}</td></tr>)}</tbody>
        </table>
        <p className="print-sheet__note">Filing figures marked design calibration are approximate and unverified: verify before reuse.</p>
      </section>
    </div>
  );
}

/** Live blind run only: a quiet action that prints the spoiler-free brief and the masked CU table. */
export function PrintHandoutButton() {
  const s = useGameState();
  if (!studentHandout(s)) return null;
  return (
    <PrintAction label="Print student handout" sheetLabel="Student handout" testId="print-handout"
      render={() => {
        const h = studentHandout(s);
        return h ? <StudentHandoutSheet h={h} /> : null;
      }} />
  );
}

/** Reveal screen: the answer key, enabled once step 4 has opened the sealed incentive cards. */
export function PrintDebriefButton() {
  const s = useGameState();
  if (!s.blind || !s.blindReport) return null;
  const open = debriefOpen(s);
  return (
    <PrintAction label="Print faculty debrief" sheetLabel="Faculty debrief" testId="print-debrief" disabled={!open}
      title={open ? undefined : `Opens at reveal step ${stepNo("translation")}, with the sealed incentive cards`}
      render={() => {
        const d = facultyDebrief(s);
        return d ? <FacultyDebriefSheet d={d} /> : null;
      }} />
  );
}
