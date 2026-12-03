// GS-804 Diegetic 2D forensic instruments for the Forensic Bench: Altman Z zone gauge, Piotroski F pip strip, Beneish M
// cutoff gauge and the masked multi-year filing sparkline. Pure SVG. Colors come only from CSS classes in app.css, which
// read tokens.css. Every value arrives already computed by src/engine/forensics.ts through the state selectors, so these
// components draw and never score. Text inside the SVGs is limited to numbers, zone names and the masked filing labels.
import { ALTMAN_DISTRESS, ALTMAN_SAFE, BENEISH_THRESHOLD, type AltmanZone, type PiotroskiSignal } from "../engine/forensics";

const W = 320;
const TRACK_Y = 22;
const TRACK_H = 10;
const PAD = 12;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** Maps a value on [lo, hi] onto the gauge's drawable width. */
const scale = (lo: number, hi: number) => (v: number): number => PAD + ((clamp(v, lo, hi) - lo) / (hi - lo)) * (W - 2 * PAD);
const fixed = (v: number, d = 2): string => (Object.is(Math.round(v * 10 ** d), -0) ? 0 : v).toFixed(d);
const signed = (v: number, d = 2): string => `${v > 0 ? "+" : ""}${fixed(v, d)}`;

// ---------- Altman Z ----------

export const ALTMAN_DOMAIN = { lo: -1, hi: 5 } as const;
export const ALTMAN_ZONE_LABEL: Record<AltmanZone, string> = { distressed: "Distress", grey: "Grey", safe: "Safe" };

/** Segmented horizontal bar: distress below the engine's distress cutoff, grey to 2.99, safe above, with a needle at Z. */
export function AltmanGauge({ z, zone }: { z: number; zone: AltmanZone }) {
  const x = scale(ALTMAN_DOMAIN.lo, ALTMAN_DOMAIN.hi);
  const nx = x(z);
  const offScale = z < ALTMAN_DOMAIN.lo || z > ALTMAN_DOMAIN.hi;
  return (
    <svg
      className="vgauge vgauge--altman" viewBox={`0 0 ${W} 58`} role="img" data-testid="gauge-altman" data-zone={zone}
      aria-label={`Altman Z-Score ${fixed(z)}, ${ALTMAN_ZONE_LABEL[zone]} zone. Distress below ${fixed(ALTMAN_DISTRESS)}, safe above ${fixed(ALTMAN_SAFE)}.`}
    >
      <rect className="vgauge__seg vgauge__seg--danger" x={x(ALTMAN_DOMAIN.lo)} y={TRACK_Y} width={x(ALTMAN_DISTRESS) - x(ALTMAN_DOMAIN.lo)} height={TRACK_H} />
      <rect className="vgauge__seg vgauge__seg--grey" x={x(ALTMAN_DISTRESS)} y={TRACK_Y} width={x(ALTMAN_SAFE) - x(ALTMAN_DISTRESS)} height={TRACK_H} />
      <rect className="vgauge__seg vgauge__seg--ok" x={x(ALTMAN_SAFE)} y={TRACK_Y} width={x(ALTMAN_DOMAIN.hi) - x(ALTMAN_SAFE)} height={TRACK_H} />
      <line className="vgauge__cut" x1={x(ALTMAN_DISTRESS)} x2={x(ALTMAN_DISTRESS)} y1={TRACK_Y - 3} y2={TRACK_Y + TRACK_H + 3} />
      <line className="vgauge__cut" x1={x(ALTMAN_SAFE)} x2={x(ALTMAN_SAFE)} y1={TRACK_Y - 3} y2={TRACK_Y + TRACK_H + 3} />
      <text className="vgauge__tick" x={x(ALTMAN_DISTRESS)} y={TRACK_Y + TRACK_H + 14} textAnchor="middle">{fixed(ALTMAN_DISTRESS)}</text>
      <text className="vgauge__tick" x={x(ALTMAN_SAFE)} y={TRACK_Y + TRACK_H + 14} textAnchor="middle">{fixed(ALTMAN_SAFE)}</text>
      <text className="vgauge__zone" x={x(ALTMAN_DOMAIN.lo) + 2} y={TRACK_Y - 5}>Distress</text>
      <text className="vgauge__zone" x={(x(ALTMAN_DISTRESS) + x(ALTMAN_SAFE)) / 2} y={TRACK_Y - 5} textAnchor="middle">Grey</text>
      <text className="vgauge__zone" x={x(ALTMAN_DOMAIN.hi) - 2} y={TRACK_Y - 5} textAnchor="end">Safe</text>
      <g className={`vgauge__needle vgauge__needle--${zone}`} data-testid="gauge-altman-needle" data-x={nx.toFixed(1)}>
        <line x1={nx} x2={nx} y1={TRACK_Y - 6} y2={TRACK_Y + TRACK_H + 6} />
        <circle cx={nx} cy={TRACK_Y + TRACK_H / 2} r={3.5} />
      </g>
      <text className="vgauge__value" x={W - PAD} y={56} textAnchor="end">Z {fixed(z)}{offScale ? " (off scale)" : ""}</text>
    </svg>
  );
}

