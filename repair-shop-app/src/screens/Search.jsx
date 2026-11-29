import { useState } from 'preact/hooks';
import { db, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { matches, ticketCode, invoiceCode, money } from '../lib/format.js';
import { deviceName } from '../lib/whatsapp.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, SearchBar, StatusPill, Empty } from '../components/ui.jsx';

export function Search() {
  const [q, setQ] = useState('');
  const has = q.trim().length > 0;
  const repairs = has
    ? db.repairs
        .filter((r) => {
          const c = customerById(r.customerId);
          return matches(q, ticketCode(r.no), String(r.no), c?.name, c?.phone, r.brand, r.model, r.imei, r.issue);
        })
        .slice(0, 8)
    : [];
  const customers = has ? db.customers.filter((c) => matches(q, c.name, c.phone)).slice(0, 6) : [];
  const products = has ? db.products.filter((p) => matches(q, p.name, p.barcode, p.category)).slice(0, 6) : [];
  const sales = has ? db.sales.filter((s) => matches(q, invoiceCode(s.no), customerById(s.customerId)?.name)).slice(0, 5) : [];
  const none = has && !repairs.length && !customers.length && !products.length && !sales.length;

  return (
    <div class="screen">
      <AppBar title="بحث شامل" />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="وصل، زبون، هاتف، IMEI، صنف، فاتورة" autoFocus />
      </div>
      {!has && <p class="muted center">ابحث في كل شيء من مكان واحد. جرّب رقم الوصل مثل R-1001 أو آخر أرقام هاتف الزبون.</p>}
      {none && <Empty icon="search" title="لا توجد نتائج" />}
      {repairs.length > 0 && (
        <section class="section">
          <h2 class="section-title">الصيانة</h2>
          <div class="list compact">
            {repairs.map((r) => (
              <button key={r.id} class="list-item" onClick={() => nav.push('repair', { id: r.id })}>
                <span class="code">{ticketCode(r.no)}</span>
                <div class="li-main">
                  <b>{deviceName(r)}</b>
                  <span class="muted small">{customerById(r.customerId)?.name}</span>
                </div>
                <StatusPill status={r.status} small />
              </button>
            ))}
          </div>
        </section>
      )}
      {customers.length > 0 && (
        <section class="section">
          <h2 class="section-title">الزبائن</h2>
          <div class="list compact">
            {customers.map((c) => (
              <button key={c.id} class="list-item" onClick={() => nav.push('customer', { id: c.id })}>
                <Icon name="user" size={18} />
                <div class="li-main">
                  <b>{c.name}</b>
                  <span class="muted small ltr">{c.phone}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
      {products.length > 0 && (
        <section class="section">
          <h2 class="section-title">المخزون</h2>
          <div class="list compact">
            {products.map((p) => (
              <button key={p.id} class="list-item" onClick={() => nav.push('product', { id: p.id })}>
                <Icon name="box" size={18} />
                <div class="li-main">
                  <b>{p.name}</b>
                  <span class="muted small">المتوفر {p.qty}</span>
                </div>
                <span class="num-v">{money(p.price)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {sales.length > 0 && (
        <section class="section">
          <h2 class="section-title">الفواتير</h2>
          <div class="list compact">
            {sales.map((s) => (
              <button key={s.id} class="list-item" onClick={() => nav.push('sale', { id: s.id })}>
                <span class="code">{invoiceCode(s.no)}</span>
                <div class="li-main">
                  <b>{customerById(s.customerId)?.name || 'زبون نقدي'}</b>
                </div>
                <span class="num-v">{money(s.total)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
