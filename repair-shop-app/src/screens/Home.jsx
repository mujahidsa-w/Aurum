import { useState } from 'preact/hooks';
import { db } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDay, startOfDay, endOfDay, ticketCode, relDays } from '../lib/format.js';
import { report, statusCounts, lowStock, installmentPlans, debtors, isOverdue, findRepairByCode, findProductByBarcode } from '../lib/logic.js';
import { STATUSES, OPEN_STATUSES } from '../lib/constants.js';
import { Icon } from '../components/icons.jsx';
import { StatusPill, Section, toast } from '../components/ui.jsx';
import { Scanner, canScan } from '../components/Scanner.jsx';
import { RepairCard } from './Repairs.jsx';

export function Home() {
  const [scan, setScan] = useState(false);
  const today = report({ from: startOfDay(), to: endOfDay() });
  const counts = statusCounts();
  const open = OPEN_STATUSES.reduce((a, s) => a + (counts[s] || 0), 0);
  const low = lowStock();
  const plans = installmentPlans().filter((p) => p.overdue.length);
  const debt = debtors().reduce((a, d) => a + d.balance, 0);
  const late = db.repairs.filter(isOverdue);
  const recent = db.repairs.slice(0, 5);

  const onScan = (code) => {
    setScan(false);
    const r = findRepairByCode(code);
    if (r) return nav.push('repair', { id: r.id });
    const p = findProductByBarcode(code);
    if (p) return nav.push('product', { id: p.id });
    toast('لم يتم العثور على وصل أو صنف بهذا الرمز', 'err');
  };

  return (
    <div class="screen home">
      <header class="home-head">
        <div>
          <div class="muted small">{fmtDay(Date.now())}</div>
          <h1>{db.settings.shopName || 'صيانة برو'}</h1>
        </div>
        <div class="row">
          {canScan && (
            <button class="icon-btn" aria-label="مسح رمز وصل أو باركود" onClick={() => setScan(true)}>
              <Icon name="qr" size={22} />
            </button>
          )}
          <button class="icon-btn" aria-label="بحث شامل" onClick={() => nav.push('search')}>
            <Icon name="search" size={22} />
          </button>
        </div>
      </header>

      {db.demo && (
        <div class="banner">
          <Icon name="spark" size={18} />
          <span>أنت تتصفح بيانات تجريبية. امسحها من الإعدادات عندما تبدأ العمل الفعلي.</span>
        </div>
      )}

      <div class="quick">
        <button class="quick-btn primary" onClick={() => nav.push('repair-form')}>
          <Icon name="wrench" size={22} />
          <span>استلام جهاز</span>
        </button>
        <button class="quick-btn" onClick={() => nav.go('pos')}>
          <Icon name="cart" size={22} />
          <span>بيع جديد</span>
        </button>
        <button class="quick-btn" onClick={() => nav.push('debts')}>
          <Icon name="wallet" size={22} />
          <span>الديون</span>
        </button>
        <button class="quick-btn" onClick={() => nav.push('expense-form')}>
          <Icon name="receipt" size={22} />
          <span>مصروف</span>
        </button>
      </div>

      <Section title="اليوم">
        <div class="tiles">
          <button class="tile" onClick={() => nav.push('reports')}>
            <span class="tile-label">مبيعات اليوم</span>
            <span class="tile-value">{money(today.salesRevenue)}</span>
            <span class="tile-sub">{today.salesCount} فاتورة</span>
          </button>
          <button class="tile" onClick={() => nav.push('reports')}>
            <span class="tile-label">المقبوض اليوم</span>
            <span class="tile-value">{money(today.collected)}</span>
            <span class="tile-sub">صيانة {money(today.collectedRepairs)}</span>
          </button>
          <button class="tile" onClick={() => nav.go('repairs')}>
            <span class="tile-label">أجهزة في المحل</span>
            <span class="tile-value">{open}</span>
            <span class="tile-sub">{counts.ready || 0} جاهز للتسليم</span>
          </button>
          <button class="tile" onClick={() => nav.push('debts')}>
            <span class="tile-label">ديون مستحقة</span>
            <span class="tile-value">{money(debt)}</span>
            <span class="tile-sub">صافي ربح اليوم {money(today.netProfit)}</span>
          </button>
        </div>
      </Section>

      <Section title="مسار الأجهزة">
        <div class="pipeline">
          {STATUSES.filter((s) => s.id !== 'cancelled').map((s) => (
            <button key={s.id} class={'pipe tone-' + s.tone} onClick={() => nav.push('repairs-filter', { status: s.id })}>
              <span class="pipe-n">{counts[s.id] || 0}</span>
              <span class="pipe-l">{s.short}</span>
            </button>
          ))}
        </div>
      </Section>

      {(late.length > 0 || low.length > 0 || plans.length > 0) && (
        <Section title="تنبيهات">
          <div class="alerts">
            {late.length > 0 && (
              <button class="alert-row" onClick={() => nav.push('repairs-filter', { status: 'late' })}>
                <Icon name="clock" size={18} />
                <span>{late.length} جهاز تجاوز موعد التسليم المتوقع</span>
                <Icon name="chevron" size={16} />
              </button>
            )}
            {plans.length > 0 && (
              <button class="alert-row" onClick={() => nav.push('installments')}>
                <Icon name="calendar" size={18} />
                <span>{plans.length} خطة أقساط فيها قسط متأخر</span>
                <Icon name="chevron" size={16} />
              </button>
            )}
            {low.length > 0 && (
              <button class="alert-row" onClick={() => nav.push('inventory-filter', { low: true })}>
                <Icon name="box" size={18} />
                <span>{low.length} صنف وصل للحد الأدنى في المخزون</span>
                <Icon name="chevron" size={16} />
              </button>
            )}
          </div>
        </Section>
      )}

      <Section
        title="آخر الأجهزة"
        action={
          <button class="link" onClick={() => nav.go('repairs')}>
            عرض الكل
          </button>
        }
      >
        <div class="list">
          {recent.length === 0 && (
            <div class="empty slim">
              <p>لم تستلم أي جهاز بعد. اضغط «استلام جهاز» لفتح أول وصل صيانة.</p>
            </div>
          )}
          {recent.map((r) => (
            <RepairCard key={r.id} r={r} />
          ))}
        </div>
      </Section>

      <Scanner open={scan} onClose={() => setScan(false)} onResult={onScan} title="مسح وصل أو باركود" />
    </div>
  );
}
