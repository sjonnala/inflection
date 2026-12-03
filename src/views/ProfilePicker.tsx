import { useState } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { AvatarPortrait } from "../components/ExecutivePortraits";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Overlay";
import { DISPLAY_NAME_MAX, SIMULATION_MODES, SIMULATION_MODE_LABEL, type AvatarDef } from "../domain/character";
import { rankView } from "../state/progressionSelectors";
import { AVATARS, profileView, ROLES, showOnboarding, statBars } from "../state/selectors";
import { ProgressionPanel } from "./ProgressionPanel";

/** GS-804: the avatar's editorial vector portrait (or its assetSlots.portrait2d art once it lands). */
export function AvatarEmblem({ avatar, size = "md" }: { avatar: AvatarDef | null; size?: "sm" | "md" | "lg" }) {
  return <AvatarPortrait avatar={avatar} size={size} />;
}

/** GS-804 Lobby profile badge: who takes the chair, at a glance. Display only; the top-nav pill opens the editor. */
export function LobbyProfileBadge() {
  const s = useGameState();
  const v = profileView(s);
  const r = rankView(s);
  return (
    <div className="row lobby-badge" data-testid="lobby-profile-badge">
      <AvatarEmblem avatar={v.avatar} size="lg" />
      <span className="stack lobby-badge__text">
        <strong>{v.displayName}</strong>
        <span className="muted">{v.avatar ? v.avatar.archetype : "No avatar yet"} · {v.role ? v.role.title : "No role yet"} · {r.rank.title}</span>
      </span>
    </div>
  );
}

const MODE_HINT = {
  rpg: "Your role tilts move and pitch odds within a small, shown band.",
  pure_benchmark: "Every role modifier is exactly 0: the historical numbers, untouched.",
} as const;

