import { useSyncExternalStore } from 'react';

/** Minimal external store with a React hook. */
export function createStore<T>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(next: T | ((prev: T) => T)) {
      state = typeof next === 'function' ? (next as (p: T) => T)(state) : next;
      subs.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    use<S = T>(select?: (s: T) => S): S {
      return useSyncExternalStore(
        (fn) => {
          subs.add(fn);
          return () => subs.delete(fn);
        },
        () => (select ? select(state) : (state as unknown as S)),
      );
    },
  };
}
