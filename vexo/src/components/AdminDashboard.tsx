// The app admins' dashboard: live numbers for the whole platform and shortcuts to the work
// waiting for them (reports, cash-outs). Counts come from Firestore's count queries, so
// nothing is downloaded but the numbers. Only app admins (admins/{uid}) see it.
import { collection, getCountFromServer, query, where, type Query } from 'firebase/firestore';
import { BadgeCheck, Flag, LayoutDashboard, RefreshCw, Users, Wallet, Globe, Server } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { db } from '../firebase';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { useIsAdmin } from './Earnings';
import { Button } from './ui';

interface Stat {
  key: string;
  label: Key;
  icon: ReactNode;
  q: () => Query;
  go?: string;
}
const STATS: Stat[] = [
  { key: 'users', label: 'ad.users', icon: <Users size={20} />, q: () => collection(db, 'users') },
  { key: 'verified', label: 'ad.verified', icon: <BadgeCheck size={20} />, q: () => query(collection(db, 'users'), where('verified', '==', true)) },
  { key: 'spaces', label: 'ad.spaces', icon: <Server size={20} />, q: () => collection(db, 'servers') },
  { key: 'public', label: 'ad.public', icon: <Globe size={20} />, q: () => query(collection(db, 'servers'), where('public', '==', true)) },
  { key: 'reports', label: 'ad.reports', icon: <Flag size={20} />, q: () => query(collection(db, 'reports'), where('status', '==', 'open')), go: '/channels/@me/moderation' },
  { key: 'payouts', label: 'ad.payouts', icon: <Wallet size={20} />, q: () => query(collection(db, 'payouts'), where('status', '==', 'pending')), go: '/channels/@me/payouts' },
];

export function AdminDashboard() {
  const t = useT();
  const admin = useIsAdmin();
  const [counts, setCounts] = useState<Record<string, number | 'err'> | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    const out: Record<string, number | 'err'> = {};
    await Promise.all(
      STATS.map(async (s) => {
        try {
          out[s.key] = (await getCountFromServer(s.q())).data().count;
        } catch {
          out[s.key] = 'err';
        }
      }),
    );
    setCounts(out);
    setBusy(false);
  }, []);
  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);
  return (
    <div className="phone-page admin-page">
      <header className="page-head">
        <h1>
          <LayoutDashboard size={24} aria-hidden /> {t('ad.title')}
        </h1>
        {admin ? (
          <Button variant="ghost" onClick={() => void load()} disabled={busy} aria-label={t('ad.refresh')}>
            <RefreshCw size={16} className={busy ? 'spin' : undefined} /> {t('ad.refresh')}
          </Button>
        ) : null}
      </header>
      {!admin ? (
        <p className="page-empty">{t('mod.only')}</p>
      ) : (
        <div className="admin-grid">
          {STATS.map((s) => {
            const v = counts?.[s.key];
            const body = (
              <>
                <span className="admin-ico">{s.icon}</span>
                <span className="admin-num">{v === undefined ? <span className="admin-skel" aria-label={t('ad.loading')} /> : v === 'err' ? '—' : v.toLocaleString()}</span>
                <span className="admin-label">{t(s.label)}</span>
              </>
            );
            return s.go ? (
              <button key={s.key} type="button" className="admin-card is-link" onClick={() => navigate(s.go!)}>
                {body}
              </button>
            ) : (
              <div key={s.key} className="admin-card">
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
