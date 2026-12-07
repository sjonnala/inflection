// GS-805 Static Cohort Brier Compare: a drawer where a class pastes two or more spoiler-free Blind Chair or Daily Tape
// share cards and sees a live calibration leaderboard ranked by REAL Brier, the cohort mean and the spread. Zero
// backend: parsing and ranking are the pure src/domain/cohortCompare.ts; nothing leaves the browser. GS-806 adds a
// Download CSV button (RFC 4180, formula-safe) once at least one card parses.
import { useMemo, useState } from "react";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Drawer } from "../components/ui/Overlay";
import { BRACKET_LABEL } from "../domain/blindChair";
import { cohortCsvFromText, compareCohort, MIN_COHORT, SAMPLE_COHORT_TEXT, type RankedEntry } from "../domain/cohortCompare";

const b3 = (v: number | null): string => (v === null ? "—" : v.toFixed(3));
const signed = (v: number): string => `${v > 0 ? "+" : ""}${v.toFixed(3)}`;

function bracketOf(e: RankedEntry): string {
  if (e.kind === "daily_tape") return "Daily Tape";
  return e.bracket ? BRACKET_LABEL[e.bracket].replace(" Bracket", "") : "—";
}

function betOf(e: RankedEntry): string {
  if (e.kind === "daily_tape") return "n/a";
  return e.identityBet === null ? "none" : e.identityBet ? "correct" : "missed";
}

export const COHORT_CSV_FILENAME = "inflection-cohort-brier.csv";

/**
 * GS-806: hands the browser a CSV download built entirely in the page (a data: URL on a throwaway link), so nothing
 * leaves the machine. A byte-order mark lets spreadsheet apps read the file as UTF-8.
 */
export function downloadCsv(csv: string, filename: string): void {
  const a = document.createElement("a");
  a.href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${csv}`)}`;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** One dot per participant on a 0 (perfect) to 1 Brier line, with the cohort mean marked. */
function SpreadStrip({ ranked, mean }: { ranked: RankedEntry[]; mean: number | null }) {
  return (
    <div className="cohort-strip" role="img" aria-label={`Calibration spread of ${ranked.length} participants on a Brier scale from 0 to 1`} data-testid="cohort-strip">
      <span className="cohort-strip__axis" />
      {mean !== null && <span className="cohort-strip__mean" style={{ left: `${mean * 100}%` }} />}
      {ranked.map((e) => (
        <span key={e.index} className={e.rank === 1 ? "cohort-strip__dot cohort-strip__dot--best" : "cohort-strip__dot"} style={{ left: `${e.realBrier * 100}%` }} title={`${e.participant} ${b3(e.realBrier)}`} />
      ))}
      <span className="cohort-strip__label cohort-strip__label--lo num">0 perfect</span>
      <span className="cohort-strip__label cohort-strip__label--hi num">1 worst</span>
    </div>
  );
}

export function CohortCompareModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const summary = useMemo(() => compareCohort(text), [text]);
  const { ranked, rejected } = summary;
  return (
    <Drawer label="Cohort Compare" onClose={onClose} className="drawer--cohort">
      <div className="row">
        <span className="eyebrow">Classroom Cohort Compare · REAL Brier</span>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={onClose} data-testid="cohort-close">Close</Button>
      </div>
      <p className="prose muted">
        Paste two or more spoiler-free Blind Chair or Daily Tape share cards, one after another. Put a line such as
        "Name: Ana" above a card to label it. Everything stays in this browser.
      </p>
      <textarea
        className="cohort-input mono"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Share cards"
        placeholder={"Name: Ana\nInflection · Blind Chair\n..."}
        rows={8}
        spellCheck={false}
        data-testid="cohort-input"
      />
      <div className="row cohort-actions">
        <Button size="sm" variant="primary" onClick={() => setText(SAMPLE_COHORT_TEXT)} data-testid="cohort-sample">Load sample 4-student classroom cohort</Button>
        <Button size="sm" variant="ghost" onClick={() => setText("")} disabled={text === ""} data-testid="cohort-clear">Clear</Button>
        <Button size="sm" variant="ghost" onClick={() => downloadCsv(cohortCsvFromText(text), COHORT_CSV_FILENAME)} disabled={ranked.length === 0}
          title="One row per valid card, ranked by REAL Brier, for a gradebook" data-testid="cohort-csv">Download CSV</Button>
      </div>
      <p className="muted" aria-live="polite" data-testid="cohort-status">
        {ranked.length} valid card{ranked.length === 1 ? "" : "s"}
        {rejected.length > 0 ? `, ${rejected.length} ignored` : ""}
        {summary.enough ? "." : ` · paste at least ${MIN_COHORT} to compare.`}
      </p>
      {summary.enough && (
        <section className="stack enter" aria-label="Cohort leaderboard" data-testid="cohort-board">
          <div className="cohort-stats">
            <div className="stack cohort-stats__cell"><span className="eyebrow">Cohort mean Brier</span><span className="d100" data-testid="cohort-mean">{b3(summary.meanBrier)}</span></div>
            <div className="stack cohort-stats__cell"><span className="eyebrow">Calibration spread</span><span className="d100" data-testid="cohort-spread">{b3(summary.spread)}</span></div>
            <div className="stack cohort-stats__cell"><span className="eyebrow">Std dev</span><span className="d100" data-testid="cohort-sd">{b3(summary.stdDev)}</span></div>
          </div>
          <SpreadStrip ranked={ranked} mean={summary.meanBrier} />
          <div className="table-wrap">
            <table className="translation cohort-table" aria-label="Calibration leaderboard">
              <thead>
                <tr><th scope="col">#</th><th scope="col">Participant</th><th scope="col">Bracket</th><th scope="col">REAL Brier</th><th scope="col">vs mean</th><th scope="col">Identity bet</th></tr>
              </thead>
              <tbody>
                {ranked.map((e) => (
                  <tr key={e.index} data-testid={`cohort-row-${e.rank}`}>
                    <td className="num">{e.rank}</td>
                    <td><strong>{e.participant}</strong><br /><span className="muted cohort-table__case">{e.caseLabel}</span></td>
                    <td>{e.rank === 1 ? <Badge tone="ok">{bracketOf(e)}</Badge> : bracketOf(e)}</td>
                    <td className="num">{b3(e.realBrier)}</td>
                    <td className="num">{signed(e.vsMean)}</td>
                    <td>{betOf(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Blind <span className="num">{b3(summary.groupMeans.blind)}</span> · Historian <span className="num">{b3(summary.groupMeans.historian)}</span> · Daily Tape <span className="num">{b3(summary.groupMeans.daily_tape)}</span>.
            Lower is better; a Historian call knew the company, so compare Blind with Blind.
          </p>
        </section>
      )}
      {rejected.length > 0 && (
        <ul className="muted cohort-rejected" aria-label="Ignored lines" data-testid="cohort-rejected">
          {rejected.map((r) => <li key={`${r.line}-${r.reason}`}>Line <span className="num">{r.line}</span>: {r.reason}</li>)}
        </ul>
      )}
    </Drawer>
  );
}

/** The entry point: a button that opens the drawer, used in the Lobby, the Blind Chair reveal and the Daily Tape. */
export function CohortCompareButton({ testId, variant = "ghost" }: { testId: string; variant?: "ghost" | "default" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)} aria-haspopup="dialog" data-testid={testId}>Cohort Compare</Button>
      {open && <CohortCompareModal onClose={() => setOpen(false)} />}
    </>
  );
}
