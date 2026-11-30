import {
  Timestamp,
  doc,
  getDocFromServer,
  onSnapshot,
  setDoc,
  updateDoc,
  type DocumentReference,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { createStore } from '../lib/store';
import { myUid } from './session';

// Prices and rewards here must match firestore.rules (functions prices, wCheckin, wQuest, wOnce).

export type ItemType = 'frame' | 'theme' | 'name' | 'badge';
export interface ShopItem {
  id: string;
  type: ItemType;
  price: number;
  en: string;
  ar: string;
  colors?: [string, string];
  color?: string;
  icon?: 'moon' | 'gamepad' | 'star' | 'sparkles';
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
];
export const itemById = (id: string | null | undefined) => (id ? ITEMS.find((i) => i.id === id) : undefined);

export type DailyQuest = 'checkin' | 'daily_msgs' | 'daily_react';
export type OnceQuest = 'once_profile' | 'once_friend' | 'once_server' | 'once_verify';
export const DAILY_REWARD = { daily_msgs: 40, daily_react: 25 } as const;
export const ONCE_REWARD: Record<OnceQuest, number> = { once_profile: 100, once_friend: 75, once_server: 50, once_verify: 50 };
export const MSG_GOAL = 10;
export const REACT_GOAL = 5;

export function checkinReward(streak: number) {
  return 20 + (streak > 7 ? 30 : (streak - 1) * 5);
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
          setDoc(ref, { coins: 0, daily: 0, streak: 0, day: 0, msgs: 0, lastMsgAt: Timestamp.fromMillis(0), reacted: [], claimed: {}, done: [], owned: [], act: 'new' }).catch(() => wallet$.set(null));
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
      });
    },
    () => wallet$.set(null),
  );
}

const walletRef = () => doc(db, 'wallets', myUid());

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
  await updateDoc(walletRef(), { coins: w.coins + checkinReward(streak), daily: t, streak, act: 'checkin' });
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
  await updateDoc(walletRef(), { coins: w.coins + DAILY_REWARD[q], claimed: { ...w.claimed, [q]: today() }, act: 'quest' });
}

export async function claimOnce(q: OnceQuest, proof?: string) {
  const w = wallet$.get();
  if (!w || w.done.includes(q)) return;
  await updateDoc(walletRef(), { coins: w.coins + ONCE_REWARD[q], done: [...w.done, q], act: 'once', ...(proof ? { proof } : {}) });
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
}
export const NO_COSMETICS: Cosmetics = { frame: '', theme: '', name: '', badge: '' };

export async function equip(current: Cosmetics, type: ItemType, id: string) {
  await updateDoc(doc(db, 'users', myUid()), { cosmetics: { ...NO_COSMETICS, ...current, [type]: id } });
}
