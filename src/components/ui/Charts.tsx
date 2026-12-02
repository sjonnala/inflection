// SVG charts. Colors come only from CSS classes in app.css (which reads tokens.css).
import type { FanPoint } from "../../engine/backtest";
import type { TornadoBar } from "../../engine/tornado";
import type { MeterTone } from "../../state/selectors";

const W = 640;
const H = 220;
const PAD = 28;

const x = (i: number, n: number): number => PAD + (n <= 1 ? 0 : (i * (W - 2 * PAD)) / (n - 1));
const y = (v: number): number => H - PAD - (Math.max(0, Math.min(100, v)) * (H - 2 * PAD)) / 100;
const path = (vals: readonly number[], n: number): string => vals.map((v, i) => `${i === 0 ? "M" : "L"}${x(i, n).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

function Frame({ threshold, n, labels }: { threshold: number; n: number; labels: readonly string[] }) {
  return (
    <>
      <line className="axis" x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} />
      <line className="axis" x1={PAD} x2={PAD} y1={y(0)} y2={y(100)} />
      <line className="threshold" x1={PAD} x2={W - PAD} y1={y(threshold)} y2={y(threshold)} />
      <text className="label" x={W - PAD} y={y(threshold) - 4} textAnchor="end">kill {threshold}</text>
      <text className="label" x={4} y={y(100) + 4}>100</text>
      <text className="label" x={12} y={y(0) + 4}>0</text>
      {labels.map((l, i) => (i % Math.ceil(n / 8) === 0 ? <text key={l + i} className="label" x={x(i, n)} y={H - 8} textAnchor="middle">{l}</text> : null))}
    </>
  );
}

/** Halo scrubber chart: live run (solid) vs the real-history reference (dashed). */
export function TrajectoryChart({ live, history, threshold, labels }: { live: readonly number[]; history: readonly number[]; threshold: number; labels: readonly string[] }) {
  const n = Math.max(history.length, live.length, 2);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Live run versus real history">
      <Frame threshold={threshold} n={n} labels={labels} />
      <path className="history" d={path(history, n)} />
      <path className="live" d={path(live, n)} />
      {live.length > 0 && <circle className="dot" r={4} cx={x(live.length - 1, n)} cy={y(live[live.length - 1])} />}
    </svg>
  );
}

/** P10-P90 survival fan with median and kill threshold. */
export function FanChart({ fan, threshold, history }: { fan: readonly FanPoint[]; threshold: number; history?: readonly number[] }) {
  const n = Math.max(fan.length, 2);
  const upper = fan.map((p, i) => `${i === 0 ? "M" : "L"}${x(i, n).toFixed(1)},${y(p.p90).toFixed(1)}`).join(" ");
  const lower = [...fan].reverse().map((p, i) => `L${x(fan.length - 1 - i, n).toFixed(1)},${y(p.p10).toFixed(1)}`).join(" ");
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Survival fan chart, P10 to P90">
      <Frame threshold={threshold} n={n} labels={fan.map((p) => `T${p.turn}`)} />
      {fan.length > 0 && <path className="fan" d={`${upper} ${lower} Z`} />}
      <path className="median" d={path(fan.map((p) => p.p50), n)} />
      {history && history.length > 1 && <path className="history" d={path(history.slice(1), n)} />}
    </svg>
  );
}

export function Histogram({ bins }: { bins: readonly number[] }) {
  const max = Math.max(1, ...bins);
  const bw = (W - 2 * PAD) / Math.max(1, bins.length);
  return (
    <svg className="chart" viewBox={`0 0 ${W} 140`} role="img" aria-label="Final meter distribution">
      {bins.map((b, i) => {
        const h = (b / max) * 100;
        return <rect key={i} className={i === 0 ? "bar bar--neg" : "bar"} x={PAD + i * bw + 2} y={120 - h} width={bw - 4} height={h} />;
      })}
      <text className="label" x={PAD} y={136}>0</text>
      <text className="label" x={W - PAD} y={136} textAnchor="end">100</text>
    </svg>
  );
}

export function TornadoChart({ bars }: { bars: readonly TornadoBar[] }) {
  const top = bars.slice(0, 8);
  const max = Math.max(1, ...top.map((b) => Math.abs(b.deltaPct)));
  const mid = W / 2;
  const rowH = 26;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${top.length * rowH + 10}`} role="img" aria-label="Sensitivity tornado">
      <line className="axis" x1={mid} x2={mid} y1={0} y2={top.length * rowH} />
      {top.map((b, i) => {
        const w = (Math.abs(b.deltaPct) / max) * (mid - 120);
        const neg = b.deltaPct < 0;
        return (
          <g key={b.factor}>
            <rect className={neg ? "bar bar--neg" : "bar"} x={neg ? mid - w : mid} y={i * rowH + 4} width={w} height={rowH - 10} />
            <text className="label" x={neg ? mid + 6 : mid - 6} y={i * rowH + 17} textAnchor={neg ? "start" : "end"}>
              {b.id} {b.deltaPct > 0 ? "+" : ""}{b.deltaPct.toFixed(1)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Kill-meter ECG: 2.4 s pulse when calm, 1.1 s when tense (CSS animation, transform only). */
export function Ecg({ tone }: { tone: MeterTone }) {
  const beat = "M0,16 L10,16 L14,8 L18,24 L22,4 L26,16 L60,16";
  return (
    <svg className={`ecg ecg--${tone}`} viewBox="0 0 120 32" aria-hidden="true">
      <g>
        <path d={`${beat} M60,16 L70,16 L74,8 L78,24 L82,4 L86,16 L120,16 M120,16 L130,16 L134,8 L138,24 L142,4 L146,16 L180,16`} />
      </g>
    </svg>
  );
}
