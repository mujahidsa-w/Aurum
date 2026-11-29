import { emptyDb, uid } from './db.js';
import { DAY, startOfDay, addMonths } from './format.js';
import { buildSchedule } from './logic.js';

// Sample shop used for "try with sample data". Everything is marked demo.
export function demoDb(settings) {
  const d = emptyDb();
  d.onboarded = true;
  d.demo = true;
  d.settings = { ...d.settings, ...settings, technicians: ['أبو أحمد', 'سامر'] };
  const now = Date.now();
  const t0 = startOfDay(now);
  const at = (days, hour = 11) => t0 - days * DAY + hour * 3600000;

  const cust = (name, phone) => {
    const c = { id: uid(), name, phone, notes: '', createdAt: at(30) };
    d.customers.push(c);
    return c;
  };
  const C = {
    ahmad: cust('أحمد الخطيب', '0944 123 456'),
    lina: cust('لينا حداد', '0933 552 190'),
    omar: cust('عمر السيد', '0988 776 012'),
    rami: cust('رامي نصر', '0955 340 871'),
    maya: cust('مايا عيسى', '0991 208 334'),
    khaled: cust('خالد مصطفى', '0947 610 925'),
    sara: cust('سارة يوسف', '0936 488 207'),
    hasan: cust('حسن العلي', '0968 115 642'),
  };

  const prod = (name, category, cost, price, qty, minQty = 1, barcode = '', warrantyDays = 0) => {
    const p = { id: uid(), name, category, barcode, cost, price, qty, minQty, warrantyDays, note: '', createdAt: at(40) };
    d.products.push(p);
    return p;
  };
  const P = {
    a12: prod('شاشة Samsung A12 أصلية', 'شاشات', 14, 25, 4, 2, '8806090000121', 30),
    i11: prod('شاشة iPhone 11 OLED', 'شاشات', 38, 65, 2, 1, '1900110000011', 60),
    note10: prod('شاشة Redmi Note 10', 'شاشات', 16, 28, 1, 2, '', 30),
    batI11: prod('بطارية iPhone 11', 'بطاريات', 9, 20, 6, 2, '1900110000099', 90),
    batA: prod('بطارية Samsung A سلسلة', 'بطاريات', 6, 14, 5, 2),
    portC: prod('منفذ شحن Type-C', 'قطع غيار', 1.5, 6, 18, 5),
    charger: prod('شاحن سريع 25W', 'شواحن وكابلات', 4, 9, 12, 4, '6941812700021', 90),
    cable: prod('كابل Type-C 1m', 'شواحن وكابلات', 0.8, 3, 30, 10, '6941812700038'),
    glass: prod('لاصقة حماية زجاج', 'كفرات وحمايات', 0.3, 2, 60, 20, '6970000000501'),
    cover: prod('كفر سيليكون شفاف', 'كفرات وحمايات', 0.7, 3.5, 2, 5),
    airpods: prod('سماعة بلوتوث TWS', 'سماعات', 7, 15, 7, 2, '6970000000990', 30),
    a15: prod('موبايل Samsung A15 128GB', 'أجهزة', 132, 155, 3, 1, '8806095000150', 365),
  };

  const repair = (o) => {
    const r = {
      id: uid(),
      no: d.counters.repair++,
      customerId: o.c.id,
      deviceType: o.type || 'phone',
      brand: o.brand,
      model: o.model,
      imei: o.imei || '',
      color: o.color || '',
      passcode: o.passcode || '',
      pattern: o.pattern || '',
      accessories: o.acc || [],
      issueTags: o.tags || [],
      issue: o.issue || '',
      condition: o.condition || '',
      estimate: o.cost,
      cost: o.cost,
      technician: o.tech || 'أبو أحمد',
      status: 'received',
      expectedAt: at(o.days - (o.due ?? 1), 17),
      warrantyDays: o.warranty ?? 30,
      parts: [],
      payments: [],
      history: [{ status: 'received', at: at(o.days, 10), note: '' }],
      notes: '',
      createdAt: at(o.days, 10),
      deliveredAt: null,
      updatedAt: now,
    };
    if (o.deposit) r.payments.push({ id: uid(), amount: o.deposit, at: r.createdAt, note: 'دفعة مقدمة' });
    const flow = { checking: ['checking'], repairing: ['checking', 'repairing'], waiting_parts: ['checking', 'waiting_parts'], ready: ['checking', 'repairing', 'ready'], delivered: ['checking', 'repairing', 'ready', 'delivered'], cancelled: ['checking', 'cancelled', 'delivered'] }[o.status] || [];
    let h = 1;
    for (const s of flow) {
      const t = Math.min(now - 3600000, r.createdAt + h * 5 * 3600000);
      r.history.push({ status: s, at: t, note: s === 'waiting_parts' ? 'طلب شاشة من المورد' : s === 'cancelled' ? 'الزبون رفض السعر' : '' });
      r.status = s;
      if (s === 'delivered') r.deliveredAt = t;
      h++;
    }
    if (o.status === 'cancelled') r.cost = r.estimate = 0;
    for (const part of o.parts || []) {
      r.parts.push({ id: uid(), productId: part.p.id, name: part.p.name, qty: 1, cost: part.p.cost });
      part.p.qty -= 1;
    }
    if (o.paid) r.payments.push({ id: uid(), amount: o.paid, at: r.deliveredAt || now, note: 'دفع عند التسليم' });
    d.repairs.unshift(r);
    return r;
  };

  repair({ c: C.lina, brand: 'Apple', model: 'iPhone 11', color: 'أسود', imei: '356789104512339', tags: ['شاشة مكسورة'], issue: 'الشاشة مكسورة واللمس لا يعمل في الأسفل', cost: 65, deposit: 20, days: 13, status: 'delivered', paid: 45, parts: [{ p: P.i11 }], warranty: 60, acc: ['كفر'] });
  repair({ c: C.ahmad, brand: 'Samsung', model: 'A12', imei: '351234567890125', tags: ['بطارية'], issue: 'البطارية تفرغ بسرعة وتنتفخ', cost: 14, days: 10, status: 'delivered', paid: 14, parts: [{ p: P.batA }], tech: 'سامر' });
  repair({ c: C.omar, brand: 'Xiaomi', model: 'Redmi Note 10', tags: ['منفذ الشحن', 'لا يشحن'], cost: 8, days: 8, status: 'delivered', paid: 0, parts: [{ p: P.portC }], tech: 'سامر' });
  repair({ c: C.rami, type: 'laptop', brand: 'HP', model: 'Pavilion 15', tags: ['تعليق / بطء', 'سوفتوير / تفليش'], issue: 'تنصيب ويندوز وتنظيف المروحة', cost: 25, days: 6, status: 'delivered', paid: 25, acc: ['شاحن'] });
  repair({ c: C.maya, brand: 'Apple', model: 'iPhone 11', color: 'أبيض', tags: ['بطارية'], cost: 20, deposit: 10, days: 3, status: 'ready', parts: [{ p: P.batI11 }], pattern: '', passcode: '1990' });
  repair({ c: C.khaled, brand: 'Samsung', model: 'A12', tags: ['شاشة مكسورة'], cost: 25, days: 2, status: 'repairing', parts: [{ p: P.a12 }], pattern: '1,4,7,8,9', acc: ['شريحة', 'كفر'] });
  repair({ c: C.sara, brand: 'Redmi', model: 'Note 10', tags: ['شاشة مكسورة'], issue: 'كسر بسيط بالزاوية وخط أخضر', cost: 28, deposit: 10, days: 4, due: 2, status: 'waiting_parts' });
  repair({ c: C.hasan, brand: 'Huawei', model: 'Y9 2019', tags: ['دخول ماء', 'لا يعمل'], issue: 'وقع في الماء ولا يقلع', cost: 30, days: 1, status: 'checking', tech: 'سامر' });
  repair({ c: C.ahmad, brand: 'Oppo', model: 'A57', tags: ['فك قفل / حساب'], issue: 'نسي حساب جوجل', cost: 10, days: 0, status: 'received' });
  repair({ c: C.omar, brand: 'Samsung', model: 'S10', tags: ['زجاج خلفي'], cost: 18, days: 7, due: 3, status: 'cancelled', warranty: 0 });

  const sale = (o) => {
    const items = o.items.map(([p, qty]) => ({ id: uid(), productId: p.id, name: p.name, qty, price: p.price, cost: p.cost, warrantyDays: p.warrantyDays || 0 }));
    const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
    const total = subtotal - (o.discount || 0);
    const s = { id: uid(), no: d.counters.invoice++, customerId: o.c?.id || null, items, subtotal, discount: o.discount || 0, total, payments: [], plan: null, note: '', createdAt: at(o.days, o.hour || 13) };
    for (const [p, qty] of o.items) p.qty -= qty;
    if (o.plan) {
      const start = addMonths(s.createdAt, 1);
      s.plan = { down: o.plan.down, count: o.plan.count, interval: 'month', schedule: buildSchedule({ financed: total - o.plan.down, count: o.plan.count, interval: 'month', start }) };
      s.payments.push({ id: uid(), amount: o.plan.down, at: s.createdAt, note: 'دفعة أولى' });
    } else {
      const paid = o.paid ?? total;
      if (paid > 0) s.payments.push({ id: uid(), amount: paid, at: s.createdAt, note: 'دفع عند البيع' });
    }
    d.sales.unshift(s);
    return s;
  };
  sale({ days: 12, items: [[P.charger, 1], [P.cable, 1]] });
  sale({ days: 9, c: C.rami, items: [[P.airpods, 1]] });
  sale({ days: 40, c: C.khaled, items: [[P.a15, 1]], plan: { down: 35, count: 4 } });
  sale({ days: 5, items: [[P.glass, 2], [P.cover, 1]] });
  sale({ days: 4, c: C.sara, items: [[P.charger, 1]], paid: 4 });
  sale({ days: 2, items: [[P.cable, 2], [P.glass, 1]] });
  sale({ days: 1, c: C.maya, items: [[P.airpods, 1], [P.glass, 1]], discount: 2 });
  sale({ days: 0, hour: 10, items: [[P.cover, 1], [P.glass, 1]] });
  sale({ days: 0, hour: 12, c: C.lina, items: [[P.a15, 1]], plan: { down: 55, count: 5 } });

  // Khaled has paid his first installment.
  const kh = d.sales.find((s) => s.customerId === C.khaled.id);
  kh.payments.push({ id: uid(), amount: kh.plan.schedule[0].amount, at: kh.plan.schedule[0].due, note: 'القسط 1' });

  d.debts.push({ id: uid(), customerId: C.hasan.id, amount: 12, note: 'رصيد سابق', createdAt: at(20), payments: [] });

  const exp = (title, category, amount, days) => d.expenses.push({ id: uid(), title, category, amount, at: at(days, 9), note: '' });
  exp('إيجار المحل - الشهر الحالي', 'إيجار', 120, 14);
  exp('فاتورة كهرباء وأمبيرات', 'كهرباء', 35, 9);
  exp('باقة إنترنت', 'إنترنت', 10, 6);
  exp('مواصلات جلب قطع', 'مواصلات', 4, 3);
  d.expenses.sort((a, b) => b.at - a.at);

  return d;
}
