import { collection, limit, limitToLast, orderBy, query, Timestamp, where } from 'firebase/firestore';
import { useMemo } from 'react';
import { db } from '../firebase';
import { useLiveDoc, useLiveDocs, useLiveQueries, useLiveQuery } from './live';
import { toScheduled, toBan, toBookmark, toChannel, toDm, toInbox, toMember, toMessage, toRelationship, toReminder, toServer, toServerEmoji, toUser, toThread, toEvent } from './models';
import { myUid, now$, session } from './session';
import type { Access, Channel, ChatTarget, Member, Moment, Perm, Server, UserProfile } from './types';

export const useUser = (uid: string | null | undefined) => useLiveDoc(uid ? `users/${uid}` : null, toUser);
export const useUsers = (uids: string[]) => useLiveDocs(uids.map((u) => `users/${u}`), toUser);
export const useServer = (sid: string | null | undefined) => useLiveDoc(sid ? `servers/${sid}` : null, toServer);

export function useMyServerIds() {
  const uid = session.use((s) => s.user?.uid ?? null);
  const list = useLiveQuery(
    uid ? `myServers:${uid}` : null,
    () => query(collection(db, 'users', uid!, 'servers')),
    (id, d) => ({ id, position: typeof d.position === 'number' ? d.position : 0, joinedAt: d.joinedAt?.toMillis?.() ?? 0 }),
  );
  return useMemo(
    () => (list ? [...list].sort((a, b) => a.position - b.position || a.joinedAt - b.joinedAt).map((x) => x.id) : undefined),
    [list],
  );
}

export function useChannels(sid: string | null | undefined) {
  const list = useLiveQuery(sid ? `channels:${sid}` : null, () => query(collection(db, 'servers', sid!, 'channels')), toChannel);
  return useMemo(() => (list ? [...list].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)) : undefined), [list]);
}

/** Channels for every server in the rail, for unread dots. */
export function useAllChannels(sids: string[]) {
  return useLiveQueries(
    sids.map((sid) => ({ key: `channels:${sid}`, makeQuery: () => query(collection(db, 'servers', sid, 'channels')) })),
    toChannel,
  );
}

export function useMembers(sid: string | null | undefined) {
  return useLiveQuery(sid ? `members:${sid}` : null, () => query(collection(db, 'servers', sid!, 'members')), toMember);
}

export function useMember(sid: string | null | undefined, uid: string | null | undefined) {
  return useLiveDoc(sid && uid ? `servers/${sid}/members/${uid}` : null, toMember);
}

export function useBans(sid: string | null, enabled: boolean) {
  return useLiveQuery(enabled && sid ? `bans:${sid}` : null, () => query(collection(db, 'servers', sid!, 'bans')), toBan);
}

export function useMessages(target: ChatTarget | null, count: number) {
  const key = target ? `msgs:${target.basePath}:${count}` : null;
  return useLiveQuery(
    key,
    () => query(collection(db, target!.basePath, 'messages'), orderBy('createdAt', 'asc'), limitToLast(count)),
    toMessage,
  );
}

export function usePinned(target: ChatTarget | null, enabled: boolean) {
  return useLiveQuery(
    enabled && target ? `pins:${target.basePath}` : null,
    () => query(collection(db, target!.basePath, 'messages'), where('pinned', '==', true), limit(50)),
    toMessage,
  );
}

export function useTyping(target: ChatTarget | null) {
  return useLiveQuery(
    target ? `typing:${target.basePath}` : null,
    () => query(collection(db, target!.basePath, 'typing')),
    (id, d) => ({ id, at: typeof d.at === 'number' ? d.at : 0 }),
  );
}

export function useDms() {
  const uid = session.use((s) => s.user?.uid ?? null);
  const list = useLiveQuery(
    uid ? `dms:${uid}` : null,
    () => query(collection(db, 'dms'), where('members', 'array-contains', uid!)),
    toDm,
  );
  return useMemo(() => (list ? [...list].sort((a, b) => b.lastMessageAt - a.lastMessageAt) : undefined), [list]);
}

export const useDm = (id: string | null | undefined) => useLiveDoc(id ? `dms/${id}` : null, toDm);

export function useRelationships() {
  const uid = session.use((s) => s.user?.uid ?? null);
  return useLiveQuery(
    uid ? `rels:${uid}` : null,
    () => query(collection(db, 'users', uid!, 'relationships')),
    toRelationship,
  );
}

