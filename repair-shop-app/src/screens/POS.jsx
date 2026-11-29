import { useState } from 'preact/hooks';
import { db, customerById, saleById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, parseNum, matches, toInputDate, fromInputDate, addMonths, startOfDay, DAY, invoiceCode, fmtDateTime } from '../lib/format.js';
import { createSale, buildSchedule, findProductByBarcode, paidOf, saleRemaining } from '../lib/logic.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, SearchBar, Sheet, Field, NumInput, Segmented, toast, Empty } from '../components/ui.jsx';
import { CustomerSelect, ReceiptSheet } from '../components/shared.jsx';
import { Scanner, canScan } from '../components/Scanner.jsx';
import { saleInvoice, saleText } from '../lib/print.js';

// Cart survives switching tabs during a session.
let cartMemo = [];

export function POS() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [cart, setCartState] = useState(cartMemo);
  const [checkout, setCheckout] = useState(false);
  const [custom, setCustom] = useState(false);
  const [scan, setScan] = useState(false);
  const [done, setDone] = useState(null);
  const setCart = (c) => {
    cartMemo = c;
    setCartState(c);
  };

  const cats = [...new Set(db.products.map((p) => p.category).filter(Boolean))];
  const list = db.products.filter((p) => (!cat || p.category === cat) && matches(q, p.name, p.barcode, p.category));

  const add = (p, qty = 1) => {
    const i = cart.findIndex((x) => x.productId === p.id);
    if (i >= 0) {
      const next = [...cart];
      next[i] = { ...next[i], qty: next[i].qty + qty };
      setCart(next);
    } else {
      setCart([...cart, { key: Math.random().toString(36).slice(2), productId: p.id, name: p.name, price: p.price, cost: p.cost, qty, warrantyDays: p.warrantyDays || 0 }]);
    }
    navigator.vibrate?.(15);
  };
  const inCart = (pid) => cart.find((x) => x.productId === pid)?.qty || 0;
  const count = cart.reduce((a, x) => a + x.qty, 0);
  const subtotal = cart.reduce((a, x) => a + x.qty * x.price, 0);

  const onSearchEnter = (e) => {
    if (e.key !== 'Enter') return;
    const p = findProductByBarcode(q);
    if (p) {
      add(p);
      setQ('');
      toast(`أضيف ${p.name}`);
    }
  };

  return (
    <div class="screen pos">
      <AppBar
        title="نقطة البيع"
        back={false}
        actions={
          <button class="btn ghost sm" onClick={() => nav.push('sales')}>
            <Icon name="history" size={18} /> السجل
          </button>
        }
      />
      <div class="sticky-tools" onKeyDown={onSearchEnter}>
        <SearchBar value={q} onInput={setQ} placeholder="ابحث أو امسح الباركود" onScan={canScan ? () => setScan(true) : null} />
        {cats.length > 1 && (
          <div class="chips scroll small">
            <button class={'chip' + (!cat ? ' on' : '')} onClick={() => setCat('')}>
              الكل
            </button>
            {cats.map((c) => (
              <button key={c} class={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      <div class="products-grid">
        <button class="prod add" onClick={() => setCustom(true)}>
          <Icon name="plus" size={22} />
          <span>صنف غير مسجل</span>
        </button>
        {list.map((p) => {
          const n = inCart(p.id);
          return (
            <button key={p.id} class={'prod' + (n ? ' in' : '') + (p.qty <= 0 ? ' out' : '')} onClick={() => add(p)}>
              {n > 0 && <span class="prod-n">{n}</span>}
              <span class="prod-name">{p.name}</span>
              <span class="prod-meta">
                <span class="num-v">{money(p.price)}</span>
                <span class={'stock' + (p.qty <= (p.minQty || 0) ? ' low' : '')}>{p.qty <= 0 ? 'نفد' : `متوفر ${p.qty}`}</span>
              </span>
            </button>
          );
        })}
      </div>
      {list.length === 0 && db.products.length === 0 && (
        <Empty
          icon="box"
          title="المخزون فارغ"
          text="أضف أصنافك إلى المخزون لتبيعها بسرعة، أو بِع صنفاً غير مسجل."
          action={
            <button class="btn primary" onClick={() => nav.push('product-form')}>
              إضافة صنف
            </button>
          }
        />
      )}

      {count > 0 && (
        <div class="cart-bar">
          <button class="cart-bar-btn" onClick={() => setCheckout(true)}>
            <span class="cart-count">{count}</span>
            <span>عرض السلة وإتمام البيع</span>
            <b class="num-v">{money(subtotal)}</b>
          </button>
        </div>
      )}

      <Checkout
        open={checkout}
        onClose={() => setCheckout(false)}
        cart={cart}
        setCart={setCart}
        onDone={(sale) => {
          setCart([]);
          setCheckout(false);
          setDone(sale);
        }}
      />
      <CustomItem
        open={custom}
        onClose={() => setCustom(false)}
        onAdd={(item) => {
          setCart([...cart, { key: Math.random().toString(36).slice(2), productId: null, ...item }]);
          setCustom(false);
        }}
      />
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        onResult={(code) => {
          const p = findProductByBarcode(code);
          setScan(false);
          if (p) {
            add(p);
            toast(`أضيف ${p.name}`);
          } else {
            setQ(code);
            toast('لا يوجد صنف بهذا الباركود', 'err');
          }
        }}
      />
      {done && (
        <ReceiptSheet open onClose={() => setDone(null)} title={invoiceCode(done.no)} html={saleInvoice(done)} text={saleText(done)} phone={customerById(done.customerId)?.phone} />
      )}
    </div>
  );
}

function CustomItem({ open, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  if (!open) return null;
  return (
    <Sheet
      open
      onClose={onClose}
      title="صنف غير مسجل"
      footer={
        <button
          class="btn primary block"
          disabled={!name.trim() || !(parseNum(price) > 0)}
          onClick={() => {
            onAdd({ name: name.trim(), price: parseNum(price), cost: parseNum(cost), qty: 1, warrantyDays: 0 });
            setName('');
            setPrice('');
            setCost('');
          }}
        >
          إضافة للسلة
        </button>
      }
    >
      <Field label="الاسم">
        <input id="ci-name" class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
      </Field>
      <div class="grid2">
        <Field label="سعر البيع">
          <NumInput id="ci-price" value={price} onInput={setPrice} />
        </Field>
        <Field label="التكلفة (اختياري)">
          <NumInput id="ci-cost" value={cost} onInput={setCost} />
        </Field>
      </div>
    </Sheet>
  );
}

function Checkout({ open, onClose, cart, setCart, onDone }) {
  const [customerId, setCustomerId] = useState(null);
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState('cash');
  const [paid, setPaid] = useState('');
  const [down, setDown] = useState('');
  const [count, setCount] = useState('3');
  const [interval, setIntervalKind] = useState('month');
  const [start, setStart] = useState(() => addMonths(startOfDay(), 1) + 12 * 3600000);
  const [note, setNote] = useState('');
  if (!open) return null;

  const subtotal = cart.reduce((a, x) => a + x.qty * x.price, 0);
  const disc = parseNum(discount);
  const total = Math.max(0, subtotal - disc);
  const paidV = mode === 'cash' ? total : parseNum(paid);
  const downV = parseNum(down);
  const needsCustomer = mode !== 'cash' && !customerId;
  const schedule = mode === 'plan' ? buildSchedule({ financed: Math.max(0, total - downV), count, interval, start }) : [];

  const updateItem = (key, patch) => setCart(cart.map((x) => (x.key === key ? { ...x, ...patch } : x)).filter((x) => x.qty > 0));

  const finish = () => {
    if (!cart.length) return;
    if (needsCustomer) {
      toast('اختر الزبون لتسجيل الدين أو الأقساط', 'err');
      return;
    }
    const sale = createSale({
      customerId,
      items: cart,
      discount: disc,
      paidNow: mode === 'plan' ? 0 : Math.min(paidV, total),
      plan: mode === 'plan' ? { down: downV, count: parseNum(count) || 1, interval, start } : null,
      note,
    });
    toast(`تم البيع ${invoiceCode(sale.no)}`);
    setCustomerId(null);
    setDiscount('');
    setPaid('');
    setDown('');
    setMode('cash');
    setNote('');
    onDone(sale);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="السلة"
      wide
      footer={
        <div class="checkout-foot">
          <div class="total-line">
            <span>الإجمالي</span>
            <b class="num-v">{money(total)}</b>
          </div>
          <button class="btn primary block lg" disabled={!cart.length || needsCustomer} onClick={finish}>
            <Icon name="check" size={20} /> إتمام البيع
          </button>
        </div>
      }
    >
      <div class="cart-list">
        {cart.map((x) => (
          <div key={x.key} class="cart-row">
            <div class="cart-name">
              <b>{x.name}</b>
              <div class="price-edit">
                <NumInput id={'price-' + x.key} value={String(x.price)} onInput={(v) => updateItem(x.key, { price: parseNum(v) })} aria-label="سعر الوحدة" />
              </div>
            </div>
            <div class="qty">
              <button class="icon-btn sm" aria-label="زيادة" onClick={() => updateItem(x.key, { qty: x.qty + 1 })}>
                <Icon name="plus" size={16} />
              </button>
              <span class="num-v">{x.qty}</span>
              <button class="icon-btn sm" aria-label="إنقاص" onClick={() => updateItem(x.key, { qty: x.qty - 1 })}>
                <Icon name={x.qty === 1 ? 'trash' : 'minus'} size={16} />
              </button>
            </div>
            <span class="num-v line-total">{money(x.qty * x.price)}</span>
          </div>
        ))}
      </div>

      <div class="grid2">
        <Field label="الخصم">
          <NumInput id="discount" value={discount} onInput={setDiscount} />
        </Field>
        <Field label="ملاحظة">
          <input id="sale-note" class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
      </div>

      <div class="field">
        <span class="field-label">الزبون</span>
        <CustomerSelect value={customerId} onChange={setCustomerId} />
      </div>

      <div class="field">
        <span class="field-label">طريقة الدفع</span>
        <Segmented
          options={[
            { id: 'cash', label: 'نقداً كاملاً' },
            { id: 'debt', label: 'دفع جزئي / دين' },
            { id: 'plan', label: 'أقساط' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>

      {mode === 'debt' && (
        <>
          <Field label="المبلغ المدفوع الآن" hint={`يبقى ديناً: ${money(Math.max(0, total - paidV))}`}>
            <NumInput id="paid-now" value={paid} onInput={setPaid} />
          </Field>
        </>
      )}
      {mode === 'plan' && (
        <>
          <div class="grid2">
            <Field label="دفعة أولى">
              <NumInput id="down" value={down} onInput={setDown} />
            </Field>
            <Field label="عدد الأقساط">
              <NumInput id="count" value={count} onInput={setCount} />
            </Field>
            <Field label="كل">
              <Segmented
                options={[
                  { id: 'month', label: 'شهر' },
                  { id: 'week', label: 'أسبوع' },
                ]}
                value={interval}
                onChange={setIntervalKind}
              />
            </Field>
            <Field label="أول قسط">
              <input id="plan-start" class="input" type="date" value={toInputDate(start)} onInput={(e) => setStart(fromInputDate(e.currentTarget.value) || start)} />
            </Field>
          </div>
          <div class="schedule">
            {schedule.map((s, i) => (
              <div key={i} class="sch-row">
                <span>القسط {i + 1}</span>
                <span class="muted">{new Date(s.due).toLocaleDateString('ar-u-nu-latn')}</span>
                <b class="num-v">{money(s.amount)}</b>
              </div>
            ))}
          </div>
        </>
      )}
      {needsCustomer && (
        <div class="note warn">
          <Icon name="user" size={18} /> اختر الزبون أولاً حتى يُسجَّل المتبقي عليه.
        </div>
      )}
    </Sheet>
  );
}

export function Sales() {
  const [q, setQ] = useState('');
  const [view, setView] = useState(null);
  const list = db.sales.filter((s) => {
    const c = customerById(s.customerId);
    return matches(q, invoiceCode(s.no), String(s.no), c?.name, c?.phone, s.items.map((i) => i.name).join(' '));
  });
  return (
    <div class="screen">
      <AppBar title="سجل المبيعات" sub={`${db.sales.length} فاتورة`} />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="رقم الفاتورة، الزبون، الصنف" />
      </div>
      <div class="list">
        {list.length === 0 && <Empty icon="receipt" title="لا توجد فواتير" text="الفواتير تظهر هنا بعد كل عملية بيع." />}
        {list.slice(0, 200).map((s) => {
          const c = customerById(s.customerId);
          const rem = saleRemaining(s);
          return (
            <button key={s.id} class="list-item card" onClick={() => nav.push('sale', { id: s.id })}>
              <div class="li-main">
                <b>
                  <span class="code">{invoiceCode(s.no)}</span> {c?.name || 'زبون نقدي'}
                </b>
                <span class="muted small">
                  {fmtDateTime(s.createdAt)} · {s.items.length} صنف {s.plan ? '· أقساط' : ''}
                </span>
              </div>
              <div class="li-end">
                <b class="num-v">{money(s.total)}</b>
                {rem > 0 && <span class="badge warn">متبقي {money(rem)}</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
