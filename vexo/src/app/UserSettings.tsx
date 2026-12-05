import { X } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar, ImagePick, Logo } from '../components/Avatar';
import { Aura, auraOf, BannerArt, nameColorOf, nameFxOf, themeVars } from '../components/Cosmetics';
import { Button, confirmDialog, Field, Kbd, Modal, Switch, TextArea, toast, toastError } from '../components/ui';
import { avatarFromFile, bannerFromFile, changePassword, changeUsername, deleteAccount, logout, updateProfile } from '../data/api';
import { session, useMe } from '../data/session';
import { auth } from '../firebase';
import { useT, type Key } from '../lib/i18n';
import { ACCENTS, prefs, setPref, type Theme } from '../lib/prefs';
import { isNative, notificationPermission, platform, requestNotificationPermission } from '../lib/native';
import { disablePush, enablePush, PUSH_URL, usePush } from '../lib/push';
import { navigate } from '../lib/router';
import { closeOverlay } from './state';
import { FocusTab } from './Focus';
import { GamesInput, ProfileExtras } from './ProfilePlus';

export function SettingsFrame({
  nav,
  active,
  onNav,
  children,
  footer,
}: {
  nav: { id: string; label: string; danger?: boolean; group?: string; onSelect?: () => void }[];
  active: string;
  onNav: (id: string) => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT();
  const [mobileList, setMobileList] = useState(true);
  let lastGroup: string | undefined;
  return (
    <Modal open onClose={closeOverlay} bare size="full" className="settings-modal">
      <div className={mobileList ? 'settings is-list' : 'settings is-content'}>
        <nav className="settings-nav" aria-label={t('us.title')}>
          <div className="settings-nav-inner">
            {nav.map((n) => {
              const head = n.group && n.group !== lastGroup ? <h3 className="settings-group">{n.group}</h3> : null;
              lastGroup = n.group;
              return (
                <div key={n.id}>
                  {head}
                  <button
                    type="button"
                    className={['settings-nav-item', active === n.id && 'is-active', n.danger && 'is-danger'].filter(Boolean).join(' ')}
                    aria-current={active === n.id ? 'page' : undefined}
                    onClick={() => {
                      if (n.onSelect) return n.onSelect();
                      onNav(n.id);
                      setMobileList(false);
                    }}
                  >
                    {n.label}
                  </button>
                </div>
              );
            })}
          </div>
        </nav>
        <main className="settings-main">
          <div className="settings-content">
            <button type="button" className="btn btn-ghost btn-sm mobile-only settings-back" onClick={() => setMobileList(true)}>
              {t('c.back')}
            </button>
            {children}
          </div>
          {footer}
        </main>
        <div className="settings-close">
          <button type="button" className="settings-x" onClick={closeOverlay} aria-label={t('c.close')}>
            <X size={20} />
          </button>
          <span aria-hidden>ESC</span>
        </div>
      </div>
    </Modal>
  );
}

export function SaveBar({ show, onReset, onSave, busy }: { show: boolean; onReset: () => void; onSave: () => void; busy?: boolean }) {
  const t = useT();
  if (!show) return null;
  return (
    <div className="save-bar" role="region" aria-live="polite">
      <span>{t('us.unsaved')}</span>
      <div className="save-bar-actions">
        <Button variant="ghost" size="sm" onClick={onReset}>
          {t('c.reset')}
        </Button>
        <Button variant="success" size="sm" loading={busy} onClick={onSave}>
          {t('c.save')}
        </Button>
      </div>
    </div>
  );
}

const BANNERS = ['#3b4a5a', '#2f4f6b', '#24524a', '#3b5a2f', '#6b5a2f', '#6b3f2f', '#6b2f45', '#4a3b5a', '#1f2a33', '#ff8a4c'];

export function UserSettings({ tab }: { tab?: string }) {
  const t = useT();
  const [active, setActive] = useState(tab ?? 'account');
  const nav = [
    { id: 'account', label: t('us.account'), group: t('us.title') },
    { id: 'profile', label: t('us.profile'), group: t('us.title') },
    { id: 'appearance', label: t('us.appearance'), group: 'VIBE' },
    { id: 'language', label: t('us.language'), group: 'VIBE' },
    { id: 'notifications', label: t('us.notifications'), group: 'VIBE' },
    { id: 'focus', label: t('focus.title'), group: 'VIBE' },
    { id: 'keybinds', label: t('us.keybinds'), group: 'VIBE' },
    { id: 'about', label: t('us.about'), group: 'VIBE' },
    {
      id: 'logout',
      label: t('us.logout'),
      danger: true,
      onSelect: async () => {
        if (await confirmDialog({ title: t('us.logout'), body: t('us.logoutConfirm'), danger: true, confirmLabel: t('us.logout') })) {
          closeOverlay();
          await logout();
          navigate('/login');
        }
      },
    },
  ];
  return (
    <SettingsFrame nav={nav} active={active} onNav={setActive}>
      {active === 'account' ? <AccountTab onEditProfile={() => setActive('profile')} /> : null}
      {active === 'profile' ? <ProfileTab /> : null}
      {active === 'appearance' ? <AppearanceTab /> : null}
      {active === 'language' ? <LanguageTab /> : null}
      {active === 'notifications' ? <NotificationsTab /> : null}
      {active === 'focus' ? <FocusTab /> : null}
      {active === 'keybinds' ? <KeybindsTab /> : null}
      {active === 'about' ? <AboutTab /> : null}
    </SettingsFrame>
  );
}

function AccountTab({ onEditProfile }: { onEditProfile: () => void }) {
  const t = useT();
  const me = useMe();
  const user = session.use((s) => s.user);
  const [editUser, setEditUser] = useState(false);
  const [username, setUsername] = useState(me?.username ?? '');
  const [userErr, setUserErr] = useState<string | null>(null);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [delPw, setDelPw] = useState('');
  const isPassword = !!user?.providerData.some((p) => p.providerId === 'password');
  if (!me) return null;
  return (
    <section>
      <h2 className="settings-title">{t('us.account')}</h2>
      <div className="account-card" style={{ '--banner': me.bannerColor } as CSSProperties}>
        <div className="account-banner">{me.banner ? <img src={me.banner} alt="" /> : null}</div>
        <div className="account-head">
          <Avatar user={me} size={80} status />
          <strong className="account-name">{me.displayName}</strong>
          <Button size="sm" onClick={onEditProfile}>
            {t('pf.editProfile')}
          </Button>
        </div>
        <dl className="account-fields">
          <div className="account-field">
            <dt>{t('us.username')}</dt>
            {editUser ? (
              <dd>
                <form
                  className="inline-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy('user');
                    setUserErr(null);
                    try {
                      await changeUsername(username);
                      setEditUser(false);
                      toast(t('c.saved'), 'success');
                    } catch (err) {
                      const m = (err as Error).message;
                      setUserErr(m === 'username-taken' ? t('auth.err.usernameTaken') : m === 'username-format' ? t('auth.err.usernameFormat') : t('c.error'));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  <Field value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} lead="@" dir="ltr" error={userErr} autoFocus maxLength={32} aria-label={t('us.username')} />
                  <Button variant="ghost" size="sm" onClick={() => setEditUser(false)}>
                    {t('c.cancel')}
                  </Button>
                  <Button type="submit" size="sm" loading={busy === 'user'}>
                    {t('c.save')}
                  </Button>
                </form>
              </dd>
            ) : (
              <dd className="account-value">
                <span dir="ltr">@{me.username}</span>
                <Button variant="secondary" size="sm" onClick={() => setEditUser(true)}>
                  {t('us.editField')}
                </Button>
              </dd>
            )}
          </div>
          <div className="account-field">
            <dt>{t('us.email')}</dt>
            <dd className="account-value">
              <span dir="ltr">{user?.email ?? '—'}</span>
            </dd>
          </div>
        </dl>
      </div>

      <h3 className="settings-sub">{t('us.changePassword')}</h3>
      {isPassword ? (
        <form
          className="stack narrow"
          onSubmit={async (e) => {
            e.preventDefault();
            if (next.length < 6) return setPwErr(t('auth.err.weak'));
            setBusy('pw');
            setPwErr(null);
            try {
              await changePassword(cur, next);
              setCur('');
              setNext('');
              toast(t('us.passwordChanged'), 'success');
            } catch (err) {
              const code = (err as { code?: string }).code ?? '';
              setPwErr(/wrong-password|invalid-credential/.test(code) ? t('auth.err.invalid') : t('c.error'));
            } finally {
              setBusy(null);
            }
          }}
        >
          <Field label={t('us.currentPassword')} type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" dir="ltr" />
          <Field label={t('us.newPassword')} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" dir="ltr" error={pwErr} />
          <div>
            <Button type="submit" loading={busy === 'pw'} disabled={!cur || !next}>
              {t('us.changePassword')}
            </Button>
          </div>
        </form>
      ) : (
        <p className="muted">{t('us.googleAccount')}</p>
      )}

      <div className="danger-zone">
        <h3 className="settings-sub">{t('us.deleteAccount')}</h3>
        <p className="muted">{t('us.deleteAccountSub')}</p>
        <div className="stack narrow">
          <Field label={t('us.deleteAccountConfirm')} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={me.username} dir="ltr" />
          {isPassword ? <Field label={t('us.currentPassword')} type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} dir="ltr" /> : null}
          <div>
            <Button
              variant="danger"
              disabled={confirmName !== me.username || (isPassword && !delPw)}
              loading={busy === 'del'}
              onClick={async () => {
                setBusy('del');
                try {
                  await deleteAccount(isPassword ? delPw : undefined);
                  closeOverlay();
                  navigate('/');
                } catch (err) {
                  if ((err as Error).message === 'owns-servers') toast(t('us.ownsServers'), 'error');
                  else if (/requires-recent-login/.test((err as { code?: string }).code ?? '')) {
                    toast(t('auth.err.invalid'), 'error');
                  } else toastError(err);
                } finally {
                  setBusy(null);
                }
              }}
            >
              {t('us.deleteAccount')}
            </Button>
          </div>
        </div>
      </div>
      <p className="settings-foot muted" dir="ltr">
        {auth.currentUser?.uid}
      </p>
    </section>
  );
}

