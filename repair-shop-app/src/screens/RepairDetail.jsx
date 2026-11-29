import { useState } from 'preact/hooks';
import { db, repairById, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDate, fmtDateTime, ticketCode, parseNum, relDays } from '../lib/format.js';
import {
  setRepairStatus,
  addRepairPayment,
  addRepairPart,
  removeRepairPart,
  deleteRepair,
  paidOf,
  partsCost,
  repairRemaining,
  removePayment,
  isOverdue,
  updateRepair,
} from '../lib/logic.js';
import { STATUS, STATUSES, DEVICE_TYPES } from '../lib/constants.js';
import { deviceName, repairMessage, waLink } from '../lib/whatsapp.js';
import { repairReceipt, repairSticker, repairText } from '../lib/print.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, StatusPill, Section, KV, Sheet, Field, NumInput, confirmDialog, toast, Empty } from '../components/ui.jsx';
import { ReceiptSheet, ProductPicker, PaySheet, WaButton } from '../components/shared.jsx';
import { PatternLock } from '../components/PatternLock.jsx';

// Next steps offered for each status.
const NEXT = {
  received: ['checking', 'repairing'],
  checking: ['repairing', 'waiting_parts', 'cancelled'],
  repairing: ['ready', 'waiting_parts', 'cancelled'],
  waiting_parts: ['repairing', 'cancelled'],
  ready: ['delivered'],
  delivered: [],
  cancelled: ['delivered'],
};

const ACTION_LABEL = {
  checking: 'بدء الفحص',
  repairing: 'بدء الإصلاح',
  waiting_parts: 'بانتظار قطعة',
  ready: 'جاهز للتسليم',
  delivered: 'تسليم للزبون',
  cancelled: 'تعذر الإصلاح',
};

const TRACK = ['received', 'checking', 'repairing', 'ready', 'delivered'];

