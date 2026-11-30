import type { DocumentData } from 'firebase/firestore';
import { toMillis } from '../lib/time';
import type { Ban, Bookmark, Channel, DmChannel, InboxItem, Member, Message, Relationship, Reminder, Server, ServerEmoji, UserProfile } from './types';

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
    },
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
  };
}

export function toMember(id: string, d: DocumentData): Member {
  return {
    id,
    uid: s(d.uid, id),
    roles: Array.isArray(d.roles) ? d.roles : [],
    nick: s(d.nick),
    joinedAt: toMillis(d.joinedAt),
  };
}

export function toChannel(id: string, d: DocumentData): Channel {
  return {
    id,
    name: s(d.name, 'channel'),
    type: d.type === 'announcement' || d.type === 'voice' ? d.type : 'text',
    topic: s(d.topic),
    categoryId: typeof d.categoryId === 'string' ? d.categoryId : null,
    position: typeof d.position === 'number' ? d.position : 0,
    lastMessageAt: toMillis(d.lastMessageAt),
    lastMessageBy: s(d.lastMessageBy),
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
    kind: d.kind === 'join' ? 'join' : 'default',
    forwarded: d.forwarded && typeof d.forwarded === 'object' ? { authorId: s(d.forwarded.authorId), from: s(d.forwarded.from) } : null,
    sticker: typeof d.sticker === 'string' ? d.sticker : null,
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
    serverId: typeof d.serverId === 'string' ? d.serverId : null,
    channelId: s(d.channelId),
    authorId: s(d.authorId),
    snippet: s(d.snippet),
    at: toMillis(d.at),
    savedAt: toMillis(d.savedAt),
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
  };
}

export function toBan(id: string, d: DocumentData): Ban {
  return { id, by: s(d.by), reason: s(d.reason), at: toMillis(d.at) };
}