function ProfileTab() {
  const t = useT();
  const me = useMe();
  const initial = me ? { displayName: me.displayName, pronouns: me.pronouns, location: me.location, website: me.website, about: me.about, avatar: me.avatar, banner: me.banner, bannerColor: me.bannerColor, games: me.games } : null;
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!draft && initial) setDraft(initial);
  }, [initial, draft]);
  if (!me || !draft || !initial) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft({ ...draft, [k]: v });
  const preview = { ...me, ...draft };
  return (
    <section className="profile-editor">
      <h2 className="settings-title">{t('us.profile')}</h2>
      <div className="profile-editor-grid">
        <div className="stack">
          <Field label={t('us.displayName')} value={draft.displayName} onChange={(e) => set('displayName', e.target.value)} maxLength={32} />
          <Field label={t('us.pronouns')} value={draft.pronouns} onChange={(e) => set('pronouns', e.target.value)} maxLength={40} placeholder={t('us.pronounsPlaceholder')} />
          <Field label={t('vp.location')} value={draft.location} onChange={(e) => set('location', e.target.value)} maxLength={60} placeholder={t('vp.locationPh')} />
          <Field label={t('vp.website')} value={draft.website} onChange={(e) => set('website', e.target.value)} maxLength={120} placeholder="vibe.app/you" />
          <div className="field">
            <span className="field-label">{t('us.avatar')}</span>
            <ImagePick value={draft.avatar} shape="circle" size={80} label={t('us.changeAvatar')} onPick={async (f) => set('avatar', await avatarFromFile(f).catch(() => draft.avatar))} onClear={() => set('avatar', null)} />
          </div>
          <div className="field">
            <span className="field-label">{t('us.bannerColor')}</span>
            <div className="swatches" role="radiogroup" aria-label={t('us.bannerColor')}>
              {BANNERS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={draft.bannerColor === c} className={draft.bannerColor === c ? 'swatch is-on' : 'swatch'} style={{ '--c': c } as CSSProperties} onClick={() => set('bannerColor', c)} aria-label={c} />
              ))}
              <label className="swatch swatch-custom" style={{ '--c': draft.bannerColor } as CSSProperties}>
                <input type="color" value={draft.bannerColor} onChange={(e) => set('bannerColor', e.target.value)} aria-label={t('us.bannerColor')} />
              </label>
            </div>
          </div>
          <div className="field">
            <span className="field-label">{t('us.bannerImage')}</span>
            <ImagePick value={draft.banner} shape="wide" size={240} label={t('us.bannerImage')} onPick={async (f) => set('banner', await bannerFromFile(f).catch(() => draft.banner))} onClear={() => set('banner', null)} />
          </div>
          <TextArea label={t('pf.about')} value={draft.about} onChange={(e) => set('about', e.target.value)} maxLength={400} count={400} rows={4} placeholder={t('us.about.placeholder')} dir="auto" />
          <GamesInput value={draft.games} onChange={(v) => set('games', v)} />
        </div>
        <div className="profile-preview">
          <span className="field-label">{t('us.preview')}</span>
          <div
            className={['profile', (themeVars(me) || auraOf(me)) && 'has-theme', auraOf(me) && 'has-aura'].filter(Boolean).join(' ')}
            style={{ '--banner': preview.bannerColor, ...themeVars(me), ...auraOf(me)?.style } as CSSProperties}
          >
            <Aura user={me} />
            <div className="profile-banner">
              <BannerArt user={me} image={preview.banner} />
            </div>
            <div className="profile-top">
              <span className="profile-avatar">
                <Avatar user={preview} size={84} status />
              </span>
            </div>
            <div className="profile-body">
              <h3 className={['profile-name', nameFxOf(me)].filter(Boolean).join(' ')} style={nameColorOf(me) ? { color: nameColorOf(me) } : undefined}>
                {preview.displayName || me.username}
              </h3>
              <p className="profile-username">
                {me.username}
                {preview.pronouns ? <span className="profile-pronouns"> · {preview.pronouns}</span> : null}
              </p>
              <ProfileExtras user={preview} />
              {preview.about ? (
                <section className="profile-section">
                  <h4>{t('pf.about')}</h4>
                  <p className="profile-about" dir="auto">
                    {preview.about}
                  </p>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <SaveBar
        show={dirty}
        busy={busy}
        onReset={() => setDraft(initial)}
        onSave={async () => {
          if (!draft.displayName.trim()) return toast(t('auth.err.displayName'), 'error');
          setBusy(true);
          try {
            await updateProfile({ ...draft, displayName: draft.displayName.trim() });
            setDraft(null);
            toast(t('c.saved'), 'success');
          } catch (e) {
            toastError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </section>
  );
}

function AppearanceTab() {
  const t = useT();
  const p = prefs.use();
  const themes: { id: Theme; label: Key }[] = [
    { id: 'dark', label: 'us.theme.dark' },
    { id: 'light', label: 'us.theme.light' },
    { id: 'midnight', label: 'us.theme.midnight' },
  ];
  return (
    <section>
      <h2 className="settings-title">{t('us.appearance')}</h2>
      <h3 className="settings-sub">{t('us.theme')}</h3>
      <div className="theme-picks" role="radiogroup" aria-label={t('us.theme')}>
        {themes.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={p.theme === x.id} className={p.theme === x.id ? 'theme-pick is-on' : 'theme-pick'} onClick={() => setPref('theme', x.id)}>
            <span className={`theme-swatch theme-swatch-${x.id}`} aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span>{t(x.label)}</span>
          </button>
        ))}
      </div>
      <h3 className="settings-sub">{t('us.accent')}</h3>
      <div className="accent-picks" role="radiogroup" aria-label={t('us.accent')}>
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={p.accent === a.id}
            aria-label={t(`us.accent.${a.id}` as Key)}
            title={t(`us.accent.${a.id}` as Key)}
            className={p.accent === a.id ? 'accent-pick is-on' : 'accent-pick'}
            style={{ '--swatch': a.color } as CSSProperties}
            onClick={() => setPref('accent', a.id)}
          />
        ))}
      </div>
      <h3 className="settings-sub">{t('us.display')}</h3>
      <div className="radio-cards" role="radiogroup" aria-label={t('us.display')}>
        {[
          { v: false, label: t('us.cozy'), sub: t('us.cozySub') },
          { v: true, label: t('us.compact'), sub: t('us.compactSub') },
        ].map((o) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={p.compact === o.v} className={p.compact === o.v ? 'radio-card is-on' : 'radio-card'} onClick={() => setPref('compact', o.v)}>
            <span>
              <strong>{o.label}</strong>
              <small>{o.sub}</small>
            </span>
          </button>
        ))}
      </div>
      <h3 className="settings-sub">{t('us.fontSize')}</h3>
      <div className="range-row">
        <input type="range" min={0.875} max={1.25} step={0.0625} value={p.fontScale} onChange={(e) => setPref('fontScale', Number(e.target.value))} aria-label={t('us.fontSize')} />
        <output>{Math.round(p.fontScale * 15)}px</output>
      </div>
      <div className="settings-switches">
        <Switch checked={p.reduceMotion} onChange={(v) => setPref('reduceMotion', v)} label={t('us.reduceMotion')} sub={t('us.reduceMotionSub')} />
      </div>
    </section>
  );
}

