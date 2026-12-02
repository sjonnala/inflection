import { useGameState } from "../app/useGameStore";
import { XP_REASON_LABEL } from "../engine/progressionEngine";

/** GS-702 Post-Mortem: the XP this run earned, line by line, and any rank crossed. */
export function RunXpCard() {
  const s = useGameState();
  const x = s.runXp;
  if (!x) return null;
  return (
    <section className="panel stack" aria-label="Experience earned" data-testid="run-xp">
      <div className="row">
        <span className="eyebrow">Experience earned</span>
        <span className="spacer" />
        <span className="num" data-testid="run-xp-total">+{x.awarded.toLocaleString("en-US")} XP</span>
      </div>
      {x.alreadyPaid && <p className="muted" data-testid="run-xp-repeat">You already earned XP for this exact run, so it pays nothing again.</p>}
      <ul className="xp-lines">
        {x.lines.map((l) => (
          <li key={l.reason} className="row" data-testid={`run-xp-${l.reason}`}>
            <span>{XP_REASON_LABEL[l.reason]}</span>
            <span className="muted">{l.detail}</span>
            <span className="spacer" />
            <span className="num">+{l.amount}</span>
          </li>
        ))}
      </ul>
      {x.rankUp && (
        <p className="rank-up" role="status" data-testid="run-xp-rankup">
          Promoted to <strong>{x.rankUp.to.title}</strong>. {x.rankUp.to.perkSlots > x.rankUp.from.perkSlots ? "A new perk slot is open in your profile." : "New perks may be unlocked in your profile."}
        </p>
      )}
      <span className="muted">Total <span className="num">{x.totalXpAfter.toLocaleString("en-US")}</span> XP</span>
    </section>
  );
}
