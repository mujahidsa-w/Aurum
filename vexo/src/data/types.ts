import type { FocusMode } from '../lib/focus';

export type Status = 'online' | 'idle' | 'dnd' | 'invisible';
export type Presence = 'online' | 'idle' | 'dnd' | 'offline';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  bannerColor: string;
  banner: string | null;
  about: string;
  pronouns: string;
  /** Where they are and their link (profile). */
  location: string;
  website: string;
  /** The blue tick, given by an admin. */
  verified: boolean;
  /** VIBE Premium: until when (ms, 0 = never had it), and whether it is on now. */
  premiumUntil: number;
  premium: boolean;
  status: Status;
  customStatus: string;
  lastActive: number;
  afk: boolean;
  createdAt: number;
  cosmetics: { frame: string; theme: string; name: string; badge: string; effect: string; aura: string };
  /** Quiet hours, and the time zone they are in. */
  focus: FocusMode[];
  tz: string;
  /** Level points (lifetime coins) and the check-in streak, copied from the wallet. */
  xp: number;
  streak: number;
  streakDay: number;
  /** The longest check-in streak (for the streak badge). */
  bestStreak: number;
  /** Favourite games, shown on the profile. */
  games: string[];
}

export type Perm = 'admin' | 'manageServer' | 'manageChannels' | 'manageRoles' | 'kick' | 'ban' | 'manageMessages';
export const PERMS: Perm[] = ['admin', 'manageServer', 'manageChannels', 'manageRoles', 'kick', 'ban', 'manageMessages'];

export interface Role {
  name: string;
  color: string;
  position: number;
  hoist: boolean;
  perms: Perm[];
}

/** Who can do something in a room: everyone, people with certain roles, or only admins. */
export type Access = 'all' | 'roles' | 'admins';

export interface Category {
  id: string;
  name: string;
  /** Who can see the rooms in it (rooms that follow the category). */
  view?: Access;
  viewRoles?: string[];
}

export interface Server {
  id: string;
  name: string;
  icon: string | null;
  ownerId: string;
  description: string;
  public: boolean;
  createdAt: number;
  roles: Record<string, Role>;
  permRoles: Partial<Record<Perm, string[]>>;
  categories: Category[];
  memberCount: number;
  welcome: Welcome | null;
}

export interface Member {
  id: string; // uid
  uid: string;
  roles: string[];
  nick: string;
  joinedAt: number;
  /** Timed out: cannot send messages until then (0 = not timed out). */
  timeoutUntil: number;
}

export type ChannelType = 'text' | 'announcement' | 'voice' | 'forum';

export interface Channel {
  id: string;
  name: string;
  type: ChannelType;
  topic: string;
  categoryId: string | null;
  position: number;
  lastMessageAt: number;
  lastMessageBy: string;
  /** Forum channels: the tags posts can carry. */
  tags: string[];
  /** Who can see the room and who can write in it. */
  view: Access;
  viewRoles: string[];
  send: Access;
  sendRoles: string[];
  /** Takes its view setting from its category. */
  sync: boolean;
  /** Locked: only people who can manage messages can write. */
  locked: boolean;
  /** Seconds each person waits between messages (0 = off). */
  slowmode: number;
}
/** A side conversation under a message, or a post in a forum channel. */
export interface Thread {
  id: string;
  name: string;
  parentId: string;
  messageId: string | null;
  createdBy: string;
  createdAt: number;
  lastMessageAt: number;
  lastMessageBy: string;
  count: number;
  archived: boolean;
  forum: boolean;
  snippet: string;
  tags: string[];
}
export interface ServerEvent {
  id: string;
  name: string;
  description: string;
  startAt: number;
  endAt: number;
  channelId: string | null;
  place: string;
  createdBy: string;
  interested: string[];
}
export interface Welcome {
  enabled: boolean;
  description: string;
  channels: { id: string; emoji: string; text: string }[];
}

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  w?: number;
  h?: number;
  /** Voice messages: length in seconds and a compact waveform. */
  dur?: number;
  wave?: string;
}
export interface PollOption {
  id: string;
  text: string;
}
export interface Poll {
  q: string;
  options: PollOption[];
  multi: boolean;
  endsAt: number;
}
export interface Gif {
  url: string;
  w: number;
  h: number;
}
export interface ServerEmoji {
  id: string;
  name: string;
  data: string;
  by: string;
}

export interface ReplyRef {
  id: string;
  authorId: string;
  snippet: string;
}

