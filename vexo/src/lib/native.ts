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
const ASKED_KEY = 'vexo:notifyAsked';

let appActive = true;
export const isAppActive = () => appActive;

type Nav = (to: string) => void;

/** Set up the native shell once: status bar, keyboard, first-launch permission, notification taps. */
export async function initNative(navigate: Nav) {
  if (!isNative) return;
  document.documentElement.classList.add('is-native');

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