export function useRelationshipMap() {
  const rels = useRelationships();
  return useMemo(() => new Map((rels ?? []).map((r) => [r.id, r.type])), [rels]);
}

export function useInbox() {
  const uid = session.use((s) => s.user?.uid ?? null);
  const list = useLiveQuery(
    uid ? `inbox:${uid}` : null,
    () => query(collection(db, 'users', uid!, 'inbox'), orderBy('at', 'desc'), limit(100)),
    toInbox,
  );
  return list;
}

export function useReadStates() {
  const uid = session.use((s) => s.user?.uid ?? null);
  return useLiveDoc(uid ? `readStates/${uid}` : null, (_id, d) => d as Record<string, number>);
}

export function useDiscover() {
  return useLiveQuery(
    'discover',
    () => query(collection(db, 'servers'), where('public', '==', true), limit(60)),
    toServer,
  );
}

// ---------- derived helpers ----------
export function permsFor(server: Server | null | undefined, member: Member | null | undefined, uid = myUid()) {
  const all = new Set<Perm>();
  if (!server) return all;
  if (server.ownerId === uid) {
    (['admin', 'manageServer', 'manageChannels', 'manageRoles', 'kick', 'ban', 'manageMessages'] as Perm[]).forEach((p) => all.add(p));
    return all;
  }
  if (!member) return all;
  for (const rid of member.roles) {
    const r = server.roles[rid];
    if (r) r.perms.forEach((p) => all.add(p));
  }
  if (all.has('admin')) (['manageServer', 'manageChannels', 'manageRoles', 'kick', 'ban', 'manageMessages'] as Perm[]).forEach((p) => all.add(p));
  return all;
}

export function topRole(server: Server | null | undefined, member: Member | null | undefined, onlyHoist = false) {
  if (!server || !member) return null;
  let best: { id: string; name: string; color: string; position: number } | null = null;
  for (const rid of member.roles) {
    const r = server.roles[rid];
    if (!r || (onlyHoist && !r.hoist)) continue;
    if (!best || r.position > best.position) best = { id: rid, name: r.name, color: r.color, position: r.position };
  }
  return best;
}

export function roleColor(server: Server | null | undefined, member: Member | null | undefined) {
  if (!server || !member) return undefined;
  let best: { color: string; position: number } | null = null;
  for (const rid of member.roles) {
    const r = server.roles[rid];
    if (r && r.color && (!best || r.position > best.position)) best = { color: r.color, position: r.position };
  }
  return best?.color;
}

export function displayNameIn(user: UserProfile | null | undefined, member?: Member | null) {
  return member?.nick || user?.displayName || user?.username || '…';
}

export function channelKey(c: { serverId: string | null; channelId: string }) {
  return c.serverId ? `${c.serverId}:${c.channelId}` : `dm:${c.channelId}`;
}

export function isUnread(ch: Channel, serverId: string, reads: Record<string, number> | null | undefined, uid: string) {
  const key = `${serverId}:${ch.id}`;
  if (!ch.lastMessageAt || (ch.lastMessageBy === uid && !markedUnread(reads, key))) return false;
  const r = reads?.[key] ?? 0;
  return ch.lastMessageAt > r + (markedUnread(reads, key) ? 0 : 500);
}

export function useBookmarks() {
  const uid = session.use((s) => s.user?.uid ?? null);
  return useLiveQuery(uid ? `bookmarks:${uid}` : null, () => query(collection(db, 'users', uid!, 'bookmarks'), orderBy('savedAt', 'desc'), limit(200)), toBookmark);
}

export function useReminders() {
  const uid = session.use((s) => s.user?.uid ?? null);
  return useLiveQuery(uid ? `reminders:${uid}` : null, () => query(collection(db, 'users', uid!, 'reminders')), toReminder);
}

/** True when the user chose "Mark unread" for this conversation and has not opened it since. */
export function markedUnread(reads: Record<string, number> | null | undefined, key: string) {
  return (reads as Record<string, unknown> | null | undefined)?.[`${key}~u`] === true;
}

export function isDmUnread(d: { id: string; lastMessageAt: number; lastMessageBy: string }, reads: Record<string, number> | null | undefined, uid: string) {
  const key = `dm:${d.id}`;
  if (!d.lastMessageBy || (d.lastMessageBy === uid && !markedUnread(reads, key))) return false;
  return d.lastMessageAt > (reads?.[key] ?? 0) + (markedUnread(reads, key) ? 0 : 500);
}

