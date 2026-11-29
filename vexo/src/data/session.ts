import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { syncBackgroundAuth } from '../lib/native';
import { applyPrefs, prefs, type Prefs } from '../lib/prefs';
import { createStore } from '../lib/store';
import { toUser } from './models';
import type { Presence, UserProfile } from './types';
import { snapData } from './live';

export interface Session {
  phase: 'loading' | 'signedOut' | 'needsProfile' | 'ready';
  user: User | null;
  profile: UserProfile | null;
}

export const session = createStore<Session>({ phase: 'loading', user: null, profile: null });

export const useSession = () => session.use();
export const useMe = () => session.use((s) => s.profile);
export const myUid = () => session.get().user?.uid ?? '';

let unsubProfile: (() => void) | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let lastInput = Date.now();
let lastAfk = false;

/** Set while sign-up is writing the profile, so the "finish setup" screen does not flash. */
export const profileGate = { pending: false };

function watchProfile(user: User, attempt = 0) {
  unsubProfile?.();
  unsubProfile = onSnapshot(
    doc(db, 'users', user.uid),
    { includeMetadataChanges: true },
    (s) => {
      if (!s.exists()) {
        // A cached "missing" is not an answer; wait for the server.
        if (s.metadata.fromCache || profileGate.pending) return;
        session.set({ phase: 'needsProfile', user, profile: null });
        return;
      }
      const wasReady = session.get().phase === 'ready';
      session.set({ phase: 'ready', user, profile: toUser(s.id, snapData(s)) });
      if (!wasReady) {
        startHeartbeat(user.uid);
        loadSettings(user.uid);
      }
    },
    () => {
      // Transient (token refresh, reconnect): try again rather than assume no profile.
      if (auth.currentUser?.uid !== user.uid) return;
      setTimeout(() => auth.currentUser?.uid === user.uid && watchProfile(user, attempt + 1), Math.min(10000, 800 * 2 ** attempt));
    },
  );
}

onAuthStateChanged(auth, (user) => {
  unsubProfile?.();
  unsubProfile = null;
  stopHeartbeat();
  if (!user) {
    session.set({ phase: 'signedOut', user: null, profile: null });
    syncBackgroundAuth(null);
    return;
  }
  session.set({ phase: 'loading', user, profile: null });
  watchProfile(user);
  syncBackgroundAuth({ uid: user.uid, refreshToken: user.refreshToken });
});

// ---------- presence ----------
export const now$ = createStore(Date.now());
setInterval(() => now$.set(Date.now()), 30000);

const ONLINE_WINDOW = 150000;
const AFK_AFTER = 10 * 60000;

for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus']) {
  window.addEventListener(ev, () => {
    lastInput = Date.now();
    if (lastAfk) beat();
  }, { passive: true, capture: true });
}

function beat() {
  const uid = myUid();
  if (!uid || session.get().phase !== 'ready') return;
  const afk = Date.now() - lastInput > AFK_AFTER;
  lastAfk = afk;
  updateDoc(doc(db, 'users', uid), { lastActive: serverTimestamp(), afk }).catch(() => {});
}

function startHeartbeat(_uid: string) {
  stopHeartbeat();
  beat();
  heartbeat = setInterval(beat, 60000);
  document.addEventListener('visibilitychange', onVisible);
}
function stopHeartbeat() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  document.removeEventListener('visibilitychange', onVisible);
}
function onVisible() {
  if (document.visibilityState === 'visible') {
    lastInput = Date.now();
    beat();
  }
}

export function presenceOf(u: UserProfile | null | undefined, now = Date.now()): Presence {
  if (!u) return 'offline';
  if (u.id === myUid()) {
    // Your own status is always shown as you chose it.
    if (u.status === 'invisible') return 'offline';
    if (u.status === 'dnd') return 'dnd';
    if (u.status === 'idle' || lastAfk) return 'idle';
    return 'online';
  }
  if (u.status === 'invisible' || now - u.lastActive > ONLINE_WINDOW) return 'offline';
  if (u.status === 'dnd') return 'dnd';
  if (u.status === 'idle' || u.afk) return 'idle';
  return 'online';
}

export function usePresence(u: UserProfile | null | undefined): Presence {
  const now = now$.use();
  return presenceOf(u, now);
}

// ---------- settings sync across devices ----------
const SYNCED: (keyof Prefs)[] = ['locale', 'theme', 'compact', 'fontScale', 'notifySound', 'reduceMotion'];
let applyingRemote = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

async function loadSettings(uid: string) {
  try {
    const s = await getDoc(doc(db, 'userSettings', uid));
    if (s.exists()) {
      const d = s.data() as Partial<Prefs>;
      const next = { ...prefs.get() };
      let changed = false;
      for (const k of SYNCED) {
        if (d[k] !== undefined && d[k] !== next[k]) {
          (next as Record<string, unknown>)[k] = d[k];
          changed = true;
        }
      }
      if (changed) {
        applyingRemote = true;
        prefs.set(next);
        applyingRemote = false;
        applyPrefs(next);
      }
    }
  } catch {
    /* offline: keep local prefs */
  }
}

prefs.subscribe(() => {
  if (applyingRemote) return;
  const uid = myUid();
  if (!uid) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const p = prefs.get();
    const data: Record<string, unknown> = {};
    for (const k of SYNCED) data[k] = p[k];
    setDoc(doc(db, 'userSettings', uid), data, { merge: true }).catch(() => {});
  }, 800);
});