// ---------- Piotroski F ----------

export type PiotroskiBand = "Weak" | "Mixed" | "Strong";
export const piotroskiBand = (score: number): PiotroskiBand => (score >= 7 ? "Strong" : score >= 4 ? "Mixed" : "Weak");

/** Nine discrete pips, filled up to the F-Score, with the band caption. Each pip's title names its signal. */
export function PiotroskiStrip({ score, signals }: { score: number; signals: readonly PiotroskiSignal[] }) {
  const n = 9;
  const s = clamp(Math.round(score), 0, n);
  const band = piotroskiBand(s);
  const gap = 6;
  const pw = (W - 2 * PAD - gap * (n - 1)) / n;
  return (
    <svg className="vgauge vgauge--piotroski" viewBox={`0 0 ${W} 46`} role="img" data-testid="gauge-piotroski" data-band={band}
      aria-label={`Piotroski F-Score ${s} of 9, ${band}. Passed: ${signals.filter((g) => g.pass).map((g) => g.label).join("; ") || "none"}.`}>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} className={i < s ? `vpip vpip--on vpip--${band.toLowerCase()}` : "vpip"} x={PAD + i * (pw + gap)} y={8} width={pw} height={14} rx={2} data-testid="gauge-piotroski-pip" />
      ))}
      <text className="vgauge__tick" x={PAD} y={38}>0</text>
      <text className="vgauge__tick" x={W - PAD} y={38} textAnchor="end">9</text>
      <text className="vgauge__value" x={W / 2} y={38} textAnchor="middle">F {s} of 9 · {band}</text>
    </svg>
  );
}

// ---------- Beneish M ----------

export const BENEISH_DOMAIN = { lo: -4, hi: 0 } as const;

/**
 * Horizontal scale with the -1.78 manipulation cutoff. Right of the line is the red-flag region. When a clean M is given
 * (the same filing pair with no quarter-end close carried in) and it differs, a hollow ghost marks the clean reading and
 * a bracket shows how far the closes pushed the score.
 */
export function BeneishGauge({ m, cleanM = null }: { m: number; cleanM?: number | null }) {
  const x = scale(BENEISH_DOMAIN.lo, BENEISH_DOMAIN.hi);
  const elevated = m > BENEISH_THRESHOLD;
  const shift = cleanM === null ? 0 : m - cleanM;
  const shifted = cleanM !== null && Math.abs(shift) >= 0.005;
  const tx = x(BENEISH_THRESHOLD);
  return (
    <svg className="vgauge vgauge--beneish" viewBox={`0 0 ${W} 58`} role="img" data-testid="gauge-beneish" data-elevated={elevated ? "true" : "false"}
      aria-label={`Beneish M-Score ${fixed(m)}, ${elevated ? "above" : "below"} the ${fixed(BENEISH_THRESHOLD)} cutoff${shifted && cleanM !== null ? `; ${signed(shift)} against the clean reading of ${fixed(cleanM)}` : ""}.`}>
      <rect className="vgauge__seg vgauge__seg--grey" x={x(BENEISH_DOMAIN.lo)} y={TRACK_Y} width={tx - x(BENEISH_DOMAIN.lo)} height={TRACK_H} />
      <rect className="vgauge__seg vgauge__seg--danger" x={tx} y={TRACK_Y} width={x(BENEISH_DOMAIN.hi) - tx} height={TRACK_H} />
      <line className="vgauge__threshold" x1={tx} x2={tx} y1={TRACK_Y - 8} y2={TRACK_Y + TRACK_H + 8} data-testid="gauge-beneish-threshold" />
      <text className="vgauge__tick" x={tx} y={TRACK_Y + TRACK_H + 18} textAnchor="middle">{fixed(BENEISH_THRESHOLD)}</text>
      <text className="vgauge__zone" x={x(BENEISH_DOMAIN.lo) + 2} y={TRACK_Y - 5}>No flag</text>
      <text className="vgauge__zone" x={x(BENEISH_DOMAIN.hi) - 2} y={TRACK_Y - 5} textAnchor="end">Red flag</text>
      {shifted && cleanM !== null && (
        <g className="vgauge__shift" data-testid="gauge-beneish-shift">
          <line x1={x(cleanM)} x2={x(m)} y1={TRACK_Y + TRACK_H + 4} y2={TRACK_Y + TRACK_H + 4} />
          <circle className="vgauge__ghost" cx={x(cleanM)} cy={TRACK_Y + TRACK_H / 2} r={3.5} data-testid="gauge-beneish-ghost" />
        </g>
      )}
      <g className={`vgauge__needle vgauge__needle--${elevated ? "distressed" : "safe"}`} data-testid="gauge-beneish-needle" data-x={x(m).toFixed(1)}>
        <line x1={x(m)} x2={x(m)} y1={TRACK_Y - 6} y2={TRACK_Y + TRACK_H + 6} />
        <circle cx={x(m)} cy={TRACK_Y + TRACK_H / 2} r={3.5} />
      </g>
      <text className="vgauge__value" x={W - PAD} y={56} textAnchor="end">M {fixed(m)}{shifted ? ` · ${signed(shift)} from quarter-end closes` : ""}</text>
    </svg>
  );
}

