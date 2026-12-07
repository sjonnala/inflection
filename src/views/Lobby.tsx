import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PRODUCT_NAME, PRODUCT_TAGLINE, type RegistryEntry } from "../data/registry";
import { ARCHETYPE_LABEL, MODE_LABEL, type Difficulty } from "../domain/types";
import { slotCampaign } from "../state/campaignSlice";
import { isDevMode } from "../state/playDriver";
import { currentSlot, lessonCardCount, recentRuns } from "../state/progressionSelectors";
import { lobbyEntries, trackCounts, TRACKS } from "../state/selectors";
import type { LobbyView } from "../state/store";
import { TrackRecord } from "./CalibrationScorecard";
import { isBlindCaseId } from "../domain/blindChair";
import { BlindLobby, BlindToggle } from "./BlindChairLobby";
import { CampaignJourney } from "./CampaignJourney";
import { CohortCompareButton } from "./CohortCompareModal";
import { LobbyProfileBadge, OnboardingPanel } from "./ProfilePicker";
import { dailyBadge } from "../state/dailyTapeSlice";

const SEARCH_PLACEHOLDER = "Search cases, eras, or lessons...";

const DIFFICULTIES: readonly { id: Difficulty; label: string }[] = [
  { id: "tutorial", label: "Tutorial +10" },
  { id: "standard", label: "Standard" },
  { id: "historian", label: "Historian −10" },
];

