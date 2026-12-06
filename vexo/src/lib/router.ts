import { createStore } from './store';

export const location$ = createStore(window.location.pathname + window.location.search);

window.addEventListener('popstate', () => location$.set(window.location.pathname + window.location.search));

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  if (opts.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  location$.set(to);
}

export function usePath() {
  return location$.use((l) => l.split('?')[0]);
}

export type Route =
  | { name: 'landing' }
  | { name: 'login' }
  | { name: 'welcome' }
  | { name: 'register' }
  | { name: 'reset' }
  | { name: 'nativeAuth' }
  | { name: 'invite'; code: string }
  | { name: 'home'; dmId?: string }
  | { name: 'server'; serverId: string; channelId?: string; threadId?: string }
  | { name: 'discover' }
  | { name: 'notFound' };

export function parseRoute(path: string): Route {
  const p = path.replace(/\/+$/, '') || '/';
  if (p === '/') return { name: 'landing' };
  if (p === '/login') return { name: 'login' };
  if (p === '/welcome') return { name: 'welcome' };
  if (p === '/register') return { name: 'register' };
  if (p === '/reset') return { name: 'reset' };
  if (p === '/native-auth') return { name: 'nativeAuth' };
  if (p === '/app' || p === '/channels' || p === '/channels/@me') return { name: 'home' };
  if (p === '/discover') return { name: 'discover' };
  let m = p.match(/^\/invite\/([A-Za-z0-9]+)$/);
  if (m) return { name: 'invite', code: m[1] };
  m = p.match(/^\/channels\/@me\/([^/]+)$/);
  if (m) return { name: 'home', dmId: m[1] };
  m = p.match(/^\/channels\/([^/@]+)\/([^/]+)\/t\/([^/]+)$/);
  if (m) return { name: 'server', serverId: m[1], channelId: m[2], threadId: m[3] };
  m = p.match(/^\/channels\/([^/@]+)(?:\/([^/]+))?$/);
  if (m) return { name: 'server', serverId: m[1], channelId: m[2] };
  return { name: 'notFound' };
}
