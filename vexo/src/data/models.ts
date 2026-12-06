import type { DocumentData } from 'firebase/firestore';
import { cleanFocus } from '../lib/focus';
import { toMillis } from '../lib/time';
import type { Access, Scheduled, Ban, Bookmark, Channel, DmChannel, InboxItem, Member, Message, Relationship, Reminder, Server, ServerEmoji, ServerEvent, Thread, UserProfile } from './types';

const s = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

export function toUser(id: string, d: DocumentData): UserProfile {
  return {
    id,
    username: s(d.username, 'user'),
    displayName: s(d.displayName) || s(d.username, 'user'),
    avatar: typeof d.avatar === 'string' ? d.avatar : null,
    banner: typeof d.banner === 'string' ? d.banner : null,
    bannerColor: s(d.bannerColor, '#2a3540'),
    about: s(d.about),
    pronouns: s(d.pronouns),
    location: s(d.location),
    website: s(d.website),
    verified: d.verified === true,
    premiumUntil: toMillis(d.premiumUntil),
    premium: toMillis(d.premiumUntil) > Date.now(),
    status: (['online', 'idle', 'dnd', 'invisible'].includes(d.status) ? d.status : 'online') as UserProfile['status'],
    customStatus: s(d.customStatus),
    lastActive: toMillis(d.lastActive),
    afk: !!d.afk,
    createdAt: toMillis(d.createdAt),
    cosmetics: {
      frame: s(d.cosmetics?.frame),
      theme: s(d.cosmetics?.theme),
      name: s(d.cosmetics?.name),
      badge: s(d.cosmetics?.badge),
      effect: s(d.cosmetics?.effect),
      aura: s(d.cosmetics?.aura),
    },
    focus: cleanFocus(d.focus),
    tz: s(d.tz),
    xp: typeof d.xp === 'number' ? d.xp : 0,
    streak: typeof d.streak === 'number' ? d.streak : 0,
    streakDay: typeof d.streakDay === 'number' ? d.streakDay : 0,
    bestStreak: Math.max(typeof d.bestStreak === 'number' ? d.bestStreak : 0, typeof d.streak === 'number' ? d.streak : 0),
    games: Array.isArray(d.games) ? d.games.filter((x: unknown): x is string => typeof x === 'string').map((x: string) => x.slice(0, 32)).slice(0, 6) : [],
  };
}

export function toServer(id: string, d: DocumentData): Server {
  return {
    id,
    name: s(d.name, 'Server'),
    icon: typeof d.icon === 'string' ? d.icon : null,
    ownerId: s(d.ownerId),
    description: s(d.description),
    public: !!d.public,
    createdAt: toMillis(d.createdAt),
    roles: d.roles && typeof d.roles === 'object' ? d.roles : {},
    permRoles: d.permRoles && typeof d.permRoles === 'object' ? d.permRoles : {},
    categories: Array.isArray(d.categories) ? d.categories : [],
    memberCount: typeof d.memberCount === 'number' ? d.memberCount : 1,
    welcome:
      d.welcome && typeof d.welcome === 'object'
        ? {
            enabled: d.welcome.enabled === true,
            description: s(d.welcome.description),
            channels: Array.isArray(d.welcome.channels)
              ? d.welcome.channels
                  .filter((c: { id?: unknown }) => c && typeof c.id === 'string')
                  .map((c: { id: string; emoji?: unknown; text?: unknown }) => ({ id: c.id, emoji: s(c.emoji), text: s(c.text) }))
              : [],
          }
        : null,
  };
}

export function toMember(id: string, d: DocumentData): Member {
  return {
    id,
    uid: s(d.uid, id),
    roles: Array.isArray(d.roles) ? d.roles : [],
    nick: s(d.nick),
    joinedAt: toMillis(d.joinedAt),
    timeoutUntil: toMillis(d.timeoutUntil),
  };
}

export function toChannel(id: string, d: DocumentData): Channel {
  return {
    id,
    name: s(d.name, 'channel'),
    type: d.type === 'announcement' || d.type === 'voice' || d.type === 'forum' ? d.type : 'text',
    topic: s(d.topic),
    categoryId: typeof d.categoryId === 'string' ? d.categoryId : null,
    position: typeof d.position === 'number' ? d.position : 0,
    lastMessageAt: toMillis(d.lastMessageAt),
    lastMessageBy: s(d.lastMessageBy),
    tags: Array.isArray(d.tags) ? d.tags.filter((x: unknown): x is string => typeof x === 'string') : [],
    view: access(d.view),
    viewRoles: strings(d.viewRoles),
    send: access(d.send),
    sendRoles: strings(d.sendRoles),
    sync: d.sync !== false,
    locked: d.locked === true,
    slowmode: typeof d.slowmode === 'number' && d.slowmode > 0 ? d.slowmode : 0,
  };
}
const access = (v: unknown): Access => (v === 'roles' || v === 'admins' ? v : 'all');
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function toThread(id: string, d: DocumentData): Thread {
  return {
    id,
    name: s(d.name, 'thread'),
    parentId: s(d.parentId),
    messageId: typeof d.messageId === 'string' ? d.messageId : null,
    createdBy: s(d.createdBy),
    createdAt: toMillis(d.createdAt),
    lastMessageAt: toMillis(d.lastMessageAt) || toMillis(d.createdAt),
    lastMessageBy: s(d.lastMessageBy),
    count: typeof d.count === 'number' ? d.count : 0,
    archived: d.archived === true,
    forum: d.forum === true,
    snippet: s(d.snippet),
    tags: Array.isArray(d.tags) ? d.tags.filter((x: unknown): x is string => typeof x === 'string') : [],
  };
}