export function RepairDetail({ id, justCreated }) {
  const r = repairById(id);
  const [receipt, setReceipt] = useState(!!justCreated);
  const [deliver, setDeliver] = useState(false);
  const [statusSheet, setStatusSheet] = useState(null);
  const [pay, setPay] = useState(false);
  const [partPick, setPartPick] = useState(false);
  const [extPart, setExtPart] = useState(false);
  const [waSheet, setWaSheet] = useState(false);
  const [showLock, setShowLock] = useState(false);

  if (!r) {
    return (
      <div class="screen">
        <AppBar title="الوصل" />
        <Empty title="الوصل غير موجود" text="ربما تم حذفه." />
      </div>
    );
  }

  const c = customerById(r.customerId);
  const paid = paidOf(r);
  const rem = repairRemaining(r);
  const pc = partsCost(r);
  const type = DEVICE_TYPES.find((d) => d.id === r.deviceType)?.label;
  const curIndex = TRACK.indexOf(r.status === 'waiting_parts' ? 'repairing' : r.status);
  const next = NEXT[r.status] || [];

  const changeStatus = (s, note = '') => {
    setRepairStatus(r.id, s, note);
    toast(`الحالة: ${STATUS[s].label}`);
    if (s === 'ready' && c?.phone) setWaSheet('ready');
  };

  const onAction = (s) => {
    if (s === 'delivered') return setDeliver(true);
    if (s === 'cancelled' || s === 'waiting_parts') return setStatusSheet(s);
    changeStatus(s);
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `حذف الوصل ${ticketCode(r.no)}؟`,
      message: 'سيتم حذف الوصل ودفعاته، وإرجاع القطع المستخدمة إلى المخزون. لا يمكن التراجع.',
      confirmLabel: 'حذف نهائي',
      danger: true,
    });
    if (!ok) return;
    deleteRepair(r.id);
    toast('تم حذف الوصل');
    nav.back();
  };

  return (
    <div class="screen detail">
      <AppBar
        title={ticketCode(r.no)}
        sub={fmtDateTime(r.createdAt)}
        actions={
          <>
            <button class="icon-btn" aria-label="تعديل" onClick={() => nav.push('repair-form', { id: r.id })}>
              <Icon name="edit" />
            </button>
            <button class="icon-btn" aria-label="حذف" onClick={remove}>
              <Icon name="trash" />
            </button>
          </>
        }
      />

      <div class="hero-card">
        <div class="row between">
          <StatusPill status={r.status} />
          {isOverdue(r) && (
            <span class="badge danger">
              <Icon name="clock" size={14} /> متأخر {relDays(r.expectedAt)}
            </span>
          )}
        </div>
        <h2 class="device-title">{deviceName(r)}</h2>
        <div class="muted">{[type, r.color, r.imei && `IMEI ${r.imei}`].filter(Boolean).join(' · ')}</div>

        <ol class="track" aria-label="مسار الصيانة">
          {TRACK.map((s, i) => (
            <li key={s} class={(r.status === 'cancelled' ? '' : i < curIndex ? 'done' : i === curIndex ? 'cur' : '') + ' tone-' + STATUS[s].tone}>
              <span class="dot">{i < curIndex ? <Icon name="check" size={12} stroke={3} /> : null}</span>
              <span class="lbl">{STATUS[s].short}</span>
            </li>
          ))}
        </ol>

        {next.length > 0 && (
          <div class="row wrap actions">
            {next.map((s, i) => (
              <button key={s} class={'btn ' + (i === 0 ? 'primary' : s === 'cancelled' ? 'ghost danger-text' : 'ghost')} onClick={() => onAction(s)}>
                <Icon name={STATUS[s].icon} size={18} />
                {ACTION_LABEL[s]}
              </button>
            ))}
          </div>
        )}
        {r.status === 'delivered' && (
          <button class="btn ghost sm" onClick={() => changeStatus('ready', 'إعادة فتح')}>
            إعادة فتح الوصل
          </button>
        )}
      </div>

      <div class="row wrap tools">
        <button class="tool" onClick={() => setReceipt(true)}>
          <Icon name="print" />
          <span>الوصل</span>
        </button>
        <button class="tool" onClick={() => setReceipt('sticker')}>
          <Icon name="sticker" />
          <span>ملصق QR</span>
        </button>
        <button class="tool" onClick={() => setWaSheet('menu')} disabled={!c?.phone}>
          <Icon name="whatsapp" />
          <span>واتساب</span>
        </button>
        {c?.phone && (
          <a class="tool" href={`tel:${c.phone}`}>
            <Icon name="phone" />
            <span>اتصال</span>
          </a>
        )}
      </div>

      <Section title="المبالغ">
        <div class="money-grid">
          <div>
            <span class="k">السعر</span>
            <b>{money(r.cost || r.estimate)}</b>
          </div>
          <div>
            <span class="k">المدفوع</span>
            <b class="pos">{money(paid)}</b>
          </div>
          <div>
            <span class="k">المتبقي</span>
            <b class={rem > 0 ? 'neg' : ''}>{money(rem)}</b>
          </div>
          <div>
            <span class="k">الربح</span>
            <b>{money((r.cost || 0) - pc)}</b>
          </div>
        </div>
        <div class="row wrap" style={{ marginTop: '10px' }}>
          <button class="btn ghost sm" onClick={() => setPay(true)}>
            <Icon name="cash" size={16} /> تسجيل دفعة
          </button>
          <button class="btn ghost sm" onClick={() => setStatusSheet('price')}>
            <Icon name="edit" size={16} /> تعديل السعر
          </button>
        </div>
        {r.payments.length > 0 && (
          <div class="mini-list">
            {r.payments.map((p) => (
              <div key={p.id} class="mini-row">
                <span>{p.note || 'دفعة'}</span>
                <span class="muted small">{fmtDateTime(p.at)}</span>
                <span class="num-v pos">{money(p.amount)}</span>
                <button
                  class="icon-btn sm"
                  aria-label="حذف الدفعة"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'حذف هذه الدفعة؟', confirmLabel: 'حذف', danger: true })) removePayment(r, p.id);
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="الزبون">
        {c ? (
          <button class="list-item" onClick={() => nav.push('customer', { id: c.id })}>
            <div class="li-main">
              <b>{c.name}</b>
              <span class="muted ltr small">{c.phone}</span>
            </div>
            <Icon name="chevron" size={16} />
          </button>
        ) : (
          <p class="muted">بدون زبون</p>
        )}
      </Section>

      <Section title="تفاصيل العطل">
        <div class="kvs">
          <KV k="المشكلة" v={[r.issueTags.join('، '), r.issue].filter(Boolean).join(' — ')} />
          <KV k="حالة الجهاز" v={r.condition} />
          <KV k="الملحقات" v={r.accessories.join('، ')} />
          <KV k="الفني" v={r.technician} />
          <KV k="الموعد المتوقع" v={r.expectedAt ? `${fmtDate(r.expectedAt)} (${relDays(r.expectedAt)})` : ''} />
          <KV k="الضمان" v={r.warrantyDays ? `${r.warrantyDays} يوم${r.deliveredAt ? ` حتى ${fmtDate(r.deliveredAt + r.warrantyDays * 86400000)}` : ''}` : 'بدون'} />
          <KV k="ملاحظات" v={r.notes} />
        </div>
        {(r.passcode || r.pattern) && (
          <div class="lock-box">
            <button class="btn ghost sm" onClick={() => setShowLock(!showLock)}>
              <Icon name="lock" size={16} /> {showLock ? 'إخفاء القفل' : 'إظهار رمز القفل'}
            </button>
            {showLock && (r.pattern ? <PatternLock value={r.pattern} readOnly size={120} /> : <code class="pass">{r.passcode}</code>)}
          </div>
        )}
      </Section>

      <Section
        title="القطع المستخدمة"
        action={
          <div class="row">
            <button class="link" onClick={() => setPartPick(true)}>
              من المخزون
            </button>
            <button class="link" onClick={() => setExtPart(true)}>
              قطعة خارجية
            </button>
          </div>
        }
      >
        {r.parts.length === 0 ? (
          <p class="muted small">لم تُسجَّل قطع. أضف القطع ليُخصم المخزون ويُحسب ربح الصيانة بدقة.</p>
        ) : (
          <div class="mini-list">
            {r.parts.map((p) => (
              <div key={p.id} class="mini-row">
                <span>
                  {p.name} {p.qty > 1 && <span class="muted">× {p.qty}</span>}
                </span>
                <span class="muted small">{p.productId ? 'من المخزون' : 'خارجية'}</span>
                <span class="num-v">{money(p.cost * p.qty)}</span>
                <button
                  class="icon-btn sm"
                  aria-label="إزالة القطعة"
                  onClick={async () => {
                    if (await confirmDialog({ title: `إزالة ${p.name}؟`, message: p.productId ? 'ستعود القطعة إلى المخزون.' : '', confirmLabel: 'إزالة' }))
                      removeRepairPart(r.id, p.id);
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
            <div class="mini-row total">
              <span>تكلفة القطع</span>
              <span />
              <span class="num-v">{money(pc)}</span>
              <span />
            </div>
          </div>
        )}
      </Section>

      <Section title="سجل الحالة">
        <ol class="timeline">
          {[...r.history].reverse().map((h, i) => (
            <li key={i} class={'tone-' + (STATUS[h.status]?.tone || 'gray')}>
              <span class="tl-dot" />
              <div>
                <b>{STATUS[h.status]?.label}</b>
                <span class="muted small"> · {fmtDateTime(h.at)}</span>
                {h.note && <div class="small">{h.note}</div>}
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <ReceiptSheet
        open={!!receipt}
        onClose={() => setReceipt(false)}
        title={ticketCode(r.no)}
        phone={c?.phone}
        variants={
          receipt === 'sticker'
            ? [{ label: 'ملصق الجهاز', html: repairSticker(r), sticker: true }, { label: 'وصل الزبون', html: repairReceipt(r), text: repairText(r) }]
            : [
                { label: 'نسخة الزبون', html: repairReceipt(r), text: repairText(r) },
                { label: 'نسخة المحل', html: repairReceipt(r, { copy: 'shop' }) },
                { label: 'ملصق الجهاز', html: repairSticker(r), sticker: true },
              ]
        }
      />

      <DeliverSheet open={deliver} onClose={() => setDeliver(false)} r={r} onDone={() => setDeliver(false)} />

      <StatusNoteSheet
        kind={statusSheet}
        r={r}
        onClose={() => setStatusSheet(null)}
        onDone={(s, note) => {
          setStatusSheet(null);
          changeStatus(s, note);
        }}
      />

      <PaySheet
        open={pay}
        onClose={() => setPay(false)}
        max={rem || undefined}
        onPay={(amount, note) => {
          addRepairPayment(r.id, amount, note || 'دفعة');
          setPay(false);
          toast('تم تسجيل الدفعة');
        }}
      />

      <ProductPicker
        open={partPick}
        onClose={() => setPartPick(false)}
        title="إضافة قطعة من المخزون"
        onPick={(p) => {
          addRepairPart(r.id, { productId: p.id, name: p.name, qty: 1, cost: p.cost });
          setPartPick(false);
          toast(`أضيفت ${p.name} وخُصمت من المخزون`);
        }}
      />

      <ExternalPartSheet open={extPart} onClose={() => setExtPart(false)} onAdd={(part) => (addRepairPart(r.id, part), setExtPart(false))} />

      <Sheet open={!!waSheet} onClose={() => setWaSheet(false)} title={waSheet === 'ready' ? 'إبلاغ الزبون بجاهزية الجهاز' : 'رسالة واتساب'}>
        <div class="list compact">
          {(waSheet === 'ready' ? ['ready'] : ['received', 'ready']).map((k) => (
            <a key={k} class="list-item wa-item" href={waLink(c?.phone, repairMessage(r, k))} target="_blank" rel="noopener noreferrer" onClick={() => setWaSheet(false)}>
              <Icon name="whatsapp" />
              <div class="li-main">
                <b>{k === 'ready' ? 'الجهاز جاهز للاستلام' : 'تأكيد استلام الجهاز'}</b>
                <span class="muted small pre">{repairMessage(r, k)}</span>
              </div>
            </a>
          ))}
          {waSheet !== 'ready' && (
            <a class="list-item wa-item" href={waLink(c?.phone, repairText(r))} target="_blank" rel="noopener noreferrer" onClick={() => setWaSheet(false)}>
              <Icon name="receipt" />
              <div class="li-main">
                <b>إرسال الوصل كنص</b>
                <span class="muted small">ملخص الوصل والمبالغ</span>
              </div>
            </a>
          )}
          {waSheet !== 'ready' && (
            <a class="list-item wa-item" href={waLink(c?.phone, '')} target="_blank" rel="noopener noreferrer" onClick={() => setWaSheet(false)}>
              <Icon name="phone" />
              <div class="li-main">
                <b>فتح المحادثة فقط</b>
              </div>
            </a>
          )}
        </div>
      </Sheet>
    </div>
  );
}

function DeliverSheet({ open, onClose, r, onDone }) {
  const [cost, setCost] = useState(null);
  const [payNow, setPayNow] = useState(null);
  const [warranty, setWarranty] = useState(null);
  if (!open) return null;
  const costV = cost === null ? r.cost || r.estimate || 0 : parseNum(cost);
  const remaining = Math.max(0, costV - paidOf(r));
  const payV = payNow === null ? remaining : parseNum(payNow);
  const warrantyV = warranty === null ? r.warrantyDays : parseNum(warranty);
  const debt = Math.max(0, remaining - payV);
  const c = customerById(r.customerId);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="تسليم الجهاز للزبون"
      footer={
        <button
          class="btn primary block lg"
          disabled={debt > 0 && !c}
          onClick={() => {
            updateRepair(r.id, { cost: costV, warrantyDays: warrantyV });
            if (payV > 0) addRepairPayment(r.id, Math.min(payV, remaining), 'دفع عند التسليم');
            setRepairStatus(r.id, 'delivered', debt > 0 ? `بقي دين ${money(debt)}` : '');
            toast(debt > 0 ? `تم التسليم، وسُجل دين ${money(debt)}` : 'تم التسليم');
            setCost(null);
            setPayNow(null);
            onDone();
          }}
        >
          <Icon name="handoff" size={20} /> تأكيد التسليم
        </button>
      }
    >
      <div class="grid2">
        <Field label="السعر النهائي">
          <NumInput id="d-cost" value={cost === null ? String(r.cost || r.estimate || '') : cost} onInput={setCost} />
        </Field>
        <Field label="الضمان (أيام)">
          <NumInput id="d-warranty" value={warranty === null ? String(r.warrantyDays || '') : warranty} onInput={setWarranty} />
        </Field>
      </div>
      <div class="sum-line">
        مدفوع سابقاً <b>{money(paidOf(r))}</b> · المتبقي <b>{money(remaining)}</b>
      </div>
      <Field label="المبلغ المقبوض الآن">
        <NumInput id="d-pay" value={payNow === null ? String(remaining) : payNow} onInput={setPayNow} />
      </Field>
      {debt > 0 && (
        <div class={'note ' + (c ? 'warn' : 'danger')}>
          <Icon name="wallet" size={18} />
          {c ? `سيُسجل ${money(debt)} ديناً على ${c.name}.` : 'لا يمكن تسجيل دين بدون زبون. أضف اسم الزبون من «تعديل».'}
        </div>
      )}
    </Sheet>
  );
}

function StatusNoteSheet({ kind, r, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [price, setPrice] = useState(null);
  if (!kind) return null;
  if (kind === 'price') {
    const v = price === null ? String(r.cost || r.estimate || '') : price;
    return (
      <Sheet
        open
        onClose={onClose}
        title="السعر المتفق عليه"
        footer={
          <button
            class="btn primary block"
            onClick={() => {
              updateRepair(r.id, { cost: parseNum(v) });
              setPrice(null);
              onClose();
              toast('تم تحديث السعر');
            }}
          >
            حفظ
          </button>
        }
      >
        <Field label="السعر" hint="بعد الفحص، اتفق مع الزبون على السعر النهائي">
          <NumInput id="price" value={v} onInput={setPrice} autoFocus />
        </Field>
      </Sheet>
    );
  }
  const presets =
    kind === 'cancelled'
      ? ['الزبون رفض السعر', 'القطعة غير متوفرة', 'العطل غير قابل للإصلاح', 'استرجاع بدون إصلاح']
      : ['طلب شاشة', 'طلب بطارية', 'طلب منفذ شحن', 'بانتظار موافقة الزبون'];
  return (
    <Sheet
      open
      onClose={onClose}
      title={STATUS[kind].label}
      footer={
        <button
          class="btn primary block"
          onClick={() => {
            onDone(kind, note);
            setNote('');
          }}
        >
          تأكيد
        </button>
      }
    >
      <div class="chips small">
        {presets.map((p) => (
          <button key={p} type="button" class={'chip' + (note === p ? ' on' : '')} onClick={() => setNote(p)}>
            {p}
          </button>
        ))}
      </div>
      <Field label="ملاحظة">
        <input id="status-note" class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
      </Field>
    </Sheet>
  );
}

function ExternalPartSheet({ open, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');
  const [qty, setQty] = useState('1');
  if (!open) return null;
  return (
    <Sheet
      open
      onClose={onClose}
      title="قطعة من خارج المخزون"
      footer={
        <button
          class="btn primary block"
          disabled={!name.trim()}
          onClick={() => {
            onAdd({ name: name.trim(), cost: parseNum(cost), qty: parseNum(qty) || 1 });
            setName('');
            setCost('');
            setQty('1');
          }}
        >
          إضافة
        </button>
      }
    >
      <Field label="اسم القطعة">
        <input id="ext-name" class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
      </Field>
      <div class="grid2">
        <Field label="تكلفة القطعة عليك">
          <NumInput id="ext-cost" value={cost} onInput={setCost} />
        </Field>
        <Field label="الكمية">
          <NumInput id="ext-qty" value={qty} onInput={setQty} />
        </Field>
      </div>
    </Sheet>
  );
}
