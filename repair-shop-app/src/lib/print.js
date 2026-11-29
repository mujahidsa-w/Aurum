import { db, customerById } from './db.js';
import { money, fmtDate, fmtDateTime, ticketCode, invoiceCode } from './format.js';
import { paidOf, repairRemaining, saleRemaining, installmentRows } from './logic.js';
import { qrSvg } from './qr.js';
import { deviceName } from './whatsapp.js';
import { DEVICE_TYPES } from './constants.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

const PAPER = {
  '58': { page: '58mm auto', width: '48mm', base: '10.5px' },
  '80': { page: '80mm auto', width: '72mm', base: '12px' },
  a4: { page: 'A4', width: '180mm', base: '13px' },
};

function doc(body, { paper = db.settings.paper || '80', title = 'receipt', sticker = false } = {}) {
  const p = PAPER[paper] || PAPER['80'];
  const page = sticker ? '50mm 30mm' : p.page;
  const width = sticker ? '48mm' : p.width;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap">
<style>
@page{size:${page};margin:${sticker ? '1mm' : '3mm'}}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#000}
body{font-family:'IBM Plex Sans Arabic',Tahoma,'Segoe UI',Arial,sans-serif;font-size:${sticker ? '9px' : p.base};line-height:1.45}
.r{width:${width};margin:0 auto;padding:${sticker ? '0' : '2mm 0'}}
.c{text-align:center}
.shop{font-size:1.45em;font-weight:700;margin:0}
.muted{color:#333}
.no{font-size:1.6em;font-weight:700;letter-spacing:.04em;direction:ltr;display:inline-block;border:1.5px solid #000;padding:.1em .5em;margin:.35em 0;border-radius:3px}
hr{border:0;border-top:1px dashed #000;margin:.6em 0}
table{width:100%;border-collapse:collapse}
td,th{padding:.18em 0;vertical-align:top;text-align:right}
th{font-weight:600;border-bottom:1px solid #000}
td.v{text-align:left;unicode-bidi:isolate;white-space:nowrap}
.k{color:#222;white-space:nowrap;padding-left:.6em}
.tot td{font-weight:700;font-size:1.1em;border-top:1px solid #000;padding-top:.3em}
.qr{display:flex;justify-content:center;margin:.4em 0}
.qr svg{width:26mm;height:26mm}
.terms{font-size:.85em;color:#111}
.sig{display:flex;justify-content:space-between;margin-top:1.2em;font-size:.9em}
.sig span{border-top:1px solid #000;padding-top:.2em;min-width:40%;text-align:center}
.st{display:flex;gap:1.5mm;align-items:center;height:28mm;overflow:hidden}
.st .qr{margin:0}
.st .qr svg{width:22mm;height:22mm}
.st b{font-size:1.5em;direction:ltr;display:block}
.st p{margin:0;line-height:1.3}
.ltr{direction:ltr;unicode-bidi:plaintext}
</style></head><body><div class="r">${body}</div></body></html>`;
}

function header() {
  const s = db.settings;
  return `<div class="c"><p class="shop">${esc(s.shopName || 'محل الصيانة')}</p>
${s.address ? `<div class="muted">${esc(s.address)}</div>` : ''}
${s.phone ? `<div class="muted ltr">${esc(s.phone)}</div>` : ''}</div>`;
}

const row = (k, v, ltr = false) =>
  v === '' || v == null ? '' : `<tr><td class="k">${esc(k)}</td><td${ltr ? ' class="ltr" dir="ltr" style="text-align:right"' : ''}>${esc(v)}</td></tr>`;
const mrow = (k, v, cls = '') => `<tr class="${cls}"><td class="k">${esc(k)}</td><td class="v">${esc(v)}</td></tr>`;

export function repairReceipt(r, { copy = 'customer' } = {}) {
  const c = customerById(r.customerId);
  const type = DEVICE_TYPES.find((d) => d.id === r.deviceType)?.label;
  const paid = paidOf(r);
  const body = `${header()}
<hr>
<div class="c"><div>وصل استلام جهاز للصيانة</div><div class="no">${esc(ticketCode(r.no))}</div>
<div class="muted">${esc(fmtDateTime(r.createdAt))}</div></div>
<hr>
<table>
${row('الزبون', c?.name)}
${row('الهاتف', c?.phone, true)}
${row('الجهاز', `${type ? type + ' · ' : ''}${deviceName(r)}`)}
${row('اللون', r.color)}
${row('IMEI / سيريال', r.imei, true)}
${row('المشكلة', [r.issueTags.join('، '), r.issue].filter(Boolean).join(' - '))}
${row('حالة الجهاز', r.condition)}
${row('الملحقات', r.accessories.join('، '))}
${row('الموعد المتوقع', r.expectedAt ? fmtDate(r.expectedAt) : '')}
${row('الفني', copy === 'shop' ? r.technician : '')}
${copy === 'shop' ? row('رمز القفل', r.passcode, true) : ''}
${copy === 'shop' && r.pattern ? row('نمط القفل', r.pattern.split(',').join('-')) : ''}
</table>
<hr>
<table>
${mrow('التكلفة', money(r.cost || r.estimate))}
${mrow('المدفوع', money(paid))}
${mrow('المتبقي', money(repairRemaining(r)), 'tot')}
</table>
${r.warrantyDays ? `<div class="c" style="margin-top:.4em">ضمان ${r.warrantyDays} يوم من تاريخ التسليم</div>` : ''}
<div class="qr">${qrSvg(ticketCode(r.no))}</div>
${db.settings.terms ? `<div class="terms">${nl2br(db.settings.terms)}</div>` : ''}
${copy === 'shop' ? '<div class="sig"><span>توقيع الزبون</span><span>توقيع المحل</span></div>' : ''}
${db.settings.receiptFooter ? `<hr><div class="c">${esc(db.settings.receiptFooter)}</div>` : ''}`;
  return doc(body, { title: ticketCode(r.no) });
}

export function repairSticker(r) {
  const c = customerById(r.customerId);
  const body = `<div class="st"><div class="qr">${qrSvg(ticketCode(r.no), { cell: 3, margin: 1 })}</div>
<div><b>${esc(ticketCode(r.no))}</b><p>${esc(c?.name || '')}</p><p class="ltr" dir="ltr" style="text-align:right">${esc(c?.phone || '')}</p>
<p>${esc(deviceName(r))}</p><p>${esc((r.issueTags[0] || r.issue || '').slice(0, 28))}</p>
<p>${esc(fmtDate(r.createdAt))}</p></div></div>`;
  return doc(body, { sticker: true, title: ticketCode(r.no) });
}

export function saleInvoice(s) {
  const c = customerById(s.customerId);
  const items = s.items
    .map(
      (i) => `<tr><td>${esc(i.name)}${i.warrantyDays ? `<div class="muted" style="font-size:.85em">ضمان ${i.warrantyDays} يوم</div>` : ''}</td>
<td class="v">${i.qty}</td><td class="v">${esc(money(i.price * i.qty, { plain: true }))}</td></tr>`
    )
    .join('');
  const rows = installmentRows(s);
  const plan = rows.length
    ? `<hr><div>جدول الأقساط</div><table><tr><th>#</th><th>الاستحقاق</th><th style="text-align:left">المبلغ</th></tr>
${rows.map((x) => `<tr><td>${x.index}</td><td>${esc(fmtDate(x.due))}</td><td class="v">${esc(money(x.amount, { plain: true }))}</td></tr>`).join('')}</table>`
    : '';
  const body = `${header()}
<hr>
<div class="c"><div>فاتورة بيع</div><div class="no">${esc(invoiceCode(s.no))}</div><div class="muted">${esc(fmtDateTime(s.createdAt))}</div></div>
${c ? `<table>${row('الزبون', c.name)}${row('الهاتف', c.phone, true)}</table>` : ''}
<hr>
<table><tr><th>الصنف</th><th style="text-align:left">كمية</th><th style="text-align:left">المبلغ</th></tr>${items}</table>
<hr>
<table>
${mrow('المجموع', money(s.subtotal))}
${s.discount ? mrow('الخصم', money(s.discount)) : ''}
${mrow('الإجمالي', money(s.total), 'tot')}
${mrow('المدفوع', money(paidOf(s)))}
${saleRemaining(s) > 0 ? mrow('المتبقي', money(saleRemaining(s))) : ''}
</table>
${plan}
<div class="qr">${qrSvg(invoiceCode(s.no), { cell: 3 })}</div>
${db.settings.receiptFooter ? `<div class="c">${esc(db.settings.receiptFooter)}</div>` : ''}`;
  return doc(body, { title: invoiceCode(s.no) });
}

export function repairText(r) {
  const c = customerById(r.customerId);
  const s = db.settings;
  return [
    `*${s.shopName || 'محل الصيانة'}*`,
    `وصل صيانة: ${ticketCode(r.no)}`,
    `التاريخ: ${fmtDate(r.createdAt)}`,
    c ? `الزبون: ${c.name}` : '',
    `الجهاز: ${deviceName(r)}`,
    r.imei ? `IMEI: ${r.imei}` : '',
    `المشكلة: ${[r.issueTags.join('، '), r.issue].filter(Boolean).join(' - ') || '—'}`,
    `التكلفة: ${money(r.cost || r.estimate)}`,
    `المدفوع: ${money(paidOf(r))}`,
    `المتبقي: ${money(repairRemaining(r))}`,
    r.expectedAt ? `الموعد المتوقع: ${fmtDate(r.expectedAt)}` : '',
    r.warrantyDays ? `الضمان: ${r.warrantyDays} يوم من التسليم` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function saleText(s) {
  const c = customerById(s.customerId);
  const lines = s.items.map((i) => `• ${i.name} × ${i.qty} = ${money(i.qty * i.price)}`);
  const rows = installmentRows(s);
  return [
    `*${db.settings.shopName || 'المحل'}*`,
    `فاتورة: ${invoiceCode(s.no)} - ${fmtDate(s.createdAt)}`,
    c ? `الزبون: ${c.name}` : '',
    ...lines,
    s.discount ? `الخصم: ${money(s.discount)}` : '',
    `الإجمالي: ${money(s.total)}`,
    `المدفوع: ${money(paidOf(s))}`,
    saleRemaining(s) > 0 ? `المتبقي: ${money(saleRemaining(s))}` : '',
    rows.length ? `الأقساط: ${rows.map((x) => `${x.index}) ${fmtDate(x.due)} - ${money(x.amount)}`).join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
