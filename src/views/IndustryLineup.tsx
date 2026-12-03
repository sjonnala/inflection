import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { ConceptPills } from "../components/ui/ConceptPill";
import { INDUSTRY_LABEL, LINEUP_CONCEPT_IDS, LINEUP_GROUP_SIZE, LINEUP_XP, type IndustryId } from "../domain/industryLineup";
import { lineupView, type LineupColumnView } from "../state/blindSelectors";

const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));

function Pick({ c, options }: { c: LineupColumnView; options: { id: IndustryId; label: string; taken: boolean }[] }) {
  const { setLineupGuess } = useActions();
  if (c.locked) return <span className="lineup__locked" data-testid={`lineup-locked-${c.id}`}>{INDUSTRY_LABEL[c.locked]}</span>;
  return (
    <select
      className="btn lineup__select"
      value={c.guess ?? ""}
      onChange={(e) => setLineupGuess(c.id, e.target.value === "" ? null : (e.target.value as IndustryId))}
      aria-label={`Industry for column ${c.id}`}
      data-testid={`lineup-pick-${c.id}`}
    >
      <option value="">Pick</option>
      {options.map((o) => <option key={o.id} value={o.id} disabled={o.taken && o.id !== c.guess}>{o.label}</option>)}
    </select>
  );
}

/**
 * GS-801 Identifying Industries: nine unlabeled common-size statements and nine industries. Picks are checked only
 * three at a time, and a wrong triple never says which of the three is off (the Rule of Three).
 */
export function IndustryLineup() {
  const s = useGameState();
  const { checkLineup, clearLineupGuesses, closeDrill } = useActions();
  const v = lineupView(s);
  const options = [...v.industries].sort((a, b) => a.label.localeCompare(b.label));
  const rows = v.columns[0];
  return (
    <main className="stack" aria-label="Identifying Industries">
      <div className="row">
        <h2>Forensic Drill · Identifying Industries</h2>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={closeDrill} data-testid="drill-close">Back</Button>
      </div>
      <section className="panel stack prose-panel">
        <p className="prose">
          Nine companies, nine industries, no names. Balance sheets are a share of total assets and income statements a share
          of revenue. Pick an industry for any three columns and check them together: a triple locks only when all three are
          right, and a miss never says which one. Solving all nine opens the Financial Signature Key.
        </p>
        <span className="muted">{v.source}</span>
      </section>
      <div className="row lineup__status" aria-live="polite">
        <span className="num" data-testid="lineup-locked-count">{v.lockedCount} of 9 locked</span>
        <span className="muted">checks <span className="num">{v.attempts}</span></span>
        <span className="spacer" />
        <Button variant="primary" size="sm" onClick={() => checkLineup()} disabled={v.solved || v.pendingCount !== LINEUP_GROUP_SIZE} data-testid="lineup-check">
          Check these three ({v.pendingCount}/{LINEUP_GROUP_SIZE})
        </Button>
        <Button size="sm" variant="ghost" onClick={clearLineupGuesses} disabled={v.pendingCount === 0}>Clear picks</Button>
      </div>
      {v.message && <p className="notice" role="status" data-testid="lineup-message">{v.message}</p>}
      <div className="table-wrap" data-testid="lineup-table">
        <table className="lineup">
          <thead>
            <tr><th scope="col">Common size</th>{v.columns.map((c) => <th key={c.id} scope="col" className="num">({c.id})</th>)}</tr>
          </thead>
          <tbody>
            <tr className="lineup__section"><th scope="row">Balance sheet, % of assets</th>{v.columns.map((c) => <td key={c.id} />)}</tr>
            {rows.balance.map((r, i) => (
              <tr key={r.label}><th scope="row">{r.label}</th>{v.columns.map((c) => <td key={c.id} className="num">{fmt(c.balance[i].pct)}</td>)}</tr>
            ))}
            <tr className="lineup__section"><th scope="row">Income statement, % of revenue</th>{v.columns.map((c) => <td key={c.id} />)}</tr>
            {rows.income.map((r, i) => (
              <tr key={r.label}><th scope="row">{r.label}</th>{v.columns.map((c) => <td key={c.id} className="num">{fmt(c.income[i].pct)}</td>)}</tr>
            ))}
            <tr><th scope="row">Asset turnover</th>{v.columns.map((c) => <td key={c.id} className="num">{c.assetTurnover.toFixed(2)}x</td>)}</tr>
            <tr><th scope="row">Your pick</th>{v.columns.map((c) => <td key={c.id}><Pick c={c} options={options} /></td>)}</tr>
          </tbody>
        </table>
      </div>
      {v.key && (
        <section className="panel stack" aria-label="Financial Signature Key" data-testid="signature-key">
          <span className="eyebrow">Financial Signature Key · {v.paid ? `+${LINEUP_XP} XP paid once` : "solved"}</span>
          {v.key.map((k) => (
            <p key={k.column}><strong className="num">({k.column})</strong> {k.industry}: <span className="muted">{k.signature}</span></p>
          ))}
          <ConceptPills ids={[...LINEUP_CONCEPT_IDS]} />
        </section>
      )}
    </main>
  );
}
