// The first screen on a phone when you are signed out: the logo over moving footage,
// "Connect • Share • Belong", and Get started / Log in / Continue with Google.
import { useState } from 'react';
import { Logo } from '../components/Avatar';
import { useT, type Key } from '../lib/i18n';
import { prefs, setPref } from '../lib/prefs';
import { navigate } from '../lib/router';
import { GoogleButton, useRedirectWhenReady } from './Auth';

const CLIPS = ['storm', 'lion', 'eagle', 'wolf', 'tiger'];

export function WelcomePage() {
  const t = useT();
  useRedirectWhenReady();
  const locale = prefs.use((p) => p.locale);
  const [err, setErr] = useState<Key | null>(null);
  const [clip] = useState(() => CLIPS[Math.floor(Math.random() * CLIPS.length)]);
  const next = window.location.search;
  return (
    <div className="wel">
      <video className="wel-bg" src={`/fx/${clip}.mp4`} poster={`/fx/${clip}.jpg`} autoPlay muted loop playsInline aria-hidden />
      <div className="wel-shade" aria-hidden />
      <button type="button" className="wel-lang" onClick={() => setPref('locale', locale === 'ar' ? 'en' : 'ar')}>
        {locale === 'ar' ? 'English' : 'العربية'}
      </button>
      <div className="wel-brand">
        <span className="wel-logo">
          <Logo size={84} />
        </span>
        <h1 className="wel-name">VIBE</h1>
        <p className="wel-tag">{t('wel.tag')}</p>
      </div>
      <div className="wel-actions">
        <button type="button" className="wel-primary" onClick={() => navigate(`/register${next}`)}>
          {t('wel.start')}
        </button>
        <button type="button" className="wel-secondary" onClick={() => navigate(`/login${next}`)}>
          {t('auth.login')}
        </button>
        <div className="wel-google">
          <GoogleButton onError={setErr} />
        </div>
        {err ? (
          <p className="form-error" role="alert">
            {t(err)}
          </p>
        ) : null}
        <p className="wel-legal">{t('wel.legal')}</p>
      </div>
    </div>
  );
}
