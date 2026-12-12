// VIBE settings center: search, your profile, Premium, then Account, Privacy & Security,
// Notifications, Appearance, Language, Accessibility and Advanced, admin tools and log out.
// Each row opens its page; switches change the setting right here.
import { Accessibility, BadgeCheck, Ban, Bell, ChevronLeft, ChevronRight, Crown, Gem, Globe, HardDrive, Info, Keyboard, KeyRound, LayoutDashboard, LogOut, Moon, Palette, Search, ShieldAlert, ShieldCheck, Sparkles, Target, Type, UserRound, Wallet, Zap } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { useIsAdmin } from '../components/Earnings';
import { confirmDialog, toast } from '../components/ui';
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

type Item = { key: string; icon: ReactNode; label: string; sub?: string; onClick?: () => void; end?: ReactNode; danger?: boolean };

/** Clears what VIBE keeps on this device (not your account): cached pages and remembered views. */
async function clearCache() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('vibe.')) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  try {
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* no cache storage */
  }
}

const SIZES = [0.875, 1, 1.125, 1.25];

export function SettingsPage() {
  const t = useT();
  const me = useMe();
  const p = prefs.use();
  const admin = useIsAdmin();
  const [q, setQ] = useState('');
  const us = (tab: string) => openOverlay({ kind: 'userSettings', tab });
  const sw = (on: boolean, set: (v: boolean) => void, label: string) => <input type="checkbox" className="cr-switch" checked={on} onChange={(e) => set(e.target.checked)} aria-label={label} />;
  const groups: { title: string; items: Item[] }[] = [
    {
      title: t('st.account'),
      items: [
        { key: 'profile', icon: <UserRound size={19} />, label: t('pf.editProfile'), onClick: () => us('profile') },
        { key: 'login', icon: <KeyRound size={19} />, label: t('st.login'), sub: auth.currentUser?.email ?? undefined, onClick: () => us('account') },
        { key: 'wallet', icon: <Wallet size={19} />, label: t('st.wallet'), onClick: () => navigate('/channels/@me/shop') },
      ],
    },
    {
      title: t('st.privacy'),
      items: [
        { key: 'blocked', icon: <Ban size={19} />, label: t('st.blocked'), onClick: () => navigate('/channels/@me/friends?tab=blocked') },
        { key: 'safety', icon: <ShieldCheck size={19} />, label: t('st.safety'), sub: t('st.safetySub'), onClick: () => us('account') },
      ],
    },
    {
      title: t('us.notifications'),
      items: [
        { key: 'push', icon: <Bell size={19} />, label: t('st.push'), onClick: () => us('notifications') },
        { key: 'focus', icon: <Target size={19} />, label: t('focus.title'), onClick: () => us('focus') },
        { key: 'activity', icon: <Zap size={19} />, label: t('act.title'), onClick: () => navigate('/channels/@me/activity') },
      ],
    },
    {
      title: t('us.appearance'),
      items: [
        { key: 'dark', icon: <Moon size={19} />, label: t('st.dark'), end: sw(p.theme !== 'light', (v) => setPref('theme', v ? 'dark' : 'light'), t('st.dark')) },
        { key: 'theme', icon: <Palette size={19} />, label: t('st.theme'), onClick: () => us('appearance') },
        {
          key: 'text',
          icon: <Type size={19} />,
          label: t('st.textSize'),
          end: (
            <span className="st-seg" role="radiogroup" aria-label={t('st.textSize')}>
              {SIZES.map((v, i) => (
                <button key={v} type="button" role="radio" aria-checked={p.fontScale === v} className={p.fontScale === v ? 'is-on' : ''} onClick={() => setPref('fontScale', v)} style={{ fontSize: `${11 + i * 2}px` }}>
                  A
                </button>
              ))}
            </span>
          ),
        },
      ],
    },
    {
      title: t('st.access'),
      items: [
        { key: 'motion', icon: <Sparkles size={19} />, label: t('st.motion'), end: sw(!p.reduceMotion, (v) => setPref('reduceMotion', !v), t('st.motion')) },
        { key: 'compact', icon: <Accessibility size={19} />, label: t('st.compact'), sub: t('st.compactSub'), end: sw(p.compact, (v) => setPref('compact', v), t('st.compact')) },
      ],
    },
    {
      title: t('st.advanced'),
      items: [
        { key: 'rewards', icon: <Gem size={19} />, label: t('st.rewards'), sub: t('st.rewardsSub'), onClick: () => navigate('/channels/@me/you') },
        { key: 'keys', icon: <Keyboard size={19} />, label: t('us.keybinds'), onClick: () => us('keybinds') },
        {
          key: 'cache',
          icon: <HardDrive size={19} />,
          label: t('st.cache'),
          sub: t('st.cacheSub'),
          onClick: async () => {
            if (await confirmDialog({ title: t('st.cache'), body: t('st.cacheConfirm'), confirmLabel: t('st.cacheGo') })) {
              await clearCache();
              toast(t('st.cacheDone'), 'success');
            }
          },
        },
        { key: 'about', icon: <Info size={19} />, label: t('us.about'), onClick: () => us('about') },
      ],
    },
    ...(admin
      ? [
          {
            title: t('st.admin'),
            items: [
              { key: 'admin', icon: <LayoutDashboard size={19} />, label: t('ad.title'), onClick: () => navigate('/channels/@me/admin') },
              { key: 'mod', icon: <ShieldAlert size={19} />, label: t('mod.title'), onClick: () => navigate('/channels/@me/moderation') },
              { key: 'payouts', icon: <Wallet size={19} />, label: t('po.admin'), onClick: () => navigate('/channels/@me/payouts') },
            ],
          },
        ]
      : []),
  ];
  const needle = q.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, items: needle ? g.items.filter((i) => `${i.label} ${i.sub ?? ''} ${g.title}`.toLowerCase().includes(needle)) : g.items })).filter((g) => g.items.length);
  const langMatch = !needle || `${t('us.language')} english العربية language لغة`.toLowerCase().includes(needle);
  return (
    <div className="phone-page st-page">
      <header className="page-head st-head">
        <button type="button" className="vp-round" aria-label={t('c.back')} onClick={() => history.back()}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <h1>{t('st.title')}</h1>
        <span />
      </header>

      <label className="ex-search st-search">
        <Search size={18} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('st.search')} aria-label={t('st.search')} dir="auto" />
      </label>

      {!needle ? (
        <>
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
          <button type="button" className="st-premium" onClick={() => navigate('/channels/@me/premium')}>
            <span className="st-premium-ic" aria-hidden>
              <Crown size={22} />
            </span>
            <span className="st-text">
              <strong>{t('pr.title')}</strong>
              <small>{me?.premium ? t('pr.youHave') : t('pr.short')}</small>
            </span>
            <ChevronRight size={20} className="st-chev flip-rtl" aria-hidden />
          </button>
        </>
      ) : null}

      {shown.map((g) => (
        <Group key={g.title} title={g.title}>
          {g.items.map((i) => (
            <Row key={i.key} icon={i.icon} label={i.label} sub={i.sub} onClick={i.onClick} end={i.end} danger={i.danger} />
          ))}
        </Group>
      ))}

      {langMatch ? (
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
      ) : null}

      {!shown.length && !langMatch ? <p className="vp-empty">{t('st.noMatch')}</p> : null}

      {!needle ? (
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
      ) : null}
    </div>
  );
}
