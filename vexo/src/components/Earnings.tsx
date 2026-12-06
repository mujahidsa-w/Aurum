// Earnings from gifts and cashing them out; and, for admins, the requests to pay.
import { BadgeDollarSign, Check, Copy, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useWallet } from '../data/economy';
import { useUser } from '../data/hooks';
import { amAdmin, coinsToCents, decidePayout, dollars, METHODS, MIN_PAYOUT, requestPayout, watchMyPayouts, watchPending, type Payout, type PayoutMethod } from '../data/payouts';
import { useMe } from '../data/session';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { Button, confirmDialog, copyText, Modal, toast, toastError } from './ui';

export function useIsAdmin() {
  const me = useMe();
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    if (me) void amAdmin().then((a) => live && setAdmin(a));
    return () => {
      live = false;
    };
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return admin;
}

function StatusChip({ p }: { p: Payout }) {
  const t = useT();
  return <span className={`po-status is-${p.status}`}>{t(`po.s.${p.status}` as Key)}</span>;
}

/** In the shop: what you earned from gifts, and asking for it. */
export function Earnings() {
  const t = useT();
  const me = useMe();
  const w = useWallet();
  const admin = useIsAdmin();
  const [mine, setMine] = useState<Payout[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => watchMyPayouts(me?.id ?? null, setMine), [me?.id]);
  const cashable = w?.cashable ?? 0;
  return (
    <section className="rewards-section earnings">
      <div className="rewards-head">
        <h2>{t('po.title')}</h2>
        <p>{t('po.sub', { min: dollars(coinsToCents(MIN_PAYOUT)) })}</p>
      </div>
      <div className="earn-card">
        <div className="earn-amount">
          <BadgeDollarSign size={22} aria-hidden />
          <strong>{dollars(coinsToCents(cashable))}</strong>
          <span>{t('po.fromCoins', { n: cashable.toLocaleString() })}</span>
        </div>
        <Button disabled={cashable < MIN_PAYOUT} onClick={() => setOpen(true)}>
          {t('po.withdraw')}
        </Button>
      </div>
      {mine.length ? (
        <ul className="po-list">
          {mine.slice(0, 5).map((p) => (
            <li key={p.id}>
              <span>{dollars(p.cents)}</span>
              <span className="po-meta">
                {t(`po.m.${p.method}` as Key)} · {new Date(p.at).toLocaleDateString()}
              </span>
              <StatusChip p={p} />
            </li>
          ))}
        </ul>
      ) : null}
      {admin ? (
        <div className="earn-admin">
          <Button variant="secondary" onClick={() => navigate('/channels/@me/payouts')}>
            {t('po.admin')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/channels/@me/moderation')}>
            {t('mod.title')}
          </Button>
        </div>
      ) : null}
      {open ? <WithdrawModal cashable={cashable} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

function WithdrawModal({ cashable, onClose }: { cashable: number; onClose: () => void }) {
  const t = useT();
  const max = Math.floor(cashable / 100) * 100;
  const [coins, setCoins] = useState(max);
  const [method, setMethod] = useState<PayoutMethod>('paypal');
  const [details, setDetails] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = coins >= MIN_PAYOUT && coins <= max && coins % 100 === 0 && details.trim().length >= 4 && adult;
  const submit = async () => {
    setBusy(true);
    try {
      await requestPayout(coins, method, details);
      toast(t('po.sent', { amount: dollars(coinsToCents(coins)) }), 'success');
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('po.withdraw')}
      sub={t('po.rate')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('c.cancel')}
          </Button>
          <Button disabled={!valid} loading={busy} onClick={submit}>
            {t('po.ask', { amount: dollars(coinsToCents(coins)) })}
          </Button>
        </>
      }
    >
      <div className="po-form">
        <label className="po-field">
          <span>{t('po.coins', { max: max.toLocaleString() })}</span>
          <input className="input" type="number" min={MIN_PAYOUT} max={max} step={100} value={coins} onChange={(e) => setCoins(Math.max(0, Math.floor(Number(e.target.value)) || 0))} />
        </label>
        <label className="po-field">
          <span>{t('po.method')}</span>
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`po.m.${m}` as Key)}
              </option>
            ))}
          </select>
        </label>
        <label className="po-field">
          <span>{t(`po.d.${method}` as Key)}</span>
          <input className="input" value={details} maxLength={200} onChange={(e) => setDetails(e.target.value)} dir="auto" />
        </label>
        <label className="po-adult">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> {t('po.adult')}
        </label>
      </div>
    </Modal>
  );
}

// ---------- admins ----------
function PendingRow({ p }: { p: Payout }) {
  const t = useT();
  const u = useUser(p.uid);
  const decide = async (status: 'paid' | 'rejected') => {
    const ok = await confirmDialog({
      title: status === 'paid' ? t('po.markPaid') : t('po.reject'),
      body: t(status === 'paid' ? 'po.confirmPaid' : 'po.confirmReject', { amount: dollars(p.cents), name: u?.displayName ?? '' }),
      confirmLabel: status === 'paid' ? t('po.markPaid') : t('po.reject'),
      danger: status === 'rejected',
    });
    if (!ok) return;
    try {
      await decidePayout(p.id, status);
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <li className="po-row">
      <div className="po-who">
        <strong>{u?.displayName ?? '…'}</strong> <span>@{u?.username ?? ''}</span>
      </div>
      <div className="po-amount">
        {dollars(p.cents)} <span>({p.coins.toLocaleString()})</span>
      </div>
      <div className="po-how">
        {t(`po.m.${p.method}` as Key)}:{' '}
        <button type="button" className="po-copy" onClick={() => copyText(p.details)} dir="auto">
          {p.details} <Copy size={12} aria-hidden />
        </button>
      </div>
      <div className="po-actions">
        <Button size="sm" onClick={() => decide('paid')}>
          <Check size={14} aria-hidden /> {t('po.markPaid')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => decide('rejected')}>
          <X size={14} aria-hidden /> {t('po.reject')}
        </Button>
      </div>
    </li>
  );
}

export function AdminPayouts() {
  const t = useT();
  const admin = useIsAdmin();
  const [list, setList] = useState<Payout[] | null>(null);
  useEffect(() => (admin ? watchPending(setList) : undefined), [admin]);
  return (
    <div className="phone-page po-admin">
      <div className="page-head">
        <h1>{t('po.admin')}</h1>
      </div>
      {!admin ? (
        <p className="page-empty">{t('po.notAdmin')}</p>
      ) : list === null ? null : list.length === 0 ? (
        <p className="page-empty">{t('po.none')}</p>
      ) : (
        <>
          <p className="po-total">{t('po.total', { n: list.length, amount: dollars(list.reduce((s, p) => s + p.cents, 0)) })}</p>
          <ul className="po-rows">
            {list.map((p) => (
              <PendingRow key={p.id} p={p} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
