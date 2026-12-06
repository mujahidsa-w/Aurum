// How VIBE answers a touch: a soft light blooms where your finger lands, the control gives a
// little under it (CSS), the phone ticks, and moving between pages cross-fades instead of
// jumping. All of it steps aside for "reduce motion".
import { haptic } from './haptics';

const reduced = () => document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAPPABLE = 'button, a[href], [role="button"], [role="tab"], [role="radio"], label.cr-mode, .tab, summary';

let layer: HTMLDivElement | null = null;
function bloom(x: number, y: number, strong: boolean) {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'fx-touch-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  const dot = document.createElement('span');
  dot.className = strong ? 'fx-touch is-strong' : 'fx-touch';
  dot.style.left = `${x}px`;
  dot.style.top = `${y}px`;
  layer.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
}

export function initFeel() {
  if (typeof window === 'undefined' || (window as { __vibeFeel?: boolean }).__vibeFeel) return;
  (window as { __vibeFeel?: boolean }).__vibeFeel = true;
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.(TAPPABLE) as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
      // Where on the control the finger is, for the light inside it (.fx-lit).
      const r = el.getBoundingClientRect();
      el.style.setProperty('--px', `${e.clientX - r.left}px`);
      el.style.setProperty('--py', `${e.clientY - r.top}px`);
      const strong = el.matches('.btn-primary, .tab-create, .cr-publish, .wel-primary, .reel-act, .tab');
      if (!reduced()) bloom(e.clientX, e.clientY, strong);
      haptic(strong ? 'press' : 'tap');
    },
    { passive: true, capture: true },
  );
}

/** Run a page change as a cross-fade where the browser can (View Transitions). `sync` must
 * apply the change right away; `plain` is used where there is no transition. */
export function withTransition(sync: () => void, plain: () => void = sync) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!d.startViewTransition || reduced() || document.hidden) return plain();
  d.startViewTransition(sync);
}