export interface Message {
  id: string;
  authorId: string;
  content: string;
  createdAt: number;
  editedAt: number;
  replyTo: ReplyRef | null;
  attachments: Attachment[];
  reactions: Record<string, string[]>;
  mentions: string[];
  mentionsEveryone: boolean;
  pinned: boolean;
  /** 'ttl': someone changed how long messages last in a DM (content holds the seconds). */
  kind: 'default' | 'join' | 'ttl' | 'mod';
  /** Disappearing messages: seconds after sending when it is gone (0 = keeps). */
  ttl: number;
  forwarded: { authorId: string; from: string } | null;
  /** An animated sticker (emoji code point, e.g. 1f602). */
  sticker: string | null;
  gif: Gif | null;
  /** Sent with "Send later". */
  scheduled: boolean;
  poll: Poll | null;
  /** A gift sent with coins. */
  gift: { id: string; to: string; gid: string } | null;
  pending?: boolean;
}

export interface Bookmark {
  id: string; // message id
  basePath: string;
  url: string;
  serverId: string | null;
  channelId: string;
  authorId: string;
  snippet: string;
  at: number;
  savedAt: number;
}

/** A message written now and sent later (by this app, or by the push sender when it is closed). */
export interface Scheduled {
  id: string;
  basePath: string;
  target: ChatTarget;
  content: string;
  mentions: string[];
  snippet: string;
  sendAt: number;
}

/** A line or a photo that lasts a day, for friends or for a whole space. */
export interface Moment {
  id: string;
  /** Firestore path of the moment. */
  path: string;
  authorId: string;
  /** The space it was shared with (null: friends). */
  serverId: string | null;
  text: string;
  bg: number;
  image: string | null;
  thumb: string | null;
  createdAt: number;
  seenBy: string[];
}

export interface Reminder {
  id: string;
  due: number;
  url: string;
  snippet: string;
  nativeId: number;
}

export interface DmChannel {
  id: string;
  type: 'dm' | 'group';
  members: string[];
  name: string;
  icon: string | null;
  ownerId: string;
  createdAt: number;
  lastMessageAt: number;
  lastMessageBy: string;
  lastSnippet: string;
  /** A call that is ringing or going on in this DM. */
  call: { by: string; at: number; video: boolean } | null;
  /** Disappearing messages: new messages last this many seconds (0 = off). */
  ttl: number;
}

export type RelationType = 'friend' | 'incoming' | 'outgoing' | 'blocked';
export interface Relationship {
  id: string; // other uid
  type: RelationType;
  since: number;
}

export interface InboxItem {
  id: string;
  authorId: string;
  serverId: string | null;
  channelId: string;
  messageId: string;
  snippet: string;
  at: number;
  threadId: string | null;
  /** Mentioned, or replied to. */
  kind: 'mention' | 'reply';
}

export interface Ban {
  id: string;
  by: string;
  reason: string;
  at: number;
}

/** Where a conversation's messages live. */
export interface ChatTarget {
  kind: 'channel' | 'dm' | 'thread' | 'live' | 'reel';
  serverId: string | null;
  channelId: string; // channel id, dm id, thread id or live id
  basePath: string; // collection path that holds `messages` and `typing`
  /** Threads: the channel they belong to. */
  parentId?: string;
  /** DMs with disappearing messages: how long new ones last, in seconds. */
  ttl?: number;
  /** Rooms with slowmode: seconds between your messages. */
  slowmode?: number;
}

export function channelTarget(serverId: string, channelId: string): ChatTarget {
  return { kind: 'channel', serverId, channelId, basePath: `servers/${serverId}/channels/${channelId}` };
}
export function dmTarget(dmId: string): ChatTarget {
  return { kind: 'dm', serverId: null, channelId: dmId, basePath: `dms/${dmId}` };
}
export function liveTarget(liveId: string): ChatTarget {
  return { kind: 'live', serverId: null, channelId: liveId, basePath: `lives/${liveId}` };
}
export function reelTarget(reelId: string): ChatTarget {
  return { kind: 'reel', serverId: null, channelId: reelId, basePath: `reels/${reelId}` };
}
export function threadTarget(serverId: string, threadId: string, parentId: string): ChatTarget {
  return { kind: 'thread', serverId, channelId: threadId, basePath: `servers/${serverId}/threads/${threadId}`, parentId };
}
/** Where a conversation lives in the app. */
export function targetUrl(t: ChatTarget) {
  if (t.kind === 'dm') return `/channels/@me/${t.channelId}`;
  if (t.kind === 'thread') return `/channels/${t.serverId}/${t.parentId}/t/${t.channelId}`;
  return `/channels/${t.serverId}/${t.channelId}`;
}
