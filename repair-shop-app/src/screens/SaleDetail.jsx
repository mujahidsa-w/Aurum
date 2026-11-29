import { useState } from 'preact/hooks';
import { saleById, customerById } from '../lib/db.js';
import { nav } from '../lib/nav.js';
import { money, fmtDate, fmtDateTime, invoiceCode } from '../lib/format.js';
import { paidOf, saleRemaining, installmentRows, addSalePayment, deleteSale, removePayment, saleCogs } from '../lib/logic.js';
import { saleInvoice, saleText } from '../lib/print.js';
import { db } from '../lib/db.js';
import { fillTemplate } from '../lib/whatsapp.js';
import { Icon } from '../components/icons.jsx';
import { AppBar, Section, confirmDialog, toast, Empty } from '../components/ui.jsx';
import { ReceiptSheet, PaySheet, WaButton } from '../components/shared.jsx';

const STATE_LABEL = { paid: 'مدفوع', overdue: 'متأخر', partial: 'مدفوع جزئياً', due: 'قادم' };

export function SaleDetail({ id }) {
  const s = saleById(id);
  const [receipt, setReceipt] = useState(false);
  const [pay, setPay] = useState(null);
  if (!s)
    return (
      <div class="screen">
        <AppBar title="الفاتورة" />
        <Empty title="الفاتورة غير موجودة" />
      </div>
    );
  const c = customerById(s.customerId);
  const rem = saleRemaining(s);
  const rows = installmentRows(s);

  const remove = async () => {
    const ok = await confirmDialog({
      title: `إلغاء الفاتورة ${invoiceCode(s.no)}؟`,
      message: 'ستعود الأصناف إلى المخزون وتُحذف الفاتورة ودفعاتها (مرتجع كامل).',
      confirmLabel: 'إلغاء الفاتورة',
      danger: true,
    });
    if (!ok) return;
    deleteSale(s.id);
    toast('تم إلغاء الفاتورة وإرجاع الأصناف');
    nav.back();
  };

  return (
    <div class="screen detail">
      <AppBar
        title={invoiceCode(s.no)}
        sub={fmtDateTime(s.createdAt)}
        actions={
          <button class="icon-btn" aria-label="إلغاء الفاتورة" onClick={remove}>
            <Icon name="trash" />
          </button>
        }
      />
      <div class="hero-card">
        <div class="money-grid">
          <div>
            <span class="k">الإجمالي</span>
            <b>{money(s.total)}</b>
          </div>
          <div>
            <span class="k">المدفوع</span>
            <b class="pos">{money(paidOf(s))}</b>
          </div>
          <div>
            <span class="k">المتبقي</span>
            <b class={rem > 0 ? 'neg' : ''}>{money(rem)}</b>
          </div>
          <div>
            <span class="k">الربح</span>
            <b>{money(s.total - saleCogs(s))}</b>
          </div>
        </div>
        <div class="row wrap actions">
          <button class="btn primary" onClick={() => setReceipt(true)}>
            <Icon name="print" size={18} /> الفاتورة
          </button>
          {rem > 0 && (
            <button class="btn ghost" onClick={() => setPay({ max: rem })}>
              <Icon name="cash" size={18} /> تسجيل دفعة
            </button>
          )}
          {c?.phone && <WaButton phone={c.phone} text={saleText(s)} label="إرسال" class="btn ghost" />}
        </div>
      </div>

      {c && (
        <Section title="الزبون">
          <button class="list-item" onClick={() => nav.push('customer', { id: c.id })}>
            <div class="li-main">
              <b>{c.name}</b>
              <span class="muted ltr small">{c.phone}</span>
            </div>
            <Icon name="chevron" size={16} />
          </button>
        </Section>
      )}

      <Section title="الأصناف">
        <div class="mini-list">
          {s.items.map((i) => (
            <div key={i.id} class="mini-row">
              <span>
                {i.name} <span class="muted">× {i.qty}</span>
              </span>
              <span class="muted small">{i.warrantyDays ? `ضمان ${i.warrantyDays} يوم` : ''}</span>
              <span class="num-v">{money(i.qty * i.price)}</span>
              <span />
            </div>
          ))}
          {s.discount > 0 && (
            <div class="mini-row">
              <span>الخصم</span>
              <span />
              <span class="num-v neg">-{money(s.discount)}</span>
              <span />
            </div>
          )}
        </div>
        {s.note && <p class="muted small">{s.note}</p>}
      </Section>

      {rows.length > 0 && (
        <Section title="الأقساط">
          <div class="mini-list">
            {rows.map((x) => (
              <div key={x.index} class={'mini-row inst ' + x.state}>
                <span>
                  القسط {x.index} <span class={'badge ' + (x.state === 'paid' ? 'ok' : x.state === 'overdue' ? 'danger' : 'muted')}>{STATE_LABEL[x.state]}</span>
                </span>
                <span class="muted small">{fmtDate(x.due)}</span>
                <span class="num-v">{money(x.amount)}</span>
                {x.state !== 'paid' ? (
                  <span class="row">
                    <button class="btn ghost sm" onClick={() => setPay({ max: x.left, title: `تسديد القسط ${x.index}` })}>
                      تسديد
                    </button>
                    {c?.phone && (
                      <WaButton
                        phone={c.phone}
                        label=""
                        class="icon-btn sm wa-ic"
                        text={fillTemplate(db.settings.templates.installment, {
                          name: c.name,
                          index: x.index,
                          amount: money(x.left),
                          due: fmtDate(x.due),
                          shop: db.settings.shopName,
                        })}
                      />
                    )}
                  </span>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="الدفعات">
        {s.payments.length === 0 ? (
          <p class="muted small">لا توجد دفعات بعد.</p>
        ) : (
          <div class="mini-list">
            {s.payments.map((p) => (
              <div key={p.id} class="mini-row">
                <span>{p.note || 'دفعة'}</span>
                <span class="muted small">{fmtDateTime(p.at)}</span>
                <span class="num-v pos">{money(p.amount)}</span>
                <button
                  class="icon-btn sm"
                  aria-label="حذف الدفعة"
                  onClick={async () => {
                    if (await confirmDialog({ title: 'حذف هذه الدفعة؟', confirmLabel: 'حذف', danger: true })) removePayment(s, p.id);
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>

      <ReceiptSheet open={receipt} onClose={() => setReceipt(false)} title={invoiceCode(s.no)} html={saleInvoice(s)} text={saleText(s)} phone={c?.phone} />
      <PaySheet
        open={!!pay}
        title={pay?.title}
        max={pay?.max}
        onClose={() => setPay(null)}
        onPay={(amount, note) => {
          addSalePayment(s, Math.min(amount, rem), note || pay?.title || 'دفعة');
          setPay(null);
          toast('تم تسجيل الدفعة');
        }}
      />
    </div>
  );
}