// ---------- Filing sparkline ----------

export interface SparkPoint {
  /** The masked filing label (FY Y0, FY Y1...), never a real year. */
  label: string;
  revenue: number;
  /** EBIT over revenue. */
  margin: number;
}

const SW = 320;
const ROW_H = 34;

function sparkPath(vals: readonly number[]): { d: string; pts: { x: number; y: number }[] } {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const n = vals.length;
  const pts = vals.map((v, i) => ({
    x: PAD + (n <= 1 ? (SW - 2 * PAD) / 2 : (i * (SW - 2 * PAD)) / (n - 1)),
    y: 6 + (1 - (hi === lo ? 0.5 : (v - lo) / span)) * (ROW_H - 14),
  }));
  return { d: pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "), pts };
}

/**
 * Revenue and operating margin across the masked fiscal years the bench can read. Each row is scaled to its own range
 * (shape, not size), so the chart shows direction without exposing a currency scale. Labels are the masked filing labels.
 */
export function FilingSparkline({ points, formatRevenue }: { points: readonly SparkPoint[]; formatRevenue: (v: number) => string }) {
  if (points.length === 0) return null;
  const rev = sparkPath(points.map((p) => p.revenue));
  const mar = sparkPath(points.map((p) => p.margin));
  const first = points[0];
  const last = points[points.length - 1];
  const pct = (v: number): string => `${fixed(v * 100, 1)}%`;
  const rows: { key: string; title: string; path: ReturnType<typeof sparkPath>; end: string; down: boolean }[] = [
    { key: "revenue", title: "Revenue", path: rev, end: formatRevenue(last.revenue), down: last.revenue < first.revenue },
    { key: "margin", title: "Operating margin", path: mar, end: pct(last.margin), down: last.margin < first.margin },
  ];
  return (
    <svg className="vspark" viewBox={`0 0 ${SW} ${rows.length * (ROW_H + 14) + 12}`} role="img" data-testid="filing-sparkline"
      aria-label={`Filing trend across ${points.length} masked fiscal years, ${first.label} to ${last.label}: revenue ${formatRevenue(first.revenue)} to ${formatRevenue(last.revenue)}, operating margin ${pct(first.margin)} to ${pct(last.margin)}.`}>
      {rows.map((r, k) => {
        const top = k * (ROW_H + 14);
        return (
          <g key={r.key} transform={`translate(0 ${top})`} data-testid={`sparkline-${r.key}`}>
            <text className="vspark__title" x={PAD} y={10}>{r.title}</text>
            <text className="vspark__end" x={SW - PAD} y={10} textAnchor="end">{r.end}</text>
            <g transform="translate(0 10)">
              <path className={`vspark__line${r.down ? " vspark__line--down" : ""}`} d={r.path.d} />
              {r.path.pts.map((p, i) => <circle key={i} className="vspark__dot" cx={p.x} cy={p.y} r={2.5} />)}
            </g>
          </g>
        );
      })}
      <text className="vgauge__tick" x={PAD} y={rows.length * (ROW_H + 14) + 8}>{first.label}</text>
      <text className="vgauge__tick" x={SW - PAD} y={rows.length * (ROW_H + 14) + 8} textAnchor="end">{last.label}</text>
    </svg>
  );
}
