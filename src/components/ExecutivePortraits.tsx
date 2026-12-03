// GS-804 editorial portraits and trust meters. Restrained geometric vector art in the dark financial-terminal style:
// a framed bust plus one motif per executive, drawn in the avatar's tokens.css accent (via --avatar-accent) or, for the
// C-Suite Panel seats, in Bone and Muted only. Pure SVG, no raster, no external art. A real portrait dropped into an
// avatar's assetSlots.portrait2d replaces the vector without touching any caller.
import type { CSSProperties, ReactNode } from "react";
import type { AvatarDef, AvatarId } from "../domain/character";
import { PANEL_SEATS, type PanelSeatId } from "../domain/panel";
import type { StanceId } from "../domain/stakeholders";

export type PortraitSize = "sm" | "md" | "lg";

/** Accent comes from a tokens.css alias; components never hold a raw color. */
const accentStyle = (a: AvatarDef): CSSProperties => ({ ["--avatar-accent" as string]: `var(${a.accentToken})` }) as CSSProperties;

/** Shared bust: head and shoulders, centred in a 48-unit frame. */
function Bust() {
  return (
    <g className="vportrait__bust">
      <circle cx={24} cy={18.5} r={7} />
      <path d="M9.5,43 C9.5,33 16.5,28.5 24,28.5 C31.5,28.5 38.5,33 38.5,43 Z" />
    </g>
  );
}

/** One motif per avatar, read at a glance and meaningful at 22px: the archetype as a mark, never a face. */
const AVATAR_MOTIF: Record<AvatarId, { label: string; mark: ReactNode }> = {
  // The Steady Hand: a level line with its bubble centred.
  aria: { label: "level line", mark: <><path d="M15,37 H33" /><circle cx={24} cy={37} r={1.8} /></> },
  // The Closer: a chevron pointing to the signature line.
  marcus: { label: "closing chevron", mark: <path d="M18,33.5 L24,38.5 L30,33.5" /> },
  // The Builder: three stacked blocks.
  noor: { label: "stacked blocks", mark: <><rect x={20.5} y={38} width={7} height={3.2} /><rect x={22} y={34.5} width={7} height={3.2} /><rect x={19} y={31} width={7} height={3.2} /></> },
  // The Analyst: three ascending bars.
  kenji: { label: "ascending bars", mark: <><path d="M18.5,41 V37" /><path d="M24,41 V34" /><path d="M29.5,41 V31" /></> },
  // The Contrarian: a counter-diagonal that cuts against the frame.
  sofia: { label: "counter-diagonal", mark: <><path d="M17,40.5 L31,32" /><path d="M36,6 L42,12" /></> },
  // The Diplomat: two interlocking rings.
  theo: { label: "interlocking rings", mark: <><circle cx={21.5} cy={36.5} r={3.6} /><circle cx={26.5} cy={36.5} r={3.6} /></> },
};

/** Vector portrait for one avatar, or its assetSlots.portrait2d image when art lands. */
export function AvatarPortrait({ avatar, size = "md" }: { avatar: AvatarDef | null; size?: PortraitSize }) {
  if (!avatar) {
    return (
      <svg className={`vportrait vportrait--${size} vportrait--empty`} viewBox="0 0 48 48" role="img" aria-label="No avatar chosen" data-testid="portrait-empty">
        <rect className="vportrait__frame" x={1.5} y={1.5} width={45} height={45} rx={6} />
        <Bust />
      </svg>
    );
  }
  const label = `${avatar.name} portrait, ${avatar.archetype}`;
  if (avatar.assetSlots.portrait2d) {
    return <img className={`vportrait vportrait--${size}`} src={avatar.assetSlots.portrait2d} alt={label} style={accentStyle(avatar)} data-testid={`portrait-${avatar.avatarId}`} />;
  }
  const motif = AVATAR_MOTIF[avatar.avatarId];
  return (
    <svg className={`vportrait vportrait--${size}`} viewBox="0 0 48 48" role="img" aria-label={`${label}, ${motif.label}`} style={accentStyle(avatar)} data-testid={`portrait-${avatar.avatarId}`}>
      <rect className="vportrait__frame" x={1.5} y={1.5} width={45} height={45} rx={6} />
      <path className="vportrait__rule" d="M6,9 H14" />
      <Bust />
      <g className="vportrait__mark">{motif.mark}</g>
    </svg>
  );
}

