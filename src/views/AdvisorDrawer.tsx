import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { ConceptPills } from "../components/ui/ConceptPill";
import { Drawer } from "../components/ui/Overlay";
import { ADVISORS, MAX_CONSULTS_PER_TURN } from "../engine/advisors";
import { currentMacro } from "../state/selectors";

export function AdvisorDrawer() {
  const s = useGameState();
  const { closeDrawer, consult } = useActions();
  const period = currentMacro(s)?.period ?? "";
  const left = MAX_CONSULTS_PER_TURN - s.consults.length;
  return (
    <Drawer label="Advisor council" onClose={closeDrawer}>
      <div className="row">
        <h2>Advisor council</h2>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={closeDrawer} aria-label="Close advisor council">Close</Button>
      </div>
      <span className="seal">No Look-Ahead — {period} Knowledge Only</span>
      <p className="muted"><span className="num">{left}</span> of <span className="num">{MAX_CONSULTS_PER_TURN}</span> consults left this turn.</p>
      <div className="advisors" role="group" aria-label="Choose an advisor">
        {ADVISORS.map((a) => (
          <Button key={a.id} onClick={() => consult(a.id)} disabled={left <= 0 || s.consults.some((c) => c.advisorId === a.id)}>
            {a.name}
          </Button>
        ))}
      </div>
      {s.consults.map((c) => (
        <article key={c.advisorId} className="answer enter">
          <span className="eyebrow">{c.advisorName} · {c.period}</span>
          {c.sentences.map((t, i) => <p key={i}>{t}</p>)}
          <ConceptPills ids={c.conceptIds} />
        </article>
      ))}
    </Drawer>
  );
}
