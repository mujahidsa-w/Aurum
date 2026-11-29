import { useState } from 'preact/hooks';
import { db, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDate, matches, ticketCode, invoiceCode } from '../lib/format.js';
import { customerBalance, ledger, payCustomer, saveCustomer, deleteCustomer, customerUsage, createDebt, deleteDebt } from '../lib/logic.js';
import { fillTemplate, waLink } from '../lib/whatsapp.js';
import { deviceName } from '../lib/whatsapp.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, SearchBar, Empty, Section, Sheet, Field, NumInput, StatusPill, confirmDialog, toast } from '../components/ui.jsx';
import { PaySheet } from '../components/shared.jsx';
import { parseNum } from '../lib/format.js';

export function Customers() {
  const [q, setQ] = useState('');
  const [add, setAdd] = useState(false);
  const list = db.customers.filter((c) => matches(q, c.name, c.phone, c.notes));
  return (
    <div class="screen">
      <AppBar
        title="الزبائن"
        sub={`${db.customers.length} زبون`}
        actions={
          <button class="btn primary sm" onClick={() => setAdd(true)}>
            <Icon name="plus" size={18} /> زبون
          </button>
        }
      />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="الاسم أو رقم الهاتف" />
      </div>
      <div class="list">
        {list.length === 0 && <Empty icon="users" title={q ? 'لا يوجد زبون بهذا الاسم' : 'لا يوجد زبائن بعد'} text="يُضاف الزبون تلقائياً عند استلام جهازه أو البيع له." />}
        {list.slice(0, 300).map((c) => {
          const bal = customerBalance(c.id);
          const repairs = db.repairs.filter((r) => r.customerId === c.id).length;
          return (
            <button key={c.id} class="list-item card" onClick={() => nav.push('customer', { id: c.id })}>
              <span class="avatar">{(c.name || '؟').trim().charAt(0)}</span>
              <div class="li-main">
                <b>{c.name}</b>
                <span class="muted small">
                  <span class="ltr">{c.phone || 'بدون هاتف'}</span> · {repairs} صيانة
                </span>
              </div>
              {bal > 0 && <span class="badge warn">عليه {money(bal)}</span>}
            </button>
          );
        })}
      </div>
      {add && <CustomerSheet open onClose={() => setAdd(false)} />}
    </div>
  );
}

