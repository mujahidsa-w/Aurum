import { useEffect, useRef, useState } from 'preact/hooks';
import { money } from '../lib/format.js';

// Stacked bars for two series. Time runs left to right.
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return step * p;
}

const compact = (v) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);

export function StackedBars({ data, series, labelOf, height = 190 }) {
  const [hover, setHover] = useState(null);
  const box = useRef();
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = w;
  const H = height;
  const pad = { t: 10, r: 8, b: 24, l: 40 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const totals = data.map((d) => series.reduce((a, s) => a + (d[s.key] || 0), 0));
  const max = niceMax(Math.max(...totals, 0));
  const ticks = [0, max / 2, max];
  const band = iw / Math.max(1, data.length);
  const bw = Math.min(28, Math.max(4, band * 0.62));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const labelEvery = Math.ceil(data.length / Math.max(3, Math.floor(iw / 56)));
  const gap = 2;

  return (
    <div class="chart" onPointerLeave={() => setHover(null)}>
      <div class="legend">
        {series.map((s) => (
          <span key={s.key} class="legend-item">
            <i style={{ background: `var(${s.color})` }} />
            {s.label}
          </span>
        ))}
      </div>
      <div class="chart-plot" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} dir="ltr" role="img" aria-label="رسم بياني للإيرادات">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} class={t === 0 ? 'axis' : 'grid'} />
              <text x={pad.l - 6} y={y(t) + 4} class="tick" text-anchor="end">
                {compact(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = pad.l + band * i + band / 2;
            let acc = 0;
            const segs = series
              .map((s) => {
                const v = d[s.key] || 0;
                const y0 = y(acc);
                acc += v;
                const y1 = y(acc);
                return { s, v, y0, y1 };
              })
              .filter((g) => g.v > 0);
            return (
              <g key={i}>
                {segs.map((g, j) => {
                  const top = j === segs.length - 1;
                  const h = Math.max(1, g.y0 - g.y1 - (j > 0 ? gap : 0));
                  const yTop = g.y1;
                  const r = top ? Math.min(4, h / 2, bw / 2) : 0;
                  const x0 = cx - bw / 2;
                  const path = `M${x0},${yTop + h} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + bw - r} Q${x0 + bw},${yTop} ${x0 + bw},${yTop + r} V${yTop + h} Z`;
                  return <path key={g.s.key} d={path} style={{ fill: `var(${g.s.color})` }} opacity={hover === null || hover === i ? 1 : 0.45} />;
                })}
                {i % labelEvery === 0 && (
                  <text x={cx} y={H - 6} class="tick" text-anchor="middle">
                    {labelOf(d)}
                  </text>
                )}
                <rect
                  x={pad.l + band * i}
                  y={pad.t}
                  width={band}
                  height={ih}
                  fill="transparent"
                  onPointerEnter={() => setHover(i)}
                  onPointerDown={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div
            class="tooltip"
            style={{
              left: `${((pad.l + band * hover + band / 2) / W) * 100}%`,
              transform: hover > data.length / 2 ? 'translateX(-100%)' : 'none',
            }}
          >
            <b>{labelOf(data[hover], true)}</b>
            {series.map((s) => (
              <div key={s.key} class="tt-row">
                <i style={{ background: `var(${s.color})` }} />
                <span>{s.label}</span>
                <span class="tt-v">{money(data[hover][s.key] || 0)}</span>
              </div>
            ))}
            <div class="tt-row tt-total">
              <span>المجموع</span>
              <span class="tt-v">{money(totals[hover])}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
