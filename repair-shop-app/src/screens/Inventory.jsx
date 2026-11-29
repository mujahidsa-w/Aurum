import { useState } from 'preact/hooks';
import { db, productById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, parseNum, matches, num } from '../lib/format.js';
import { saveProduct, deleteProduct, adjustStock, lowStock, findProductByBarcode } from '../lib/logic.js';
import { PRODUCT_CATEGORIES } from '../lib/constants.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, SearchBar, Field, NumInput, Chips, Empty, confirmDialog, toast, Section } from '../components/ui.jsx';
import { Scanner, canScan } from '../components/Scanner.jsx';

export function Inventory({ low: lowInit }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [low, setLow] = useState(!!lowInit);
  const [scan, setScan] = useState(false);
  const cats = [...new Set(db.products.map((p) => p.category).filter(Boolean))];
  const lows = lowStock();
  let list = db.products.filter((p) => (!cat || p.category === cat) && matches(q, p.name, p.barcode, p.category, p.note));
  if (low) list = list.filter((p) => lows.includes(p));
  const costValue = db.products.reduce((a, p) => a + Math.max(0, p.qty) * (p.cost || 0), 0);
  const saleValue = db.products.reduce((a, p) => a + Math.max(0, p.qty) * (p.price || 0), 0);
  const units = db.products.reduce((a, p) => a + Math.max(0, p.qty), 0);

  return (
    <div class="screen">
      <AppBar
        title="المخزون"
        sub={`${db.products.length} صنف · ${num(units)} قطعة`}
        back={!!lowInit}
        actions={
          <button class="btn primary sm" onClick={() => nav.push('product-form')}>
            <Icon name="plus" size={18} /> صنف
          </button>
        }
      />
      <div class="stat-strip">
        <div>
          <span class="k">قيمة المخزون بالتكلفة</span>
          <b>{money(costValue)}</b>
        </div>
        <div>
          <span class="k">بسعر البيع</span>
          <b>{money(saleValue)}</b>
        </div>
        <div>
          <span class="k">ربح متوقع</span>
          <b>{money(saleValue - costValue)}</b>
        </div>
      </div>
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="اسم الصنف، الباركود، الفئة" onScan={canScan ? () => setScan(true) : null} />
        <div class="chips scroll small">
          <button class={'chip' + (!cat && !low ? ' on' : '')} onClick={() => (setCat(''), setLow(false))}>
            الكل
          </button>
          <button class={'chip warn' + (low ? ' on' : '')} onClick={() => setLow(!low)}>
            <Icon name="alert" size={14} /> ناقص <span class="chip-n">{lows.length}</span>
          </button>
          {cats.map((c) => (
            <button key={c} class={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(cat === c ? '' : c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div class="list">
        {list.length === 0 && (
          <Empty
            icon="box"
            title={q || low ? 'لا توجد أصناف مطابقة' : 'المخزون فارغ'}
            text={q || low ? '' : 'أضف قطع الغيار والإكسسوارات والأجهزة مع أسعار الشراء والبيع.'}
            action={
              !q &&
              !low && (
                <button class="btn primary" onClick={() => nav.push('product-form')}>
                  <Icon name="plus" size={18} /> إضافة صنف
                </button>
              )
            }
          />
        )}
        {list.map((p) => {
          const isLow = lows.includes(p);
          return (
            <div key={p.id} class={'card prod-row' + (isLow ? ' low' : '')}>
              <button class="prod-row-main" onClick={() => nav.push('product', { id: p.id })}>
                <b>{p.name}</b>
                <span class="muted small">
                  {p.category}
                  {p.barcode ? ` · ${p.barcode}` : ''}
                </span>
                <span class="small">
                  بيع <b class="num-v">{money(p.price)}</b> · تكلفة <span class="num-v">{money(p.cost)}</span>
                </span>
              </button>
              <div class="stepper">
                <button class="icon-btn sm" aria-label="زيادة الكمية" onClick={() => adjustStock(p.id, 1)}>
                  <Icon name="plus" size={16} />
                </button>
                <span class={'qty-v' + (isLow ? ' low' : '')}>{num(p.qty)}</span>
                <button class="icon-btn sm" aria-label="إنقاص الكمية" onClick={() => adjustStock(p.id, -1)}>
                  <Icon name="minus" size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        onResult={(code) => {
          setScan(false);
          const p = findProductByBarcode(code);
          if (p) nav.push('product', { id: p.id });
          else nav.push('product-form', { barcode: code });
        }}
      />
    </div>
  );
}

export function ProductForm({ id, barcode }) {
  const p = id ? productById(id) : null;
  const [f, setF] = useState(() =>
    p
      ? { ...p, cost: String(p.cost ?? ''), price: String(p.price ?? ''), qty: String(p.qty ?? ''), minQty: String(p.minQty ?? ''), warrantyDays: String(p.warrantyDays ?? '') }
      : { name: '', category: PRODUCT_CATEGORIES[0], barcode: barcode || '', cost: '', price: '', qty: '1', minQty: '1', warrantyDays: '', note: '' }
  );
  const [scan, setScan] = useState(false);
  const set = (x) => setF((o) => ({ ...o, ...x }));
  const margin = parseNum(f.price) - parseNum(f.cost);

  const save = (e) => {
    e?.preventDefault();
    if (!f.name.trim()) return toast('اكتب اسم الصنف', 'err');
    const dup = f.barcode && findProductByBarcode(f.barcode);
    if (dup && dup.id !== p?.id) return toast(`الباركود مستخدم للصنف: ${dup.name}`, 'err');
    saveProduct({
      ...(p ? { id: p.id } : {}),
      name: f.name.trim(),
      category: f.category,
      barcode: f.barcode.trim(),
      cost: parseNum(f.cost),
      price: parseNum(f.price),
      qty: parseNum(f.qty),
      minQty: parseNum(f.minQty),
      warrantyDays: parseNum(f.warrantyDays),
      note: f.note || '',
    });
    toast(p ? 'تم حفظ الصنف' : 'أضيف الصنف إلى المخزون');
    nav.back();
  };

  const remove = async () => {
    if (!(await confirmDialog({ title: `حذف ${p.name}؟`, message: 'لن يؤثر الحذف على الفواتير السابقة.', confirmLabel: 'حذف', danger: true }))) return;
    deleteProduct(p.id);
    toast('تم حذف الصنف');
    nav.back();
  };

  const soldQty = p ? db.sales.reduce((a, s) => a + s.items.filter((i) => i.productId === p.id).reduce((b, i) => b + i.qty, 0), 0) : 0;
  const usedQty = p ? db.repairs.reduce((a, r) => a + r.parts.filter((x) => x.productId === p.id).reduce((b, x) => b + x.qty, 0), 0) : 0;

  return (
    <div class="screen form">
      <AppBar
        title={p ? p.name : 'صنف جديد'}
        actions={
          p && (
            <button class="icon-btn" aria-label="حذف" onClick={remove}>
              <Icon name="trash" />
            </button>
          )
        }
      />
      {p && (
        <div class="stat-strip">
          <div>
            <span class="k">مُباع</span>
            <b>{num(soldQty)}</b>
          </div>
          <div>
            <span class="k">مستخدم في الصيانة</span>
            <b>{num(usedQty)}</b>
          </div>
          <div>
            <span class="k">المتوفر</span>
            <b>{num(p.qty)}</b>
          </div>
        </div>
      )}
      <form onSubmit={save}>
        <fieldset class="group">
          <Field label="اسم الصنف">
            <input id="p-name" class="input" value={f.name} onInput={(e) => set({ name: e.currentTarget.value })} placeholder="شاشة Samsung A12 أصلية" autoFocus={!p} />
          </Field>
          <div class="field">
            <span class="field-label">الفئة</span>
            <Chips options={[...new Set([...PRODUCT_CATEGORIES, ...db.products.map((x) => x.category).filter(Boolean)])]} value={f.category} onChange={(v) => set({ category: v })} small />
          </div>
          <Field label="الباركود">
            <div class="input-wrap">
              <input id="p-barcode" class="input" dir="ltr" value={f.barcode} onInput={(e) => set({ barcode: e.currentTarget.value })} placeholder="اختياري" />
              {canScan && (
                <button type="button" class="icon-btn sm" aria-label="مسح الباركود" onClick={() => setScan(true)}>
                  <Icon name="scan" size={18} />
                </button>
              )}
            </div>
          </Field>
          <div class="grid2">
            <Field label="سعر الشراء (التكلفة)">
              <NumInput id="p-cost" value={f.cost} onInput={(v) => set({ cost: v })} />
            </Field>
            <Field label="سعر البيع" hint={parseNum(f.price) ? `الربح ${money(margin)} للقطعة` : ''}>
              <NumInput id="p-price" value={f.price} onInput={(v) => set({ price: v })} />
            </Field>
            <Field label="الكمية المتوفرة">
              <NumInput id="p-qty" value={f.qty} onInput={(v) => set({ qty: v })} />
            </Field>
            <Field label="تنبيه عند الوصول إلى" hint="الحد الأدنى">
              <NumInput id="p-min" value={f.minQty} onInput={(v) => set({ minQty: v })} />
            </Field>
            <Field label="ضمان عند البيع (أيام)">
              <NumInput id="p-warranty" value={f.warrantyDays} onInput={(v) => set({ warrantyDays: v })} placeholder="بدون" />
            </Field>
          </div>
          <Field label="ملاحظات">
            <input id="p-note" class="input" value={f.note} onInput={(e) => set({ note: e.currentTarget.value })} placeholder="المورد، المواصفات، IMEI…" />
          </Field>
        </fieldset>
        <div class="form-actions">
          <button class="btn primary block lg" type="submit">
            <Icon name="check" size={20} /> حفظ
          </button>
        </div>
      </form>
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        onResult={(v) => {
          setScan(false);
          set({ barcode: v });
        }}
      />
    </div>
  );
}
