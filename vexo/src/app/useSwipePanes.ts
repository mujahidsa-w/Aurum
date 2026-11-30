import { useEffect, type RefObject } from 'react';
import { haptic } from '../lib/haptics';
import { mobile$ } from './state';

/** Starting a swipe on these does something else (typing, scrolling sideways, a call). */
const IGNORE = 'input,textarea,select,[contenteditable="true"],.no-swipe,.stage,.recording,.voice-wave,.forum-tags,.picker-tabs,.gif-grid,.sticker-grid,.emoji-picker';

/**
 * On phones: swipe the chat sideways to pull out the server and channel list, and swipe
 * it back to close. The drawer follows the finger 1:1, then settles by distance or speed.
 */
export function useSwipePanes(shell: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const phone = window.matchMedia('(max-width: 768px)');
    let g: {
      x: number;
      y: number;
      from: 'main' | 'nav';
      width: number;
      locked: boolean | null;
      offset: number;
      samples: { t: number; x: number }[];
    } | null = null;
    const rtl = () => document.documentElement.dir === 'rtl';

    const set = (offset: number, width: number) => {
      el.style.setProperty('--swipe-x', `${offset}px`);
      el.style.setProperty('--swipe-p', String(Math.max(0, Math.min(1, offset / width))));
    };
    const clear = () => {
      el.classList.remove('is-swiping');
      el.style.removeProperty('--swipe-x');
      el.style.removeProperty('--swipe-p');
    };

    const start = (e: TouchEvent) => {
      if (!phone.matches || e.touches.length !== 1) return;
      const pane = mobile$.get();
      if (pane !== 'main' && pane !== 'nav') return;
      const target = e.target as HTMLElement;
      if (target.closest(IGNORE) || document.querySelector('.modal-backdrop,.sheet,.menu,.popover,.incoming')) return;
      const rail = el.querySelector('.rail')?.getBoundingClientRect().width ?? 72;
      const side = el.querySelector('.sidebar')?.getBoundingClientRect().width ?? 300;
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, from: pane, width: rail + side, locked: null, offset: pane === 'nav' ? rail + side : 0, samples: [{ t: e.timeStamp, x: t.clientX }] };
    };

    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      let dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (rtl()) dx = -dx;
      if (g.locked === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // Sideways and in the direction that moves the drawer; anything else is a scroll.
        const sideways = Math.abs(dx) > Math.abs(dy) * 1.3;
        const ok = g.from === 'main' ? dx > 0 : dx < 0;
        g.locked = sideways && ok;
        if (!g.locked) {
          g = null;
          return;
        }
        el.classList.add('is-swiping');
      }
      e.preventDefault();
      g.offset = Math.max(0, Math.min(g.width, (g.from === 'main' ? 0 : g.width) + dx));
      g.samples.push({ t: e.timeStamp, x: t.clientX });
      if (g.samples.length > 6) g.samples.shift();
      set(g.offset, g.width);
    };

    const end = () => {
      if (!g) return;
      const done = g;
      g = null;
      if (!done.locked) return;
      const a = done.samples[0];
      const b = done.samples[done.samples.length - 1];
      let v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0; // px per ms
      if (rtl()) v = -v;
      const open = Math.abs(v) > 0.45 ? v > 0 : done.offset > done.width / 2;
      clear();
      const next = open ? 'nav' : 'main';
      if (next !== done.from) haptic('select');
      mobile$.set(next);
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      clear();
    };
  }, [shell]);
}
