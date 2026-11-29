import { useState } from 'preact/hooks';
import { db, repairById, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { parseNum, toInputDate, fromInputDate, DAY, startOfDay, money, ticketCode } from '../lib/format.js';
import { createRepair, updateRepair } from '../lib/logic.js';
import { DEVICE_TYPES, BRANDS, COMMON_ISSUES, ACCESSORIES } from '../lib/constants.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, Field, NumInput, Chips, Segmented, toast } from '../components/ui.jsx';
import { CustomerFields } from '../components/shared.jsx';
import { PatternLock } from '../components/PatternLock.jsx';
import { Scanner, canScan } from '../components/Scanner.jsx';

export function RepairForm({ id }) {
  const existing = id ? repairById(id) : null;
  const c = existing ? customerById(existing.customerId) : null;
  const [f, setF] = useState(() =>
    existing
      ? {
          ...existing,
          customerName: c?.name || '',
          customerPhone: c?.phone || '',
          estimate: String(existing.estimate || ''),
          cost: String(existing.cost || ''),
          deposit: '',
          warrantyDays: String(existing.warrantyDays ?? ''),
        }
      : {
          customerName: '',
          customerPhone: '',
          deviceType: 'phone',
          brand: '',
          model: '',
          imei: '',
          color: '',
          passcode: '',
          pattern: '',
          accessories: [],
          issueTags: [],
          issue: '',
          condition: '',
          estimate: '',
          deposit: '',
          technician: db.settings.technicians[0] || '',
          expectedAt: startOfDay() + DAY + 12 * 3600000,
          warrantyDays: String(db.settings.defaultWarrantyDays ?? 30),
          notes: '',
        }
  );
  const [lock, setLock] = useState(existing?.pattern ? 'pattern' : 'code');
  const [scan, setScan] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  const valid = (f.customerName.trim() || f.customerPhone.trim()) && (f.brand.trim() || f.model.trim()) && (f.issue.trim() || f.issueTags.length);

  const save = () => {
    if (!valid) {
      toast('أدخل اسم الزبون أو هاتفه، والجهاز، والمشكلة', 'err');
      return;
    }
    const estimate = parseNum(f.estimate);
    const data = {
      customerName: f.customerName,
      customerPhone: f.customerPhone,
      deviceType: f.deviceType,
      brand: f.brand.trim(),
      model: f.model.trim(),
      imei: f.imei.trim(),
      color: f.color.trim(),
      passcode: lock === 'code' ? f.passcode : '',
      pattern: lock === 'pattern' ? f.pattern : '',
      accessories: f.accessories,
      issueTags: f.issueTags,
      issue: f.issue.trim(),
      condition: f.condition.trim(),
      estimate,
      technician: f.technician,
      expectedAt: f.expectedAt,
      warrantyDays: parseNum(f.warrantyDays),
      notes: f.notes,
    };
    if (existing) {
      data.cost = f.cost === '' ? estimate : parseNum(f.cost);
      updateRepair(existing.id, data);
      toast('تم حفظ التعديلات');
      nav.back();
    } else {
      data.deposit = parseNum(f.deposit);
      const r = createRepair(data);
      toast(`تم فتح الوصل ${ticketCode(r.no)}`);
      nav.replace('repair', { id: r.id, justCreated: true });
    }
  };

  return (
    <div class="screen form">
      <AppBar title={existing ? `تعديل ${ticketCode(existing.no)}` : 'استلام جهاز للصيانة'} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <fieldset class="group">
          <legend>
            <Icon name="user" size={18} /> الزبون
          </legend>
          <CustomerFields name={f.customerName} phone={f.customerPhone} onChange={(v) => set({ customerName: v.name, customerPhone: v.phone })} />
        </fieldset>

        <fieldset class="group">
          <legend>
            <Icon name="device" size={18} /> الجهاز
          </legend>
          <Segmented options={DEVICE_TYPES} value={f.deviceType} onChange={(v) => set({ deviceType: v })} />
          <div class="grid2">
            <Field label="الماركة">
              <input id="brand" class="input" list="brands" dir="auto" value={f.brand} onInput={(e) => set({ brand: e.currentTarget.value })} placeholder="Samsung" />
              <datalist id="brands">
                {BRANDS.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </Field>
            <Field label="الموديل">
              <input id="model" class="input" dir="auto" value={f.model} onInput={(e) => set({ model: e.currentTarget.value })} placeholder="A54" />
            </Field>
            <Field label="IMEI / السيريال">
              <div class="input-wrap">
                <input id="imei" class="input" dir="ltr" inputMode="numeric" value={f.imei} onInput={(e) => set({ imei: e.currentTarget.value })} placeholder="*#06#" />
                {canScan && (
                  <button type="button" class="icon-btn sm" aria-label="مسح IMEI" onClick={() => setScan(true)}>
                    <Icon name="scan" size={18} />
                  </button>
                )}
              </div>
            </Field>
            <Field label="اللون">
              <input id="color" class="input" value={f.color} onInput={(e) => set({ color: e.currentTarget.value })} />
            </Field>
          </div>
          <div class="field">
            <span class="field-label">قفل الشاشة</span>
            <Segmented
              options={[
                { id: 'code', label: 'رمز / كلمة سر' },
                { id: 'pattern', label: 'نمط' },
              ]}
              value={lock}
              onChange={setLock}
            />
            {lock === 'code' ? (
              <input id="passcode" class="input" dir="ltr" value={f.passcode} onInput={(e) => set({ passcode: e.currentTarget.value })} placeholder="بدون قفل" />
            ) : (
              <PatternLock value={f.pattern} onChange={(v) => set({ pattern: v })} />
            )}
          </div>
          <div class="field">
            <span class="field-label">الملحقات المستلمة</span>
            <Chips options={ACCESSORIES} value={f.accessories} onChange={(v) => set({ accessories: v })} multi small />
          </div>
          <Field label="حالة الجهاز الخارجية">
            <input id="condition" class="input" value={f.condition} onInput={(e) => set({ condition: e.currentTarget.value })} placeholder="خدوش، كسر في الزاوية…" />
          </Field>
        </fieldset>

        <fieldset class="group">
          <legend>
            <Icon name="alert" size={18} /> المشكلة
          </legend>
          <Chips options={COMMON_ISSUES} value={f.issueTags} onChange={(v) => set({ issueTags: v })} multi small />
          <Field label="وصف المشكلة">
            <textarea id="issue" class="input" rows="3" value={f.issue} onInput={(e) => set({ issue: e.currentTarget.value })} placeholder="ما يقوله الزبون عن العطل" />
          </Field>
        </fieldset>

        <fieldset class="group">
          <legend>
            <Icon name="cash" size={18} /> التكلفة والموعد
          </legend>
          <div class="grid2">
            <Field label="التكلفة التقديرية">
              <NumInput id="estimate" value={f.estimate} onInput={(v) => set({ estimate: v })} />
            </Field>
            {existing ? (
              <Field label="السعر النهائي المتفق عليه">
                <NumInput id="cost" value={f.cost} onInput={(v) => set({ cost: v })} />
              </Field>
            ) : (
              <Field label="دفعة مقدمة (عربون)">
                <NumInput id="deposit" value={f.deposit} onInput={(v) => set({ deposit: v })} />
              </Field>
            )}
            <Field label="موعد التسليم المتوقع">
              <input id="expected" class="input" type="date" value={toInputDate(f.expectedAt)} onInput={(e) => set({ expectedAt: fromInputDate(e.currentTarget.value) })} />
            </Field>
            <Field label="الضمان (أيام)">
              <NumInput id="warranty" value={f.warrantyDays} onInput={(v) => set({ warrantyDays: v })} />
            </Field>
          </div>
          {db.settings.technicians.length > 0 && (
            <div class="field">
              <span class="field-label">الفني المسؤول</span>
              <Chips options={db.settings.technicians} value={f.technician} onChange={(v) => set({ technician: v })} small />
            </div>
          )}
          <Field label="ملاحظات داخلية">
            <textarea id="notes" class="input" rows="2" value={f.notes} onInput={(e) => set({ notes: e.currentTarget.value })} placeholder="لا تظهر على وصل الزبون" />
          </Field>
          {!existing && parseNum(f.estimate) > 0 && (
            <div class="sum-line">
              المتبقي عند التسليم <b>{money(Math.max(0, parseNum(f.estimate) - parseNum(f.deposit)))}</b>
            </div>
          )}
        </fieldset>

        <div class="form-actions">
          <button type="submit" class="btn primary block lg">
            <Icon name="check" size={20} />
            {existing ? 'حفظ التعديلات' : 'حفظ وفتح الوصل'}
          </button>
        </div>
      </form>
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        title="مسح IMEI"
        onResult={(v) => {
          setScan(false);
          set({ imei: v });
        }}
      />
    </div>
  );
}