/** GS-701 selector: name, avatar, role (5 stats, strength, trade-off) and the RPG / Pure Benchmark toggle. */
export function ProfilePicker() {
  const s = useGameState();
  const a = useActions();
  const v = profileView(s);
  const [name, setName] = useState(s.profile.displayName);
  return (
    <div className="stack profile-picker" data-testid="profile-picker">
      <label className="stack profile-picker__name">
        <span className="eyebrow">Display name</span>
        <input
          className="search__input"
          value={name}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => a.setDisplayName(name)}
          onKeyDown={(e) => { if (e.key === "Enter") a.setDisplayName(name); }}
          data-testid="profile-name"
        />
      </label>
      <div className="stack">
        <span className="eyebrow">Avatar</span>
        <div className="avatar-grid" role="group" aria-label="Avatar">
          {AVATARS.map((av) => (
            <button
              key={av.avatarId}
              type="button"
              className="avatar-option"
              aria-pressed={s.profile.avatarId === av.avatarId}
              onClick={() => a.selectAvatar(av.avatarId)}
              data-testid={`avatar-${av.avatarId}`}
            >
              <AvatarEmblem avatar={av} />
              <span className="stack avatar-option__text"><strong>{av.name}</strong><span className="muted">{av.archetype}</span></span>
            </button>
          ))}
        </div>
      </div>
      <div className="stack">
        <span className="eyebrow">Role</span>
        <div className="role-grid" role="group" aria-label="Role">
          {ROLES.map((r) => (
            <button
              key={r.roleId}
              type="button"
              className="role-option"
              aria-pressed={s.profile.roleId === r.roleId}
              onClick={() => a.selectRole(r.roleId)}
              data-testid={`role-${r.roleId}`}
            >
              <strong>{r.title}</strong>
              <span className="stat-bars" aria-label={`${r.title} stats`}>
                {statBars(r).map((b) => (
                  <span key={b.key} className="stat-bar">
                    <span className="stat-bar__label">{b.label}</span>
                    <span className="stat-bar__track"><span className="stat-bar__fill" style={{ width: `${b.pct}%` }} /></span>
                    <span className="num stat-bar__value">{b.value}</span>
                  </span>
                ))}
              </span>
              <span className="role-option__line"><span className="eyebrow">Strength</span> {r.strength}</span>
              <span className="role-option__line muted"><span className="eyebrow">Trade-off</span> {r.tradeOff}</span>
              <span className="mono muted role-option__mech">{r.mechanics}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="stack">
        <span className="eyebrow">Simulation mode</span>
        <div className="row" role="group" aria-label="Simulation mode">
          {SIMULATION_MODES.map((m) => (
            <button
              key={m}
              type="button"
              className="chip"
              aria-pressed={s.profile.simulationMode === m}
              onClick={() => a.setSimulationMode(m)}
              data-testid={`mode-${m}`}
            >
              {SIMULATION_MODE_LABEL[m]}
            </button>
          ))}
        </div>
        <span className="muted" data-testid="mode-hint">{MODE_HINT[s.profile.simulationMode]}</span>
        {v.pendingForNextRun && <span className="notice" role="status" data-testid="profile-pending">Role, mode and perk changes apply from your next run.</span>}
      </div>
    </div>
  );
}

type ProfileTab = "profile" | "progression";
const TABS: readonly { id: ProfileTab; label: string }[] = [{ id: "profile", label: "Profile" }, { id: "progression", label: "Progression" }];

/** Top-nav pill: avatar, name, rank and XP (GS-702); opens the profile modal from any screen. */
export function ProfilePill() {
  const s = useGameState();
  const a = useActions();
  const v = profileView(s);
  const r = rankView(s);
  const [tab, setTab] = useState<ProfileTab>("profile");
  return (
    <>
      <button type="button" className="chip profile-pill" onClick={a.openProfile} data-testid="nav-profile" aria-haspopup="dialog" aria-label={r.pillLabel}>
        <AvatarEmblem avatar={v.avatar} size="sm" />
        <span>{v.displayName}</span>
        <span className="muted" data-testid="nav-rank">{r.rank.title} · <span className="num">{r.totalXp.toLocaleString("en-US")}</span> XP</span>
        {!v.modifiersOn && <span className="eyebrow">{v.modeLabel}</span>}
      </button>
      {s.profileOpen && (
        <Modal label="Executive profile" onClose={a.closeProfile}>
          <span className="eyebrow">Executive profile</span>
          <h2>Who takes the chair</h2>
          <div className="row" role="tablist" aria-label="Profile sections">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" className="chip" aria-selected={tab === t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)} data-testid={`profile-tab-${t.id}`}>
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={tab === "profile" ? "Profile" : "Progression"}>
            {tab === "profile" ? <ProfilePicker key={s.save.activeSlotId} /> : <ProgressionPanel />}
          </div>
          <Button variant="primary" onClick={a.closeProfile} data-testid="profile-done">Done</Button>
        </Modal>
      )}
    </>
  );
}

/** First-visit Lobby panel: compact, dismissible, never blocks quick play (every case card stays live behind it). */
export function OnboardingPanel() {
  const s = useGameState();
  const a = useActions();
  const [expanded, setExpanded] = useState(false);
  if (!showOnboarding(s)) return null;
  return (
    <aside className="panel stack onboarding enter" aria-label="Choose your executive" data-testid="onboarding">
      <div className="row">
        <Badge>New</Badge>
        <span>Pick an avatar and a role, or jump straight into a case. You can change both any time from the top bar.</span>
        <span className="spacer" />
        <Button size="sm" variant={expanded ? "ghost" : "primary"} onClick={() => setExpanded((x) => !x)} data-testid="onboarding-toggle">
          {expanded ? "Hide" : "Choose role"}
        </Button>
        <Button size="sm" variant="ghost" onClick={a.dismissOnboarding} aria-label="Dismiss onboarding" data-testid="onboarding-dismiss">Dismiss</Button>
      </div>
      {expanded && <ProfilePicker />}
    </aside>
  );
}
