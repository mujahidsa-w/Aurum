import { useState } from 'preact/hooks';
import { db, commit, replaceDb } from '../lib/db.js';
import { CURRENCIES } from '../lib/constants.js';
import { demoDb } from '../lib/demo.js';
import { Icon } from '../components/icons.jsx';
import { Field } from '../components/ui.jsx';

const FEATURES = [
  ['wrench', 'وصل صيانة لكل جهاز', 'مستلم ← فحص ← إصلاح ← جاهز ← تسليم'],
  ['cart', 'نقطة بيع ومخزون', 'باركود، تنبيه نقص، أرباح كل صنف'],
  ['wallet', 'ديون وأقساط', 'تسديد وتذكير عبر واتساب'],
  ['print', 'وصل وملصق QR', 'طابعات حرارية 58 و80 ملم'],
];

export function Onboarding() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('$');

  const settings = () => {
    const c = CURRENCIES.find((x) => x.symbol === currency) || CURRENCIES[0];
    return { shopName: name.trim() || 'محلي', phone: phone.trim(), currency: c.symbol, decimals: c.decimals };
  };

  const start = (demo) => {
    if (demo) {
      replaceDb(demoDb(settings()));
      return;
    }
    Object.assign(db.settings, settings());
    db.onboarded = true;
    commit();
  };

  return (
    <div class="onboard">
      <div class="onboard-hero">
        <div class="logo-mark" aria-hidden="true">
          <Icon name="device" size={30} stroke={2} />
        </div>
        <h1>صيانة برو</h1>
        <p>نظام كامل لمحل الموبايلات والصيانة، يعمل على هاتفك بدون إنترنت.</p>
      </div>
      <ul class="feature-list">
        {FEATURES.map(([icon, title, sub]) => (
          <li key={title}>
            <span class="menu-ic">
              <Icon name={icon} size={20} />
            </span>
            <span>
              <b>{title}</b>
              <span class="muted small">{sub}</span>
            </span>
          </li>
        ))}
      </ul>
      <form
        class="onboard-form"
        onSubmit={(e) => {
          e.preventDefault();
          start(false);
        }}
      >
        <Field label="اسم المحل">
          <input id="ob-name" class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="مثال: مركز النور للموبايل" />
        </Field>
        <div class="grid2">
          <Field label="هاتف المحل">
            <input id="ob-phone" class="input" type="tel" dir="ltr" value={phone} onInput={(e) => setPhone(e.currentTarget.value)} />
          </Field>
          <Field label="العملة">
            <select id="ob-currency" class="input" value={currency} onChange={(e) => setCurrency(e.currentTarget.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button class="btn primary block lg" type="submit">
          ابدأ العمل
        </button>
        <button class="btn ghost block" type="button" onClick={() => start(true)}>
          <Icon name="spark" size={18} /> جرّب ببيانات تجريبية
        </button>
      </form>
    </div>
  );
}
