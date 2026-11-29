import { useState } from 'preact/hooks';
import { db } from '../lib/db.js';
import { money, startOfDay, endOfDay, DAY, toInputDate, fromInputDate, fmtShortDay, fmtDate, num } from '../lib/format.js';
import { report, revenueSeries, statusCounts, debtors } from '../lib/logic.js';
import { STATUSES } from '../lib/constants.js';
import { AppBar, Section, Segmented, StatusPill } from '../components/ui.jsx';
import { StackedBars } from '../components/BarChart.jsx';

const PRESETS = [
  { id: 'today', label: 'اليوم' },
  { id: '7', label: '7 أيام' },
  { id: 'month', label: 'هذا الشهر' },
  { id: '30', label: '30 يوم' },
  { id: 'year', label: 'السنة' },
  { id: 'custom', label: 'مخصص' },
];

function rangeOf(preset, custom) {
  const now = Date.now();
  if (preset === 'today') return { from: startOfDay(now), to: endOfDay(now) };
  if (preset === '7') return { from: startOfDay(now - 6 * DAY), to: endOfDay(now) };
  if (preset === '30') return { from: startOfDay(now - 29 * DAY), to: endOfDay(now) };
  if (preset === 'month') {
    const d = new Date(now);
    return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: endOfDay(now) };
  }
  if (preset === 'year') return { from: new Date(new Date(now).getFullYear(), 0, 1).getTime(), to: endOfDay(now) };
  return { from: startOfDay(custom.from), to: endOfDay(custom.to) };
}

const MONTHS = new Intl.DateTimeFormat('ar-u-nu-latn', { month: 'short' });

export function Reports() {
  const [preset, setPreset] = useState('7');
  const [custom, setCustom] = useState({ from: Date.now() - 13 * DAY, to: Date.now() });
  const range = rangeOf(preset, custom);
  const r = report(range);
  const series = revenueSeries(preset === 'today' ? { from: startOfDay(Date.now() - 6 * DAY), to: range.to } : range);
  const counts = statusCounts();
  const debt = debtors().reduce((a, d) => a + d.balance, 0);

  return (
    <div class="screen reports">
      <AppBar title="التقارير" sub={`${fmtDate(range.from)} — ${fmtDate(range.to)}`} />
      <div class="sticky-tools">
        <div class="chips scroll small">
          {PRESETS.map((p) => (
            <button key={p.id} class={'chip' + (preset === p.id ? ' on' : '')} aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <div class="grid2">
            <input id="r-from" class="input" type="date" aria-label="من" value={toInputDate(custom.from)} onInput={(e) => setCustom({ ...custom, from: fromInputDate(e.currentTarget.value) || custom.from })} />
            <input id="r-to" class="input" type="date" aria-label="إلى" value={toInputDate(custom.to)} onInput={(e) => setCustom({ ...custom, to: fromInputDate(e.currentTarget.value) || custom.to })} />
          </div>
        )}
      </div>

      <div class="net-card">
        <span class="k">صافي الربح</span>
        <b class={r.netProfit < 0 ? 'neg' : ''}>{money(r.netProfit)}</b>
        <span class="muted small">
          ربح المبيعات {money(r.salesProfit)} + ربح الصيانة {money(r.repairProfit)} − المصاريف {money(r.expenseTotal)}
        </span>
      </div>

      <div class="tiles">
        <div class="tile">
          <span class="tile-label">المبيعات</span>
          <span class="tile-value">{money(r.salesRevenue)}</span>
          <span class="tile-sub">
            {r.salesCount} فاتورة · تكلفة {money(r.salesCost)}
          </span>
        </div>
        <div class="tile">
          <span class="tile-label">إيراد الصيانة</span>
          <span class="tile-value">{money(r.repairRevenue)}</span>
          <span class="tile-sub">
            {r.deliveredCount} جهاز مُسلّم · قطع {money(r.repairParts)}
          </span>
        </div>
        <div class="tile">
          <span class="tile-label">المقبوض نقداً</span>
          <span class="tile-value">{money(r.collected)}</span>
          <span class="tile-sub">منها تسديد ديون {money(r.collectedDebts)}</span>
        </div>
        <div class="tile">
          <span class="tile-label">المصاريف</span>
          <span class="tile-value">{money(r.expenseTotal)}</span>
          <span class="tile-sub">ديون مستحقة الآن {money(debt)}</span>
        </div>
      </div>

      <Section title={series.monthly ? 'الإيرادات الشهرية' : preset === 'today' ? 'الإيرادات آخر 7 أيام' : 'الإيرادات اليومية'}>
        <div class="card pad">
          <StackedBars
            data={series.buckets}
            series={[
              { key: 'sales', label: 'مبيعات', color: '--series-1' },
              { key: 'repairs', label: 'صيانة', color: '--series-2' },
            ]}
            labelOf={(b, long) => (series.monthly ? MONTHS.format(new Date(b.from)) : long ? fmtDate(b.from) : fmtShortDay(b.from))}
          />
        </div>
      </Section>

      <Section title="الأجهزة حسب الحالة الآن">
        <div class="card pad">
          <table class="table">
            <tbody>
              {STATUSES.map((s) => (
                <tr key={s.id}>
                  <td>
                    <StatusPill status={s.id} small />
                  </td>
                  <td class="num-v">{counts[s.id] || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="muted small">أجهزة مستلمة خلال الفترة: {r.receivedCount}</p>
        </div>
      </Section>

      {r.technicians.length > 0 && (
        <Section title="أداء الفنيين">
          <div class="card pad scroll-x">
            <table class="table">
              <thead>
                <tr>
                  <th>الفني</th>
                  <th>أجهزة</th>
                  <th>الإيراد</th>
                  <th>الربح</th>
                </tr>
              </thead>
              <tbody>
                {r.technicians.map((t) => (
                  <tr key={t.name}>
                    <td>{t.name}</td>
                    <td class="num-v">{t.count}</td>
                    <td class="num-v">{money(t.revenue)}</td>
                    <td class="num-v">{money(t.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {r.products.length > 0 && (
        <Section title="الأكثر مبيعاً">
          <div class="card pad scroll-x">
            <table class="table">
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th>الكمية</th>
                  <th>المبيعات</th>
                  <th>الربح</th>
                </tr>
              </thead>
              <tbody>
                {r.products.map((p) => (
                  <tr key={p.name}>
                    <td>{p.name}</td>
                    <td class="num-v">{num(p.qty)}</td>
                    <td class="num-v">{money(p.revenue)}</td>
                    <td class="num-v">{money(p.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {r.expensesByCat.length > 0 && (
        <Section title="المصاريف حسب الفئة">
          <div class="card pad">
            <table class="table">
              <tbody>
                {r.expensesByCat.map((e) => (
                  <tr key={e.name}>
                    <td>{e.name}</td>
                    <td class="num-v">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <p class="muted small foot-note">
        الإيراد يُحسب من تاريخ الفاتورة وتاريخ تسليم الجهاز. المقبوض يشمل كل الدفعات المستلمة خلال الفترة. العملة: {db.settings.currency}
      </p>
    </div>
  );
}
