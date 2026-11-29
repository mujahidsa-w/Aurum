import { useEffect, useState } from 'preact/hooks';
import { db, useDb } from './lib/db.js';
import { nav } from './lib/nav.js';
import { applyTheme } from './lib/theme.js';
import { onBackButton, exitApp } from './lib/native.js';
import { Icon } from './components/icons.jsx';
import { Overlays } from './components/ui.jsx';
import { Home } from './screens/Home.jsx';
import { Repairs } from './screens/Repairs.jsx';
import { RepairForm } from './screens/RepairForm.jsx';
import { RepairDetail } from './screens/RepairDetail.jsx';
import { POS, Sales } from './screens/POS.jsx';
import { SaleDetail } from './screens/SaleDetail.jsx';
import { Inventory, ProductForm } from './screens/Inventory.jsx';
import { Customers, CustomerDetail } from './screens/Customers.jsx';
import { Debts, Installments, Warranties, Expenses, ExpenseForm } from './screens/Finance.jsx';
import { Reports } from './screens/Reports.jsx';
import { More, Settings, Backup, hashPin } from './screens/Settings.jsx';
import { Onboarding } from './screens/Onboarding.jsx';
import { Search } from './screens/Search.jsx';

const SCREENS = {
  home: Home,
  repairs: Repairs,
  'repairs-filter': Repairs,
  'repair-form': RepairForm,
  repair: RepairDetail,
  pos: POS,
  sales: Sales,
  sale: SaleDetail,
  inventory: Inventory,
  'inventory-filter': Inventory,
  product: ProductForm,
  'product-form': ProductForm,
  more: More,
  customers: Customers,
  customer: CustomerDetail,
  debts: Debts,
  installments: Installments,
  warranties: Warranties,
  expenses: Expenses,
  'expense-form': ExpenseForm,
  reports: Reports,
  settings: Settings,
  backup: Backup,
  search: Search,
};

const NAV = [
  { id: 'home', icon: 'home', label: 'الرئيسية' },
  { id: 'repairs', icon: 'wrench', label: 'الصيانة' },
  { id: 'pos', icon: 'cart', label: 'البيع' },
  { id: 'inventory', icon: 'box', label: 'المخزون' },
  { id: 'more', icon: 'grid', label: 'المزيد' },
];

const SIDE_EXTRA = [
  { id: 'customers', icon: 'users', label: 'الزبائن' },
  { id: 'debts', icon: 'wallet', label: 'الديون' },
  { id: 'installments', icon: 'calendar', label: 'الأقساط' },
  { id: 'warranties', icon: 'shield', label: 'الضمانات' },
  { id: 'expenses', icon: 'receipt', label: 'المصاريف' },
  { id: 'reports', icon: 'chart', label: 'التقارير' },
  { id: 'settings', icon: 'settings', label: 'الإعدادات' },
];

function useNav() {
  const [, set] = useState(0);
  useEffect(() => nav.subscribe(() => set((v) => v + 1)), []);
  return nav;
}

export function App() {
  useDb();
  useNav();
  const [locked, setLocked] = useState(!!db.settings.pin);

  useEffect(() => applyTheme(db.settings.theme), []);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const fn = () => applyTheme(db.settings.theme);
    mq?.addEventListener?.('change', fn);
    return () => mq?.removeEventListener?.('change', fn);
  }, []);
  useEffect(
    () =>
      onBackButton(() => {
        if (document.querySelector('.scrim')) {
          document.querySelector('.scrim').click();
          return;
        }
        if (!nav.back()) exitApp();
      }),
    []
  );

  if (!db.onboarded) {
    return (
      <>
        <Onboarding />
        <Overlays />
      </>
    );
  }
  if (locked) return <Lock onUnlock={() => setLocked(false)} />;

  const cur = nav.current;
  const Screen = SCREENS[cur.name] || Home;
  const activeTab = nav.tab;

  return (
    <div class="shell">
      <aside class="side" aria-label="القائمة">
        <div class="side-brand">
          <span class="logo-mark sm" aria-hidden="true">
            <Icon name="device" size={18} stroke={2} />
          </span>
          <b>{db.settings.shopName || 'صيانة برو'}</b>
        </div>
        <nav>
          {NAV.filter((n) => n.id !== 'more').map((n) => (
            <button key={n.id} class={'side-item' + (activeTab === n.id && !nav.stack.length ? ' on' : '')} onClick={() => nav.go(n.id)}>
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
          <div class="side-sep" />
          {SIDE_EXTRA.map((n) => (
            <button
              key={n.id}
              class={'side-item' + (cur.name === n.id ? ' on' : '')}
              onClick={() => {
                nav.go('more');
                nav.push(n.id);
              }}
            >
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
        </nav>
      </aside>
      <main class="main" key={cur.key}>
        <Screen {...cur.params} />
      </main>
      <nav class="tabbar" aria-label="التنقل">
        {NAV.map((n) => (
          <button key={n.id} class={'tab' + (activeTab === n.id ? ' on' : '')} aria-current={activeTab === n.id ? 'page' : undefined} onClick={() => nav.go(n.id)}>
            <Icon name={n.icon} size={22} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <Overlays />
    </div>
  );
}

function Lock({ onUnlock }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const tryPin = async (p) => {
    if ((await hashPin(p)) === db.settings.pin) onUnlock();
    else if (p.length >= 6) {
      setErr(true);
      setPin('');
    }
  };
  const press = (d) => {
    const p = (pin + d).slice(0, 6);
    setErr(false);
    setPin(p);
    if (p.length >= 4) tryPin(p);
  };
  return (
    <div class="lock">
      <span class="logo-mark" aria-hidden="true">
        <Icon name="lock" size={28} stroke={2} />
      </span>
      <h1>{db.settings.shopName || 'صيانة برو'}</h1>
      <p class="muted">{err ? 'الرمز غير صحيح، حاول مجدداً' : 'أدخل رمز القفل'}</p>
      <div class="pin-dots" aria-label={`${pin.length} أرقام`}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} class={i < pin.length ? 'on' : ''} />
        ))}
      </div>
      <div class="keypad" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k === '' ? (
            <span key={i} />
          ) : (
            <button key={i} class="key" onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))} aria-label={k === '⌫' ? 'حذف' : k}>
              {k}
            </button>
          )
        )}
      </div>
    </div>
  );
}
