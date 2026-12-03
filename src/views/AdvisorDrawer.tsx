import { useActions, useGameState } from "../app/useGameStore";
import { Button } from "../components/ui/Button";
import { ConceptPills } from "../components/ui/ConceptPill";
import { Drawer } from "../components/ui/Overlay";
import { ADVISORS, MAX_CONSULTS_PER_TURN } from "../engine/advisors";
import { STANCE_LABEL } from "../domain/stakeholders";
import type { CouncilMemo } from "../engine/councilIntelligence";
import { councilView } from "../state/intelligenceSelectors";
import { currentMacro } from "../state/selectors";
import { maskIds, moveLabel } from "../state/blindSelectors";
import { PanelSection } from "./BoardroomPanels";

const POSITION_LABEL: Record<CouncilMemo["position"], string> = { press: "Press", hold: "Hold", cut: "Cut" };

/** GS-704: one seat's memo, grounded in the live meters, trust, role and hand. Pills open the concept (+15 XP once). */
function CouncilMemoCard({ m }: { m: CouncilMemo }) {
  const s = useGameState();
  return (
    <article className={`memo memo--${m.stance} enter`} data-testid={`council-memo-${m.seat}`} data-stance={m.stance}>
      <span className="row">
        <span className="eyebrow">{m.title}</span>
        <span className="spacer" />
        <span className="muted num">{STANCE_LABEL[m.stance]} · {m.trust}</span>
      </span>
      <strong className="memo__call">
        {POSITION_LABEL[m.position]}{m.recommendedMoveId ? ` · ${moveLabel(s, m.recommendedMoveId)}` : ""}
      </strong>
      {m.sentences.map((t, i) => <p key={i}>{maskIds(s, t)}</p>)}
      <ConceptPills ids={m.conceptIds} />
    </article>
  );
}

export function AdvisorDrawer() {
  const s = useGameState();
  const { closeDrawer, consult } = useActions();
  const period = currentMacro(s)?.period ?? "";
  const left = MAX_CONSULTS_PER_TURN - s.consults.length;
  const brief = councilView(s);
  return (
    <Drawer label="Advisor council" onClose={closeDrawer}>
      <div className="row">
        <h2>Advisor council</h2>
        <span className="spacer" />
        <Button variant="ghost" size="sm" onClick={closeDrawer} aria-label="Close advisor council">Close</Button>
      </div>
      <span className="seal">No Look-Ahead — {period} Knowledge Only</span>
      {brief && (
        <section className="stack" aria-label="Council brief" data-testid="council-brief">
          <p className="council__conflict" data-testid="council-conflict">{maskIds(s, brief.conflict)}</p>
          {brief.memos.map((m) => <CouncilMemoCard key={m.seat} m={m} />)}
        </section>
      )}
      <PanelSection />
      <span className="eyebrow">Consult one advisor in depth</span>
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
          {c.sentences.map((t, i) => <p key={i}>{maskIds(s, t)}</p>)}
          <ConceptPills ids={c.conceptIds} />
        </article>
      ))}
    </Drawer>
  );
}
