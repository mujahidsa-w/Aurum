import { useRef, useState } from 'preact/hooks';

// 3x3 unlock-pattern pad. Value is a comma list of dot numbers 1-9 in draw order.
const pos = (n) => ({ x: 20 + ((n - 1) % 3) * 40, y: 20 + Math.floor((n - 1) / 3) * 40 });

export function PatternLock({ value = '', onChange, readOnly = false, size = 150 }) {
  const seq = value ? value.split(',').map(Number) : [];
  const [drawing, setDrawing] = useState(null);
  const [cursor, setCursor] = useState(null);
  const svg = useRef();

  const hit = (e) => {
    const r = svg.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 120;
    const y = ((e.clientY - r.top) / r.height) * 120;
    for (let n = 1; n <= 9; n++) {
      const p = pos(n);
      if (Math.hypot(p.x - x, p.y - y) < 14) return { n, x, y };
    }
    return { n: null, x, y };
  };

  const down = (e) => {
    if (readOnly) return;
    e.preventDefault();
    svg.current.setPointerCapture?.(e.pointerId);
    const h = hit(e);
    setDrawing(h.n ? [h.n] : []);
    setCursor(h);
  };
  const move = (e) => {
    if (!drawing) return;
    const h = hit(e);
    setCursor(h);
    if (h.n && !drawing.includes(h.n)) setDrawing([...drawing, h.n]);
  };
  const up = () => {
    if (!drawing) return;
    if (drawing.length >= 2) onChange(drawing.join(','));
    setDrawing(null);
    setCursor(null);
  };

  const shown = drawing || seq;
  const pts = shown.map(pos);
  let line = pts.map((p) => `${p.x},${p.y}`).join(' ');
  if (drawing && cursor && pts.length) line += ` ${cursor.x},${cursor.y}`;

  return (
    <div class="pattern">
      <svg
        ref={svg}
        viewBox="0 0 120 120"
        width={size}
        height={size}
        style={{ touchAction: 'none' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="img"
        aria-label={seq.length ? `نمط القفل: ${seq.join('-')}` : 'ارسم نمط القفل'}
      >
        <rect x="0" y="0" width="120" height="120" rx="14" class="pattern-bg" />
        {pts.length > 1 || drawing ? <polyline points={line} class="pattern-line" /> : null}
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
          const p = pos(n);
          const i = shown.indexOf(n);
          return (
            <g key={n}>
              <circle cx={p.x} cy={p.y} r={i >= 0 ? 7 : 4.5} class={i >= 0 ? 'pattern-dot on' : 'pattern-dot'} />
              {i === 0 && <circle cx={p.x} cy={p.y} r="11" class="pattern-start" />}
            </g>
          );
        })}
      </svg>
      {!readOnly && (
        <div class="pattern-side">
          <span class="muted small">{seq.length ? `التسلسل: ${seq.join(' - ')}` : 'ارسم النمط بإصبعك'}</span>
          {seq.length > 0 && (
            <button type="button" class="btn ghost sm" onClick={() => onChange('')}>
              مسح النمط
            </button>
          )}
        </div>
      )}
    </div>
  );
}
