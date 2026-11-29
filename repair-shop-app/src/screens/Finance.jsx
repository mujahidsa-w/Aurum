import { useState } from 'preact/hooks';
import { db } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDate, matches, parseNum, toInputDate, fromInputDate, relDays, invoiceCode, DAY } from '../lib/format.js';
import { debtors, installmentPlans, warranties, saveExpense, deleteExpense, payCustomer } from '../lib/logic.js';
import { EXPENSE_CATEGORIES } from '../lib/constants.js';
import { fillTemplate, waLink } from '../lib/whatsapp.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, SearchBar, Empty, Field, NumInput, Chips, Segmented, confirmDialog, toast } from '../components/ui.jsx';
import { PaySheet } from '../components/shared.jsx';

// ---------- debts ----------

export function Debts() {
  const [q, setQ] = useState('');
  const [pay, setPay] = useState(null);
  const all = debtors();
  const list = all.filter((d) => matches(q, d.customer.name, d.customer.phone));
  const total = all.reduce((a, d) => a + d.balance, 0);
  return (
    <div class="screen">
      <AppBar title="الديون" sub={`${all.length} زبون عليهم مستحقات`} />
      <div class="stat-strip">
        <div>
          <span class="k">مجموع الديون</span>
          <b class="neg">{money(total)}</b>
        </div>
        <div>
          <span class="k">أكبر رصيد</span>
          <b>{money(all[0]?.balance || 0)}</b>
        </div>
      </div>
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="بحث عن زبون" />
      </div>
      <div class="list">
        {list.length === 0 && <Empty icon="wallet" title="لا توجد ديون" text="تظهر هنا مبالغ البيع الآجل والصيانة غير المدفوعة والديون اليدوية." />}
        {list.map(({ customer: c, balance, items }) => {
          const oldest = items[0]?.at;
          const msg = fillTemplate(db.settings.templates.debt, { name: c.name, remaining: money(balance), shop: db.settings.shopName });
          return (
            <div key={c.id} class="card debt-row">
              <button class="li-main" onClick={() => nav.push('customer', { id: c.id })}>
                <b>{c.name}</b>
                <span class="muted small">
                  {items.length} مستحق · أقدمها {oldest ? relDays(oldest) : ''}
                </span>
              </button>
              <b class="num-v neg">{money(balance)}</b>
              <div class="row">
                {c.phone && (
                  <a class="icon-btn sm wa-ic" href={waLink(c.phone, msg)} target="_blank" rel="noopener noreferrer" aria-label="تذكير عبر واتساب">
                    <Icon name="whatsapp" size={18} />
                  </a>
                )}
                <button class="btn ghost sm" onClick={() => setPay({ c, balance })}>
                  تسديد
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <PaySheet
        open={!!pay}
        onClose={() => setPay(null)}
        title={pay ? `تسديد من ${pay.c.name}` : ''}
        max={pay?.balance}
        onPay={(amount, note) => {
          payCustomer(pay.c.id, amount, note);
          setPay(null);
          toast('تم تسجيل التسديد');
        }}
      />
    </div>
  );
}

// ---------- installments ----------

export function Installments() {
  const [filter, setFilter] = useState('active');
  const plans = installmentPlans();
  let list = plans;
  if (filter === 'active') list = plans.filter((p) => p.remaining > 0);
  if (filter === 'overdue') list = plans.filter((p) => p.overdue.length);
  if (filter === 'done') list = plans.filter((p) => p.remaining <= 0);
  list = [...list].sort((a, b) => (a.next?.due || Infinity) - (b.next?.due || Infinity));
  const dueSoon = plans.flatMap((p) => p.rows.filter((r) => r.state !== 'paid')).filter((r) => r.due < Date.now() + 7 * DAY);
  return (
    <div class="screen">
      <AppBar title="الأقساط" sub={`${plans.length} خطة`} />
      <div class="stat-strip">
        <div>
          <span class="k">المتبقي من الأقساط</span>
          <b>{money(plans.reduce((a, p) => a + p.remaining, 0))}</b>
        </div>
        <div>
          <span class="k">مستحق خلال 7 أيام</span>
          <b>{money(dueSoon.reduce((a, r) => a + r.left, 0))}</b>
        </div>
      </div>
      <div class="sticky-tools">
        <Segmented
          options={[
            { id: 'active', label: 'جارية' },
            { id: 'overdue', label: 'متأخرة' },
            { id: 'done', label: 'مكتملة' },
            { id: 'all', label: 'الكل' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      <div class="list">
        {list.length === 0 && <Empty icon="calendar" title="لا توجد خطط هنا" text="اختر «أقساط» كطريقة دفع عند البيع لإنشاء جدول أقساط." />}
        {list.map((p) => {
          const paidCount = p.rows.filter((r) => r.state === 'paid').length;
          return (
            <button key={p.sale.id} class={'card plan-card' + (p.overdue.length ? ' late' : '')} onClick={() => nav.push('sale', { id: p.sale.id })}>
              <div class="row between">
                <b>{p.customer?.name || 'زبون'}</b>
                <span class="code">{invoiceCode(p.sale.no)}</span>
              </div>
              <span class="muted small">{p.sale.items.map((i) => i.name).join('، ')}</span>
              <div class="progress" aria-label={`مدفوع ${paidCount} من ${p.rows.length}`}>
                {p.rows.map((r) => (
                  <i key={r.index} class={r.state} />
                ))}
              </div>
              <div class="row between small">
                <span>
                  {paidCount}/{p.rows.length} قسط
                  {p.next && (
                    <span class={p.next.state === 'overdue' ? 'late-text' : 'muted'}>
                      {' '}
                      · القادم {fmtDate(p.next.due)} ({relDays(p.next.due)})
                    </span>
                  )}
                </span>
                <b class="num-v">{money(p.remaining)}</b>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- warranties ----------

export function Warranties() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('active');
  const all = warranties();
  let list = all.filter((w) => matches(q, w.title, w.serial, w.customer?.name, w.customer?.phone, w.detail, w.kind === 'repair' ? 'R-' + w.ref.no : ''));
  if (filter === 'active') list = list.filter((w) => w.active);
  if (filter === 'expired') list = list.filter((w) => !w.active).reverse();
  return (
    <div class="screen">
      <AppBar title="الضمانات" sub={`${all.filter((w) => w.active).length} ضمان ساري`} />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="IMEI، الاسم، الهاتف، رقم الوصل" />
        <Segmented
          options={[
            { id: 'active', label: 'سارية' },
            { id: 'expired', label: 'منتهية' },
            { id: 'all', label: 'الكل' },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      <div class="list">
        {list.length === 0 && <Empty icon="shield" title="لا توجد ضمانات" text="يبدأ ضمان الصيانة عند تسليم الجهاز، وضمان البيع من تاريخ الفاتورة." />}
        {list.map((w) => {
          const total = w.end - w.start;
          const left = Math.max(0, w.end - Date.now());
          const pct = total > 0 ? Math.round((left / total) * 100) : 0;
          const daysLeft = Math.ceil(left / DAY);
          return (
            <button key={w.key} class={'card warranty' + (w.active ? '' : ' expired')} onClick={() => nav.push(w.kind === 'repair' ? 'repair' : 'sale', { id: w.ref.id })}>
              <div class="row between">
                <b>{w.title}</b>
                <span class={'badge ' + (w.active ? (daysLeft <= 3 ? 'warn' : 'ok') : 'muted')}>{w.active ? `باقي ${daysLeft} يوم` : 'منتهي'}</span>
              </div>
              <span class="muted small">
                {w.kind === 'repair' ? `صيانة R-${w.ref.no}` : 'بيع'} · {w.detail} {w.serial ? `· ${w.serial}` : ''}
              </span>
              <span class="small">
                <Icon name="user" size={14} /> {w.customer?.name || '—'} · من {fmtDate(w.start)} إلى {fmtDate(w.end)}
              </span>
              <div class="bar">
                <i style={{ width: pct + '%' }} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- expenses ----------

export function Expenses() {
  const [q, setQ] = useState('');
  const list = db.expenses.filter((e) => matches(q, e.title, e.category, e.note));
  const groups = [];
  for (const e of list) {
    const d = new Date(e.at);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, label: d.toLocaleDateString('ar-u-nu-latn', { month: 'long', year: 'numeric' }), items: [], total: 0 }));
    g.items.push(e);
    g.total += e.amount;
  }
  return (
    <div class="screen">
      <AppBar
        title="المصاريف"
        actions={
          <button class="btn primary sm" onClick={() => nav.push('expense-form')}>
            <Icon name="plus" size={18} /> مصروف
          </button>
        }
      />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="بحث في المصاريف" />
      </div>
      {groups.length === 0 && <Empty icon="receipt" title="لا توجد مصاريف" text="سجّل الإيجار والكهرباء والرواتب لتحسب صافي الربح بدقة." />}
      {groups.map((g) => (
        <section key={g.key} class="section">
          <div class="section-head">
            <h2>{g.label}</h2>
            <b class="num-v">{money(g.total)}</b>
          </div>
          <div class="list">
            {g.items.map((e) => (
              <button key={e.id} class="list-item card" onClick={() => nav.push('expense-form', { id: e.id })}>
                <span class="avatar sq">
                  <Icon name="receipt" size={18} />
                </span>
                <div class="li-main">
                  <b>{e.title}</b>
                  <span class="muted small">
                    {e.category} · {fmtDate(e.at)}
                  </span>
                </div>
                <b class="num-v neg">{money(e.amount)}</b>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function ExpenseForm({ id }) {
  const e = id ? db.expenses.find((x) => x.id === id) : null;
  const [title, setTitle] = useState(e?.title || '');
  const [category, setCategory] = useState(e?.category || EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState(e ? String(e.amount) : '');
  const [at, setAt] = useState(e?.at || Date.now());
  const [note, setNote] = useState(e?.note || '');
  const save = (ev) => {
    ev.preventDefault();
    if (!(parseNum(amount) > 0)) return toast('أدخل المبلغ', 'err');
    saveExpense({ ...(e ? { id: e.id } : {}), title: title.trim() || category, category, amount: parseNum(amount), at, note });
    toast('تم حفظ المصروف');
    nav.back();
  };
  return (
    <div class="screen form">
      <AppBar
        title={e ? 'تعديل مصروف' : 'مصروف جديد'}
        actions={
          e && (
            <button
              class="icon-btn"
              aria-label="حذف"
              onClick={async () => {
                if (await confirmDialog({ title: 'حذف المصروف؟', confirmLabel: 'حذف', danger: true })) {
                  deleteExpense(e.id);
                  nav.back();
                }
              }}
            >
              <Icon name="trash" />
            </button>
          )
        }
      />
      <form onSubmit={save}>
        <fieldset class="group">
          <div class="field">
            <span class="field-label">الفئة</span>
            <Chips options={EXPENSE_CATEGORIES} value={category} onChange={setCategory} small />
          </div>
          <Field label="المبلغ">
            <NumInput id="e-amount" value={amount} onInput={setAmount} autoFocus={!e} />
          </Field>
          <Field label="البيان">
            <input id="e-title" class="input" value={title} onInput={(ev) => setTitle(ev.currentTarget.value)} placeholder={category} />
          </Field>
          <Field label="التاريخ">
            <input id="e-date" class="input" type="date" value={toInputDate(at)} onInput={(ev) => setAt(fromInputDate(ev.currentTarget.value) || at)} />
          </Field>
          <Field label="ملاحظة">
            <input id="e-note" class="input" value={note} onInput={(ev) => setNote(ev.currentTarget.value)} />
          </Field>
        </fieldset>
        <div class="form-actions">
          <button class="btn primary block lg" type="submit">
            <Icon name="check" size={20} /> حفظ
          </button>
        </div>
      </form>
    </div>
  );
}
