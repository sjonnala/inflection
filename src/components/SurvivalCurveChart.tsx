// GS-804 Backtest Lab survival and trajectory comparison. Pure SVG over outputs the engine already returns from
// backtest() (fan and finals); nothing here simulates, reseeds or rescores. Two panels: the meter trajectory (P10-P90 band
// and median) for the plan against the historical baseline, with the kill line; and the survival curve, the share of the
// 1,000 histories still standing that finish at or above each meter level. Colors come only from app.css classes.
import type { BacktestResult, FanPoint } from "../engine/backtest";

const W = 320;
const H = 200;
const L = 30;
const R = 10;
const T = 14;
const B = 26;

const sx = (i: number, n: number): number => L + (n <= 1 ? 0 : (i * (W - L - R)) / (n - 1));
const sxv = (v: number): number => L + (Math.max(0, Math.min(100, v)) / 100) * (W - L - R);
const sy = (v: number): number => H - B - (Math.max(0, Math.min(100, v)) / 100) * (H - T - B);
const line = (pts: readonly (readonly [number, number])[]): string => pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const pct1 = (v: number): string => `${v.toFixed(1)}%`;

/** Survival curve levels: 0, 2, ..., 100. */
export const CURVE_LEVELS: readonly number[] = Array.from({ length: 51 }, (_, i) => i * 2);

/**
 * Share (0-100) of all trials that survived the period and finished with the meter at or above each level. A killed
 * trial's final is 0 in BacktestResult.finals, so the curve opens near the survival rate and falls as the bar rises.
 */
export function survivalCurve(finals: readonly number[], levels: readonly number[] = CURVE_LEVELS): number[] {
  const n = Math.max(1, finals.length);
  const standing = finals.filter((f) => f > 0).sort((a, b) => a - b);
  return levels.map((lv) => {
    let lo = 0;
    let hi = standing.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (standing[mid] < lv) lo = mid + 1;
      else hi = mid;
    }
    return (100 * (standing.length - lo)) / n;
  });
}

function Axes({ yLabel, xTicks }: { yLabel: string; xTicks: readonly { x: number; label: string }[] }) {
  return (
    <>
      <line className="vchart__axis" x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} />
      <line className="vchart__axis" x1={L} x2={L} y1={sy(0)} y2={sy(100)} />
      {[0, 50, 100].map((v) => <text key={v} className="vchart__label" x={L - 4} y={sy(v) + 3} textAnchor="end">{v}</text>)}
      <text className="vchart__label" x={L} y={T - 4}>{yLabel}</text>
      {xTicks.map((t) => <text key={t.label + t.x} className="vchart__label" x={t.x} y={H - B + 14} textAnchor="middle">{t.label}</text>)}
    </>
  );
}

function band(fan: readonly FanPoint[], n: number): string {
  if (fan.length === 0) return "";
  const up = fan.map((p, i) => [sx(i, n), sy(p.p90)] as const);
  const dn = [...fan].map((p, i) => [sx(i, n), sy(p.p10)] as const).reverse();
  return `${line(up)} ${dn.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} Z`;
}

export interface SurvivalCurveProps {
  plan: BacktestResult;
  planLabel: string;
  /** The historical policy's backtest from the same checkpoint, seed and difficulty; null while identity is hidden. */
  baseline: BacktestResult | null;
  threshold: number;
}

export function SurvivalCurveChart({ plan, planLabel, baseline, threshold }: SurvivalCurveProps) {
  const n = Math.max(plan.fan.length, baseline?.fan.length ?? 0, 2);
  const every = Math.max(1, Math.ceil(n / 6));
  const turnTicks = plan.fan.map((p, i) => ({ x: sx(i, n), label: `T${p.turn}` })).filter((_, i) => i % every === 0);
  const planCurve = survivalCurve(plan.finals);
  const baseCurve = baseline ? survivalCurve(baseline.finals) : null;
  const curvePts = (c: readonly number[]) => c.map((v, i) => [sxv(CURVE_LEVELS[i]), sy(v)] as const);
  const atKill = (c: readonly number[]): number => c[Math.min(CURVE_LEVELS.length - 1, Math.ceil(threshold / 2))];
  const gap = baseline ? plan.survivalPct - baseline.survivalPct : null;
  const summary = `${planLabel} survives ${pct1(plan.survivalPct)} of ${plan.trials.toLocaleString("en-US")} histories`
    + (baseline && gap !== null ? ` against ${pct1(baseline.survivalPct)} for the historical baseline (${gap >= 0 ? "+" : ""}${gap.toFixed(1)} points)` : "")
    + `, kill line at ${threshold}.`;
  return (
    <figure className="stack vchart" data-testid="survival-curve" aria-label="Survival and trajectory comparison">
      <ul className="vchart__legend" aria-label="Legend">
        <li><span className="vchart__key vchart__key--plan" aria-hidden="true" />{planLabel} <span className="num">{pct1(plan.survivalPct)}</span></li>
        {baseline && <li data-testid="survival-curve-baseline"><span className="vchart__key vchart__key--base" aria-hidden="true" />Historical baseline <span className="num">{pct1(baseline.survivalPct)}</span></li>}
        <li><span className="vchart__key vchart__key--kill" aria-hidden="true" />Kill line <span className="num">{threshold}</span></li>
      </ul>
      <div className="vchart__panels">
        <svg className="vchart__svg" viewBox={`0 0 ${W} ${H}`} role="img" data-testid="survival-trajectory"
          aria-label={`Meter trajectory, P10 to P90 band and median by turn. ${summary}`}>
          <Axes yLabel="Meter" xTicks={turnTicks} />
          {baseline && <path className="vchart__band vchart__band--base" d={band(baseline.fan, n)} />}
          <path className="vchart__band vchart__band--plan" d={band(plan.fan, n)} />
          <line className="vchart__kill" x1={L} x2={W - R} y1={sy(threshold)} y2={sy(threshold)} data-testid="survival-kill-line" />
          {baseline && <path className="vchart__line vchart__line--base" d={line(baseline.fan.map((p, i) => [sx(i, n), sy(p.p50)] as const))} />}
          <path className="vchart__line vchart__line--plan" d={line(plan.fan.map((p, i) => [sx(i, n), sy(p.p50)] as const))} />
        </svg>
        <svg className="vchart__svg" viewBox={`0 0 ${W} ${H}`} role="img" data-testid="survival-curve-svg"
          aria-label={`Survival curve: share of histories still standing at or above each final meter level. ${summary} At the kill line: ${pct1(atKill(planCurve))} for ${planLabel}${baseCurve ? `, ${pct1(atKill(baseCurve))} for the baseline` : ""}.`}>
          <Axes yLabel="% of histories" xTicks={[0, 25, 50, 75, 100].map((v) => ({ x: sxv(v), label: String(v) }))} />
          <line className="vchart__kill" x1={sxv(threshold)} x2={sxv(threshold)} y1={sy(0)} y2={sy(100)} />
          {baseCurve && <path className="vchart__line vchart__line--base" d={line(curvePts(baseCurve))} />}
          <path className="vchart__line vchart__line--plan" d={line(curvePts(planCurve))} data-testid="survival-curve-plan" />
          <circle className="vchart__dot" cx={sxv(threshold)} cy={sy(atKill(planCurve))} r={3} />
          <text className="vchart__label" x={W - R} y={H - 2} textAnchor="end">final meter</text>
        </svg>
      </div>
      <figcaption className="muted vchart__caption">{summary}</figcaption>
    </figure>
  );
}
