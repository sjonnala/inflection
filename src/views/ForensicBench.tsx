import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { ConceptPills } from "../components/ui/ConceptPill";
import type { FilingLines } from "../domain/blindChair";
import { FORENSIC_SCORES_CONCEPT_ID } from "../engine/forensics";
import { formatCu, type FilingView } from "../engine/masking";
import { filingsView, hoursView, toolCards } from "../state/blindSelectors";

const KEY_LINES: readonly { key: keyof FilingLines; label: string }[] = [
  { key: "revenue", label: "Revenue" },
  { key: "netIncome", label: "Net income" },
  { key: "cfo", label: "Cash from operations" },
  { key: "totalAssets", label: "Total assets" },
  { key: "longTermDebt", label: "Long-term debt" },
  { key: "equity", label: "Shareholders' equity" },
];

const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;

/** One filing: key lines in CU (already scaled), then the common-size statements. */
function Filing({ f }: { f: FilingView }) {
  return (
    <details className="filing" data-testid={`filing-${f.label}`}>
      <summary>
        {/* GS-802 QA fix: each label stays glued to its figure, and the groups wrap with a token gap, never mid-figure. */}
        <span className="filing__summary">
          <span className="num filing__fact">{f.label}</span>
          <span className="filing__fact" data-testid="filing-revenue">revenue <span className="num">{formatCu(f.lines.revenue, 1)}</span></span>
          <span className="filing__fact">net income <span className="num">{formatCu(f.lines.netIncome, 1)}</span></span>
        </span>
      </summary>
      <div className="filing__grid">
        <dl className="filing__list">
          {KEY_LINES.map((l) => (
            <div key={l.key} className="filing__row"><dt className="muted">{l.label}</dt><dd className="num">{formatCu(f.lines[l.key], 1)}</dd></div>
          ))}
        </dl>
        <dl className="filing__list" aria-label="Common-size balance sheet">
          {f.commonSize.balance.map((r) => (
            <div key={r.label} className="filing__row"><dt className="muted">{r.label}</dt><dd className="num">{pct(r.pct)}</dd></div>
          ))}
        </dl>
        <dl className="filing__list" aria-label="Common-size income statement">
          {f.commonSize.income.map((r) => (
            <div key={r.label} className="filing__row"><dt className="muted">{r.label}</dt><dd className="num">{pct(r.pct)}</dd></div>
          ))}
          <div className="filing__row"><dt className="muted">Asset turnover</dt><dd className="num">{f.commonSize.assetTurnover.toFixed(2)}x</dd></div>
        </dl>
      </div>
    </details>
  );
}

/** GS-801 Forensic Bench: five tools on the masked filings, paid for in Analyst Hours (4 to start, 2 per checkpoint). */
export function ForensicBench() {
  const s = useGameState();
  const { runForensicTool } = useActions();
  const [open, setOpen] = useState(true);
  const h = hoursView(s);
  const b = s.blind;
  if (!h || !b || !b.stance) return null;
  const files = filingsView(s);
  const cards = toolCards(s);
  return (
    <section className="panel stack bench" aria-label="Forensic Bench" data-testid="forensic-bench">
      <div className="row">
        <span className="eyebrow">Forensic Bench · analyst hours</span>
        <span className="spacer" />
        <span className="num" data-testid="hours-left">{h.left} of {h.earned} left</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show"}</Button>
      </div>
      {open && (
        <>
          {files.length === 0 && <p className="muted">No annual filing is readable yet.</p>}
          {files.map((f) => <Filing key={f.label} f={f} />)}
          <div className="bench__tools">
            {cards.map(({ def, blocked }) => (
              <div key={def.id} className="bench__tool stack">
                <Button size="sm" onClick={() => runForensicTool(def.id)} disabled={blocked !== null} data-testid={`tool-${def.id}`}>
                  {def.name} · <span className="num">{def.hours}h</span>
                </Button>
                <span className="muted bench__note">{blocked ?? def.blurb}</span>
              </div>
            ))}
          </div>
          {b.toolRuns.length > 0 && (
            <ol className="stack bench__results" aria-label="Bench results">
              {[...b.toolRuns].reverse().map((t) => (
                <li key={`${t.toolId}-${t.filingLabel}`} className="stack bench__result" data-testid={`tool-result-${t.toolId}`}>
                  <span className="eyebrow">{t.filingLabel}{t.priorLabel ? ` vs ${t.priorLabel}` : ""} · T{t.turn}</span>
                  <span className="mono">{t.headline}</span>
                </li>
              ))}
            </ol>
          )}
          <ConceptPills ids={[...new Set([FORENSIC_SCORES_CONCEPT_ID, ...cards.flatMap((c) => c.def.conceptIds)])]} />
        </>
      )}
    </section>
  );
}
