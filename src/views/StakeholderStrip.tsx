import { useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { STANCE_LABEL, type StanceId } from "../domain/stakeholders";
import { stakeholderRows } from "../state/intelligenceSelectors";
import { formatSigned } from "../state/selectors";

const STANCE_TONE: Record<StanceId, "ok" | "danger" | undefined> = { allied: "ok", supportive: undefined, skeptical: undefined, hostile: "danger" };

/** GS-704 War Room: the four stakeholders' trust (0-100) and stance, with the last turn's change. Reads, never steers. */
export function StakeholderStrip() {
  const s = useGameState();
  const rows = stakeholderRows(s);
  if (rows.length === 0) return null;
  return (
    <section className="panel stack trust-strip" aria-label="Stakeholder trust" data-testid="stakeholder-strip">
      <span className="eyebrow">Stakeholder trust</span>
      <ul className="trust-list">
        {rows.map((r) => (
          <li key={r.id} className={`trust trust--${r.stance}`} data-testid={`stakeholder-${r.id}`} data-stance={r.stance} data-trust={r.trust}>
            <span className="trust__name">{r.title}</span>
            <span
              className="trust__track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.trust}
              aria-label={`${r.title} trust ${r.trust} of 100, ${STANCE_LABEL[r.stance]}`}
            >
              <span className="trust__fill" style={{ width: `${r.trust}%` }} />
            </span>
            <span className="num trust__value">{r.trust}</span>
            <Badge tone={STANCE_TONE[r.stance]}>{STANCE_LABEL[r.stance]}</Badge>
            {r.lastDelta !== 0 && <span className="num muted trust__delta" data-testid={`stakeholder-delta-${r.id}`}>{formatSigned(r.lastDelta)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
