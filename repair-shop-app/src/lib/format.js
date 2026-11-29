import { db } from './db.js';

export const DAY = 86400000;

export function money(value, opts = {}) {
  const s = db.settings || {};
  const d = s.decimals ?? 2;
  const n = Number(value) || 0;
  const txt = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  if (opts.plain) return txt;
  return `${txt} ${s.currency || '$'}`;
}

export function num(value) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value) || 0);
}

const dateFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDayFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'numeric' });

export const fmtDate = (t) => (t ? dateFmt.format(new Date(t)) : '—');
export const fmtDateTime = (t) => (t ? dateTimeFmt.format(new Date(t)) : '—');
export const fmtDay = (t) => dayFmt.format(new Date(t));
export const fmtShortDay = (t) => shortDayFmt.format(new Date(t));

export function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(t = Date.now()) {
  return startOfDay(t) + DAY - 1;
}

export function addMonths(t, n) {
  const d = new Date(t);
  const day = d.getDate();
  d.setMonth(d.getMonth() + n);
  if (d.getDate() < day) d.setDate(0);
  return d.getTime();
}

// yyyy-mm-dd for <input type="date">
export function toInputDate(t) {
  if (!t) return '';
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromInputDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

export function relDays(t) {
  const diff = Math.round((startOfDay(t) - startOfDay()) / DAY);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'غداً';
  if (diff === -1) return 'أمس';
  if (diff > 0) return `بعد ${diff} يوم`;
  return `منذ ${-diff} يوم`;
}

export function ticketCode(no) {
  return `R-${no}`;
}

export function invoiceCode(no) {
  return `INV-${String(no).padStart(4, '0')}`;
}

// Arabic-Indic digits typed on Arabic keyboards are converted so numbers parse.
export function normalizeDigits(s) {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, '');
}

export function parseNum(s) {
  const n = parseFloat(normalizeDigits(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export function round(n) {
  const d = db.settings?.decimals ?? 2;
  const f = 10 ** d;
  return Math.round((Number(n) || 0) * f) / f;
}

export function searchable(...parts) {
  return normalizeDigits(parts.filter(Boolean).join(' ')).toLowerCase();
}

export function matches(query, ...parts) {
  const q = normalizeDigits(query).trim().toLowerCase();
  if (!q) return true;
  const hay = searchable(...parts);
  return q.split(/\s+/).every((w) => hay.includes(w));
}
