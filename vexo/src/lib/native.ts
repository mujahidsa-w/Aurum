import { Capacitor } from '@capacitor/core';
import { mobile$ } from '../app/state';
import { prefs } from './prefs';

/** True inside the iPhone app (Capacitor), false in a browser. */
export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';

const WEB_ORIGIN = 'https://vexo-3d60f.web.app';

/** Links people can open anywhere: the hosted site, never capacitor://localhost. */
export function publicOrigin() {
  return isNative || !/^https?:/.test(location.protocol) ? WEB_ORIGIN : location.origin;
}

const RUNNER = 'com.mujahid.vexo.check';
const GOOGLE_STATE_KEY = 'vexo:googleState';

/** Google sign-in from the app: continue in Safari/Chrome, which hands the tokens back via vexo://auth. */
export function startNativeGoogle() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const state = Array.from(bytes, (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[b % 56]).join('');
  try {
    localStorage.setItem(GOOGLE_STATE_KEY, state);
  } catch {
    /* ignore */
  }
  // Capacitor opens outside addresses in the phone's browser.
  window.location.href = `${WEB_ORIGIN}/native-auth?state=${state}`;
}

async function finishNativeGoogle(url: string) {
  const u = new URL(url);
  const state = u.searchParams.get('state') ?? '';
  const idToken = u.searchParams.get('id_token') ?? '';
  const accessToken = u.searchParams.get('access_token') || undefined;
  let expected = '';
  try {
    expected = localStorage.getItem(GOOGLE_STATE_KEY) ?? '';
    localStorage.removeItem(GOOGLE_STATE_KEY);
  } catch {
    /* ignore */
  }
  if (!idToken || !expected || state !== expected) return;
  const [{ GoogleAuthProvider, signInWithCredential }, { auth }] = await Promise.all([import('firebase/auth'), import('../firebase')]);
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, accessToken));
}
const ASKED_KEY = 'vexo:notifyAsked';

let appActive = true;
export const isAppActive = () => appActive;

type Nav = (to: string) => void;

/** Set up the native shell once: status bar, keyboard, first-launch permission, notification taps. */
export async function initNative(navigate: Nav) {
  if (!isNative) return;
  document.documentElement.classList.add('is-native');
  // Apps do not pinch-zoom; keep the layout fixed to the screen.
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content');

  const [{ StatusBar, Style }, { App }, { LocalNotifications }, { Keyboard }] = await Promise.all([
    import('@capacitor/status-bar'),
    import('@capacitor/app'),
    import('@capacitor/local-notifications'),
    import('@capacitor/keyboard'),
  ]);

  const applyBar = () => {
    const light = prefs.get().theme === 'light';
    StatusBar.setStyle({ style: light ? Style.Light : Style.Dark }).catch(() => {});
  };
  applyBar();
  prefs.subscribe(applyBar);

  Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => {});

  // Ask for notifications the first time the app opens.
  try {
    if (!localStorage.getItem(ASKED_KEY)) {
      localStorage.setItem(ASKED_KEY, '1');
      await LocalNotifications.requestPermissions();
    }
  } catch {
    /* the user can still turn them on in iOS Settings */
  }

  // Tapping a notification opens its conversation.
  LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
    const url = (e.notification.extra as { url?: string } | undefined)?.url;
    if (url) navigate(url);
  }).catch(() => {});

  // Android back button: close what is open, then go back, then leave Vexo running in the background.
  App.addListener('backButton', ({ canGoBack }) => {
    if (document.querySelector('.modal-backdrop, .menu, .popover')) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (mobile$.get() !== 'main') {
      mobile$.set('main');
    } else if (canGoBack && location.pathname !== '/channels/@me') {
      history.back();
    } else {
      App.minimizeApp().catch(() => {});
    }
  }).catch(() => {});

  App.addListener('appUrlOpen', ({ url }) => {
    if (url.startsWith('vexo://auth')) finishNativeGoogle(url).catch(() => {});
  }).catch(() => {});

  App.addListener('appStateChange', ({ isActive }) => {
    appActive = isActive;
    if (isActive) runnerEvent('vexoSeen', { at: Date.now() });
  }).catch(() => {});
  runnerEvent('vexoSeen', { at: Date.now() });
}

/** Show a notification on the phone (works while Vexo is open or still running in the background). */
export async function nativeNotify(title: string, body: string, url: string) {
  if (!isNative) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const perm = await LocalNotifications.checkPermissions().catch(() => null);
  if (perm?.display !== 'granted') return;
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.floor(Date.now() % 2000000000),
        title,
        body: body.slice(0, 180),
        extra: { url },
        threadIdentifier: url,
        sound: 'default',
      },
    ],
  }).catch(() => {});
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isNative) return 'denied';
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const p = await LocalNotifications.checkPermissions().catch(() => null);
  return p?.display === 'granted' ? 'granted' : p?.display === 'denied' ? 'denied' : 'prompt';
}

export async function requestNotificationPermission() {
  if (!isNative) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const p = await LocalNotifications.requestPermissions().catch(() => null);
  return p?.display === 'granted';
}

async function runnerEvent(event: string, details: Record<string, unknown>) {
  if (!isNative) return;
  try {
    const { BackgroundRunner } = await import('@capacitor/background-runner');
    await BackgroundRunner.dispatchEvent({ label: RUNNER, event, details });
  } catch {
    /* background checks are best effort */
  }
}

/**
 * Hand the background checker what it needs to look for new mentions and DMs
 * while Vexo is closed: the signed-in user and a refresh token, kept on the device.
 */
export function syncBackgroundAuth(user: { uid: string; refreshToken: string } | null, enabled = true) {
  if (!isNative) return;
  if (!user || !enabled) runnerEvent('vexoAuth', {});
  else runnerEvent('vexoAuth', { uid: user.uid, refreshToken: user.refreshToken, since: Date.now() });
}

let runnerPush: boolean | null = null;
/** Android with push on: the background checker only keeps the badge, so nothing shows twice. */
export function setRunnerPush(on: boolean) {
  if (!isNative || runnerPush === on) return;
  runnerPush = on;
  runnerEvent('vexoPush', { on });
}

/** A notification at a set time, delivered by the phone even if Vexo is closed (reminders). */
export async function scheduleNative(id: number, at: number, title: string, body: string, url: string) {
  if (!isNative) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const perm = await LocalNotifications.checkPermissions().catch(() => null);
  if (perm?.display !== 'granted') return;
  await LocalNotifications.schedule({
    notifications: [{ id, title, body: body.slice(0, 180), extra: { url }, schedule: { at: new Date(at), allowWhileIdle: true }, sound: 'default' }],
  }).catch(() => {});
}
