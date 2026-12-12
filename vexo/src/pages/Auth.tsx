import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Logo } from '../components/Avatar';
import { Button, Field } from '../components/ui';
import { createProfile, isUsernameFree, loginEmail, loginGoogle, registerEmail, sendReset, suggestUsername } from '../data/api';
import { useSession } from '../data/session';
import { normalizeUsername, USERNAME_RE } from '../lib/ids';
import { useT, type Key } from '../lib/i18n';
import { setPref, prefs } from '../lib/prefs';
import { isNative, startNativeGoogle } from '../lib/native';
import { navigate } from '../lib/router';

function authError(e: unknown): Key {
  const code = (e as { code?: string; message?: string })?.code ?? (e as Error)?.message ?? '';
  if (code === 'username-taken') return 'auth.err.usernameTaken';
  if (code === 'username-format') return 'auth.err.usernameFormat';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code)) return 'auth.err.invalid';
  if (/email-already-in-use/.test(code)) return 'auth.err.emailInUse';
  if (/weak-password/.test(code)) return 'auth.err.weak';
  if (/invalid-email|missing-email/.test(code)) return 'auth.err.email';
  if (/popup-closed|cancelled-popup/.test(code)) return 'auth.err.popup';
  if (/unauthorized-domain/.test(code)) return 'auth.err.domain';
  if (/account-exists-with-different-credential/.test(code)) return 'auth.err.otherMethod';
  if (/popup-blocked/.test(code)) return 'auth.err.blocked';
  if (/internal-error|invalid-api-key|app-not-authorized/.test(code)) return 'auth.err.setup';
  if (/network-request-failed/.test(code)) return 'auth.err.network';
  if (/too-many-requests/.test(code)) return 'auth.err.tooMany';
  if (/operation-not-allowed|configuration-not-found/.test(code)) return 'auth.err.provider';
  if (code) console.warn('Sign-in failed:', code);
  return 'c.error';
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function AuthFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const locale = prefs.use((p) => p.locale);
  return (
    <div className="auth">
      <div className="auth-art" aria-hidden>
        <i />
        <i />
      </div>
      <header className="auth-top">
        <a href="/" className="auth-brand" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
          <Logo size={30} wordmark />
        </a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPref('locale', locale === 'ar' ? 'en' : 'ar')}>
          {locale === 'ar' ? 'English' : 'العربية'}
        </button>
      </header>
      <main className="auth-card">{children}</main>
      <footer className="auth-foot">{t('brand.by')}</footer>
    </div>
  );
}

export function useRedirectWhenReady(enabled = true) {
  const s = useSession();
  useEffect(() => {
    if (enabled && s.phase === 'ready') {
      const next = new URLSearchParams(window.location.search).get('next');
      navigate(next && next.startsWith('/') ? next : '/channels/@me', { replace: true });
    }
  }, [s.phase, enabled]);
  return s;
}

