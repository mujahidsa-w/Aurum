import type { Legend } from '../components/Legend';
import {
  Timestamp,
  doc,
  getDocFromServer,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { createStore } from '../lib/store';
import { myUid } from './session';

// Prices and rewards here must match firestore.rules (functions prices, wCheckin, wQuest, wOnce).

export type ItemType = 'frame' | 'theme' | 'name' | 'badge' | 'effect' | 'aura';
/** Animated effects: avatar effects, profile auras and name styles. */
export type Fx = 'aurora' | 'pulse' | 'orbit' | 'flame' | 'stars' | 'starfield' | 'snow' | 'waves' | 'embers' | 'rainbow' | 'glow' | 'shimmer' | Legend;
export interface ShopItem {
  id: string;
  type: ItemType;
  price: number;
  en: string;
  ar: string;
  colors?: [string, string];
  color?: string;
  icon?: 'moon' | 'gamepad' | 'star' | 'sparkles';
  fx?: Fx;
  /** Legendary effects: real footage on the profile and a glowing ring around the avatar. */
  rarity?: 'legendary';
}

export const ITEMS: ShopItem[] = [
  { id: 'frame_ember', type: 'frame', price: 600, en: 'Ember ring', ar: 'حلقة الجمر', colors: ['#ff8a4c', '#ffd2b3'] },
  { id: 'frame_ocean', type: 'frame', price: 600, en: 'Ocean ring', ar: 'حلقة المحيط', colors: ['#3aa0ff', '#7ee3ff'] },
  { id: 'frame_mint', type: 'frame', price: 500, en: 'Mint ring', ar: 'حلقة النعناع', colors: ['#3ccf8e', '#b8f5d6'] },
  { id: 'frame_rose', type: 'frame', price: 500, en: 'Rose ring', ar: 'حلقة الورد', colors: ['#ff6fa1', '#ffc2d6'] },
  { id: 'frame_gold', type: 'frame', price: 900, en: 'Gold ring', ar: 'الحلقة الذهبية', colors: ['#f5c451', '#fff1c2'] },
  { id: 'theme_ember', type: 'theme', price: 400, en: 'Ember profile', ar: 'ملف الجمر', colors: ['#4a2210', '#161012'] },
  { id: 'theme_sea', type: 'theme', price: 400, en: 'Deep sea profile', ar: 'ملف البحر', colors: ['#0f3443', '#0b1218'] },
  { id: 'theme_forest', type: 'theme', price: 400, en: 'Forest profile', ar: 'ملف الغابة', colors: ['#14402a', '#0b140f'] },
  { id: 'theme_sand', type: 'theme', price: 400, en: 'Desert profile', ar: 'ملف الصحراء', colors: ['#4a3b22', '#15110b'] },
  { id: 'name_ember', type: 'name', price: 250, en: 'Ember name', ar: 'اسم بلون الجمر', color: '#ff8a4c' },
  { id: 'name_sky', type: 'name', price: 250, en: 'Sky name', ar: 'اسم بلون السماء', color: '#6fc3ff' },
  { id: 'name_mint', type: 'name', price: 250, en: 'Mint name', ar: 'اسم بلون النعناع', color: '#4fe0a6' },
  { id: 'name_rose', type: 'name', price: 250, en: 'Rose name', ar: 'اسم بلون الورد', color: '#ff7aa8' },
  { id: 'name_gold', type: 'name', price: 350, en: 'Gold name', ar: 'اسم ذهبي', color: '#f5c451' },
  { id: 'badge_night', type: 'badge', price: 150, en: 'Night owl', ar: 'سهران', icon: 'moon' },
  { id: 'badge_gamer', type: 'badge', price: 150, en: 'Gamer', ar: 'لاعب', icon: 'gamepad' },
  { id: 'badge_early', type: 'badge', price: 200, en: 'Early member', ar: 'عضو مبكر', icon: 'sparkles' },
  { id: 'badge_star', type: 'badge', price: 300, en: 'Star', ar: 'نجم', icon: 'star' },
  // Legendary: real filmed footage (src/components/Legend.tsx).
  { id: 'effect_storm', type: 'effect', price: 4500, en: 'Storm', ar: 'العاصفة', fx: 'storm', colors: ['#a78bfa', '#e0e7ff'], rarity: 'legendary' },
  { id: 'effect_wolf', type: 'effect', price: 5000, en: 'Wolf', ar: 'الذئب', fx: 'wolf', colors: ['#94a3b8', '#f1f5f9'], rarity: 'legendary' },
  { id: 'effect_eagle', type: 'effect', price: 5500, en: 'Eagle', ar: 'النسر', fx: 'eagle', colors: ['#60a5fa', '#fef3c7'], rarity: 'legendary' },
  { id: 'effect_tiger', type: 'effect', price: 6500, en: 'Tiger', ar: 'النمر', fx: 'tiger', colors: ['#f97316', '#fde68a'], rarity: 'legendary' },
  { id: 'effect_lion', type: 'effect', price: 8000, en: 'Lion', ar: 'الأسد', fx: 'lion', colors: ['#f59e0b', '#fde68a'], rarity: 'legendary' },
  // Animated avatar effects
  { id: 'effect_pulse', type: 'effect', price: 700, en: 'Pulse', ar: 'نبض', fx: 'pulse', colors: ['#ff7a45', '#ffb08a'] },
  { id: 'effect_aurora', type: 'effect', price: 900, en: 'Aurora', ar: 'شفق', fx: 'aurora', colors: ['#5cc8ff', '#9b7bff'] },
  { id: 'effect_orbit', type: 'effect', price: 1100, en: 'Orbit', ar: 'مدار', fx: 'orbit', colors: ['#4ade9a', '#5cc8ff'] },
  { id: 'effect_flame', type: 'effect', price: 1200, en: 'Flame', ar: 'لهب', fx: 'flame', colors: ['#ff5a1f', '#ffd36e'] },
  { id: 'effect_stars', type: 'effect', price: 1500, en: 'Stardust', ar: 'غبار النجوم', fx: 'stars', colors: ['#ffe9a8', '#ffffff'] },
  // Animated profile backgrounds
  { id: 'aura_snow', type: 'aura', price: 900, en: 'Snowfall', ar: 'ثلج', fx: 'snow', colors: ['#1b2a3d', '#0d141d'] },
  { id: 'aura_starfield', type: 'aura', price: 1000, en: 'Starfield', ar: 'سماء النجوم', fx: 'starfield', colors: ['#1a1540', '#07060f'] },
  { id: 'aura_waves', type: 'aura', price: 1200, en: 'Waves', ar: 'أمواج', fx: 'waves', colors: ['#0f3443', '#081016'] },
  { id: 'aura_embers', type: 'aura', price: 1400, en: 'Embers', ar: 'جمر متطاير', fx: 'embers', colors: ['#3a1408', '#120806'] },
  // Animated names
  { id: 'name_glow', type: 'name', price: 600, en: 'Glowing name', ar: 'اسم متوهّج', color: '#ffd36e', fx: 'glow' },
  { id: 'name_shimmer', type: 'name', price: 700, en: 'Shimmering name', ar: 'اسم لامع', color: '#e6ebf0', fx: 'shimmer' },
  { id: 'name_rainbow', type: 'name', price: 800, en: 'Rainbow name', ar: 'اسم بألوان الطيف', color: '#ff7aa8', fx: 'rainbow' },
];
export const itemById = (id: string | null | undefined) => (id ? ITEMS.find((i) => i.id === id) : undefined);

export type DailyQuest = 'checkin' | 'daily_msgs' | 'daily_react';
export type OnceQuest = 'once_profile' | 'once_friend' | 'once_server' | 'once_verify';
// Free coins are a trickle on purpose (one or two for very easy tasks); most coins are bought.
export const DAILY_REWARD = { daily_msgs: 2, daily_react: 1 } as const;
export const ONCE_REWARD: Record<OnceQuest, number> = { once_profile: 2, once_friend: 2, once_server: 2, once_verify: 2 };
export const MSG_GOAL = 1;
export const REACT_GOAL = 1;

/** One coin a day; two from a week's streak. */
export function checkinReward(streak: number) {
  return streak >= 7 ? 2 : 1;
}

export interface Wallet {
  coins: number;
  daily: number;
  streak: number;
  day: number;
  msgs: number;
  lastMsgAt: Timestamp;
  reacted: string[];
  claimed: Record<string, number>;
  done: string[];
  owned: string[];
  /** The longest check-in streak so far (older wallets start from the current one). */
  best: number;
  /** Coins from gifts that can be cashed out. */
  cashable: number;
  /** Every coin ever earned: your level. Old wallets start from the coins they hold. */
  earned: number;
}

export const today = () => Math.floor(Date.now() / 86400000);

export const wallet$ = createStore<Wallet | null | undefined>(undefined);
export const useWallet = () => wallet$.use();

let unsub: (() => void) | null = null;
let watching = '';

/** Keep the signed-in user's wallet live, creating it the first time. */
export function watchWallet(uid: string | null) {
  if (uid === watching) return;
  unsub?.();
  unsub = null;
  watching = uid ?? '';
  wallet$.set(undefined);
  if (!uid) return;
  const ref = doc(db, 'wallets', uid);
  unsub = onSnapshot(
    ref,
    (s) => {
      if (!s.exists()) {
        if (!s.metadata.fromCache) {
          setDoc(ref, { coins: 0, daily: 0, streak: 0, day: 0, msgs: 0, lastMsgAt: Timestamp.fromMillis(0), reacted: [], claimed: {}, done: [], owned: [], act: 'new' }).catch(() => {
            // Another tab (or a second start) made it first: its snapshot is on the way.
            if (wallet$.get() === undefined) wallet$.set(null);
          });
        }
        return;
      }
      const d = s.data();
      wallet$.set({
        coins: d.coins ?? 0,
        daily: d.daily ?? 0,
        streak: d.streak ?? 0,
        day: d.day ?? 0,
        msgs: d.msgs ?? 0,
        lastMsgAt: d.lastMsgAt ?? Timestamp.fromMillis(0),
        reacted: d.reacted ?? [],
        claimed: d.claimed ?? {},
        done: d.done ?? [],
        owned: d.owned ?? [],
        earned: typeof d.earned === 'number' ? d.earned : d.coins ?? 0,
        best: Math.max(d.best ?? 0, d.streak ?? 0),
        cashable: typeof d.cashable === 'number' ? d.cashable : 0,
      });
    },
    () => wallet$.set(null),
  );
}

export const walletRef = () => doc(db, 'wallets', myUid());

// Progress for today (counters from another day count as zero).
export function progress(w: Wallet | null | undefined) {
  const t = today();
  const same = !!w && w.day === t;
  return {
    msgs: same ? w!.msgs : 0,
    reacted: same ? w!.reacted.length : 0,
    checkedIn: !!w && w.daily === t,
    claimedMsgs: (w?.claimed.daily_msgs ?? 0) === t,
    claimedReact: (w?.claimed.daily_react ?? 0) === t,
  };
}

export async function checkIn() {
  const w = wallet$.get();
  if (!w) return;
  const t = today();
  if (w.daily === t) return;
  const streak = w.daily === t - 1 ? w.streak + 1 : 1;
  const base = { coins: w.coins + checkinReward(streak), earned: w.earned + checkinReward(streak), daily: t, streak, act: 'checkin' };
  try {
    await updateDoc(walletRef(), { ...base, best: Math.max(w.best, streak) });
  } catch (e) {
    // Rules published before the best streak existed refuse it: check in without it.
    if ((e as { code?: string }).code !== 'permission-denied') throw e;
    await updateDoc(walletRef(), base);
  }
  return checkinReward(streak);
}

// Messages count toward today's quest; count them one at a time, in order.
let queue: Promise<unknown> = Promise.resolve();
export function recordMessage(ref: DocumentReference) {
  queue = queue
    .then(async () => {
      const w = wallet$.get();
      const t = today();
      if (!w || (w.day === t && w.msgs >= MSG_GOAL)) return;
      const snap = await getDocFromServer(ref);
      const at = snap.data()?.createdAt as Timestamp | undefined;
      if (!at || at.toMillis() <= w.lastMsgAt.toMillis()) return;
      await updateDoc(walletRef(), {
        msgs: w.day === t ? w.msgs + 1 : 1,
        day: t,
        lastMsg: ref.path,
        lastMsgAt: at,
        reacted: w.day === t ? w.reacted : [],
        act: 'msg',
      });
    })
    .catch(() => {});
}

/** Adds the wallet update for a reaction to the same batch, when it still counts toward today's quest. */
export function addReactionCount(batch: WriteBatch, messagePath: string, emoji: string) {
  const w = wallet$.get();
  const t = today();
  if (!w) return false;
  const reacted = w.day === t ? w.reacted : [];
  if (reacted.length >= REACT_GOAL || reacted.includes(messagePath)) return false;
  batch.update(walletRef(), {
    reacted: [...reacted, messagePath],
    lastReact: messagePath,
    lastEmoji: emoji,
    msgs: w.day === t ? w.msgs : 0,
    day: t,
    act: 'react',
  });
  return true;
}

export async function claimDaily(q: 'daily_msgs' | 'daily_react') {
  const w = wallet$.get();
  if (!w) return;
  await updateDoc(walletRef(), { coins: w.coins + DAILY_REWARD[q], earned: w.earned + DAILY_REWARD[q], claimed: { ...w.claimed, [q]: today() }, act: 'quest' });
}

export async function claimOnce(q: OnceQuest, proof?: string) {
  const w = wallet$.get();
  if (!w || w.done.includes(q)) return;
  await updateDoc(walletRef(), { coins: w.coins + ONCE_REWARD[q], earned: w.earned + ONCE_REWARD[q], done: [...w.done, q], act: 'once', ...(proof ? { proof } : {}) });
}

export async function buyItem(id: string) {
  const w = wallet$.get();
  const item = itemById(id);
  if (!w || !item || w.owned.includes(id)) return;
  if (w.coins < item.price) throw new Error('not-enough');
  await updateDoc(walletRef(), { coins: w.coins - item.price, owned: [...w.owned, id], item: id, act: 'buy' });
}

export interface Cosmetics {
  frame: string;
  theme: string;
  name: string;
  badge: string;
  effect: string;
  aura: string;
}
export const NO_COSMETICS: Cosmetics = { frame: '', theme: '', name: '', badge: '', effect: '', aura: '' };

export async function equip(current: Cosmetics, type: ItemType, id: string) {
  await updateDoc(doc(db, 'users', myUid()), { cosmetics: { ...NO_COSMETICS, ...current, [type]: id } });
}

// ---------- levels ----------
/** Level from lifetime coins: 25·(level−1)² coins reach a level (100 for level 3, 1,225 for level 8). */
export function levelOf(xp: number) {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 25)) + 1;
  const from = 25 * (level - 1) ** 2;
  const to = 25 * level ** 2;
  return { level, progress: (xp - from) / (to - from), toNext: to - xp };
}