/** Custom emoji of a server. */
export function useServerEmojis(sid: string | null | undefined) {
  return useLiveQuery(sid ? `emojis:${sid}` : null, () => query(collection(db, 'servers', sid!, 'emojis')), toServerEmoji);
}

/** Votes on a poll: who chose what. */
export function usePollVotes(basePath: string, mid: string) {
  return useLiveQuery(`votes:${basePath}/${mid}`, () => query(collection(db, basePath, 'messages', mid, 'votes')), (id, d) => ({
    uid: id,
    choices: Array.isArray(d.choices) ? (d.choices as unknown[]).filter((x): x is string => typeof x === 'string') : [],
  }));
}

/** Threads and forum posts of a channel, most recent activity first. */
export function useThreads(sid: string | null | undefined, parentId: string | null | undefined) {
  const list = useLiveQuery(sid && parentId ? `threads:${sid}:${parentId}` : null, () => query(collection(db, 'servers', sid!, 'threads'), where('parentId', '==', parentId)), toThread);
  return useMemo(() => (list ? [...list].sort((a, b) => b.lastMessageAt - a.lastMessageAt) : undefined), [list]);
}
export const useThread = (sid: string | null | undefined, tid: string | null | undefined) => useLiveDoc(sid && tid ? `servers/${sid}/threads/${tid}` : null, toThread);

/** A server's events, soonest first, without the ones that are over. */
export function useEvents(sid: string | null | undefined, withPast = false) {
  const list = useLiveQuery(sid ? `events:${sid}` : null, () => query(collection(db, 'servers', sid!, 'events')), toEvent);
  const now = now$.use();
  return useMemo(() => (list ? list.filter((e) => withPast || e.endAt > now).sort((a, b) => a.startAt - b.startAt) : undefined), [list, now, withPast]);
}

/** Spaces you muted (no notifications). */
export function useMutedSpaces() {
  const uid = session.use((s) => s.user?.uid ?? null);
  const doc = useLiveDoc(uid ? `userSettings/${uid}` : null, (_id, d) => (Array.isArray(d.muted) ? (d.muted as unknown[]).filter((x): x is string => typeof x === 'string') : []));
  return useMemo(() => new Set(doc ?? []), [doc]);
}

/** Messages you scheduled, soonest first. */
export function useScheduled() {
  const uid = session.use((s) => s.user?.uid ?? null);
  const list = useLiveQuery(uid ? `scheduled:${uid}` : null, () => query(collection(db, 'scheduled'), where('authorId', '==', uid)), toScheduled);
  return useMemo(() => (list ? [...list].sort((a, b) => a.sendAt - b.sendAt) : undefined), [list]);
}

