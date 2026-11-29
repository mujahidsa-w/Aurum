import { db, commit, uid, customerById, productById, repairById } from './db.js';
import { DAY, startOfDay, addMonths, normalizeDigits, round } from './format.js';
import { OPEN_STATUSES } from './constants.js';

const EPS = 0.0001;
const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export const paidOf = (rec) => sum(rec.payments || [], (p) => p.amount);
export const partsCost = (r) => sum(r.parts || [], (p) => p.qty * p.cost);
export const repairRemaining = (r) => Math.max(0, round((r.cost || 0) - paidOf(r)));
export const saleRemaining = (s) => Math.max(0, round(s.total - paidOf(s)));
export const debtRemaining = (d) => Math.max(0, round(d.amount - paidOf(d)));
export const saleCogs = (s) => sum(s.items, (i) => i.qty * (i.cost || 0));

export function phoneKey(phone) {
  return normalizeDigits(phone).replace(/\D/g, '').replace(/^0+/, '');
}

// ---------- customers ----------

export function findCustomer(name, phone) {
  const pk = phoneKey(phone);
  if (pk) {
    const hit = db.customers.find((c) => phoneKey(c.phone) === pk);
    if (hit) return hit;
  }
  const n = (name || '').trim();
  if (n && !pk) return db.customers.find((c) => c.name.trim() === n) || null;
  return null;
}

export function ensureCustomer(name, phone) {
  const n = (name || '').trim();
  if (!n && !phoneKey(phone)) return null;
  let c = findCustomer(n, phone);
  if (c) {
    if (n && c.name !== n && !c.name) c.name = n;
    if (phone && !c.phone) c.phone = phone;
    return c;
  }
  c = { id: uid(), name: n || 'زبون', phone: (phone || '').trim(), notes: '', createdAt: Date.now() };
  db.customers.unshift(c);
  return c;
}

export function saveCustomer(data) {
  if (data.id) {
    Object.assign(customerById(data.id), data);
  } else {
    data = { id: uid(), notes: '', createdAt: Date.now(), ...data };
    db.customers.unshift(data);
  }
  commit();
  return data;
}

export function customerUsage(id) {
  return (
    db.repairs.filter((r) => r.customerId === id).length +
    db.sales.filter((s) => s.customerId === id).length +
    db.debts.filter((d) => d.customerId === id).length
  );
}

export function deleteCustomer(id) {
  db.customers = db.customers.filter((c) => c.id !== id);
  commit();
}