/** C-Suite Panel v2 crests: the seat's function as a mark, Bone and Muted only (no Amber, no Vermilion). */
const SEAT_MOTIF: Record<PanelSeatId, { label: string; mark: ReactNode }> = {
  // CEO: the keystone above the arch.
  ceo: { label: "keystone", mark: <><path d="M19,9 H29 L27.5,14 H20.5 Z" /><path d="M14,16 Q24,8 34,16" /></> },
  // CFO: a ledger of three ruled lines.
  cfo: { label: "ruled ledger", mark: <><path d="M17,34 H31" /><path d="M17,37.5 H31" /><path d="M17,41 H26" /></> },
  // General Counsel: a balanced beam.
  general_counsel: { label: "balanced beam", mark: <><path d="M16,35 H32" /><path d="M24,35 V41" /><path d="M16,35 L14.5,39 H17.5 Z" /><path d="M32,35 L30.5,39 H33.5 Z" /></> },
  // Audit Chair: a lens over a grid.
  audit_chair: { label: "lens over grid", mark: <><path d="M17,34 H27 M17,38 H27 M20,31 V41 M24,31 V41" /><circle cx={29} cy={35} r={3.6} /><path d="M31.6,37.6 L34,40" /></> },
  // Short Seller: a descending line ending in a bar.
  short_seller: { label: "descending line", mark: <><path d="M16,32 L22,36 L26,34 L32,40" /><path d="M32,36 V40 H28" /></> },
};

export function SeatPortrait({ seatId, size = "md" }: { seatId: PanelSeatId; size?: PortraitSize }) {
  const motif = SEAT_MOTIF[seatId];
  return (
    <svg className={`vportrait vportrait--seat vportrait--${size}`} viewBox="0 0 48 48" role="img" aria-label={`${PANEL_SEATS[seatId].title} crest, ${motif.label}`} data-testid={`seat-portrait-${seatId}`}>
      <rect className="vportrait__frame" x={1.5} y={1.5} width={45} height={45} rx={6} />
      <Bust />
      <g className="vportrait__mark">{motif.mark}</g>
    </svg>
  );
}

// ---------- Trust meter ----------

/** Stance bands from src/domain/stakeholders.ts (Hostile < 30, Skeptical < 50, Supportive < 70, Allied 70+). */
export const STANCE_TICKS = [30, 50, 70] as const;

export function DeltaPill({ delta, testId }: { delta: number; testId?: string }) {
  if (delta === 0) return null;
  const up = delta > 0;
  return (
    <span className={`num delta-pill delta-pill--${up ? "up" : "down"}`} data-testid={testId} aria-label={`${up ? "up" : "down"} ${Math.abs(delta)} last turn`}>
      {up ? "+" : "-"}{Math.abs(delta)}
    </span>
  );
}

/**
 * Horizontal 0-100 meter with the stance bands ticked in. The fill moves by transform (scaleX) so the change animates on
 * the compositor; tokens.css zeroes the duration under prefers-reduced-motion and app.css drops the transition too.
 */
export function TrustMeter({ trust, stance, label }: { trust: number; stance: StanceId; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(trust)));
  return (
    <span className={`trust__track trust__track--${stance}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
      <span className="trust__fill" style={{ transform: `scaleX(${v / 100})` }} data-testid="trust-fill" />
      {STANCE_TICKS.map((t) => <span key={t} className="trust__tick" style={{ left: `${t}%` }} aria-hidden="true" />)}
    </span>
  );
}