const toMoment = (serverId: string | null) => (id: string, d: Record<string, unknown>, path?: string): Moment => ({
  id,
  path: path ?? '',
  authorId: typeof d.authorId === 'string' ? d.authorId : '',
  serverId,
  text: typeof d.text === 'string' ? d.text : '',
  bg: typeof d.bg === 'number' ? d.bg : 0,
  image: typeof d.image === 'string' ? d.image : null,
  thumb: typeof d.thumb === 'string' ? d.thumb : null,
  createdAt: (d.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Date.now(),
  seenBy: Array.isArray(d.seenBy) ? (d.seenBy as unknown[]).filter((x): x is string => typeof x === 'string') : [],
});

export interface MomentGroup {
  authorId: string;
  items: Moment[];
  unseen: boolean;
}

/** Moments from you, your friends and your spaces (or one space), grouped by person, newest people first. */
export function useMoments(onlySpace?: string | null) {
  const uid = session.use((s) => s.user?.uid ?? null);
  const rels = useRelationships();
  const spaces = useMyServerIds();
  const now = now$.use();
  // A query start that moves once an hour, so the listeners stay put in between.
  const since = Math.floor(now / 3600000) * 3600000 - 24 * 3600000;
  const people = useMemo(() => (onlySpace || !uid ? [] : [uid, ...(rels ?? []).filter((r) => r.type === 'friend').map((r) => r.id)].slice(0, 40)), [rels, uid, onlySpace]);
  const sids = useMemo(() => (onlySpace ? [onlySpace] : (spaces ?? []).slice(0, 12)), [onlySpace, spaces]);
  const specs = useMemo(
    () => [
      ...people.map((p) => ({ key: `moments:u:${p}:${since}`, makeQuery: () => query(collection(db, 'users', p, 'moments'), where('createdAt', '>', Timestamp.fromMillis(since))), path: `users/${p}/moments`, sid: null as string | null })),
      ...sids.map((sid) => ({ key: `moments:s:${sid}:${since}`, makeQuery: () => query(collection(db, 'servers', sid, 'moments'), where('createdAt', '>', Timestamp.fromMillis(since))), path: `servers/${sid}/moments`, sid })),
    ],
    [people, sids, since],
  );
  const results = useLiveQueries(specs, (id, d) => ({ id, d }));
  return useMemo(() => {
    const all: Moment[] = [];
    for (const sp of specs) for (const r of results[sp.key] ?? []) all.push(toMoment(sp.sid)(r.id, r.d, `${sp.path}/${r.id}`));
    const live = all.filter((m) => m.createdAt > now - 24 * 3600000);
    const by = new Map<string, Moment[]>();
    for (const m of live) by.set(m.authorId, [...(by.get(m.authorId) ?? []), m]);
    const groups: MomentGroup[] = [...by].map(([authorId, items]) => {
      items.sort((a, b) => a.createdAt - b.createdAt);
      return { authorId, items, unseen: authorId !== uid && items.some((m) => !m.seenBy.includes(uid ?? '')) };
    });
    groups.sort((a, b) => Number(b.authorId === uid) - Number(a.authorId === uid) || Number(b.unseen) - Number(a.unseen) || b.items[b.items.length - 1].createdAt - a.items[a.items.length - 1].createdAt);
    return groups;
  }, [specs, results, now, uid]);
}

// ---------- room access (the same rules as firestore.rules) ----------
export function accessOk(mode: Access, roles: string[], server: Server | null | undefined, member: Member | null | undefined, uid = myUid()) {
  if (mode === 'all') return true;
  if (!server) return false;
  if (permsFor(server, member, uid).has('admin')) return true;
  return mode === 'roles' && !!member?.roles.some((r) => roles.includes(r));
}
export const canSeeRoom = (server: Server | null | undefined, member: Member | null | undefined, ch: Channel, uid = myUid()) => accessOk(ch.view, ch.viewRoles, server, member, uid);
/** Why you cannot write in a room, or null when you can. */
export function writeBlock(server: Server | null | undefined, member: Member | null | undefined, ch: Channel, uid = myUid(), now = Date.now()): 'hidden' | 'send' | 'locked' | 'announcement' | 'timeout' | null {
  const perms = permsFor(server, member, uid);
  if (!canSeeRoom(server, member, ch, uid)) return 'hidden';
  if (member && member.timeoutUntil > now && server?.ownerId !== uid) return 'timeout';
  if (ch.type === 'announcement' && !perms.has('manageMessages')) return 'announcement';
  if (ch.locked && !perms.has('manageMessages')) return 'locked';
  if (!accessOk(ch.send, ch.sendRoles, server, member, uid)) return 'send';
  return null;
}
export function isModerator(server: Server | null | undefined, member: Member | null | undefined, uid = myUid()) {
  const p = permsFor(server, member, uid);
  return p.has('manageMessages') || p.has('kick') || p.has('ban') || p.has('manageChannels') || p.has('manageRoles');
}

/** Your own member record in each of these spaces. */
export function useMyMembers(sids: string[]) {
  const uid = session.use((s) => s.user?.uid ?? null);
  return useLiveDocs(uid ? sids.map((sid) => `servers/${sid}/members/${uid}`) : [], toMember);
}

/** Rooms you can see in each of these spaces (others are left out). */
export function useVisibleChannels(sids: string[]) {
  const all = useAllChannels(sids);
  const servers = useLiveDocs(sids.map((sid) => `servers/${sid}`), toServer);
  const members = useMyMembers(sids);
  const uid = session.use((s) => s.user?.uid ?? '');
  return useMemo(() => {
    const out: Record<string, Channel[] | undefined> = {};
    for (const sid of sids) {
      const list = all[`channels:${sid}`];
      const server = servers[`servers/${sid}`];
      const member = members[`servers/${sid}/members/${uid}`];
      out[`channels:${sid}`] = list ? list.filter((c) => canSeeRoom(server, member, c, uid)) : undefined;
    }
    return out;
  }, [sids, all, servers, members, uid]);
}
