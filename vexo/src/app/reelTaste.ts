// What you like, learned on this phone: who you watch to the end, who you skip, what you
// like, which hashtags keep you. For You puts more of that first, and what you have
// already seen goes to the back. Nothing here leaves the device.
import type { Reel } from './Reels';

const TASTE = 'vibe.taste';
const SEEN = 'vibe.seen';
type Taste = Record<string, number>;

function load<T>(k: string, d: T): T {
  try {
    return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? d;
  } catch {
    return d;
  }
}
function save(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}

let taste: Taste = load<Taste>(TASTE, {});
let seen: Record<string, number> = load<Record<string, number>>(SEEN, {});
const tagsOf = (caption: string) => (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.toLowerCase()).slice(0, 8);

function bump(r: Reel, d: number) {
  const add = (k: string, x: number) => (taste[k] = Math.max(-6, Math.min(20, (taste[k] ?? 0) * 0.97 + x)));
  add('@' + r.author, d);
  for (const tag of tagsOf(r.caption)) add(tag, d * 0.5);
  const keys = Object.keys(taste);
  if (keys.length > 400) for (const k of keys.sort((a, b) => Math.abs(taste[a]) - Math.abs(taste[b])).slice(0, 100)) delete taste[k];
  save(TASTE, taste);
}

/** How much of a reel you watched (1 = once through, 2 = twice). */
export function noteWatch(r: Reel, ratio: number) {
  const d = ratio >= 1.8 ? 2.5 : ratio >= 0.9 ? 1.3 : ratio >= 0.5 ? 0.4 : ratio < 0.15 ? -0.8 : 0;
  if (d) bump(r, d);
  seen[r.id] = Date.now();
  const ids = Object.keys(seen);
  if (ids.length > 600) {
    for (const id of ids.sort((a, b) => seen[a] - seen[b]).slice(0, 200)) delete seen[id];
  }
  save(SEEN, seen);
}
export const noteLike = (r: Reel, on: boolean) => bump(r, on ? 3 : -3);
export const noteShare = (r: Reel) => bump(r, 3);

const jitter = new Map<string, number>();
/** For You: your taste, then how loved and how fresh; seen ones last (oldest seen first). */
export function rankForYou(list: Reel[], following: Set<string>) {
  const score = (r: Reel) => {
    if (!jitter.has(r.id)) jitter.set(r.id, Math.random() * 1.5);
    const ageH = (Date.now() - r.createdAt) / 3600000;
    const t = (taste['@' + r.author] ?? 0) * 1.6 + tagsOf(r.caption).reduce((s, k) => s + (taste[k] ?? 0), 0);
    return Math.log1p(r.likes) * 3 + Math.log1p(r.views) + t + (following.has(r.author) ? 2 : 0) - Math.min(ageH / 18, 12) + jitter.get(r.id)!;
  };
  const fresh = list.filter((r) => !seen[r.id]).sort((a, b) => score(b) - score(a));
  const old = list.filter((r) => seen[r.id]).sort((a, b) => seen[a.id] - seen[b.id]);
  return [...fresh, ...old];
}
