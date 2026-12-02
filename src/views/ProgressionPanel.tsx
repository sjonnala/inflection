import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { masteryTree, masteryView, perksView, rankView, slotsView } from "../state/progressionSelectors";

const STAGE_LABEL = { unseen: "Unseen", reviewed: "Reviewed", applied: "Applied", mastered: "Mastered" } as const;

/** Reads a chosen file's text (Blob.text where available, FileReader otherwise). */
function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : "");
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

function downloadText(text: string, filename: string): void {
  if (typeof URL.createObjectURL !== "function") return;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Three isolated profile slots, plus Export / Import of the active one. */
function SlotSwitcher() {
  const s = useGameState();
  const a = useActions();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const slots = slotsView(s);
  const onImport = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const res = a.importSlotJson(await readFileText(file));
      setMessage(res.ok ? { ok: true, text: "Profile imported into this slot." } : { ok: false, text: res.error ?? "Import failed." });
    } catch {
      setMessage({ ok: false, text: "The file could not be read." });
    }
  };
  return (
    <section className="stack" aria-label="Profile slots">
      <span className="eyebrow">Profile slots</span>
      <div className="slot-grid" role="group" aria-label="Profile slot">
        {slots.map((v) => (
          <button
            key={v.slotId}
            type="button"
            className="slot-option"
            aria-pressed={v.active}
            onClick={() => { setMessage(null); a.switchSlot(v.slotId); }}
            data-testid={`slot-${v.slotId}`}
          >
            <span className="eyebrow">{v.label}</span>
            {v.empty ? <span className="muted">Empty</span> : <strong>{v.displayName}</strong>}
            {!v.empty && <span className="muted">{v.rankTitle} · <span className="num">{v.totalXp.toLocaleString("en-US")}</span> XP</span>}
          </button>
        ))}
      </div>
      <span className="muted">Switching slots ends the current run and returns to the Lobby.</span>
      <div className="row">
        <Button size="sm" onClick={() => downloadText(a.exportSlotJson(), `inflection-${s.save.activeSlotId}.json`)} data-testid="slot-export">Export JSON</Button>
        <label className="btn btn--sm slot-import">
          Import JSON
          <input
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ""; }}
            data-testid="slot-import"
          />
        </label>
      </div>
      {message && <span className={message.ok ? "notice" : "notice notice--danger"} role="status" data-testid="slot-message">{message.text}</span>}
    </section>
  );
}

/** Rank title, XP and progress to the next rank. */
function RankBar() {
  const s = useGameState();
  const r = rankView(s);
  return (
    <section className="stack" aria-label="Rank">
      <div className="row">
        <span className="eyebrow">Rank <span className="num">{r.rank.level}</span> of 6</span>
        <span className="spacer" />
        <span className="num" data-testid="rank-xp">{r.totalXp.toLocaleString("en-US")} XP</span>
      </div>
      <strong data-testid="rank-title">{r.rank.title}</strong>
      <span className="xp-bar" role="progressbar" aria-label="Progress to next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.pctToNext}>
        <span className="xp-bar__fill" style={{ width: `${r.pctToNext}%` }} />
      </span>
      <span className="muted" data-testid="rank-next">
        {r.next ? <><span className="num">{r.xpToNext.toLocaleString("en-US")}</span> XP to {r.next.title}</> : "Top rank reached."}
      </span>
    </section>
  );
}

/** Up to two perks, unlocked by rank, locked into a run when it starts. */
function PerksSelector() {
  const s = useGameState();
  const a = useActions();
  const v = perksView(s);
  return (
    <section className="stack" aria-label="Perks">
      <div className="row">
        <span className="eyebrow">Perks · <span className="num">{v.slotsUsed}</span> of <span className="num">{v.slotsAvailable}</span> equipped</span>
      </div>
      {!v.modeOn && <span className="muted" data-testid="perks-off">Pure Benchmark: every perk is exactly 0 until you switch back to RPG Mode.</span>}
      <div className="perk-grid" role="group" aria-label="Perk">
        {v.perks.map((p) => (
          <button
            key={p.perk.perkId}
            type="button"
            className="perk-option"
            aria-pressed={p.equipped}
            disabled={!p.canToggle}
            onClick={() => a.togglePerk(p.perk.perkId)}
            data-testid={`perk-${p.perk.perkId}`}
          >
            <strong>{p.perk.title}</strong>
            <span className="muted">{p.perk.effect}</span>
            {!p.unlocked && <Badge>Unlocks at {p.unlockTitle}</Badge>}
          </button>
        ))}
      </div>
      <span className="muted">Perks apply from your next run; a run keeps the perks it started with.</span>
    </section>
  );
}

/** The 104-concept skill tree, one branch per pillar. */
function MasteryTree() {
  const s = useGameState();
  const total = masteryView(s).overall;
  const tree = masteryTree(s);
  return (
    <section className="stack" aria-label="Concept mastery">
      <div className="row">
        <span className="eyebrow">Concept mastery</span>
        <span className="spacer" />
        <span className="mono muted" data-testid="mastery-overall">
          <span className="num">{total.reviewed}</span> reviewed · <span className="num">{total.applied}</span> applied · <span className="num">{total.mastered}</span> mastered of <span className="num">{total.total}</span>
        </span>
      </div>
      {tree.map((b) => (
        <div key={b.pillarId} className="mastery-branch" data-testid={`mastery-${b.pillarId}`}>
          <div className="row">
            <span>{b.pillarId} · {b.label}</span>
            <span className="spacer" />
            <span className="num">{b.pct}%</span>
          </div>
          <span className="xp-bar xp-bar--thin" aria-hidden="true"><span className="xp-bar__fill" style={{ width: `${b.pct}%` }} /></span>
          <span className="mastery-cells" role="list" aria-label={`${b.label} concepts`}>
            {b.concepts.map((c) => (
              <span key={c.conceptId} role="listitem" className={`mastery-cell mastery-cell--${c.stage}`} title={`${c.title} · ${STAGE_LABEL[c.stage]}`} aria-label={`${c.title}: ${STAGE_LABEL[c.stage]}`} />
            ))}
          </span>
        </div>
      ))}
      <span className="row mastery-legend" aria-hidden="true">
        {(["unseen", "reviewed", "applied", "mastered"] as const).map((st) => (
          <span key={st} className="row"><span className={`mastery-cell mastery-cell--${st}`} /> <span className="muted">{STAGE_LABEL[st]}</span></span>
        ))}
      </span>
    </section>
  );
}

/** GS-702 Progression tab of the profile modal. */
export function ProgressionPanel() {
  return (
    <div className="stack progression-panel" data-testid="progression-panel">
      <SlotSwitcher />
      <RankBar />
      <PerksSelector />
      <MasteryTree />
    </div>
  );
}
