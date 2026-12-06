// VIBE Premium: paid with coins (499 for 30 days; coins can be bought with money in the shop).
// What it gives is real and checked by the server: 1 GB uploads instead of 300 MB, and the
// Premium crown next to your name.
import { ChevronLeft, Coins, Crown, HardDriveUpload, Heart, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Button, confirmDialog, toast, toastError } from '../components/ui';
import { buyPremium, PREMIUM_DAYS, PREMIUM_PRICE, useWallet } from '../data/economy';
import { useMe } from '../data/session';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';

export function PremiumPage() {
  const t = useT();
  const me = useMe();
  const w = useWallet();
  const [busy, setBusy] = useState(false);
  const on = !!me?.premium;
  const until = me?.premiumUntil ? new Date(me.premiumUntil).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const enough = (w?.coins ?? 0) >= PREMIUM_PRICE;
  const get = async () => {
    if (!me) return;
    if (!enough) return navigate('/channels/@me/shop');
    if (!(await confirmDialog({ title: t('pr.title'), body: t('pr.confirm', { n: PREMIUM_PRICE, d: PREMIUM_DAYS }), confirmLabel: t('pr.pay', { n: PREMIUM_PRICE }) }))) return;
    setBusy(true);
    try {
      await buyPremium(me.premiumUntil);
      toast(t('pr.done'), 'success');
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const perks = [
    { icon: <HardDriveUpload size={20} />, title: t('pr.p1'), sub: t('pr.p1s') },
    { icon: <Crown size={20} />, title: t('pr.p2'), sub: t('pr.p2s') },
    { icon: <Heart size={20} />, title: t('pr.p3'), sub: t('pr.p3s') },
  ];
  return (
    <div className="phone-page pr-page">
      <header className="page-head st-head">
        <button type="button" className="vp-round" aria-label={t('c.back')} onClick={() => history.back()}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <span />
        <span />
      </header>
      <div className="pr-hero">
        <span className="pr-crown" aria-hidden>
          <Crown size={64} strokeWidth={1.6} />
          <i />
        </span>
        <h1>{t('pr.title')}</h1>
        <p>{t('pr.tag')}</p>
        {on ? (
          <span className="pr-active">
            <Sparkles size={14} aria-hidden /> {t('pr.until', { date: until })}
          </span>
        ) : null}
      </div>
      <ul className="pr-perks">
        {perks.map((p) => (
          <li key={p.title}>
            <span className="pr-perk-ic" aria-hidden>
              {p.icon}
            </span>
            <span>
              <strong>{p.title}</strong>
              <small>{p.sub}</small>
            </span>
          </li>
        ))}
      </ul>
      <div className="pr-plan">
        <div>
          <strong>
            <Coins size={18} aria-hidden /> {PREMIUM_PRICE.toLocaleString()}
          </strong>
          <small>{t('pr.per', { d: PREMIUM_DAYS })}</small>
        </div>
        <small className="pr-bal">{t('pr.balance', { n: (w?.coins ?? 0).toLocaleString() })}</small>
      </div>
      <Button className="pr-go" loading={busy} onClick={() => void get()}>
        {!enough ? t('pr.getCoins') : on ? t('pr.extend', { d: PREMIUM_DAYS }) : t('pr.go')}
      </Button>
      <p className="pr-note">{t('pr.note')}</p>
    </div>
  );
}
