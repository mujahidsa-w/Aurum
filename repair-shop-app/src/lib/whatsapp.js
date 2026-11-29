import { db, customerById } from './db.js';
import { money, ticketCode, fmtDate, normalizeDigits } from './format.js';
import { repairRemaining } from './logic.js';
import { DEVICE_TYPES } from './constants.js';

export function waNumber(phone) {
  let d = normalizeDigits(phone).replace(/[^\d+]/g, '');
  if (!d) return '';
  const cc = String(db.settings.countryCode || '').replace(/\D/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  if (cc && d.startsWith(cc) && d.length > 9) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return cc + d;
}

export function waLink(phone, text) {
  const n = waNumber(phone);
  const q = text ? `?text=${encodeURIComponent(text)}` : '';
  return n ? `https://wa.me/${n}${q}` : `https://wa.me/${q}`;
}

export function fillTemplate(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}

export function deviceName(r) {
  const t = DEVICE_TYPES.find((d) => d.id === r.deviceType);
  return [r.brand, r.model].filter(Boolean).join(' ') || t?.label || 'الجهاز';
}

export function repairVars(r) {
  const c = customerById(r.customerId);
  return {
    name: c?.name || '',
    device: deviceName(r),
    no: ticketCode(r.no),
    issue: r.issue || r.issueTags.join('، ') || '—',
    cost: money(r.cost || r.estimate),
    remaining: money(repairRemaining(r)),
    shop: db.settings.shopName || 'المحل',
    phone: db.settings.phone || '',
    date: fmtDate(r.expectedAt),
  };
}

export function repairMessage(r, kind) {
  return fillTemplate(db.settings.templates[kind], repairVars(r));
}
