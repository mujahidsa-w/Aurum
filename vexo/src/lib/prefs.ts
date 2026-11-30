import { createStore } from './store';

export type Theme = 'dark' | 'light' | 'midnight';
export type Locale = 'en' | 'ar';
export type Accent = 'ember' | 'ocean' | 'mint' | 'rose' | 'violet' | 'gold';
export const ACCENTS: { id: Accent; color: string }[] = [
  { id: 'ember', color: '#ff8a4c' },
  { id: 'ocean', color: '#4da3ff' },
  { id: 'mint', color: '#3fcf8e' },
  { id: 'rose', color: '#ff6f9d' },
  { id: 'violet', color: '#9b7bff' },
  { id: 'gold', color: '#f5c451' },
];

export interface Prefs {
  locale: Locale;
  theme: Theme;
  accent: Accent;
  compact: boolean;
  fontScale: number; // 0.875 .. 1.25
  notifyDesktop: boolean;
  notifySound: boolean;
  reduceMotion: boolean;
  showMembers: boolean;
  doubleTap: string;
}

const KEY = 'vexo:prefs';

function load(): Prefs {
  let saved: Partial<Prefs> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    /* storage unavailable */
  }
  const navAr = typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('ar');
  return {
    locale: saved.locale ?? (navAr ? 'ar' : 'en'),
    theme: saved.theme ?? 'dark',
    accent: saved.accent && ['ember', 'ocean', 'mint', 'rose', 'violet', 'gold'].includes(saved.accent) ? saved.accent : 'ember',
    compact: saved.compact ?? false,
    fontScale: saved.fontScale ?? 1,
    notifyDesktop: saved.notifyDesktop ?? false,
    notifySound: saved.notifySound ?? true,
    reduceMotion: saved.reduceMotion ?? false,
    showMembers: saved.showMembers ?? true,
    doubleTap: saved.doubleTap ?? '❤️',
  };
}

export const prefs = createStore<Prefs>(load());

export function applyPrefs(p: Prefs) {
  const el = document.documentElement;
  el.lang = p.locale;
  el.dir = p.locale === 'ar' ? 'rtl' : 'ltr';
  el.dataset.theme = p.theme;
  el.dataset.accent = p.accent;
  el.dataset.density = p.compact ? 'compact' : 'cozy';
  el.dataset.motion = p.reduceMotion ? 'reduced' : 'full';
  el.style.setProperty('--font-scale', String(p.fontScale));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', p.theme === 'light' ? '#eef1f4' : p.theme === 'midnight' ? '#000000' : '#11161b');
}

prefs.subscribe(() => {
  const p = prefs.get();
  applyPrefs(p);
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
});

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  prefs.set((p) => ({ ...p, [key]: value }));
}
