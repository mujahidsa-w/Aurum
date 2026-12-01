// Focus modes: quiet hours that switch themselves on. While one is on, spaces stay
// silent (and DMs too, unless the mode lets them through). The push sender
// (push/worker.js) runs the same check, so a phone stays quiet when Vexo is closed.

export interface FocusMode {
  id: string;
  name: string;
  /** Minutes after midnight, in the owner's time zone. `to` before `from` runs past midnight. */
  from: number;
  to: number;
  /** Days it starts on: 0 is Sunday. */
  days: number[];
  /** Direct messages still come through. */
  dms: boolean;
  on: boolean;
}

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export function cleanFocus(list: unknown): FocusMode[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
    .map((f, i) => ({
      id: typeof f.id === 'string' ? f.id : `f${i}`,
      name: typeof f.name === 'string' ? f.name.slice(0, 32) : '',
      from: clampMin(f.from),
      to: clampMin(f.to),
      days: Array.isArray(f.days) ? f.days.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6) : ALL_DAYS,
      dms: f.dms !== false,
      on: f.on !== false,
    }))
    .slice(0, 4);
}
const clampMin = (v: unknown) => (typeof v === 'number' && v >= 0 && v < 1440 ? Math.floor(v) : 0);

/** The weekday and minute of the day for a time zone. */
export function localClock(tz: string | undefined, at: number) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    return { day: day < 0 ? new Date(at).getDay() : day, minute: (Number(get('hour')) % 24) * 60 + Number(get('minute')) };
  } catch {
    const d = new Date(at);
    return { day: d.getDay(), minute: d.getHours() * 60 + d.getMinutes() };
  }
}

/** The focus mode that is on right now, if any. */
export function activeFocus(modes: FocusMode[] | undefined, tz: string | undefined, at = Date.now()): FocusMode | null {
  if (!modes?.length) return null;
  const { day, minute } = localClock(tz, at);
  const yesterday = (day + 6) % 7;
  for (const f of modes) {
    if (!f.on || f.from === f.to) continue;
    if (f.from < f.to) {
      if (f.days.includes(day) && minute >= f.from && minute < f.to) return f;
    } else if ((f.days.includes(day) && minute >= f.from) || (f.days.includes(yesterday) && minute < f.to)) return f;
  }
  return null;
}

export function myTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

/** "16:00" ⇄ 960 */
export const minutesToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const hhmmToMinutes = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return ((h || 0) % 24) * 60 + ((m || 0) % 60);
};

/** A time of day in the reader's language, e.g. 4:00 PM. */
export function clockLabel(m: number, locale: string) {
  const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
  return d.toLocaleTimeString(locale === 'ar' ? 'ar' : 'en-US', { hour: 'numeric', minute: '2-digit' });
}
