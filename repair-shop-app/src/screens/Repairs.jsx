import { useState } from 'preact/hooks';
import { db, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDate, ticketCode, matches, relDays } from '../lib/format.js';
import { repairRemaining, isOverdue, findRepairByCode, statusCounts } from '../lib/logic.js';
import { STATUSES, OPEN_STATUSES } from '../lib/constants.js';
import { deviceName } from '../lib/whatsapp.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, StatusPill, SearchBar, Empty, toast } from '../components/ui.jsx';
import { Scanner, canScan } from '../components/Scanner.jsx';

export function RepairCard({ r }) {
  const c = customerById(r.customerId);
  const late = isOverdue(r);
  const rem = repairRemaining(r);
  return (
    <button class={'card repair-card' + (late ? ' late' : '')} onClick={() => nav.push('repair', { id: r.id })}>
      <div class="rc-top">
        <span class="code">{ticketCode(r.no)}</span>
        <StatusPill status={r.status} small />
      </div>
      <div class="rc-main">
        <b>{deviceName(r)}</b>
        <span class="muted">{r.issueTags.join('، ') || r.issue || 'بدون وصف'}</span>
      </div>
      <div class="rc-foot">
        <span>
          <Icon name="user" size={14} /> {c?.name || 'بدون اسم'}
        </span>
        <span class="muted">
          {late ? (
            <span class="late-text">
              <Icon name="clock" size={14} /> متأخر {relDays(r.expectedAt)}
            </span>
          ) : (
            fmtDate(r.createdAt)
          )}
        </span>
        <span class="num-v">{rem > 0 && r.status !== 'cancelled' ? `متبقي ${money(rem)}` : money(r.cost || r.estimate)}</span>
      </div>
    </button>
  );
}

const FILTERS = [{ id: 'open', label: 'في المحل' }, { id: 'all', label: 'الكل' }, ...STATUSES.map((s) => ({ id: s.id, label: s.short })), { id: 'late', label: 'متأخر' }];

export function Repairs({ status: initial }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(initial || 'open');
  const [tech, setTech] = useState('');
  const [scan, setScan] = useState(false);
  const counts = statusCounts();

  let list = db.repairs;
  if (filter === 'open') list = list.filter((r) => OPEN_STATUSES.includes(r.status));
  else if (filter === 'late') list = list.filter(isOverdue);
  else if (filter !== 'all') list = list.filter((r) => r.status === filter);
  if (tech) list = list.filter((r) => r.technician === tech);
  if (q) {
    list = list.filter((r) => {
      const c = customerById(r.customerId);
      return matches(q, ticketCode(r.no), String(r.no), c?.name, c?.phone, r.brand, r.model, r.imei, r.issue, r.issueTags.join(' '));
    });
  }

  const countOf = (id) =>
    id === 'open' ? OPEN_STATUSES.reduce((a, s) => a + (counts[s] || 0), 0) : id === 'all' ? db.repairs.length : id === 'late' ? db.repairs.filter(isOverdue).length : counts[id] || 0;

  return (
    <div class="screen">
      <AppBar
        title="الصيانة"
        sub={`${list.length} جهاز`}
        back={!!initial}
        actions={
          <button class="btn primary sm" onClick={() => nav.push('repair-form')}>
            <Icon name="plus" size={18} /> استلام
          </button>
        }
      />
      <div class="sticky-tools">
        <SearchBar value={q} onInput={setQ} placeholder="رقم الوصل، الاسم، الهاتف، IMEI، الموديل" onScan={canScan ? () => setScan(true) : null} />
        <div class="chips scroll">
          {FILTERS.map((f) => (
            <button key={f.id} class={'chip' + (filter === f.id ? ' on' : '')} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span class="chip-n">{countOf(f.id)}</span>
            </button>
          ))}
        </div>
        {db.settings.technicians.length > 1 && (
          <div class="chips scroll small">
            <button class={'chip' + (!tech ? ' on' : '')} onClick={() => setTech('')}>
              كل الفنيين
            </button>
            {db.settings.technicians.map((t) => (
              <button key={t} class={'chip' + (tech === t ? ' on' : '')} onClick={() => setTech(t)}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
      <div class="list">
        {list.length === 0 && (
          <Empty
            icon="wrench"
            title={q ? 'لا توجد نتائج' : 'لا توجد أجهزة هنا'}
            text={q ? 'جرّب رقم الوصل أو آخر أرقام الهاتف.' : 'سجّل الجهاز عند استلامه ليظهر في هذه القائمة.'}
            action={
              !q && (
                <button class="btn primary" onClick={() => nav.push('repair-form')}>
                  <Icon name="plus" size={18} /> استلام جهاز
                </button>
              )
            }
          />
        )}
        {list.slice(0, 200).map((r) => (
          <RepairCard key={r.id} r={r} />
        ))}
      </div>
      <Scanner
        open={scan}
        onClose={() => setScan(false)}
        title="مسح رمز الوصل"
        onResult={(code) => {
          setScan(false);
          const r = findRepairByCode(code);
          if (r) nav.push('repair', { id: r.id });
          else {
            setQ(code);
            toast('لا يوجد وصل بهذا الرقم، تم البحث عن الرمز', 'err');
          }
        }}
      />
    </div>
  );
}
