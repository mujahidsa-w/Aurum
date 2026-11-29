import {
  doc,
  onSnapshot,
  type DocumentData,
  type DocumentSnapshot,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useEffect, useReducer, useRef } from 'react';
import { db } from '../firebase';

type Listener = () => void;

interface Entry<V> {
  value: V | undefined; // undefined = loading
  error: Error | null;
  subs: Set<Listener>;
  unsub: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  retry: ReturnType<typeof setTimeout> | null;
  failures: number;
}

const entries = new Map<string, Entry<unknown>>();
const KEEP_MS = 20000;

/**
 * Shared, ref-counted listener. A refused listener is retried with backoff:
 * right after a batch commits locally, a listener can reach the server before
 * the write does (e.g. a new server's channels) and be refused once.
 */
function acquire<V>(
  key: string,
  start: (set: (v: V) => void, fail: (e: Error) => void) => () => void,
  fn: Listener,
  onFailValue: (failures: number, prev: V | undefined) => V | undefined,
) {
  let e = entries.get(key) as Entry<V> | undefined;
  if (!e) {
    e = { value: undefined, error: null, subs: new Set(), unsub: null, timer: null, retry: null, failures: 0 };
    entries.set(key, e as Entry<unknown>);
  }
  const entry = e;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  entry.subs.add(fn);
  const run = () => {
    entry.retry = null;
    entry.unsub = start(
      (v) => {
        entry.value = v;
        entry.error = null;
        entry.failures = 0;
        entry.subs.forEach((s) => s());
      },
      (err) => {
        entry.unsub = null;
        entry.error = err;
        entry.failures++;
        entry.value = onFailValue(entry.failures, entry.value);
        entry.subs.forEach((s) => s());
        if (entry.subs.size > 0 && !entry.retry) {
          const delay = Math.min(30000, 600 * 2 ** Math.min(entry.failures - 1, 6));
          entry.retry = setTimeout(() => {
            if (entry.subs.size > 0 && !entry.unsub) run();
            else entry.retry = null;
          }, delay);
        }
      },
    );
  };
  if (!entry.unsub && !entry.retry) run();
  return () => {
    entry.subs.delete(fn);
    if (entry.subs.size === 0) {
      entry.timer = setTimeout(() => {
        if (entry.subs.size === 0) {
          entry.unsub?.();
          if (entry.retry) clearTimeout(entry.retry);
          entries.delete(key);
        }
      }, KEEP_MS);
    }
  };
}

// Documents: a refusal means "missing or not allowed" right away.
const docFail = () => null;
// Queries: stay "loading" through the first quick retries, then show empty.
const queryFail = <T>(failures: number, prev: T[] | undefined) => (prev !== undefined ? prev : failures >= 3 ? ([] as T[]) : undefined);

function peek<V>(key: string | null): { value: V | undefined; error: Error | null } {
  if (!key) return { value: undefined, error: null };
  const e = entries.get(key) as Entry<V> | undefined;
  return e ? { value: e.value, error: e.error } : { value: undefined, error: null };
}

/** Drop a cached entry immediately (e.g. after being kicked from a server). */
export function evict(prefix: string) {
  for (const [k, e] of entries) {
    if (k.startsWith(prefix)) {
      e.unsub?.();
      if (e.retry) clearTimeout(e.retry);
      entries.delete(k);
    }
  }
}

export function snapData(s: DocumentSnapshot<DocumentData> | QueryDocumentSnapshot<DocumentData>) {
  return s.data({ serverTimestamps: 'estimate' }) ?? {};
}

/** Live document. Returns undefined while loading, null when missing or forbidden. */
export function useLiveDoc<T>(path: string | null, map: (id: string, d: DocumentData) => T): T | null | undefined {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const mapRef = useRef(map);
  mapRef.current = map;
  const key = path ? `doc:${path}` : null;
  useEffect(() => {
    if (!key || !path) return;
    return acquire<T | null>(
      key,
      (set, fail) =>
        onSnapshot(
          doc(db, path),
          (s) => set(s.exists() ? mapRef.current(s.id, snapData(s)) : null),
          (err) => fail(err),
        ),
      force,
      docFail,
    );
  }, [key, path]);
  return peek<T | null>(key).value;
}

export function useLiveDocError(path: string | null) {
  return peek(path ? `doc:${path}` : null).error;
}

/** Live query keyed by a stable string. */
export function useLiveQuery<T>(
  key: string | null,
  makeQuery: () => Query<DocumentData>,
  map: (id: string, d: DocumentData) => T,
): T[] | undefined {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const ref = useRef({ makeQuery, map });
  ref.current = { makeQuery, map };
  const k = key ? `q:${key}` : null;
  useEffect(() => {
    if (!k) return;
    return acquire<T[]>(
      k,
      (set, fail) =>
        onSnapshot(
          ref.current.makeQuery(),
          { includeMetadataChanges: false },
          (qs) => set(qs.docs.map((d) => ref.current.map(d.id, snapData(d)))),
          (err) => fail(err),
        ),
      force,
      queryFail,
    );
  }, [k]);
  const v = peek<T[] | null>(k).value;
  return v === null ? [] : v;
}

export function useLiveQueryError(key: string | null) {
  return peek(key ? `q:${key}` : null).error;
}

/** Subscribe to many documents at once (e.g. every server in the rail). */
export function useLiveDocs<T>(paths: string[], map: (id: string, d: DocumentData) => T): Record<string, T | null | undefined> {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const mapRef = useRef(map);
  mapRef.current = map;
  const joined = paths.join('|');
  useEffect(() => {
    const releases = paths.map((p) =>
      acquire<T | null>(
        `doc:${p}`,
        (set, fail) =>
          onSnapshot(
            doc(db, p),
            (s) => set(s.exists() ? mapRef.current(s.id, snapData(s)) : null),
            (err) => fail(err),
          ),
        force,
        docFail,
      ),
    );
    return () => releases.forEach((r) => r());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);
  const out: Record<string, T | null | undefined> = {};
  for (const p of paths) out[p] = peek<T | null>(`doc:${p}`).value;
  return out;
}

/** Many queries at once, keyed by string. */
export function useLiveQueries<T>(
  specs: { key: string; makeQuery: () => Query<DocumentData> }[],
  map: (id: string, d: DocumentData) => T,
): Record<string, T[] | undefined> {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const ref = useRef({ specs, map });
  ref.current = { specs, map };
  const joined = specs.map((s) => s.key).join('|');
  useEffect(() => {
    const releases = ref.current.specs.map((s) =>
      acquire<T[]>(
        `q:${s.key}`,
        (set, fail) =>
          onSnapshot(
            s.makeQuery(),
            (qs) => set(qs.docs.map((d) => ref.current.map(d.id, snapData(d)))),
            (err) => fail(err),
          ),
        force,
        queryFail,
      ),
    );
    return () => releases.forEach((r) => r());
  }, [joined]);
  const out: Record<string, T[] | undefined> = {};
  for (const s of specs) {
    const v = peek<T[] | null>(`q:${s.key}`).value;
    out[s.key] = v === null ? [] : v;
  }
  return out;
}
