// Cashing out: coins received as gifts become money. A request takes the coins out of the
// wallet; an admin pays it by hand and marks it paid, or refuses it and the coins come back.
// firestore.rules: wWithdraw, wRefund, /payouts, /admins.
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { wallet$, walletRef } from './economy';
import { myUid } from './session';

/** 100 coins received = $0.50; the smallest request is $10. */
export const CENTS_PER_100 = 50;
export const MIN_PAYOUT = 2000;
export const coinsToCents = (coins: number) => (coins * CENTS_PER_100) / 100;
export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export type PayoutMethod = 'paypal' | 'whish' | 'omt' | 'bank' | 'other';
export const METHODS: PayoutMethod[] = ['paypal', 'whish', 'omt', 'bank', 'other'];

export interface Payout {
  id: string;
  uid: string;
  coins: number;
  cents: number;
  method: PayoutMethod;
  details: string;
  status: 'pending' | 'paid' | 'rejected';
  at: number;
  note?: string;
  refunded?: boolean;
}
const toPayout = (id: string, d: Record<string, unknown>): Payout => ({
  id,
  uid: String(d.uid ?? ''),
  coins: Number(d.coins) || 0,
  cents: Number(d.cents) || 0,
  method: (d.method as PayoutMethod) ?? 'other',
  details: String(d.details ?? ''),
  status: (d.status as Payout['status']) ?? 'pending',
  at: (d.at as { toMillis?: () => number })?.toMillis?.() ?? Date.now(),
  note: typeof d.note === 'string' ? d.note : undefined,
  refunded: d.refunded === true,
});

export async function requestPayout(coins: number, method: PayoutMethod, details: string) {
  const w = wallet$.get();
  if (!w) throw new Error('no-wallet');
  if (coins < MIN_PAYOUT || coins % 100 !== 0 || coins > w.cashable || coins > w.coins) throw new Error('bad-amount');
  const pref = doc(collection(db, 'payouts'));
  const batch = writeBatch(db);
  batch.set(pref, { uid: myUid(), coins, cents: coinsToCents(coins), method, details: details.trim().slice(0, 200), status: 'pending', at: serverTimestamp(), adult: true });
  batch.update(walletRef(), { coins: w.coins - coins, cashable: w.cashable - coins, act: 'withdraw', payout: pref.id });
  await batch.commit();
}

/** Your requests; a refused one gives its coins back on its own. */
export function watchMyPayouts(uid: string | null, cb: (list: Payout[]) => void) {
  if (!uid) return () => {};
  return onSnapshot(
    query(collection(db, 'payouts'), where('uid', '==', uid)),
    (qs) => {
      const list = qs.docs.map((d) => toPayout(d.id, d.data())).sort((a, b) => b.at - a.at);
      cb(list);
      const back = list.find((p) => p.status === 'rejected' && !p.refunded);
      const w = wallet$.get();
      if (back && w) {
        const batch = writeBatch(db);
        batch.update(walletRef(), { coins: w.coins + back.coins, cashable: w.cashable + back.coins, act: 'refund', payout: back.id });
        batch.update(doc(db, 'payouts', back.id), { refunded: true });
        batch.commit().catch(() => {});
      }
    },
    () => {},
  );
}

// ---------- admins ----------
export async function amAdmin() {
  const uid = myUid();
  if (!uid) return false;
  try {
    return (await getDoc(doc(db, 'admins', uid))).exists();
  } catch {
    return false;
  }
}
export function watchPending(cb: (list: Payout[]) => void) {
  return onSnapshot(
    // sorted here: ordering in the query would need a composite index
    query(collection(db, 'payouts'), where('status', '==', 'pending')),
    (qs) => cb(qs.docs.map((d) => toPayout(d.id, d.data())).sort((a, b) => a.at - b.at)),
    () => cb([]),
  );
}
export const decidePayout = (id: string, status: 'paid' | 'rejected', note?: string) =>
  updateDoc(doc(db, 'payouts', id), { status, decidedAt: serverTimestamp(), ...(note ? { note: note.slice(0, 200) } : {}) });
