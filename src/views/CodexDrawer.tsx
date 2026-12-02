import { useMemo, useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Drawer } from "../components/ui/Overlay";
import { MASTERY_STAGES, PILLAR_IDS, PILLAR_SHORT_LABEL, type MasteryStage } from "../domain/mastery";
import { DEFAULT_CODEX_FILTER, filterCodex, type CodexEntry, type CodexFilter } from "../engine/codex";
import { codexEntries } from "../state/campaignSelectors";

const MASTERY_LABEL: Record<MasteryStage, string> = { unseen: "Unseen", reviewed: "Reviewed", applied: "Applied", mastered: "Mastered" };
const MASTERY_TONE: Record<MasteryStage, "ok" | undefined> = { unseen: undefined, reviewed: undefined, applied: undefined, mastered: "ok" };

function CodexItem({ e, open, onToggle }: { e: CodexEntry; open: boolean; onToggle: () => void }) {
  return (
    <li className="codex-item" data-testid={`codex-${e.id}`}>
      <button type="button" className="codex-item__head" aria-expanded={open} onClick={onToggle} data-testid={`codex-toggle-${e.id}`}>
        <span className="row">
          <span className="eyebrow num">{e.pillarId} · {e.courseCode}</span>
          <span className="spacer" />
          <span className={`mastery-cell mastery-cell--${e.mastery}`} aria-hidden="true" />
          <Badge tone={MASTERY_TONE[e.mastery]}><span data-testid={`codex-mastery-${e.id}`}>{MASTERY_LABEL[e.mastery]}</span></Badge>
        </span>
        <strong>{e.title}</strong>
      </button>
      {open && (
        <div className="stack codex-item__body">
          <p className="prose"><span className="eyebrow">Lever</span> {e.lever}</p>
          <p className="prose callout">{e.ruleOfThumb}</p>
          <span className="muted">
            {e.citedIn.length === 0 ? "Not cited by a case move yet." : <>Cited in {e.citedIn.map((c) => c.name).join(", ")}</>}
          </span>
          <a href={e.url} target="_blank" rel="noreferrer noopener" className="codex-link">Open in MBA Business OS</a>
        </div>
      )}
    </li>
  );
}

/** GS-703 Framework Codex: all 104 concepts with mastery, citing cases and MBA Business OS links. */
export function CodexDrawer() {
  const s = useGameState();
  const { closeCodex, reviewConcept } = useActions();
  const [filter, setFilter] = useState<CodexFilter>(DEFAULT_CODEX_FILTER);
  const [openId, setOpenId] = useState<string | null>(null);
  const all = useMemo(() => codexEntries(s), [s]);
  const shown = filterCodex(all, filter);
  const toggle = (id: string): void => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    reviewConcept(id);
  };
  const patch = (p: Partial<CodexFilter>): void => setFilter((f) => ({ ...f, ...p }));
  return (
    <Drawer label="Framework Codex" onClose={closeCodex} className="drawer--codex">
      <div className="row">
        <span className="eyebrow">Framework Codex</span>
        <span className="spacer" />
        <button type="button" className="chip" onClick={closeCodex} data-testid="codex-close">Close</button>
      </div>
      <p className="muted prose">Every MBA Business OS concept the cases draw on. Opening one for the first time records a review.</p>
      <div className="row" role="group" aria-label="Pillar">
        <button type="button" className="chip" aria-pressed={filter.pillar === "all"} onClick={() => patch({ pillar: "all" })} data-testid="codex-pillar-all">
          All <span className="num chip__count">({all.length})</span>
        </button>
        {PILLAR_IDS.map((p) => (
          <button key={p} type="button" className="chip" aria-pressed={filter.pillar === p} title={PILLAR_SHORT_LABEL[p]} onClick={() => patch({ pillar: p })} data-testid={`codex-pillar-${p}`}>
            {p}
          </button>
        ))}
      </div>
      <div className="row" role="group" aria-label="Mastery">
        <button type="button" className="chip" aria-pressed={filter.mastery === "all"} onClick={() => patch({ mastery: "all" })} data-testid="codex-mastery-all">All</button>
        {MASTERY_STAGES.map((m) => (
          <button key={m} type="button" className="chip" aria-pressed={filter.mastery === m} onClick={() => patch({ mastery: m })} data-testid={`codex-mastery-filter-${m}`}>
            {MASTERY_LABEL[m]}
          </button>
        ))}
      </div>
      <div className="search" role="search">
        <input
          type="search"
          className="search__input"
          value={filter.query}
          placeholder="Search concepts, courses or cases..."
          aria-label="Search concepts"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => patch({ query: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Escape" && filter.query) { e.stopPropagation(); patch({ query: "" }); } }}
          data-testid="codex-search"
        />
        <span className="num search__count" aria-live="polite" data-testid="codex-count">{shown.length} of {all.length}</span>
      </div>
      <ul className="codex-list">
        {shown.map((e) => <CodexItem key={e.id} e={e} open={openId === e.id} onToggle={() => toggle(e.id)} />)}
      </ul>
      {shown.length === 0 && <p className="muted" role="status" data-testid="codex-empty">No concepts match. Clear the search or pick another filter.</p>}
    </Drawer>
  );
}
