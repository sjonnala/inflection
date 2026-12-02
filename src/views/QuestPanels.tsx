import { useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import type { QuestStatus } from "../domain/quests";
import { runQuestCards, type QuestCard } from "../state/campaignSelectors";

const STATUS_LABEL: Record<QuestStatus, string> = { active: "Active", completed: "Completed", failed: "Failed" };
const STATUS_TONE: Record<QuestStatus, "ok" | "danger" | undefined> = { active: undefined, completed: "ok", failed: "danger" };

function QuestRow({ q, showXp }: { q: QuestCard; showXp: boolean }) {
  return (
    <li className={`quest quest--${q.status}`} data-testid={`quest-${q.questId}`} data-status={q.status}>
      <span className="row">
        <span className="eyebrow">{q.def.kind === "primary" ? "Primary" : "Bonus"}</span>
        <strong>{q.def.title}</strong>
        <span className="spacer" />
        <Badge tone={STATUS_TONE[q.status]}>{STATUS_LABEL[q.status]}</Badge>
        {showXp && <span className="num" data-testid={`quest-xp-${q.questId}`}>+{q.xp}</span>}
      </span>
      <span className="muted quest__goal">{q.def.goal} <span className="num">{q.detail}</span></span>
      {showXp && q.alreadyPaid && <span className="muted quest__goal">Already rewarded in this profile, so it pays nothing again.</span>}
    </li>
  );
}

/** GS-703 War Room: the run's 1 Primary + 2 Bonus quests and their live standing. */
export function QuestStrip() {
  const s = useGameState();
  const quests = runQuestCards(s);
  if (quests.length === 0) return null;
  return (
    <section className="panel stack quest-strip" aria-label="Quests" data-testid="quest-strip">
      <span className="eyebrow">Quests · this run</span>
      <ul className="quest-list">{quests.map((q) => <QuestRow key={q.questId} q={q} showXp={false} />)}</ul>
    </section>
  );
}

/** GS-703 Post-Mortem: each quest's final result and the XP it paid. */
export function QuestResults() {
  const s = useGameState();
  if (!s.questResults) return null;
  const quests = runQuestCards(s);
  const done = quests.filter((q) => q.status === "completed").length;
  return (
    <section className="panel stack" aria-label="Quest results" data-testid="quest-results">
      <div className="row">
        <span className="eyebrow">Quest results</span>
        <span className="spacer" />
        <span className="num" data-testid="quest-results-count">{done} / {quests.length} completed</span>
      </div>
      <ul className="quest-list">{quests.map((q) => <QuestRow key={q.questId} q={q} showXp />)}</ul>
    </section>
  );
}
