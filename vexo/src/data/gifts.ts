// Gifts: paid with coins, shown big. The sender's coins, the gift's record and the gift
// message are written together; the recipient's app then claims its share (70%).
// firestore.rules checks every step (giftPrices, wGift, wClaim, /gifts).
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { createStore } from '../lib/store';
import { sendMessage } from './api';
import { wallet$, walletRef } from './economy';
import { myUid } from './session';
import type { ChatTarget } from './types';
import type { Legend } from '../components/Legend';

export interface GiftDef {
  id: string;
  price: number;
  emoji: string;
  en: string;
  ar: string;
  /** The big ones play real footage full screen. */
  fx?: Legend;
}
export const GIFTS: GiftDef[] = [
  { id: 'rose', price: 10, emoji: '🌹', en: 'Rose', ar: 'وردة' },
  { id: 'heart', price: 50, emoji: '💖', en: 'Heart', ar: 'قلب' },
  { id: 'fire', price: 99, emoji: '🔥', en: 'Fire', ar: 'نار' },
  { id: 'crown', price: 299, emoji: '👑', en: 'Crown', ar: 'تاج' },
  { id: 'diamond', price: 499, emoji: '💎', en: 'Diamond', ar: 'ألماسة' },
  { id: 'rocket', price: 999, emoji: '🚀', en: 'Rocket', ar: 'صاروخ' },
  { id: 'storm', price: 1999, emoji: '⚡', en: 'Storm', ar: 'العاصفة', fx: 'storm' },
  { id: 'wolf', price: 2999, emoji: '🐺', en: 'Wolf', ar: 'الذئب', fx: 'wolf' },
  { id: 'eagle', price: 3999, emoji: '🦅', en: 'Eagle', ar: 'النسر', fx: 'eagle' },
  { id: 'tiger', price: 4999, emoji: '🐯', en: 'Tiger', ar: 'النمر', fx: 'tiger' },
  { id: 'lion', price: 9999, emoji: '🦁', en: 'King of the jungle', ar: 'ملك الغابة', fx: 'lion' },
];
export const giftById = (id: string) => GIFTS.find((g) => g.id === id);
/** What the recipient gets. */
export const giftShare = (price: number) => Math.floor((price * 7) / 10);

// ---------- the big moment on screen ----------
export interface GiftShow {
  key: number;
  item: string;
  from: string;
  to: string;
}
export const giftShow$ = createStore<GiftShow | null>(null);
const played = new Set<string>();
let showKey = 0;
/** Play a gift full screen once (by its record id). */
export function playGift(gid: string, item: string, from: string, to: string) {
  if (!gid || played.has(gid) || !giftById(item)) return;
  played.add(gid);
  giftShow$.set({ key: ++showKey, item, from, to });
}

// ---------- sending ----------
export async function sendGift(target: ChatTarget, to: string, item: string) {
  const g = giftById(item);
  const w = wallet$.get();
  if (!g) throw new Error('unknown-gift');
  if (!w || w.coins < g.price) throw new Error('not-enough');
  const me = myUid();
  const gref = doc(collection(db, 'gifts'));
  await sendMessage(target, {
    content: '',
    gift: { id: g.id, to, gid: gref.id },
    inboxSnippet: `🎁 ${g.emoji}`,
    extraWrites: (batch, msgPath) => {
      batch.set(gref, { from: me, to, item: g.id, price: g.price, share: giftShare(g.price), at: serverTimestamp(), claimed: false, msg: msgPath });
      batch.update(walletRef(), { coins: w.coins - g.price, act: 'gift', gift: gref.id });
    },
  });
  playGift(gref.id, g.id, me, to);
}

// ---------- receiving ----------
interface Pending {
  id: string;
  from: string;
  item: string;
  share: number;
}
let queue: Pending[] = [];
let busy = false;
let onReceived: ((p: Pending) => void) | null = null;

async function claimNext() {
  if (busy) return;
  const next = queue[0];
  const w = wallet$.get();
  if (!next || !w) return;
  busy = true;
  try {
    const batch = writeBatch(db);
    batch.update(walletRef(), { coins: w.coins + next.share, earned: w.earned + next.share, cashable: w.cashable + next.share, act: 'claim', gift: next.id });
    batch.update(doc(db, 'gifts', next.id), { claimed: true });
    await batch.commit();
    queue = queue.filter((p) => p.id !== next.id);
    onReceived?.(next);
    // wait for the wallet to show the new coins before the next one
    const want = w.coins + next.share;
    for (let i = 0; i < 40 && (wallet$.get()?.coins ?? 0) < want; i++) await new Promise((r) => setTimeout(r, 150));
  } catch {
    // Another device claimed it, or the wallet moved under us: the next snapshot decides.
    queue = queue.filter((p) => p.id !== next.id);
  } finally {
    busy = false;
  }
  if (queue.length) void claimNext();
}

/** Claim gifts sent to you, wherever you are in Vexo. */
export function watchGifts(uid: string | null, received: (p: Pending) => void) {
  onReceived = received;
  if (!uid) return () => {};
  // The wallet may load after the gifts: try again when it does.
  const unWallet = wallet$.subscribe(() => {
    if (queue.length && !busy) void claimNext();
  });
  const unGifts = onSnapshot(
    query(collection(db, 'gifts'), where('to', '==', uid), where('claimed', '==', false)),
    (qs) => {
      queue = qs.docs.map((d) => ({ id: d.id, from: String(d.get('from')), item: String(d.get('item')), share: Number(d.get('share')) || 0 }));
      void claimNext();
    },
    () => {},
  );
  return () => {
    unWallet();
    unGifts();
  };
}