/** Copy level and streak to your public profile when they change. */
let lastStats = '';
export function syncStats(w: Wallet, profile: { xp?: number; streak?: number; streakDay?: number; bestStreak?: number } | null) {
  if (!profile) return;
  const want = { xp: w.earned, streak: w.streak, streakDay: w.daily, bestStreak: w.best };
  const key = JSON.stringify(want);
  if (key === lastStats) return;
  if (profile.xp === want.xp && profile.streak === want.streak && profile.streakDay === want.streakDay && profile.bestStreak === want.bestStreak) {
    lastStats = key;
    return;
  }
  lastStats = key;
  updateDoc(doc(db, 'users', myUid()), want).catch(() => {
    lastStats = '';
  });
}

// ---------- VIBE Premium (paid with coins) ----------
export const PREMIUM_PRICE = 499;
export const PREMIUM_DAYS = 30;
/** Bigger uploads: 300 MB for everyone, 1 GB with Premium. */
export const UPLOAD_MAX = 300 * 1024 * 1024;
export const UPLOAD_MAX_PREMIUM = 1024 * 1024 * 1024;

/** 30 more days of Premium, from now or from when it would have ended. */
export async function buyPremium(currentUntil: number) {
  const w = wallet$.get();
  if (!w) throw new Error('not-ready');
  if (w.coins < PREMIUM_PRICE) throw new Error('not-enough');
  const from = Math.max(Date.now(), currentUntil || 0);
  const b = writeBatch(db);
  b.update(walletRef(), { coins: w.coins - PREMIUM_PRICE, act: 'premium' });
  b.update(doc(db, 'users', myUid()), { premiumUntil: Timestamp.fromMillis(from + PREMIUM_DAYS * 86400000) });
  await b.commit();
}