export function GoogleButton({ onError }: { onError: (k: Key) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  return (
    <>
    <Button
      variant="secondary"
      block
      size="lg"
      loading={busy}
      onClick={async () => {
        if (isNative) {
          setWaiting(true);
          startNativeGoogle();
          return;
        }
        setBusy(true);
        try {
          await loginGoogle();
        } catch (e) {
          onError(authError(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <GoogleMark />
      {t('auth.google')}
    </Button>
    {waiting ? <p className="field-hint auth-google-wait">{t('auth.googleWait')}</p> : null}
    </>
  );
}

function nextQuery() {
  const n = new URLSearchParams(window.location.search).get('next');
  return n ? `?next=${encodeURIComponent(n)}` : '';
}

export function LoginPage() {
  const t = useT();
  useRedirectWhenReady();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await loginEmail(email, password);
    } catch (e2) {
      setErr(authError(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame>
      <h1 className="auth-title">{t('auth.welcome')}</h1>
      <p className="auth-sub">{t('auth.welcomeSub')}</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label={t('auth.email')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required dir="ltr" data-autofocus autoFocus />
        <Field label={t('auth.password')} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required dir="ltr" />
        <a href="/reset" className="auth-link auth-forgot" onClick={(e) => { e.preventDefault(); navigate('/reset'); }}>
          {t('auth.forgot')}
        </a>
        {err ? <p className="form-error" role="alert">{t(err)}</p> : null}
        <Button type="submit" block size="lg" loading={busy} disabled={!email || !password}>
          {t('auth.login')}
        </Button>
      </form>
      <div className="auth-or"><span>{t('c.or')}</span></div>
      <GoogleButton onError={setErr} />
      <p className="auth-switch">
        {t('auth.needAccount')}{' '}
        <a href={`/register${nextQuery()}`} className="auth-link" onClick={(e) => { e.preventDefault(); navigate(`/register${nextQuery()}`); }}>
          {t('auth.signUpLink')}
        </a>
      </p>
    </AuthFrame>
  );
}

function UsernameField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string | null }) {
  const t = useT();
  const [free, setFree] = useState<boolean | null>(null);
  useEffect(() => {
    setFree(null);
    const v = normalizeUsername(value);
    if (!USERNAME_RE.test(v)) return;
    const id = setTimeout(() => isUsernameFree(v).then(setFree).catch(() => setFree(null)), 350);
    return () => clearTimeout(id);
  }, [value]);
  const v = normalizeUsername(value);
  const formatBad = value.length > 0 && !USERNAME_RE.test(v);
  return (
    <Field
      label={t('auth.username')}
      value={value}
      onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s/g, '_'))}
      autoComplete="username"
      spellCheck={false}
      dir="ltr"
      lead="@"
      maxLength={32}
      error={error ?? (formatBad ? t('auth.err.usernameFormat') : free === false ? t('auth.err.usernameTaken') : null)}
      hint={t('auth.usernameHint')}
    />
  );
}

export function RegisterPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [touchedUser, setTouchedUser] = useState(false);
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  // Enter the app only once the server has confirmed the new profile.
  useRedirectWhenReady(!busy);
  useEffect(() => {
    if (!touchedUser && displayName) setUsername(suggestUsername(displayName));
  }, [displayName, touchedUser]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!displayName.trim()) return setErr('auth.err.displayName');
    if (!USERNAME_RE.test(normalizeUsername(username))) return setErr('auth.err.usernameFormat');
    if (password.length < 6) return setErr('auth.err.weak');
    setBusy(true);
    try {
      await registerEmail(email, password, displayName, username);
    } catch (e2) {
      setErr(authError(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame>
      <h1 className="auth-title">{t('auth.create')}</h1>
      <p className="auth-sub">{t('auth.createSub')}</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label={t('auth.email')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoFocus />
        <Field label={t('auth.displayName')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} autoComplete="nickname" hint={t('auth.displayNameHint')} />
        <UsernameField value={username} onChange={(v) => { setTouchedUser(true); setUsername(v); }} error={null} />
        <Field label={t('auth.password')} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" minLength={6} />
        {err ? <p className="form-error" role="alert">{t(err)}</p> : null}
        <Button type="submit" block size="lg" loading={busy} disabled={!email || !password || !displayName || !username}>
          {t('auth.register')}
        </Button>
      </form>
      <div className="auth-or"><span>{t('c.or')}</span></div>
      <GoogleButton onError={setErr} />
      <p className="auth-switch">
        {t('auth.haveAccount')}{' '}
        <a href={`/login${nextQuery()}`} className="auth-link" onClick={(e) => { e.preventDefault(); navigate(`/login${nextQuery()}`); }}>
          {t('auth.logInLink')}
        </a>
      </p>
    </AuthFrame>
  );
}

export function ResetPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame>
      <h1 className="auth-title">{t('auth.resetTitle')}</h1>
      <p className="auth-sub">{t('auth.resetSub')}</p>
      {sent ? (
        <p className="form-success" role="status">{t('auth.resetSent')}</p>
      ) : (
        <form
          className="auth-form"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              await sendReset(email);
              setSent(true);
            } catch (e2) {
              setErr(authError(e2));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t('auth.email')} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoFocus />
          {err ? <p className="form-error" role="alert">{t(err)}</p> : null}
          <Button type="submit" block size="lg" loading={busy} disabled={!email}>
            {t('auth.resetSend')}
          </Button>
        </form>
      )}
      <p className="auth-switch">
        <a href="/login" className="auth-link" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>
          {t('c.back')}
        </a>
      </p>
    </AuthFrame>
  );
}

/** Shown when someone is signed in (e.g. with Google) but has no Vexo profile yet. */
export function FinishProfilePage() {
  const t = useT();
  const s = useSession();
  const [displayName, setDisplayName] = useState(s.user?.displayName ?? '');
  const [username, setUsername] = useState(suggestUsername(s.user?.displayName || s.user?.email?.split('@')[0] || ''));
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame>
      <h1 className="auth-title">{t('auth.finishTitle')}</h1>
      <p className="auth-sub">{t('auth.finishSub')}</p>
      <form
        className="auth-form"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          if (!displayName.trim()) return setErr('auth.err.displayName');
          setBusy(true);
          try {
            await createProfile(s.user!.uid, displayName, username);
          } catch (e2) {
            setErr(authError(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('auth.displayName')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} autoFocus />
        <UsernameField value={username} onChange={setUsername} error={null} />
        {err ? <p className="form-error" role="alert">{t(err)}</p> : null}
        <Button type="submit" block size="lg" loading={busy}>
          {t('c.continue')}
        </Button>
      </form>
    </AuthFrame>
  );
}
