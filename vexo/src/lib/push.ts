import { deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { app, auth, db } from '../firebase';
import { t } from './i18n';
import { isAppActive, isNative, platform, setRunnerPush } from './native';
import { prefs } from './prefs';
import { createStore } from './store';

/**
 * Push notifications that arrive while Vexo is closed.
 *
 * Each phone or browser saves a Firebase Cloud Messaging token in pushTokens/{uid}.
 * After sending a message, the app asks the push sender (vexo/push, a free
 * Cloudflare Worker) to notify the people it concerns. Android uses the app;
 * iPhone uses the website added to the Home Screen (Apple keeps push from
 * unsigned apps); computers use the browser.
 */
export const PUSH_URL = String(import.meta.env.VITE_PUSH_URL ?? '').trim().replace(/\/+$/, '');
/** The Android build includes google-services.json (set by the build). */
const NATIVE_PUSH = import.meta.env.VITE_NATIVE_PUSH === '1';

const WANT_KEY = 'vexo:push'; // '1' on, '0' turned off by the user
const DEVICE_KEY = 'vexo:deviceId';

/**
 * unavailable: not set up, or this device cannot get push.
 * install: iPhone/iPad in Safari; Vexo must be added to the Home Screen first.
 */
export type PushState = 'unavailable' | 'install' | 'off' | 'denied' | 'on';
export const push$ = createStore<PushState>('unavailable');
export const usePush = () => push$.use();

const storage = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

function deviceId() {
  let id = storage.get(DEVICE_KEY);
  if (!id || !/^[A-Za-z][A-Za-z0-9]{8,40}$/.test(id)) {
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    id = 'd' + Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => abc[b % abc.length]).join('');
    storage.set(DEVICE_KEY, id);
  }
  return id;
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Opened from the Home Screen (or installed), not in a browser tab. */
export const isStandalone = () =>
  !isNative && (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const webCapable = () => 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
const visible = () => (isNative ? isAppActive() : document.visibilityState === 'visible');

let token = ''; // this device's current FCM token
let savedFor = ''; // uid + token last written to Firestore

async function saveToken(next: string) {
  token = next;
  const uid = auth.currentUser?.uid;
  if (!uid || !next) return;
  const key = `${uid}:${next}`;
  if (savedFor === key) return;
  const id = deviceId();
  const ref = doc(db, 'pushTokens', uid);
  const snap = await getDoc(ref).catch(() => null);
  const entries = Object.entries((snap?.data()?.d ?? {}) as Record<string, { token?: string; at?: Timestamp } | null>).filter(([k]) => k !== id);
  const patch: Record<string, unknown> = {};
  // The same token under an old id (app reinstalled, storage cleared) would notify twice.
  for (const [k, v] of entries) if (v?.token === next) patch[k] = deleteField();
  // Keep at most 10 devices: forget the ones not seen the longest.
  const rest = entries.filter(([k]) => !(k in patch)).sort((a, b) => (a[1]?.at?.toMillis?.() ?? 0) - (b[1]?.at?.toMillis?.() ?? 0));
  while (rest.length >= 9) patch[rest.shift()![0]] = deleteField();
  patch[id] = { token: next, platform: isNative ? platform : 'web', lang: prefs.get().locale, active: visible(), at: serverTimestamp() };
  await setDoc(ref, { d: patch }, { merge: true });
  savedFor = key;
}

/** Stop pushes to this device for whoever is signed in (before signing out). */
export async function forgetDevice(always = false) {
  const uid = auth.currentUser?.uid;
  const had = !!savedFor || storage.get(WANT_KEY) === '1';
  savedFor = '';
  if (!uid || (!had && !always)) return;
  const write = setDoc(doc(db, 'pushTokens', uid), { d: { [deviceId()]: deleteField() } }, { merge: true });
  // Offline, don't hold up signing out.
  await Promise.race([write, new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
}

// ---------- state ----------
async function computeState(): Promise<PushState> {
  if (!PUSH_URL) return 'unavailable';
  if (isNative) {
    if (platform !== 'android' || !NATIVE_PUSH) return 'unavailable';
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const p = await PushNotifications.checkPermissions().catch(() => null);
    if (p?.receive === 'denied') return 'denied';
    return p?.receive === 'granted' && storage.get(WANT_KEY) !== '0' && token ? 'on' : 'off';
  }
  if (isIos() && !isStandalone()) return 'install';
  if (!webCapable()) return 'unavailable';
  const { isSupported } = await import('firebase/messaging');
  if (!(await isSupported().catch(() => false))) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && storage.get(WANT_KEY) === '1' && token ? 'on' : 'off';
}
async function refresh() {
  const s = await computeState();
  push$.set(s);
  if (isNative) setRunnerPush(s === 'on');
  return s;
}

// ---------- Android ----------
let androidReady: Promise<void> | null = null;
function setupAndroid(navigate: (to: string) => void) {
  androidReady ??= (async () => {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await PushNotifications.createChannel({
      id: 'messages',
      name: t('push.channel'),
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#ff8a4c',
    }).catch(() => {});
    await PushNotifications.addListener('registration', ({ value }) => {
      saveToken(value)
        .catch(() => {})
        .finally(refresh);
    });
    await PushNotifications.addListener('registrationError', () => {
      token = '';
      refresh();
    });
    // Tapping a push opens its conversation (also when it started the app).
    await PushNotifications.addListener('pushNotificationActionPerformed', (e) => {
      const url = (e.notification.data as { url?: string } | undefined)?.url;
      if (url && url.startsWith('/')) navigate(url);
    });
  })().catch(() => {});
  return androidReady;
}

// ---------- browsers ----------
async function webToken(): Promise<string> {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { getMessaging, getToken } = await import('firebase/messaging');
  return getToken(getMessaging(app), { serviceWorkerRegistration: reg });
}

let lastActive: boolean | null = null;
function reportActive() {
  if (isNative || push$.get() !== 'on') return;
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const active = document.visibilityState === 'visible';
  lastActive = active;
  const id = deviceId();
  updateDoc(doc(db, 'pushTokens', uid), { [`d.${id}.active`]: active, [`d.${id}.at`]: serverTimestamp() }).catch(() => {});
}

// ---------- public ----------
let started = false;
/** Once at start-up: listeners for taps and for the service worker. */
export function initPush(navigate: (to: string) => void) {
  if (started || !PUSH_URL) return;
  started = true;
  if (isNative) {
    if (platform === 'android' && NATIVE_PUSH) setupAndroid(navigate);
    return;
  }
  if (!webCapable()) {
    refresh();
    return;
  }
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data as { type?: string; url?: string } | null;
    if (d?.type === 'vexo:open' && d.url?.startsWith('/')) navigate(d.url);
  });
  // A browser tab that is open on Vexo shows messages itself; tell the sender, so it skips this device.
  document.addEventListener('visibilitychange', reportActive);
  window.addEventListener('pagehide', () => {
    if (lastActive !== false) reportActive();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') reportActive();
  }, 120000);
  refresh();
}

/** After sign-in: refresh this device's token quietly if push is on (never prompts). */
export async function syncPush() {
  if (!PUSH_URL || !auth.currentUser) return refresh();
  try {
    if (isNative) {
      if (platform !== 'android' || !NATIVE_PUSH) return refresh();
      await androidReady;
      const { PushNotifications } = await import('@capacitor/push-notifications');
      const p = await PushNotifications.checkPermissions();
      if (p.receive === 'granted' && storage.get(WANT_KEY) !== '0') {
        if (token) await saveToken(token);
        else await PushNotifications.register(); // the token arrives through the 'registration' listener
      }
    } else if (webCapable() && storage.get(WANT_KEY) === '1' && Notification.permission === 'granted' && !(isIos() && !isStandalone())) {
      await saveToken(await webToken());
    }
  } catch {
    /* stays off; the user can turn it on again in Settings */
  }
  return refresh();
}

/** Turn push on for this device. On the web, call this straight from a tap or click. */
export async function enablePush(): Promise<PushState> {
  storage.set(WANT_KEY, '1');
  if (isNative) {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const p = await PushNotifications.requestPermissions().catch(() => null);
    if (p?.receive === 'granted') {
      await androidReady;
      await PushNotifications.register().catch(() => {});
      // The token arrives a moment later through the listener.
      for (let i = 0; i < 20 && !token; i++) await new Promise((r) => setTimeout(r, 250));
    }
    return refresh();
  }
  // Ask first, synchronously inside the tap: Safari only shows the prompt for a user gesture.
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return refresh();
  await saveToken(await webToken());
  reportActive();
  return refresh();
}

export async function disablePush(): Promise<PushState> {
  storage.set(WANT_KEY, '0');
  await forgetDevice(true);
  token = '';
  try {
    if (isNative) {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      await PushNotifications.unregister();
    } else if (webCapable()) {
      const { deleteToken, getMessaging } = await import('firebase/messaging');
      await deleteToken(getMessaging(app));
    }
  } catch {
    /* already gone */
  }
  return refresh();
}

/** True when a push will show this notification, so the app should not show its own copy. */
export function pushCovers() {
  return push$.get() === 'on' && !visible();
}

/** Ask the sender to notify the people a message concerns. Fire and forget. */
export function notifyPush(path: string) {
  const user = auth.currentUser;
  if (!PUSH_URL || !user) return;
  user
    .getIdToken()
    .then((idToken) =>
      fetch(`${PUSH_URL}/notify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      }),
    )
    .catch(() => {});
}