// Everything a customer owes, oldest first. Repairs count only once delivered.
export function ledger(customerId) {
  const out = [];
  for (const s of db.sales) {
    if (s.customerId !== customerId) continue;
    out.push({ kind: 'sale', rec: s, at: s.createdAt, total: s.total, paid: paidOf(s), remaining: saleRemaining(s) });
  }
  for (const r of db.repairs) {
    if (r.customerId !== customerId || r.status !== 'delivered') continue;
    out.push({ kind: 'repair', rec: r, at: r.deliveredAt || r.createdAt, total: r.cost || 0, paid: paidOf(r), remaining: repairRemaining(r) });
  }
  for (const d of db.debts) {
    if (d.customerId !== customerId) continue;
    out.push({ kind: 'debt', rec: d, at: d.createdAt, total: d.amount, paid: paidOf(d), remaining: debtRemaining(d) });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function customerBalance(customerId) {
  return round(sum(ledger(customerId), (e) => e.remaining));
}

export function debtors() {
  return db.customers
    .map((c) => ({ customer: c, balance: customerBalance(c.id), items: ledger(c.id).filter((e) => e.remaining > EPS) }))
    .filter((x) => x.balance > EPS)
    .sort((a, b) => b.balance - a.balance);
}

// Spread one payment across a customer's open items, oldest first.
export function payCustomer(customerId, amount, note = '') {
  let left = round(amount);
  const at = Date.now();
  const group = uid();
  for (const e of ledger(customerId)) {
    if (left <= EPS) break;
    if (e.remaining <= EPS) continue;
    const take = Math.min(left, e.remaining);
    e.rec.payments.push({ id: uid(), amount: round(take), at, note: note || 'تسديد دين', group });
    left = round(left - take);
  }
  commit();
  return left; // anything not applied (overpayment)
}

// ---------- repairs ----------

export function createRepair(data) {
  const customer = ensureCustomer(data.customerName, data.customerPhone);
  const now = Date.now();
  const r = {
    id: uid(),
    no: db.counters.repair++,
    customerId: customer?.id || null,
    deviceType: data.deviceType || 'phone',
    brand: data.brand || '',
    model: data.model || '',
    imei: data.imei || '',
    color: data.color || '',
    passcode: data.passcode || '',
    pattern: data.pattern || '',
    accessories: data.accessories || [],
    issueTags: data.issueTags || [],
    issue: data.issue || '',
    condition: data.condition || '',
    estimate: round(data.estimate || 0),
    cost: round(data.cost ?? data.estimate ?? 0),
    technician: data.technician || '',
    status: 'received',
    expectedAt: data.expectedAt || null,
    warrantyDays: Number(data.warrantyDays ?? db.settings.defaultWarrantyDays) || 0,
    parts: [],
    payments: [],
    history: [{ status: 'received', at: now, note: '' }],
    notes: data.notes || '',
    createdAt: data.createdAt || now,
    deliveredAt: null,
    updatedAt: now,
  };
  if (data.deposit > 0) r.payments.push({ id: uid(), amount: round(data.deposit), at: now, note: 'دفعة مقدمة' });
  db.repairs.unshift(r);
  commit();
  return r;
}

export function updateRepair(id, data) {
  const r = repairById(id);
  if (data.customerName !== undefined || data.customerPhone !== undefined) {
    const c = ensureCustomer(data.customerName, data.customerPhone);
    r.customerId = c?.id || null;
    if (c && data.customerName && c.name !== data.customerName.trim()) c.name = data.customerName.trim();
    delete data.customerName;
    delete data.customerPhone;
  }
  delete data.deposit;
  Object.assign(r, data, { updatedAt: Date.now() });
  commit();
  return r;
}

export function setRepairStatus(id, status, note = '', extra = {}) {
  const r = repairById(id);
  const now = Date.now();
  r.status = status;
  r.history.push({ status, at: now, note });
  if (status === 'delivered') r.deliveredAt = now;
  else r.deliveredAt = null;
  Object.assign(r, extra, { updatedAt: now });
  commit();
  return r;
}

export function addRepairPayment(id, amount, note = '') {
  const r = repairById(id);
  r.payments.push({ id: uid(), amount: round(amount), at: Date.now(), note });
  r.updatedAt = Date.now();
  commit();
}

export function removePayment(rec, paymentId) {
  rec.payments = rec.payments.filter((p) => p.id !== paymentId);
  commit();
}

export function addRepairPart(id, part) {
  const r = repairById(id);
  const p = { id: uid(), productId: part.productId || null, name: part.name, qty: Number(part.qty) || 1, cost: round(part.cost || 0) };
  if (p.productId) {
    const prod = productById(p.productId);
    if (prod) prod.qty = round(prod.qty - p.qty);
  }
  r.parts.push(p);
  r.updatedAt = Date.now();
  commit();
}

export function removeRepairPart(id, partId) {
  const r = repairById(id);
  const p = r.parts.find((x) => x.id === partId);
  if (p?.productId) {
    const prod = productById(p.productId);
    if (prod) prod.qty = round(prod.qty + p.qty);
  }
  r.parts = r.parts.filter((x) => x.id !== partId);
  commit();
}

export function deleteRepair(id) {
  const r = repairById(id);
  for (const p of r.parts) {
    const prod = p.productId && productById(p.productId);
    if (prod) prod.qty = round(prod.qty + p.qty);
  }
  db.repairs = db.repairs.filter((x) => x.id !== id);
  commit();
}

export function findRepairByCode(code) {
  const m = normalizeDigits(code).trim().match(/^R-?(\d+)$/i);
  if (!m) return null;
  return db.repairs.find((r) => r.no === Number(m[1])) || null;
}

export function isOverdue(r) {
  return OPEN_STATUSES.includes(r.status) && r.status !== 'ready' && r.expectedAt && r.expectedAt < startOfDay();
}

// ---------- products ----------

export function saveProduct(data) {
  if (data.id) Object.assign(productById(data.id), data);
  else {
    data = { id: uid(), createdAt: Date.now(), ...data };
    db.products.unshift(data);
  }
  commit();
  return data;
}

export function deleteProduct(id) {
  db.products = db.products.filter((p) => p.id !== id);
  commit();
}

export function adjustStock(id, delta) {
  const p = productById(id);
  p.qty = round((p.qty || 0) + delta);
  commit();
}

export const lowStock = () => db.products.filter((p) => (p.minQty || 0) > 0 && p.qty <= p.minQty);

export function findProductByBarcode(code) {
  const c = normalizeDigits(code).trim();
  if (!c) return null;
  return db.products.find((p) => p.barcode && normalizeDigits(p.barcode).trim() === c) || null;
}

// ---------- sales & installments ----------

export function buildSchedule({ financed, count, interval, start }) {
  const n = Math.max(1, Number(count) || 1);
  const base = round(financed / n);
  const items = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const amount = i === n - 1 ? round(financed - acc) : base;
    acc = round(acc + amount);
    const due = interval === 'week' ? start + i * 7 * DAY : addMonths(start, i);
    items.push({ due, amount });
  }
  return items;
}

export function createSale({ customerId, items, discount = 0, paidNow, plan, note = '', warrantyDays }) {
  const now = Date.now();
  const subtotal = round(sum(items, (i) => i.qty * i.price));
  const total = round(Math.max(0, subtotal - (discount || 0)));
  const sale = {
    id: uid(),
    no: db.counters.invoice++,
    customerId: customerId || null,
    items: items.map((i) => ({
      id: uid(),
      productId: i.productId || null,
      name: i.name,
      qty: Number(i.qty) || 1,
      price: round(i.price),
      cost: round(i.cost || 0),
      warrantyDays: Number(i.warrantyDays ?? warrantyDays ?? 0) || 0,
    })),
    subtotal,
    discount: round(discount || 0),
    total,
    payments: [],
    plan: null,
    note,
    createdAt: now,
  };
  const pay = round(paidNow ?? total);
  if (plan) {
    const down = round(plan.down || 0);
    sale.plan = {
      down,
      count: Number(plan.count) || 1,
      interval: plan.interval || 'month',
      schedule: buildSchedule({ financed: total - down, count: plan.count, interval: plan.interval, start: plan.start }),
    };
    if (down > 0) sale.payments.push({ id: uid(), amount: down, at: now, note: 'دفعة أولى' });
  } else if (pay > 0) {
    sale.payments.push({ id: uid(), amount: Math.min(pay, total), at: now, note: 'دفع عند البيع' });
  }
  for (const it of sale.items) {
    const p = it.productId && productById(it.productId);
    if (p) p.qty = round(p.qty - it.qty);
  }
  db.sales.unshift(sale);
  commit();
  return sale;
}

export function deleteSale(id) {
  const s = db.sales.find((x) => x.id === id);
  for (const it of s.items) {
    const p = it.productId && productById(it.productId);
    if (p) p.qty = round(p.qty + it.qty);
  }
  db.sales = db.sales.filter((x) => x.id !== id);
  commit();
}

export function addSalePayment(sale, amount, note = '') {
  sale.payments.push({ id: uid(), amount: round(amount), at: Date.now(), note });
  commit();
}

// Installment rows with how much of each is covered, applying payments in order.
export function installmentRows(sale) {
  if (!sale.plan) return [];
  let pool = round(paidOf(sale) - sale.plan.down);
  const today = startOfDay();
  return sale.plan.schedule.map((row, index) => {
    const covered = Math.max(0, Math.min(row.amount, pool));
    pool = round(pool - covered);
    const left = round(row.amount - covered);
    let state = 'due';
    if (left <= EPS) state = 'paid';
    else if (row.due < today) state = 'overdue';
    else if (covered > EPS) state = 'partial';
    return { ...row, index: index + 1, covered, left, state };
  });
}

export function installmentPlans() {
  return db.sales
    .filter((s) => s.plan)
    .map((s) => {
      const rows = installmentRows(s);
      const next = rows.find((r) => r.state !== 'paid') || null;
      const overdue = rows.filter((r) => r.state === 'overdue');
      return { sale: s, rows, next, overdue, remaining: saleRemaining(s), customer: customerById(s.customerId) };
    });
}

// ---------- manual debts ----------

export function createDebt({ customerId, amount, note }) {
  const d = { id: uid(), customerId, amount: round(amount), note: note || '', createdAt: Date.now(), payments: [] };
  db.debts.unshift(d);
  commit();
  return d;
}

export function deleteDebt(id) {
  db.debts = db.debts.filter((d) => d.id !== id);
  commit();
}

// ---------- expenses ----------

export function saveExpense(data) {
  if (data.id) Object.assign(db.expenses.find((e) => e.id === data.id), data);
  else {
    data = { id: uid(), ...data };
    db.expenses.unshift(data);
  }
  db.expenses.sort((a, b) => b.at - a.at);
  commit();
}

export function deleteExpense(id) {
  db.expenses = db.expenses.filter((e) => e.id !== id);
  commit();
}

// ---------- warranties ----------

export function warranties() {
  const out = [];
  const now = Date.now();
  for (const r of db.repairs) {
    if (r.status !== 'delivered' || !r.warrantyDays || !r.deliveredAt) continue;
    const end = r.deliveredAt + r.warrantyDays * DAY;
    out.push({
      key: 'r' + r.id,
      kind: 'repair',
      ref: r,
      title: [r.brand, r.model].filter(Boolean).join(' ') || 'جهاز',
      detail: r.issue || r.issueTags.join('، '),
      serial: r.imei,
      customer: customerById(r.customerId),
      start: r.deliveredAt,
      end,
      days: r.warrantyDays,
      active: end >= now,
    });
  }
  for (const s of db.sales) {
    for (const it of s.items) {
      if (!it.warrantyDays) continue;
      const end = s.createdAt + it.warrantyDays * DAY;
      out.push({
        key: 's' + it.id,
        kind: 'sale',
        ref: s,
        title: it.name,
        detail: `فاتورة ${s.no}`,
        serial: '',
        customer: customerById(s.customerId),
        start: s.createdAt,
        end,
        days: it.warrantyDays,
        active: end >= now,
      });
    }
  }
  return out.sort((a, b) => a.end - b.end);
}

// ---------- reports ----------

function inRange(t, range) {
  return t != null && t >= range.from && t <= range.to;
}

export function allPayments() {
  const out = [];
  for (const s of db.sales) for (const p of s.payments) out.push({ ...p, kind: 'sale', rec: s });
  for (const r of db.repairs) for (const p of r.payments) out.push({ ...p, kind: 'repair', rec: r });
  for (const d of db.debts) for (const p of d.payments) out.push({ ...p, kind: 'debt', rec: d });
  return out;
}

export function report(range) {
  const sales = db.sales.filter((s) => inRange(s.createdAt, range));
  const delivered = db.repairs.filter((r) => r.status === 'delivered' && inRange(r.deliveredAt, range));
  const received = db.repairs.filter((r) => inRange(r.createdAt, range));
  const expenses = db.expenses.filter((e) => inRange(e.at, range));
  const payments = allPayments().filter((p) => inRange(p.at, range));

  const salesRevenue = round(sum(sales, (s) => s.total));
  const salesCost = round(sum(sales, saleCogs));
  const repairRevenue = round(sum(delivered, (r) => r.cost));
  const repairParts = round(sum(delivered, partsCost));
  const expenseTotal = round(sum(expenses, (e) => e.amount));
  const salesProfit = round(salesRevenue - salesCost);
  const repairProfit = round(repairRevenue - repairParts);

  const techMap = new Map();
  for (const r of delivered) {
    const k = r.technician || 'غير محدد';
    const t = techMap.get(k) || { name: k, count: 0, revenue: 0, profit: 0 };
    t.count++;
    t.revenue += r.cost || 0;
    t.profit += (r.cost || 0) - partsCost(r);
    techMap.set(k, t);
  }

  const prodMap = new Map();
  for (const s of sales)
    for (const it of s.items) {
      const k = it.productId || it.name;
      const p = prodMap.get(k) || { name: it.name, qty: 0, revenue: 0, profit: 0 };
      p.qty += it.qty;
      p.revenue += it.qty * it.price;
      p.profit += it.qty * (it.price - (it.cost || 0));
      prodMap.set(k, p);
    }

  const expMap = new Map();
  for (const e of expenses) expMap.set(e.category || 'أخرى', (expMap.get(e.category || 'أخرى') || 0) + e.amount);

  return {
    salesCount: sales.length,
    salesRevenue,
    salesCost,
    salesProfit,
    deliveredCount: delivered.length,
    receivedCount: received.length,
    repairRevenue,
    repairParts,
    repairProfit,
    expenseTotal,
    netProfit: round(salesProfit + repairProfit - expenseTotal),
    collected: round(sum(payments, (p) => p.amount)),
    collectedSales: round(sum(payments.filter((p) => p.kind === 'sale'), (p) => p.amount)),
    collectedRepairs: round(sum(payments.filter((p) => p.kind === 'repair'), (p) => p.amount)),
    collectedDebts: round(sum(payments.filter((p) => p.kind === 'debt'), (p) => p.amount)),
    technicians: [...techMap.values()].sort((a, b) => b.revenue - a.revenue),
    products: [...prodMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    expensesByCat: [...expMap.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
  };
}

// Revenue per bucket (day or month) split into sales and repairs, for the chart.
export function revenueSeries(range) {
  const span = range.to - range.from;
  const monthly = span > 62 * DAY;
  const buckets = [];
  if (monthly) {
    const d = new Date(range.from);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    while (d.getTime() <= range.to) {
      const from = d.getTime();
      d.setMonth(d.getMonth() + 1);
      buckets.push({ from, to: d.getTime() - 1, sales: 0, repairs: 0 });
    }
  } else {
    for (let t = startOfDay(range.from); t <= range.to; t += DAY) buckets.push({ from: t, to: t + DAY - 1, sales: 0, repairs: 0 });
  }
  const put = (t, key, v) => {
    const b = buckets.find((x) => t >= x.from && t <= x.to);
    if (b) b[key] += v;
  };
  for (const s of db.sales) if (inRange(s.createdAt, range)) put(s.createdAt, 'sales', s.total);
  for (const r of db.repairs) if (r.status === 'delivered' && inRange(r.deliveredAt, range)) put(r.deliveredAt, 'repairs', r.cost || 0);
  return { monthly, buckets };
}

export function statusCounts() {
  const m = {};
  for (const r of db.repairs) m[r.status] = (m[r.status] || 0) + 1;
  return m;
}
