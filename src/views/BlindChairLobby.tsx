import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { BRACKET_LABEL, type Bracket } from "../domain/blindChair";
import { blindAlias } from "../domain/blindLink";
import { blindDossiers, blindStatsOf } from "../state/blindSelectors";
import { CopyInviteButton } from "./BlindInvite";

const slug = (codename: string): string => codename.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const fmt = (v: number | null): string => (v === null ? "—" : v.toFixed(3));
const BRACKETS: readonly Bracket[] = ["blind", "suspect", "historian"];

/** GS-801: the Lobby switch into Blind Chair mode. */
export function BlindToggle() {
  const s = useGameState();
  const { setBlindMode } = useActions();
  return (
    <button type="button" className="chip" aria-pressed={s.blindMode} onClick={() => setBlindMode(!s.blindMode)} data-testid="blind-toggle">
      {s.blindMode ? "Blind Chair on" : "Blind Chair"}
    </button>
  );
}

/** Per-bracket calibration: recognized runs live in their own rows and never move the Blind Bracket numbers. */
function BlindStatsPanel() {
  const s = useGameState();
  const st = blindStatsOf(s);
  return (
    <section className="panel stack" aria-label="Blind Chair calibration" data-testid="blind-stats">
      <span className="eyebrow">Calibration by bracket · REAL outcome Brier vs MODEL 1,000-trial Brier</span>
      <div className="blind-stats">
        {BRACKETS.map((b) => (
          <div key={b} className="stack blind-stats__cell" data-testid={`blind-stats-${b}`}>
            <strong>{BRACKET_LABEL[b]}</strong>
            <span className="muted">runs <span className="num">{st[b].runs}</span></span>
            <span className="muted">REAL <span className="num">{fmt(st[b].meanRealBrier)}</span> · MODEL <span className="num">{fmt(st[b].meanModelBrier)}</span></span>
          </div>
        ))}
        <div className="stack blind-stats__cell" data-testid="blind-stats-detective">
          <strong>Detective</strong>
          <span className="muted">identity bets <span className="num">{st.detective.bets}</span></span>
          <span className="muted">correct <span className="num">{st.detective.correct}</span></span>
        </div>
      </div>
      <p className="muted">Lower Brier is better. Only runs where you answered No at the Recognition Gate count as Blind.</p>
    </section>
  );
}

/**
 * The disguised dossiers. Codename, disguised industry and a relative calendar only: no names, no years. Each card is a
 * container with two sibling controls (open the dossier, copy a ?blind= invite), never a button inside a button.
 */
export function BlindLobby() {
  const { openScenario } = useActions();
  const s = useGameState();
  const dossiers = blindDossiers();
  return (
    <>
      <section className="panel stack prose-panel" aria-label="Blind Chair">
        <span className="eyebrow">Blind Chair · play the case before you know the company</span>
        <p className="prose">
          Each dossier is a real turning point with the company disguised: a codename, money in CU, a relative calendar and
          filings you can read with the Forensic Bench. Seal a private survival forecast before the Council speaks, then see
          the real outcome scored before the company is named. Copy an invite link to send a classmate the same disguised case.
        </p>
      </section>
      <section className="lobby-grid" aria-label="Blind dossiers">
        {dossiers.map((d, i) => (
          <article key={d.caseId} className="card card--dossier enter" style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${i})` }}>
            <button
              type="button"
              className="dossier-open"
              data-testid={`blind-dossier-${slug(d.codename)}`}
              onClick={() => openScenario(d.caseId)}
            >
              <span className="row"><Badge tone="ok">BLIND-READY</Badge><Badge>{d.industry}</Badge></span>
              <h3>{d.codename} <span className="num muted">{d.span}</span></h3>
              <span className="lesson">{d.subtitle}</span>
              <span className="eyebrow">Disguised dossier</span>
            </button>
            <span className="spacer" />
            <CopyInviteButton alias={blindAlias(d.codename)} roleId={s.profile.roleId} codename={d.codename} testId={`blind-invite-${slug(d.codename)}`} />
          </article>
        ))}
      </section>
      <BlindStatsPanel />
    </>
  );
}