function CustomerSheet({ open, onClose, customer }) {
  const [name, setName] = useState(customer?.name || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [notes, setNotes] = useState(customer?.notes || '');
  if (!open) return null;
  return (
    <Sheet
      open
      onClose={onClose}
      title={customer ? 'تعديل الزبون' : 'زبون جديد'}
      footer={
        <button
          class="btn primary block"
          disabled={!name.trim()}
          onClick={() => {
            const c = saveCustomer({ ...(customer ? { id: customer.id } : {}), name: name.trim(), phone: phone.trim(), notes });
            toast('تم الحفظ');
            onClose();
            if (!customer) nav.push('customer', { id: c.id });
          }}
        >
          حفظ
        </button>
      }
    >
      <Field label="الاسم">
        <input id="c-name" class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
      </Field>
      <Field label="الهاتف">
        <input id="c-phone" class="input" type="tel" dir="ltr" value={phone} onInput={(e) => setPhone(e.currentTarget.value)} />
      </Field>
      <Field label="ملاحظات">
        <input id="c-notes" class="input" value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />
      </Field>
    </Sheet>
  );
}

const KIND = { sale: 'فاتورة', repair: 'صيانة', debt: 'دين' };

export function CustomerDetail({ id }) {
  const c = customerById(id);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [debt, setDebt] = useState(false);
  if (!c)
    return (
      <div class="screen">
        <AppBar title="الزبون" />
        <Empty title="الزبون غير موجود" />
      </div>
    );
  const bal = customerBalance(c.id);
  const items = ledger(c.id);
  const repairs = db.repairs.filter((r) => r.customerId === c.id);
  const sales = db.sales.filter((s) => s.customerId === c.id);
  const totalSpent = items.reduce((a, e) => a + e.paid, 0);

  const remove = async () => {
    if (customerUsage(c.id) > 0) return toast('لا يمكن حذف زبون له وصولات أو فواتير', 'err');
    if (!(await confirmDialog({ title: `حذف ${c.name}؟`, confirmLabel: 'حذف', danger: true }))) return;
    deleteCustomer(c.id);
    nav.back();
  };

  const reminder = fillTemplate(db.settings.templates.debt, { name: c.name, remaining: money(bal), shop: db.settings.shopName });

  return (
    <div class="screen detail">
      <AppBar
        title={c.name}
        sub={c.phone}
        actions={
          <>
            <button class="icon-btn" aria-label="تعديل" onClick={() => setEdit(true)}>
              <Icon name="edit" />
            </button>
            <button class="icon-btn" aria-label="حذف" onClick={remove}>
              <Icon name="trash" />
            </button>
          </>
        }
      />
      <div class="hero-card">
        <div class="money-grid three">
          <div>
            <span class="k">الرصيد المستحق</span>
            <b class={bal > 0 ? 'neg' : ''}>{money(bal)}</b>
          </div>
          <div>
            <span class="k">مجموع ما دفعه</span>
            <b>{money(totalSpent)}</b>
          </div>
          <div>
            <span class="k">زيارات</span>
            <b>{repairs.length + sales.length}</b>
          </div>
        </div>
        <div class="row wrap actions">
          {bal > 0 && (
            <button class="btn primary" onClick={() => setPay(true)}>
              <Icon name="cash" size={18} /> تسديد
            </button>
          )}
          <button class="btn ghost" onClick={() => setDebt(true)}>
            <Icon name="wallet" size={18} /> تسجيل دين
          </button>
          {c.phone && (
            <a class="btn ghost" href={`tel:${c.phone}`}>
              <Icon name="phone" size={18} /> اتصال
            </a>
          )}
          {c.phone && (
            <a class="btn wa" href={waLink(c.phone, bal > 0 ? reminder : '')} target="_blank" rel="noopener noreferrer">
              <Icon name="whatsapp" size={18} /> {bal > 0 ? 'تذكير بالدين' : 'واتساب'}
            </a>
          )}
        </div>
        {c.notes && <p class="muted small">{c.notes}</p>}
      </div>

      {items.some((e) => e.remaining > 0) && (
        <Section title="المستحقات">
          <div class="mini-list">
            {items
              .filter((e) => e.remaining > 0)
              .map((e) => (
                <div key={e.kind + e.rec.id} class="mini-row">
                  <span>
                    {KIND[e.kind]} {e.kind === 'repair' ? ticketCode(e.rec.no) : e.kind === 'sale' ? invoiceCode(e.rec.no) : e.rec.note}
                  </span>
                  <span class="muted small">{fmtDate(e.at)}</span>
                  <span class="num-v neg">{money(e.remaining)}</span>
                  {e.kind === 'debt' ? (
                    <button
                      class="icon-btn sm"
                      aria-label="حذف الدين"
                      onClick={async () => {
                        if (await confirmDialog({ title: 'حذف هذا الدين؟', confirmLabel: 'حذف', danger: true })) deleteDebt(e.rec.id);
                      }}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  ) : (
                    <button class="icon-btn sm" aria-label="فتح" onClick={() => nav.push(e.kind === 'repair' ? 'repair' : 'sale', { id: e.rec.id })}>
                      <Icon name="chevron" size={14} />
                    </button>
                  )}
                </div>
              ))}
          </div>
        </Section>
      )}

      <Section title={`الصيانة (${repairs.length})`}>
        {repairs.length === 0 ? (
          <p class="muted small">لا يوجد أجهزة.</p>
        ) : (
          <div class="mini-list">
            {repairs.map((r) => (
              <button key={r.id} class="mini-row link-row" onClick={() => nav.push('repair', { id: r.id })}>
                <span>
                  <span class="code">{ticketCode(r.no)}</span> {deviceName(r)}
                </span>
                <StatusPill status={r.status} small />
                <span class="num-v">{money(r.cost || r.estimate)}</span>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title={`المشتريات (${sales.length})`}>
        {sales.length === 0 ? (
          <p class="muted small">لا يوجد مشتريات.</p>
        ) : (
          <div class="mini-list">
            {sales.map((s) => (
              <button key={s.id} class="mini-row link-row" onClick={() => nav.push('sale', { id: s.id })}>
                <span>
                  <span class="code">{invoiceCode(s.no)}</span> {s.items.map((i) => i.name).join('، ')}
                </span>
                <span class="muted small">{fmtDate(s.createdAt)}</span>
                <span class="num-v">{money(s.total)}</span>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          </div>
        )}
      </Section>

      {edit && <CustomerSheet open onClose={() => setEdit(false)} customer={c} />}
      <PaySheet
        open={pay}
        onClose={() => setPay(false)}
        title={`تسديد من ${c.name}`}
        max={bal}
        hint={`الرصيد المستحق ${money(bal)}. توزَّع الدفعة على الأقدم أولاً.`}
        onPay={(amount, note) => {
          const left = payCustomer(c.id, amount, note);
          setPay(false);
          toast(left > 0 ? `تم التسديد، وبقي ${money(left)} زائد عن الدين` : 'تم تسجيل التسديد');
        }}
      />
      <DebtSheet open={debt} onClose={() => setDebt(false)} customerId={c.id} />
    </div>
  );
}

export function DebtSheet({ open, onClose, customerId }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  if (!open) return null;
  return (
    <Sheet
      open
      onClose={onClose}
      title="تسجيل دين يدوي"
      footer={
        <button
          class="btn primary block"
          disabled={!(parseNum(amount) > 0)}
          onClick={() => {
            createDebt({ customerId, amount: parseNum(amount), note: note || 'دين سابق' });
            setAmount('');
            setNote('');
            onClose();
            toast('تم تسجيل الدين');
          }}
        >
          تسجيل
        </button>
      }
    >
      <Field label="المبلغ">
        <NumInput id="debt-amount" value={amount} onInput={setAmount} autoFocus />
      </Field>
      <Field label="البيان" hint="مثال: رصيد سابق، سلفة، بيع خارج النظام">
        <input id="debt-note" class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
      </Field>
    </Sheet>
  );
}
