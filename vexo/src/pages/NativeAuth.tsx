import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { useState } from 'react';
import { Button } from '../components/ui';
import { auth } from '../firebase';
import { useT, type Key } from '../lib/i18n';
import { AuthFrame } from './Auth';

/**
 * Opened in Safari or Chrome by the Vexo phone app: Google does not allow sign-in
 * inside embedded web views. After signing in, the Google tokens go back to the
 * app through the vexo:// link, together with the state the app sent.
 */
export function NativeAuthPage() {
  const t = useT();
  const params = new URLSearchParams(window.location.search);
  const state = params.get('state') ?? '';
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = /^[A-Za-z0-9]{12,64}$/.test(state);

  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (!cred?.idToken) throw new Error('no-token');
      const q = new URLSearchParams({ state, id_token: cred.idToken, access_token: cred.accessToken ?? '' });
      const url = `vexo://auth?${q.toString()}`;
      // The browser does not need to stay signed in; the app signs in with these tokens.
      await signOut(auth).catch(() => {});
      setLink(url);
      window.location.href = url;
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setErr(/popup-closed|cancelled/.test(code) ? 'auth.err.popup' : /operation-not-allowed/.test(code) ? 'auth.err.provider' : 'c.error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <h1 className="auth-title">{t('auth.google')}</h1>
      <p className="auth-sub">{link ? t('auth.googleDone') : t('auth.googleApp')}</p>
      <div className="auth-form">
        {!valid ? (
          <p className="form-error">{t('c.error')}</p>
        ) : link ? (
          <a className="btn btn-primary btn-lg btn-block" href={link}>
            {t('auth.backToApp')}
          </a>
        ) : (
          <Button block size="lg" loading={busy} onClick={go}>
            {t('auth.google')}
          </Button>
        )}
        {err ? <p className="form-error" role="alert">{t(err)}</p> : null}
      </div>
    </AuthFrame>
  );
}
