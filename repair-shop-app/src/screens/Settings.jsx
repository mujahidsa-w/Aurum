import { useRef, useState } from 'preact/hooks';
import { db, commit, replaceDb, emptyDb, getStorageMode, flush } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { fmtDateTime, parseNum } from '../lib/format.js';
import { CURRENCIES, DEFAULT_TEMPLATES, DEFAULT_TERMS } from '../lib/constants.js';
import { saveTextFile, isNative } from '../lib/native.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, Field, NumInput, Section, Segmented, Sheet, confirmDialog, toast } from '../components/ui.jsx';
import { applyTheme } from '../lib/theme.js';

export function More() {
  const items = [
    { id: 'customers', icon: 'users', label: 'الزبائن', sub: `${db.customers.length} زبون` },
    { id: 'debts', icon: 'wallet', label: 'الديون', sub: 'المستحقات والتسديد' },
    { id: 'installments', icon: 'calendar', label: 'الأقساط', sub: 'جداول الأقساط والمواعيد' },
    { id: 'warranties', icon: 'shield', label: 'الضمانات', sub: 'البحث بالـ IMEI أو الاسم' },
    { id: 'sales', icon: 'receipt', label: 'سجل المبيعات', sub: `${db.sales.length} فاتورة` },
    { id: 'expenses', icon: 'cash', label: 'المصاريف', sub: 'إيجار، كهرباء، رواتب' },
    { id: 'reports', icon: 'chart', label: 'التقارير', sub: 'الأرباح والإيرادات والفنيين' },
    { id: 'backup', icon: 'download', label: 'النسخ الاحتياطي', sub: db.settings.lastBackupAt ? `آخر نسخة ${fmtDateTime(db.settings.lastBackupAt)}` : 'لم تُحفظ نسخة بعد' },
    { id: 'settings', icon: 'settings', label: 'الإعدادات', sub: 'المحل، الوصل، واتساب، الفنيين' },
  ];
  return (
    <div class="screen">
      <AppBar title="المزيد" back={false} />
      <div class="menu-grid">
        {items.map((i) => (
          <button key={i.id} class="menu-item" onClick={() => nav.push(i.id)}>
            <span class="menu-ic">
              <Icon name={i.icon} size={22} />
            </span>
            <span class="menu-txt">
              <b>{i.label}</b>
              <span class="muted small">{i.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Settings() {
  const s = db.settings;
  const set = (patch) => {
    Object.assign(db.settings, patch);
    commit();
  };
  const [tech, setTech] = useState('');
  const [pinSheet, setPinSheet] = useState(false);

  return (
    <div class="screen form">
      <AppBar title="الإعدادات" />
      <Section title="بيانات المحل">
        <div class="group">
          <Field label="اسم المحل">
            <input id="s-name" class="input" value={s.shopName} onInput={(e) => set({ shopName: e.currentTarget.value })} />
          </Field>
          <div class="grid2">
            <Field label="هاتف المحل">
              <input id="s-phone" class="input" dir="ltr" type="tel" value={s.phone} onInput={(e) => set({ phone: e.currentTarget.value })} />
            </Field>
            <Field label="العنوان">
              <input id="s-address" class="input" value={s.address} onInput={(e) => set({ address: e.currentTarget.value })} />
            </Field>
          </div>
        </div>
      </Section>

      <Section title="العملة والأرقام">
        <div class="group">
          <Field label="العملة">
            <select
              id="s-currency"
              class="input"
              value={CURRENCIES.some((c) => c.symbol === s.currency) ? s.currency : '__custom'}
              onChange={(e) => {
                const c = CURRENCIES.find((x) => x.symbol === e.currentTarget.value);
                if (c) set({ currency: c.symbol, decimals: c.decimals });
                else set({ currency: '' });
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
              <option value="__custom">عملة أخرى…</option>
            </select>
          </Field>
          <div class="grid2">
            <Field label="رمز العملة">
              <input id="s-symbol" class="input" value={s.currency} onInput={(e) => set({ currency: e.currentTarget.value })} />
            </Field>
            <Field label="الخانات العشرية">
              <Segmented
                options={[
                  { id: 0, label: '0' },
                  { id: 2, label: '2' },
                  { id: 3, label: '3' },
                ]}
                value={s.decimals}
                onChange={(v) => set({ decimals: v })}
              />
            </Field>
          </div>
          <Field label="مفتاح الدولة لواتساب" hint="يُضاف للأرقام المحلية التي تبدأ بصفر. سوريا 963، لبنان 961، الأردن 962، العراق 964، السعودية 966، مصر 20">
            <input id="s-cc" class="input" dir="ltr" inputMode="numeric" value={s.countryCode} onInput={(e) => set({ countryCode: e.currentTarget.value.replace(/\D/g, '') })} />
          </Field>
        </div>
      </Section>

      <Section title="الوصل والطباعة">
        <div class="group">
          <div class="field">
            <span class="field-label">مقاس الورق</span>
            <Segmented
              options={[
                { id: '58', label: 'حراري 58mm' },
                { id: '80', label: 'حراري 80mm' },
                { id: 'a4', label: 'A4' },
              ]}
              value={s.paper}
              onChange={(v) => set({ paper: v })}
            />
          </div>
          <Field label="شروط الصيانة على الوصل">
            <textarea id="s-terms" class="input" rows="4" value={s.terms} onInput={(e) => set({ terms: e.currentTarget.value })} />
          </Field>
          <button class="link" onClick={() => set({ terms: DEFAULT_TERMS })}>
            استعادة الشروط الافتراضية
          </button>
          <Field label="تذييل الوصل">
            <input id="s-footer" class="input" value={s.receiptFooter} onInput={(e) => set({ receiptFooter: e.currentTarget.value })} />
          </Field>
          <Field label="مدة الضمان الافتراضية للصيانة (أيام)">
            <NumInput id="s-warranty" value={String(s.defaultWarrantyDays ?? '')} onInput={(v) => set({ defaultWarrantyDays: parseNum(v) })} />
          </Field>
        </div>
      </Section>

      <Section title="الفنيون">
        <div class="group">
          <div class="chips">
            {s.technicians.map((t) => (
              <span key={t} class="chip on removable">
                {t}
                <button
                  aria-label={`حذف ${t}`}
                  onClick={() => {
                    set({ technicians: s.technicians.filter((x) => x !== t) });
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </span>
            ))}
          </div>
          <form
            class="row"
            onSubmit={(e) => {
              e.preventDefault();
              const t = tech.trim();
              if (t && !s.technicians.includes(t)) set({ technicians: [...s.technicians, t] });
              setTech('');
            }}
          >
            <input id="s-tech" class="input" placeholder="اسم الفني" value={tech} onInput={(e) => setTech(e.currentTarget.value)} />
            <button class="btn ghost">إضافة</button>
          </form>
        </div>
      </Section>

      <Section title="رسائل واتساب">
        <div class="group">
          <p class="muted small">
            المتغيرات: <code>{'{name}'}</code> الاسم، <code>{'{device}'}</code> الجهاز، <code>{'{no}'}</code> رقم الوصل، <code>{'{issue}'}</code> المشكلة، <code>{'{cost}'}</code> التكلفة، <code>{'{remaining}'}</code>{' '}
            المتبقي، <code>{'{shop}'}</code> اسم المحل
          </p>
          {[
            ['received', 'عند استلام الجهاز'],
            ['ready', 'عند جاهزية الجهاز'],
            ['debt', 'تذكير بالدين'],
            ['installment', 'تذكير بالقسط ({index} {amount} {due})'],
          ].map(([k, label]) => (
            <Field key={k} label={label}>
              <textarea
                id={'tpl-' + k}
                class="input"
                rows="4"
                value={s.templates[k]}
                onInput={(e) => {
                  s.templates[k] = e.currentTarget.value;
                  commit();
                }}
              />
            </Field>
          ))}
          <button
            class="link"
            onClick={() => {
              s.templates = { ...DEFAULT_TEMPLATES };
              commit();
            }}
          >
            استعادة الرسائل الافتراضية
          </button>
        </div>
      </Section>

      <Section title="المظهر والأمان">
        <div class="group">
          <div class="field">
            <span class="field-label">المظهر</span>
            <Segmented
              options={[
                { id: 'system', label: 'حسب الجهاز' },
                { id: 'light', label: 'فاتح' },
                { id: 'dark', label: 'داكن' },
              ]}
              value={s.theme}
              onChange={(v) => {
                set({ theme: v });
                applyTheme(v);
              }}
            />
          </div>
          <div class="row between">
            <span>
              <Icon name="lock" size={18} /> قفل التطبيق برمز PIN {s.pin ? '(مفعّل)' : ''}
            </span>
            {s.pin ? (
              <button class="btn ghost sm" onClick={() => (set({ pin: '' }), toast('تم إلغاء القفل'))}>
                إلغاء القفل
              </button>
            ) : (
              <button class="btn ghost sm" onClick={() => setPinSheet(true)}>
                تفعيل
              </button>
            )}
          </div>
        </div>
      </Section>
      <PinSetup open={pinSheet} onClose={() => setPinSheet(false)} onSet={(pin) => (set({ pin }), setPinSheet(false), toast('تم تفعيل القفل'))} />
    </div>
  );
}

export async function hashPin(pin) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('siyana:' + pin));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'plain:' + pin;
  }
}

function PinSetup({ open, onClose, onSet }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  if (!open) return null;
  const ok = /^\d{4,6}$/.test(a) && a === b;
  return (
    <Sheet
      open
      onClose={onClose}
      title="رمز قفل التطبيق"
      footer={
        <button class="btn primary block" disabled={!ok} onClick={async () => onSet(await hashPin(a))}>
          حفظ الرمز
        </button>
      }
    >
      <Field label="الرمز (4 إلى 6 أرقام)">
        <input id="pin-a" class="input num" type="password" inputMode="numeric" dir="ltr" value={a} onInput={(e) => setA(e.currentTarget.value.replace(/\D/g, ''))} autoFocus />
      </Field>
      <Field label="تأكيد الرمز">
        <input id="pin-b" class="input num" type="password" inputMode="numeric" dir="ltr" value={b} onInput={(e) => setB(e.currentTarget.value.replace(/\D/g, ''))} />
      </Field>
      <p class="muted small">إن نسيت الرمز لا يمكن فتح التطبيق إلا بمسح بياناته، فاحتفظ بنسخة احتياطية.</p>
    </Sheet>
  );
}

export function Backup() {
  const file = useRef();
  const [busy, setBusy] = useState(false);
  const counts = [
    ['وصولات صيانة', db.repairs.length],
    ['فواتير', db.sales.length],
    ['زبائن', db.customers.length],
    ['أصناف', db.products.length],
    ['مصاريف', db.expenses.length],
  ];

  const exportNow = async () => {
    setBusy(true);
    try {
      db.settings.lastBackupAt = Date.now();
      const d = new Date();
      const name = `siyana-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
      const res = await saveTextFile(name, JSON.stringify({ app: 'siyana-pro', exportedAt: Date.now(), data: db }, null, 1));
      if (res !== 'cancelled') {
        commit();
        toast(res === 'shared' ? 'تم تجهيز النسخة للمشاركة' : res === 'copied' ? 'نُسخت النسخة الاحتياطية، الصقها في ملف نصي واحفظه' : 'تم تنزيل ملف النسخة الاحتياطية');
      }
    } catch (e) {
      toast('تعذر حفظ النسخة: ' + (e?.message || ''), 'err');
    }
    setBusy(false);
  };

  const importFile = async (e) => {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const data = json.data || json;
      if (!data.settings || !Array.isArray(data.repairs)) throw new Error('bad');
      const ok = await confirmDialog({
        title: 'استعادة النسخة الاحتياطية؟',
        message: `سيتم استبدال كل البيانات الحالية ببيانات الملف (${data.repairs.length} وصل، ${data.sales?.length || 0} فاتورة).`,
        confirmLabel: 'استعادة',
        danger: true,
      });
      if (!ok) return;
      replaceDb({ ...data, onboarded: true });
      await flush();
      toast('تمت الاستعادة');
    } catch {
      toast('الملف غير صالح. اختر ملف نسخة احتياطية من صيانة برو.', 'err');
    }
  };

  const wipe = async () => {
    const ok = await confirmDialog({
      title: db.demo ? 'مسح البيانات التجريبية؟' : 'مسح كل البيانات؟',
      message: db.demo ? 'ستبدأ ببيانات فارغة مع الإبقاء على اسم المحل والإعدادات.' : 'سيتم حذف الوصولات والفواتير والزبائن والمخزون. خذ نسخة احتياطية أولاً.',
      confirmLabel: 'مسح',
      danger: true,
    });
    if (!ok) return;
    const fresh = emptyDb();
    fresh.settings = { ...db.settings };
    fresh.onboarded = true;
    replaceDb(fresh);
    toast('تم مسح البيانات');
    nav.go('home');
  };

  return (
    <div class="screen form">
      <AppBar title="النسخ الاحتياطي" />
      <div class="hero-card">
        <p>
          بياناتك محفوظة على هذا الجهاز فقط {getStorageMode() === 'memory' ? '(مؤقتاً في الذاكرة، المتصفح يمنع التخزين هنا)' : ''}. خذ نسخة احتياطية بانتظام واحفظها في Google Drive أو أرسلها لنفسك على واتساب، لتستعيدها
          على أي جهاز.
        </p>
        <div class="kvs">
          {counts.map(([k, v]) => (
            <div key={k} class="kv">
              <span class="k">{k}</span>
              <span class="v num-v">{v}</span>
            </div>
          ))}
          <div class="kv">
            <span class="k">آخر نسخة</span>
            <span class="v">{db.settings.lastBackupAt ? fmtDateTime(db.settings.lastBackupAt) : 'لا يوجد'}</span>
          </div>
        </div>
        <div class="row wrap actions">
          <button class="btn primary" onClick={exportNow} disabled={busy}>
            <Icon name="download" size={18} /> {isNative ? 'حفظ ومشاركة النسخة' : 'تنزيل نسخة احتياطية'}
          </button>
          <button class="btn ghost" onClick={() => file.current.click()}>
            <Icon name="upload" size={18} /> استعادة من ملف
          </button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={importFile} />
        </div>
      </div>
      <Section title="منطقة الخطر">
        <button class="btn ghost danger-text" onClick={wipe}>
          <Icon name="trash" size={18} /> {db.demo ? 'مسح البيانات التجريبية والبدء' : 'مسح كل البيانات'}
        </button>
      </Section>
    </div>
  );
}