export function toEvent(id: string, d: DocumentData): ServerEvent {
  const startAt = toMillis(d.startAt);
  return {
    id,
    name: s(d.name, 'Event'),
    description: s(d.description),
    startAt,
    endAt: toMillis(d.endAt) || startAt + 2 * 3600000,
    channelId: typeof d.channelId === 'string' && d.channelId ? d.channelId : null,
    place: s(d.place),
    createdBy: s(d.createdBy),
    interested: Array.isArray(d.interested) ? d.interested : [],
  };
}

export function toMessage(id: string, d: DocumentData): Message {
  return {
    id,
    authorId: s(d.authorId),
    content: s(d.content),
    createdAt: toMillis(d.createdAt) || Date.now(),
    editedAt: toMillis(d.editedAt),
    replyTo: d.replyTo && typeof d.replyTo === 'object' ? d.replyTo : null,
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
    reactions: d.reactions && typeof d.reactions === 'object' ? d.reactions : {},
    mentions: Array.isArray(d.mentions) ? d.mentions : [],
    mentionsEveryone: !!d.mentionsEveryone,
    pinned: !!d.pinned,
    kind: d.kind === 'join' || d.kind === 'ttl' || d.kind === 'mod' ? d.kind : 'default',
    ttl: typeof d.ttl === 'number' && d.ttl > 0 ? d.ttl : 0,
    forwarded: d.forwarded && typeof d.forwarded === 'object' ? { authorId: s(d.forwarded.authorId), from: s(d.forwarded.from) } : null,
    sticker: typeof d.sticker === 'string' ? d.sticker : null,
    gift: d.gift && typeof d.gift.id === 'string' && typeof d.gift.to === 'string' ? { id: d.gift.id, to: d.gift.to, gid: s(d.gift.gid) } : null,
    scheduled: d.scheduled === true,
    gif: d.gif && typeof d.gif.url === 'string' ? { url: d.gif.url, w: Number(d.gif.w) || 300, h: Number(d.gif.h) || 200 } : null,
    poll:
      d.poll && typeof d.poll.q === 'string' && Array.isArray(d.poll.options)
        ? {
            q: d.poll.q,
            options: d.poll.options.filter((o: { id?: unknown; text?: unknown }) => o && typeof o.id === 'string').map((o: { id: string; text?: unknown }) => ({ id: o.id, text: s(o.text) })),
            multi: d.poll.multi === true,
            endsAt: toMillis(d.poll.endsAt),
          }
        : null,
  };
}

export function toServerEmoji(id: string, d: DocumentData): ServerEmoji {
  return { id, name: s(d.name, 'emoji'), data: s(d.data), by: s(d.by) };
}

export function toBookmark(id: string, d: DocumentData): Bookmark {
  return {
    id,
    basePath: s(d.basePath),
    url: s(d.url),
    serverId: typeof d.serverId === 'string' ? d.serverId : null,
    channelId: s(d.channelId),
    authorId: s(d.authorId),
    snippet: s(d.snippet),
    at: toMillis(d.at),
    savedAt: toMillis(d.savedAt),
  };
}

export function toScheduled(id: string, d: DocumentData): Scheduled {
  const t = d.target && typeof d.target === 'object' ? d.target : {};
  const kind = t.kind === 'dm' || t.kind === 'thread' ? t.kind : 'channel';
  return {
    id,
    basePath: s(d.basePath),
    target: { kind, serverId: typeof t.serverId === 'string' ? t.serverId : null, channelId: s(t.channelId), basePath: s(d.basePath), ...(typeof t.parentId === 'string' ? { parentId: t.parentId } : {}) },
    content: s(d.content),
    mentions: Array.isArray(d.mentions) ? d.mentions.filter((x: unknown): x is string => typeof x === 'string') : [],
    snippet: s(d.snippet),
    sendAt: toMillis(d.sendAt),
  };
}

export function toReminder(id: string, d: DocumentData): Reminder {
  return { id, due: typeof d.due === 'number' ? d.due : 0, url: s(d.url), snippet: s(d.snippet), nativeId: typeof d.nativeId === 'number' ? d.nativeId : 0 };
}

export function toDm(id: string, d: DocumentData): DmChannel {
  return {
    id,
    type: d.type === 'group' ? 'group' : 'dm',
    members: Array.isArray(d.members) ? d.members : [],
    name: s(d.name),
    icon: typeof d.icon === 'string' ? d.icon : null,
    ownerId: s(d.ownerId),
    createdAt: toMillis(d.createdAt),
    lastMessageAt: toMillis(d.lastMessageAt) || toMillis(d.createdAt),
    lastMessageBy: s(d.lastMessageBy),
    lastSnippet: s(d.lastSnippet),
    call: d.call && typeof d.call.by === 'string' ? { by: d.call.by, at: toMillis(d.call.at) || Date.now(), video: d.call.video === true } : null,
    ttl: typeof d.ttl === 'number' && d.ttl > 0 ? d.ttl : 0,
  };
}

export function toRelationship(id: string, d: DocumentData): Relationship {
  return { id, type: d.type, since: toMillis(d.since) };
}

export function toInbox(id: string, d: DocumentData): InboxItem {
  return {
    id,
    authorId: s(d.authorId),
    serverId: typeof d.serverId === 'string' ? d.serverId : null,
    channelId: s(d.channelId),
    messageId: s(d.messageId),
    snippet: s(d.snippet),
    at: toMillis(d.at),
    threadId: typeof d.threadId === 'string' ? d.threadId : null,
    kind: d.kind === 'reply' ? 'reply' : 'mention',
  };
}

export function toBan(id: string, d: DocumentData): Ban {
  return { id, by: s(d.by), reason: s(d.reason), at: toMillis(d.at) };
}
