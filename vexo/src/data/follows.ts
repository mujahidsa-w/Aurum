// Following: follows/{from}_{to}. Profiles show followers and following; blocked people are hidden.
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import { useRelationships } from './hooks';
import { myUid } from './session';

export function useFollowing() {
  const [set, setSet] = useState<Set<string>>(new Set());
  useEffect(() => {
    const me = myUid();
    if (!me) return;
    return onSnapshot(
      query(collection(db, 'follows'), where('from', '==', me)),
      (qs) => setSet(new Set(qs.docs.map((d) => String(d.get('to'))))),
      () => {},
    );
  }, []);
  return set;
}

export async function setFollow(to: string, on: boolean) {
  const ref = doc(db, 'follows', `${myUid()}_${to}`);
  if (on) await setDoc(ref, { from: myUid(), to, at: serverTimestamp() });
  else await deleteDoc(ref);
}

/** People I blocked: hidden from search and lists. */
export function useBlocked() {
  const rels = useRelationships();
  return new Set((rels ?? []).filter((r) => r.type === 'blocked').map((r) => r.id));
}
