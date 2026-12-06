// VIBE settings: your profile at the top, then Account, Privacy & Security, Notifications,
// Appearance (with the dark mode switch) and Language, then rewards, admin tools and log out.
import { BadgeCheck, Ban, Bell, ChevronLeft, ChevronRight, Gem, Globe, Info, KeyRound, LogOut, Moon, Palette, ShieldAlert, ShieldCheck, Sparkles, Target, UserRound, Wallet, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { useIsAdmin } from '../components/Earnings';
import { confirmDialog } from '../components/ui';
import { logout } from '../data/api';
import { useMe } from '../data/session';
import { useT } from '../lib/i18n';
import { prefs, setPref } from '../lib/prefs';
import { navigate } from '../lib/router';
import { openOverlay } from './state';
import { auth } from '../firebase';

function Row({ icon, label, sub, onClick, end, danger }: { icon: ReactNode; label: string; sub?: string; onClick?: () => void; end?: ReactNode; danger?: boolean }) {
  const body = (
    <>
      <span className="st-icon" aria-hidden>
        {icon}
      </span>
      <span className="st-text">
        <span>{label}</span>
        {sub ? <small>{sub}</small> : null}
      </span>
      {end ?? <ChevronRight size={18} className="st-chev flip-rtl" aria-hidden />}
    </>
  );
  return onClick ? (
    <button type="button" className={danger ? 'st-row is-danger' : 'st-row'} onClick={onClick}>
      {body}
    </button>
  ) : (
    <label className="st-row">{body}</label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="st-group">
      <h2>{title}</h2>
      <div className="st-card">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const t = useT();
  const me = useMe();
  const p = prefs.use();
  const admin = useIsAdmin();
  const us = (tab: string) => openOverlay({ kind: 'userSettings', tab });
  return (
    <div className="phone-page st-page">
      <header className="page-head st-head">
        <button type="button" className="vp-round" aria-label={t('c.back')} onClick={() => history.back()}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <h1>{t('st.title')}</h1>
        <span />
      </header>

      <button type="button" className="st-me" onClick={() => navigate('/channels/@me/profile')}>
        <Avatar user={me} size={58} />
        <span className="st-text">
          <strong>
            {me?.displayName}
            {me?.verified ? <BadgeCheck size={18} className="verified" aria-hidden /> : null}
          </strong>
          <small>@{me?.username}</small>
        </span>
        <ChevronRight size={20} className="st-chev flip-rtl" aria-hidden />
      </button>

      <Group title={t('st.account')}>
        <Row icon={<UserRound size={19} />} label={t('pf.editProfile')} onClick={() => us('profile')} />
        <Row icon={<KeyRound size={19} />} label={t('st.login')} sub={auth.currentUser?.email ?? undefined} onClick={() => us('account')} />
        <Row icon={<Wallet size={19} />} label={t('st.wallet')} onClick={() => navigate('/channels/@me/shop')} />
      </Group>

      <Group title={t('st.privacy')}>
        <Row icon={<Ban size={19} />} label={t('st.blocked')} onClick={() => navigate('/channels/@me/friends?tab=blocked')} />
        <Row icon={<ShieldCheck size={19} />} label={t('st.safety')} sub={t('st.safetySub')} onClick={() => us('account')} />
      </Group>

      <Group title={t('us.notifications')}>
        <Row icon={<Bell size={19} />} label={t('st.push')} onClick={() => us('notifications')} />
        <Row icon={<Zap size={19} />} label={t('act.title')} onClick={() => navigate('/channels/@me/activity')} />
      </Group>

      <Group title={t('us.appearance')}>
        <Row
          icon={<Moon size={19} />}
          label={t('st.dark')}
          end={<input type="checkbox" className="cr-switch" checked={p.theme !== 'light'} onChange={(e) => setPref('theme', e.target.checked ? 'dark' : 'light')} aria-label={t('st.dark')} />}
        />
        <Row icon={<Palette size={19} />} label={t('st.theme')} onClick={() => us('appearance')} />
        <Row icon={<Sparkles size={19} />} label={t('st.motion')} end={<input type="checkbox" className="cr-switch" checked={!p.reduceMotion} onChange={(e) => setPref('reduceMotion', !e.target.checked)} aria-label={t('st.motion')} />} />
      </Group>

      <Group title={t('us.language')}>
        <div className="st-lang" role="radiogroup" aria-label={t('us.language')}>
          <Globe size={19} aria-hidden />
          {(['en', 'ar'] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={p.locale === l} className={p.locale === l ? 'is-on' : ''} onClick={() => setPref('locale', l)}>
              {l === 'en' ? 'English' : 'العربية'}
            </button>
          ))}
        </div>
      </Group>

      <Group title={t('st.more')}>
        <Row icon={<Gem size={19} />} label={t('st.rewards')} sub={t('st.rewardsSub')} onClick={() => navigate('/channels/@me/you')} />
        <Row icon={<Target size={19} />} label={t('focus.title')} onClick={() => us('focus')} />
        <Row icon={<Info size={19} />} label={t('us.about')} onClick={() => us('about')} />
      </Group>

      {admin ? (
        <Group title={t('st.admin')}>
          <Row icon={<ShieldAlert size={19} />} label={t('mod.title')} onClick={() => navigate('/channels/@me/moderation')} />
          <Row icon={<Wallet size={19} />} label={t('po.admin')} onClick={() => navigate('/channels/@me/payouts')} />
        </Group>
      ) : null}

      <div className="st-card st-out">
        <Row
          icon={<LogOut size={19} />}
          label={t('us.logout')}
          danger
          end={<span />}
          onClick={async () => {
            if (await confirmDialog({ title: t('us.logout'), body: t('us.logoutConfirm'), danger: true, confirmLabel: t('us.logout') })) {
              await logout();
              navigate('/login');
            }
          }}
        />
      </div>
    </div>
  );
}
