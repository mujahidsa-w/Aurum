import { flushSync } from 'react-dom';
import { withTransition } from './feel';
import { createStore } from './store';

export const location$ = createStore(window.location.pathname + window.location.search);

// Page changes cross-fade (when the path changes; a new ?query on the same page does not).
// Redirects, and anything that happens while a cross-fade is still running, apply at once.
let fading = false;
const here = () => window.location.pathname + window.location.search;
const go = (to: string, plain = false) => {
  const samePage = to.split('?')[0] === location$.get().split('?')[0];
  if (samePage || plain || fading) return location$.set(to);
  fading = true;
  withTransition(
    () => {
      fading = false;
      // The address bar is the truth: a redirect may have come in while waiting.
      flushSync(() => location$.set(here()));
    },
    () => {
      fading = false;
      location$.set(here());
    },
  );
};
window.addEventListener('popstate', () => go(window.location.pathname + window.location.search));

/** Whether the last page change was a redirect (replace) rather than a step forward. */
export let lastWasReplace = false;
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  lastWasReplace = !!opts.replace;
  if (opts.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  go(to, !!opts.replace);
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