function LanguageTab() {
  const t = useT();
  const locale = prefs.use((p) => p.locale);
  return (
    <section>
      <h2 className="settings-title">{t('us.language')}</h2>
      <p className="muted">{t('us.languageSub')}</p>
      <div className="radio-cards lang-cards" role="radiogroup" aria-label={t('us.language')}>
        {[
          { id: 'en' as const, label: 'English', native: 'English' },
          { id: 'ar' as const, label: 'العربية', native: 'Arabic' },
        ].map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={locale === l.id} lang={l.id} className={locale === l.id ? 'radio-card is-on' : 'radio-card'} onClick={() => setPref('locale', l.id)}>
            <span>
              <strong>{l.label}</strong>
              <small>{l.native}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Notifications that arrive while Vexo is closed (push), for this phone or browser. */
function PushSwitch() {
  const t = useT();
  const state = usePush();
  const [busy, setBusy] = useState(false);
  if (state === 'unavailable') return null;
  const sub =
    state === 'install' ? t('push.install') : state === 'denied' ? t(isNative ? 'us.phoneDenied' : 'push.denied') : state === 'on' ? t('push.onSub') : t('push.sub');
  return (
    <Switch
      checked={state === 'on'}
      disabled={busy || state === 'install' || state === 'denied'}
      onChange={async (v) => {
        setBusy(true);
        try {
          const s = v ? await enablePush() : await disablePush();
          if (v && s === 'off') toast(t('push.failed'), 'error');
        } catch (e) {
          toastError(e);
        } finally {
          setBusy(false);
        }
      }}
      label={t('push.title')}
      sub={sub}
    />
  );
}

function PhoneNotifications() {
  const t = useT();
  const push = usePush();
  const [state, setState] = useState<'granted' | 'denied' | 'prompt' | null>(null);
  useEffect(() => {
    notificationPermission().then(setState);
  }, []);
  return (
    <div className="phone-notify">
      <div className="switch-text">
        <p className="switch-label">{t('us.phone')}</p>
        <p className="switch-sub">{state === 'granted' ? t('us.phoneOn') : state === 'denied' ? t('us.phoneDenied') : ''}</p>
        {push === 'unavailable' ? <p className="switch-sub">{t(platform === 'android' ? 'us.phoneClosedAndroid' : 'us.phoneClosed')}</p> : null}
        {platform === 'ios' && PUSH_URL ? <p className="switch-sub">{t('push.iosApp')}</p> : null}
      </div>
      {state === 'prompt' ? (
        <Button onClick={async () => setState((await requestNotificationPermission()) ? 'granted' : await notificationPermission())}>{t('us.phoneAllow')}</Button>
      ) : null}
    </div>
  );
}

function NotificationsTab() {
  const t = useT();
  const p = prefs.use();
  const supported = typeof Notification !== 'undefined';
  const denied = supported && Notification.permission === 'denied';
  if (isNative) {
    return (
      <section>
        <h2 className="settings-title">{t('us.notifications')}</h2>
        <PhoneNotifications />
        <div className="settings-switches">
          <PushSwitch />
        </div>
      </section>
    );
  }
  return (
    <section>
      <h2 className="settings-title">{t('us.notifications')}</h2>
      <div className="settings-switches">
        <Switch
          checked={p.notifyDesktop && supported && Notification.permission === 'granted'}
          disabled={!supported || denied}
          onChange={async (v) => {
            if (v && Notification.permission !== 'granted') {
              const r = await Notification.requestPermission();
              if (r !== 'granted') return;
            }
            setPref('notifyDesktop', v);
          }}
          label={t('us.desktop')}
          sub={denied ? t('us.desktopBlocked') : t('us.desktopSub')}
        />
        <PushSwitch />
        <Switch checked={p.notifySound} onChange={(v) => setPref('notifySound', v)} label={t('us.sounds')} sub={t('us.soundsSub')} />
      </div>
    </section>
  );
}

function KeybindsTab() {
  const t = useT();
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const rows: [Key, ReactNode][] = [
    ['kb.switcher', <><Kbd>{mod}</Kbd> <Kbd>K</Kbd></>],
    ['kb.send', <Kbd>Enter</Kbd>],
    ['kb.newline', <><Kbd>Shift</Kbd> <Kbd>Enter</Kbd></>],
    ['kb.editLast', <Kbd>↑</Kbd>],
    ['kb.cancel', <Kbd>Esc</Kbd>],
  ];
  return (
    <section>
      <h2 className="settings-title">{t('us.keybinds')}</h2>
      <dl className="keybinds">
        {rows.map(([k, keys]) => (
          <div key={k} className="keybind">
            <dt>{t(k)}</dt>
            <dd>{keys}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function AboutTab() {
  const t = useT();
  return (
    <section className="about">
      <Logo size={56} />
      <h2 className="settings-title">VIBE</h2>
      <p>{t('us.aboutBody')}</p>
      <dl className="about-meta">
        <div>
          <dt>{t('us.developer')}</dt>
          <dd>Mujahid</dd>
        </div>
        <div>
          <dt>{t('us.version')}</dt>
          <dd>1.0.0</dd>
        </div>
      </dl>
    </section>
  );
}