function ScenarioCard({ entry, index, featured }: { entry: RegistryEntry; index: number; featured?: boolean }) {
  const { openScenario } = useActions();
  const m = entry.meta;
  const locked = !m.playable;
  return (
    <button
      type="button"
      className={`card enter${featured ? " card--featured" : ""}`}
      style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${index})` }}
      aria-disabled={locked}
      data-testid={`scenario-${m.id}`}
      onClick={() => { if (!locked) openScenario(m.id); }}
    >
      <span className="row">
        <Badge>{ARCHETYPE_LABEL[m.archetype]}</Badge>
        <Badge>{MODE_LABEL[m.mode]}</Badge>
        {locked && <Badge>Locked preview</Badge>}
        {isBlindCaseId(m.id) && <Badge tone="ok">BLIND-READY</Badge>}
      </span>
      <h3>{m.name} <span className="num muted">{m.years}</span></h3>
      <span className="muted">{m.era}</span>
      <span className="lesson">{m.lesson}</span>
      <span className="spacer" />
      <span className="eyebrow">{m.format}</span>
    </button>
  );
}

const VIEWS: readonly { id: LobbyView; label: string }[] = [
  { id: "campaign", label: "Campaign Journey" },
  { id: "archive", label: "Archive / Free Play" },
];

/** GS-703: the Campaign Journey | Archive / Free Play switch and the per-slot Free Play toggle. */
function ViewSwitch() {
  const s = useGameState();
  const { setLobbyView, setFreePlay, setBlindMode } = useActions();
  const freePlay = slotCampaign(currentSlot(s)).freePlayUnlocked;
  return (
    <div className="row view-switch">
      <div className="row" role="group" aria-label="Lobby view">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className="chip" aria-pressed={!s.blindMode && s.lobbyView === v.id} onClick={() => { setBlindMode(false); setLobbyView(v.id); }} data-testid={`lobby-view-${v.id}`}>
            {v.label}
          </button>
        ))}
      </div>
      <span className="spacer" />
      <BlindToggle />
      <button type="button" className="chip" aria-pressed={freePlay} onClick={() => setFreePlay(!freePlay)} data-testid="free-play-toggle">
        {freePlay ? "Free Play on" : "Unlock Free Play"}
      </button>
    </div>
  );
}

export function Lobby() {
  const s = useGameState();
  const [dev] = useState(() => typeof window !== "undefined" && isDevMode(window.location.search));
  const blind = s.blindMode;
  const campaign = !blind && s.lobbyView === "campaign";
  const runs = recentRuns(s);
  const { setTrack, setSearch, setDifficulty, openPlaybook, dismissPlaybookNudge, openDailyTape } = useActions();
  const tape = dailyBadge(s);
  const entries = lobbyEntries(s.track, s.search);
  const counts = trackCounts();
  const featured = entries.find((e) => e.meta.featured) ?? entries.find((e) => e.meta.playable);
  const rest = entries.filter((e) => e !== featured);
  return (
    <main className="stack" aria-label="Lobby">
      <OnboardingPanel />
      {!s.save.playbookNudgeDismissed && (
        <aside className="nudge enter" aria-label="Playbook nudge" data-testid="playbook-nudge">
          <span>New to Inflection? Read the 60-Second Playbook.</span>
          <span className="spacer" />
          <Button size="sm" variant="primary" onClick={openPlaybook}>Read the Playbook</Button>
          <Button size="sm" variant="ghost" onClick={dismissPlaybookNudge} aria-label="Dismiss playbook nudge">Dismiss</Button>
        </aside>
      )}
      <section className={`lobby-hero${campaign || blind ? " lobby-hero--solo" : ""}`}>
        <div className="panel stack">
          <LobbyProfileBadge />
          <span className="eyebrow">Executive backtesting simulator</span>
          <h1>{PRODUCT_NAME}</h1>
          <p className="muted">{PRODUCT_TAGLINE} Sit in the chair at the moment it was decided, play the period with only what was knowable then, and backtest your plan across 1,000 histories.</p>
          <div className="row daily-cta">
            <Button variant="primary" onClick={openDailyTape} data-testid="lobby-daily">{tape.played ? "Today's tape is in" : "Daily Tape · 60-second blind forecast"}</Button>
            <span className="muted daily-cta__note" data-testid="lobby-daily-note">{tape.played ? "Come back tomorrow for a new tape." : "One masked checkpoint, one weak signal, one sealed call, scored by REAL Brier."}{tape.streak > 0 ? <> Streak <span className="num">{tape.streak}</span>.</> : ""}</span>
            <CohortCompareButton testId="lobby-cohort" />
          </div>
          <ViewSwitch />
          {!campaign && !blind && <>
          <div className="row" role="group" aria-label="Track">
            {TRACKS.map((t) => (
              <button key={t.id} type="button" className="chip" aria-pressed={s.track === t.id} onClick={() => setTrack(t.id)} data-testid={`track-${t.id}`}>
                {t.label} <span className="num chip__count">({counts[t.id]})</span>
              </button>
            ))}
          </div>
          <div className="search" role="search">
            <input
              type="search"
              className="search__input"
              value={s.search}
              placeholder={SEARCH_PLACEHOLDER}
              aria-label="Search cases"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape" && s.search) { e.stopPropagation(); setSearch(""); } }}
              data-testid="lobby-search"
            />
            <span className="num search__count" aria-live="polite" data-testid="lobby-result-count">{entries.length} of {counts[s.track]}</span>
          </div>
          </>}
          <div className="row" role="group" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => (
              <button key={d.id} type="button" className="chip" aria-pressed={s.difficulty === d.id} onClick={() => setDifficulty(d.id)}>{d.label}</button>
            ))}
          </div>
          {s.notice && <p className="notice" role="status">{s.notice}</p>}
        </div>
        {!campaign && !blind && featured && <ScenarioCard entry={featured} index={0} featured />}
      </section>
      {campaign && <CampaignJourney dev={dev} />}
      {blind && <BlindLobby />}
      {!campaign && !blind && (
        <section className="lobby-grid" aria-label="Scenarios">
          {rest.map((e, i) => <ScenarioCard key={e.meta.id} entry={e} index={i + 1} />)}
        </section>
      )}
      {!campaign && !blind && entries.length === 0 && (
        <p className="panel muted" role="status" data-testid="lobby-empty">
          No cases match that search. <Button size="sm" variant="ghost" onClick={() => setSearch("")}>Clear search</Button>
        </p>
      )}
      {runs.length === 0 && <TrackRecord />}
      {runs.length > 0 && (
        <section className="panel stack" aria-label="Recent runs">
          <span className="eyebrow">Recent runs · {lessonCardCount(s)} lesson cards kept</span>
          <TrackRecord />
          {runs.slice(0, 5).map((r) => (
            <div key={r.id} className="row">
              <span>{r.scenarioId}</span>
              <span className="num muted">{r.checkpointId}</span>
              <Badge tone={r.status === "killed" ? "danger" : "ok"}>{r.status}</Badge>
              <span className="spacer" />
              <span className="num">DQ {r.decisionQuality}</span>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setTrack("all")}>Show all scenarios</Button>
        </section>
      )}
    </main>
  );
}
