import { prefs } from './prefs';

const loc = () => (prefs.get().locale === 'ar' ? 'ar' : 'en');

export function isSameDay(a: number, b: number) {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

export function formatTime(ms: number) {
  return new Intl.DateTimeFormat(loc(), { hour: 'numeric', minute: '2-digit' }).format(ms);
}

export function formatDay(ms: number) {
  return new Intl.DateTimeFormat(loc(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(ms);
}

export function formatDate(ms: number) {
  return new Intl.DateTimeFormat(loc(), { year: 'numeric', month: 'short', day: 'numeric' }).format(ms);
}

/** "Today at 4:12 PM", "Yesterday at …", or a short date. */
export function formatStamp(ms: number, today: string, yesterday: string) {
  const now = Date.now();
  if (isSameDay(ms, now)) return `${today} ${formatTime(ms)}`;
  if (isSameDay(ms, now - 86400000)) return `${yesterday} ${formatTime(ms)}`;
  return `${formatDate(ms)} ${formatTime(ms)}`;
}

export function formatFull(ms: number) {
  return new Intl.DateTimeFormat(loc(), { dateStyle: 'full', timeStyle: 'short' }).format(ms);
}

export function toMillis(v: unknown): number {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  const t = v as { toMillis?: () => number; seconds?: number };
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000;
  return 0;
}
