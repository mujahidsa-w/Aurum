import { useEffect } from 'react';
import { Logo } from '../components/Avatar';
import { Button, Layers } from '../components/ui';
import { useSession } from '../data/session';
import { useT } from '../lib/i18n';
import { initNative, isNative } from '../lib/native';
import { initFeel } from '../lib/feel';
import { initPush, isStandalone } from '../lib/push';
import { navigate, parseRoute, usePath } from '../lib/router';
import { FinishProfilePage, LoginPage, RegisterPage, ResetPage } from '../pages/Auth';
import { InvitePage } from '../pages/Invite';
import { NativeAuthPage } from '../pages/NativeAuth';
import { Landing } from '../pages/Landing';
import { WelcomePage } from '../pages/Welcome';
import { Shell } from './Shell';

export function Splash() {
  return (
    <div className="splash" role="status" aria-label="VIBE">
      <div className="splash-mark">
        <Logo size={88} />
      </div>
      <div className="splash-word">VIBE</div>
      <div className="splash-bar">
        <i />
      </div>
    </div>
  );
}

function NotFound() {
  const t = useT();
  return (
    <div className="splash">
      <Logo size={44} />
      <p className="splash-text">{t('err.notFound')}</p>
      <Button onClick={() => navigate('/')}>{t('sv.goHome')}</Button>
    </div>
  );
}

export function App() {
  const path = usePath();
  const route = parseRoute(path);
  const s = useSession();

  useEffect(() => {
    initFeel();
    initNative((to) => navigate(to));
    initPush((to) => navigate(to));
    // Opened from the iPhone/Android Home Screen: lay out like the app (safe areas, no zoom).
    if (isStandalone()) document.documentElement.classList.add('is-native');
  }, []);

  // The app opens straight into Vexo; the landing page is for the website.
  useEffect(() => {
    if ((isNative || isStandalone()) && route.name === 'landing') navigate('/channels/@me', { replace: true });
  }, [route.name]);

  const needsAuth = route.name === 'home' || route.name === 'server' || route.name === 'discover';
  useEffect(() => {
    // Phones get the VIBE welcome screen first; computers go straight to logging in.
    const phone = isNative || isStandalone() || window.matchMedia('(max-width: 760px)').matches;
    if (needsAuth && s.phase === 'signedOut') navigate(`${phone ? '/welcome' : '/login'}?next=${encodeURIComponent(path)}`, { replace: true });
  }, [needsAuth, s.phase, path]);

  let page: React.ReactNode;
  if (route.name === 'nativeAuth') page = <NativeAuthPage />;
  else if (route.name === 'landing') page = <Landing />;
  else if (route.name === 'invite') page = s.phase === 'needsProfile' ? <FinishProfilePage /> : <InvitePage code={route.code} />;
  else if (s.phase === 'needsProfile') page = <FinishProfilePage />;
  else if (route.name === 'login') page = <LoginPage />;
  else if (route.name === 'welcome') page = <WelcomePage />;
  else if (route.name === 'register') page = <RegisterPage />;
  else if (route.name === 'reset') page = <ResetPage />;
  else if (route.name === 'notFound') page = <NotFound />;
  else if (s.phase !== 'ready') page = <Splash />;
  else page = <Shell route={route} />;

  return (
    <>
      {page}
      <Layers />
    </>
  );
}
