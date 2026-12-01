import type { ChatTarget, Message } from '../data/types';
import { createStore } from '../lib/store';

export type Overlay =
  | { kind: 'createServer' }
  | { kind: 'joinServer'; code?: string }
  | { kind: 'invite'; serverId: string }
  | { kind: 'channel'; serverId: string; channelId?: string; categoryId?: string | null }
  | { kind: 'category'; serverId: string; categoryId?: string }
  | { kind: 'roomSettings'; serverId: string; channelId: string; tab?: string }
  | { kind: 'categorySettings'; serverId: string; categoryId: string }
  | { kind: 'timeout'; serverId: string; uid: string; name: string }
  | { kind: 'newDm'; addTo?: string }
  | { kind: 'nickname'; serverId: string }
  | { kind: 'profile'; userId: string; serverId?: string | null }
  | { kind: 'userSettings'; tab?: string }
  | { kind: 'serverSettings'; serverId: string; tab?: string }
  | { kind: 'switcher' }
  | { kind: 'addFriend' }
  | { kind: 'customStatus' }
  | { kind: 'forward'; target: ChatTarget; msg: Message; from: string }
  | { kind: 'report'; target: ChatTarget; msg: Message; snippet: string }
  | null;

export const overlay$ = createStore<Overlay>(null);
export const openOverlay = (o: Overlay) => overlay$.set(o);
export const closeOverlay = () => overlay$.set(null);

/** Mobile: which pane is visible. */
export const mobile$ = createStore<'nav' | 'main' | 'members'>('main');

/** Insert text into the active composer (used by "Mention" actions). */
export const composerInsert$ = createStore<{ text: string; n: number } | null>(null);
let n = 0;
export const insertIntoComposer = (text: string) => composerInsert$.set({ text, n: ++n });

/** Scroll-to-message requests (from pins, mentions, reply jumps). */
export const jump$ = createStore<{ messageId: string; n: number } | null>(null);
export const jumpTo = (messageId: string) => jump$.set({ messageId, n: ++n });

/** Remember the last channel per server. */
const LAST_KEY = 'vexo:lastChannel';
export function rememberChannel(sid: string, cid: string) {
  try {
    const m = JSON.parse(localStorage.getItem(LAST_KEY) || '{}');
    m[sid] = cid;
    localStorage.setItem(LAST_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}
export function lastChannel(sid: string): string | undefined {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) || '{}')[sid];
  } catch {
    return undefined;
  }
}
