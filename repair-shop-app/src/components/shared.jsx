import { useEffect, useMemo, useState } from 'preact/hooks';
import { Sheet, Field, NumInput, toast, SearchBar, Empty } from './ui.jsx';
import { Icon } from './icons.jsx';
import { db, commit } from '../lib/db.js';
import { money, parseNum, matches } from '../lib/format.js';
import { canPrint, printHtml } from '../lib/native.js';
import { waLink } from '../lib/whatsapp.js';
import { customerBalance, ensureCustomer } from '../lib/logic.js';
import { Scanner, canScan } from './Scanner.jsx';

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('تم النسخ');
  } catch {
    toast('تعذر النسخ، حدد النص وانسخه يدوياً', 'err');
  }
}

export function WaButton({ phone, text, label = 'واتساب', class: cls = 'btn wa' }) {
  return (
    <a class={cls} href={waLink(phone, text)} target="_blank" rel="noopener noreferrer">
      <Icon name="whatsapp" size={18} />
      {label}
    </a>
  );
}

// Preview of a printable document with print / WhatsApp / copy actions.
export function ReceiptSheet({ open, onClose, title, html, text, phone, variants }) {
  const [variant, setVariant] = useState(0);
  if (!open) return null;
  const v = variants ? variants[variant] : { html, text };
  return (
    <Sheet open={open} onClose={onClose} title={title} wide>
      {variants && (
        <div class="seg" style={{ marginBottom: '12px' }}>
          {variants.map((x, i) => (
            <button key={x.label} class={i === variant ? 'on' : ''} onClick={() => setVariant(i)}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      <div class={'receipt-preview' + (v.sticker ? ' sticker' : '')}>
        <iframe title="معاينة" srcdoc={v.html} />
      </div>
      <div class="row wrap" style={{ marginTop: '14px' }}>
        {canPrint && (
          <button
            class="btn primary"
            onClick={async () => {
              try {
                await printHtml(v.html, title);
              } catch (e) {
                toast('تعذرت الطباعة', 'err');
              }
            }}
          >
            <Icon name="print" size={18} />
            طباعة
          </button>
        )}
        {v.text && <WaButton phone={phone} text={v.text} label="إرسال عبر واتساب" />}
        {v.text && (
          <button class="btn ghost" onClick={() => copyText(v.text)}>
            <Icon name="copy" size={18} />
            نسخ النص
          </button>
        )}
      </div>
      {!canPrint && <p class="muted small" style={{ marginTop: '10px' }}>الطباعة تعمل من التطبيق المثبت على الهاتف أو المتصفح مباشرة.</p>}
    </Sheet>
  );
}

// Name + phone inputs with suggestions from existing customers.
export function CustomerFields({ name, phone, onChange }) {
  const [focus, setFocus] = useState(false);
  const suggestions = useMemo(() => {
    const q = (name || '').trim();
    if (!q && !phone) return [];
    return db.customers.filter((c) => matches(q || phone, c.name, c.phone)).slice(0, 5);
  }, [name, phone]);
  const exact = suggestions.find((c) => c.name === name && c.phone === phone);
  return (
    <div class="grid2">
      <Field label="اسم الزبون">
        <input
          id="cust-name"
          class="input"
          value={name}
          autoComplete="off"
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onInput={(e) => onChange({ name: e.currentTarget.value, phone })}
        />
      </Field>
      <Field label="رقم الهاتف">
        <input
          id="cust-phone"
          class="input"
          type="tel"
          dir="ltr"
          value={phone}
          autoComplete="off"
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onInput={(e) => onChange({ name, phone: e.currentTarget.value })}
        />
      </Field>
      {focus && !exact && suggestions.length > 0 && (
        <div class="suggest span2">
          {suggestions.map((c) => (
            <button type="button" key={c.id} onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ name: c.name, phone: c.phone, id: c.id })}>
              <Icon name="user" size={16} />
              <span>{c.name}</span>
              <span class="muted ltr">{c.phone}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerSelect({ value, onChange, allowNone = true }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const c = db.customers.find((x) => x.id === value);
  const list = db.customers.filter((x) => matches(q, x.name, x.phone)).slice(0, 40);
  return (
    <>
      <button type="button" class="picker" onClick={() => setOpen(true)}>
        <Icon name="user" size={18} />
        <span class={c ? '' : 'muted'}>{c ? c.name : 'اختر زبوناً (اختياري للبيع النقدي)'}</span>
        {c?.phone && <span class="muted ltr small">{c.phone}</span>}
        <Icon name="down" size={16} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="اختيار زبون">
        <SearchBar value={q} onInput={setQ} placeholder="بحث بالاسم أو الهاتف" autoFocus />
        <div class="list compact">
          {allowNone && value && (
            <button class="list-item" onClick={() => (onChange(null), setOpen(false))}>
              <span class="muted">بدون زبون</span>
            </button>
          )}
          {list.map((x) => (
            <button key={x.id} class="list-item" onClick={() => (onChange(x.id), setOpen(false))}>
              <div class="li-main">
                <b>{x.name}</b>
                <span class="muted ltr small">{x.phone}</span>
              </div>
              {customerBalance(x.id) > 0 && <span class="badge warn">عليه {money(customerBalance(x.id))}</span>}
            </button>
          ))}
        </div>
        <div class="divider-label">أو زبون جديد</div>
        <div class="grid2">
          <input id="new-cust-name" class="input" placeholder="الاسم" value={newName} onInput={(e) => setNewName(e.currentTarget.value)} />
          <input id="new-cust-phone" class="input" placeholder="الهاتف" dir="ltr" type="tel" value={newPhone} onInput={(e) => setNewPhone(e.currentTarget.value)} />
        </div>
        <button
          class="btn primary block"
          style={{ marginTop: '10px' }}
          disabled={!newName.trim()}
          onClick={() => {
            const nc = ensureCustomer(newName, newPhone);
            commit();
            onChange(nc.id);
            setNewName('');
            setNewPhone('');
            setOpen(false);
          }}
        >
          إضافة واختيار
        </button>
      </Sheet>
    </>
  );
}

export function ProductPicker({ open, onClose, onPick, title = 'اختيار صنف من المخزون' }) {
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const list = db.products.filter((p) => matches(q, p.name, p.barcode, p.category)).slice(0, 60);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <SearchBar value={q} onInput={setQ} placeholder="اسم الصنف أو الباركود" onScan={canScan ? () => setScan(true) : null} autoFocus />
      <div class="list compact">
        {list.length === 0 && <Empty icon="box" title="لا توجد أصناف مطابقة" />}
        {list.map((p) => (
          <button key={p.id} class="list-item" onClick={() => onPick(p)}>
            <div class="li-main">
              <b>{p.name}</b>
              <span class="muted small">
                {p.category} · المتوفر {p.qty}
              </span>
            </div>
            <span class="num-v">{money(p.price)}</span>
          </button>
        ))}
      </div>
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        onResult={(code) => {
          setScan(false);
          setQ(code);
        }}
      />
    </Sheet>
  );
}

export function PaySheet({ open, onClose, title = 'تسجيل دفعة', max, onPay, hint }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) {
      setAmount('');
      setNote('');
    }
  }, [open]);
  if (!open) return null;
  const value = parseNum(amount === '' ? String(max ?? '') : amount);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <button
          class="btn primary block"
          disabled={!(value > 0)}
          onClick={() => {
            onPay(value, note);
            setAmount('');
            setNote('');
          }}
        >
          تسجيل {money(value)}
        </button>
      }
    >
      <Field label="المبلغ" hint={hint || (max != null ? `المتبقي ${money(max)}` : '')}>
        <NumInput id="pay-amount" value={amount === '' ? String(max ?? '') : amount} onInput={setAmount} autoFocus />
      </Field>
      <Field label="ملاحظة">
        <input id="pay-note" class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="اختياري" />
      </Field>
    </Sheet>
  );
}
