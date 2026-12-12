import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  FieldPath,
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { dmIdFor, normalizeUsername, randomId, USERNAME_RE } from '../lib/ids';
import { compressImage, readAsDataUrl } from '../lib/image';
import { myTimeZone, type FocusMode } from '../lib/focus';
import { forgetDevice, notifyPush } from '../lib/push';
import { addReactionCount, recordMessage, UPLOAD_MAX, UPLOAD_MAX_PREMIUM } from './economy';
import { BIG_PREFIX, bigUrl, canUploadBig, uploadBig, uploadProgress$ } from '../lib/bigUpload';
import { evict } from './live';
import { toChannel, toDm, toServer } from './models';
import { myUid, profileGate, session } from './session';
import { targetUrl, type Access, type Channel, type Moment, type Scheduled, type Attachment, type Category, type ChannelType, type ChatTarget, type Gif, type Perm, type PollOption, type ReplyRef, type Role, type Server, type Status, type UserProfile } from './types';

const BANNER_COLORS = ['#3b4a5a', '#4a3b5a', '#5a3b44', '#3b5a4e', '#5a4c3b', '#2f4f6b', '#6b3f2f'];

// ---------- auth ----------
export async function registerEmail(email: string, password: string, displayName: string, username: string) {
  const name = normalizeUsername(username);
  if (!USERNAME_RE.test(name)) throw new Error('username-format');
  profileGate.pending = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    try {
      await createProfile(cred.user.uid, displayName, name);
      sendEmailVerification(cred.user, { url: siteUrl('/login') }).catch(() => {});
    } catch (e) {
      // Username was taken between the check and the write: let them pick another.
      session.set((s) => ({ ...s, phase: 'needsProfile' }));
      throw e;
    }
  } finally {
    profileGate.pending = false;
  }
}

export const loginEmail = (email: string, password: string) => signInWithEmailAndPassword(auth, email.trim(), password);

export async function loginGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return await signInWithPopup(auth, provider);
  } catch (e) {
    // Popups blocked (or not possible, as in some in-app browsers): go to Google in this tab instead.
    if (/popup-blocked|operation-not-supported-in-this-environment|web-storage-unsupported/.test((e as { code?: string })?.code ?? '')) {
      await signInWithRedirect(auth, provider);
      return new Promise<never>(() => {});
    }
    throw e;
  }
}

export const sendReset = (email: string) => sendPasswordResetEmail(auth, email.trim());

/** A link back to whichever copy of the site this is (Firebase or a self-hosted domain). */
function siteUrl(path: string) {
  const own = /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  return (own ? location.origin : 'https://vexo-3d60f.web.app') + path;
}
export const resendVerification = () => sendEmailVerification(auth.currentUser!, { url: siteUrl('/login') });

/** Re-read the account from Firebase; returns whether the email is now verified. */
export async function refreshVerified() {
  await auth.currentUser?.reload();
  session.set((s) => ({ ...s }));
  return !!auth.currentUser?.emailVerified;
}
export async function logout() {
  const { leaveRoom } = await import('../lib/call');
  await leaveRoom();
  // This phone or browser should stop getting the account's notifications.
  await forgetDevice();
  await signOut(auth);
}

export async function isUsernameFree(name: string) {
  const s = await getDoc(doc(db, 'usernames', name));
  return !s.exists();
}

export function suggestUsername(seed: string) {
  const base = normalizeUsername(seed)
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 24);
  return base.length >= 2 ? base : 'user' + Math.floor(Math.random() * 9000 + 1000);
}

export async function createProfile(uid: string, displayName: string, username: string) {
  const name = normalizeUsername(username);
  if (!USERNAME_RE.test(name)) throw new Error('username-format');
  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', name), { uid });
  batch.set(doc(db, 'users', uid), {
    username: name,
    displayName: displayName.trim().slice(0, 32) || name,
    avatar: null,
    banner: null,
    bannerColor: BANNER_COLORS[Math.floor(Math.random() * BANNER_COLORS.length)],
    about: '',
    pronouns: '',
    status: 'online',
    customStatus: '',
    afk: false,
    lastActive: serverTimestamp(),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (e) {
    if (!(await isUsernameFree(name).catch(() => false))) throw new Error('username-taken');
    throw e;
  }
}

export async function updateProfile(patch: Partial<Pick<UserProfile, 'displayName' | 'avatar' | 'banner' | 'bannerColor' | 'about' | 'pronouns' | 'customStatus' | 'games' | 'location' | 'website'>>) {
  await updateDoc(doc(db, 'users', myUid()), patch);
}

/** Focus modes are public (your profile says when you are in one), in your time zone. */
export async function saveFocus(focus: FocusMode[]) {
  await updateDoc(doc(db, 'users', myUid()), { focus: focus.slice(0, 4), tz: myTimeZone() });
}

/** Muted spaces: no notifications from them, here or on your phone. */
export async function setSpaceMuted(sid: string, muted: boolean) {
  await setDoc(doc(db, 'userSettings', myUid()), { muted: muted ? arrayUnion(sid) : arrayRemove(sid) }, { merge: true });
}

export async function setStatus(status: Status) {
  await updateDoc(doc(db, 'users', myUid()), { status });
}

export async function changeUsername(next: string) {
  const name = normalizeUsername(next);
  if (!USERNAME_RE.test(name)) throw new Error('username-format');
  const me = session.get().profile!;
  if (name === me.username) return;
  if (!(await isUsernameFree(name))) throw new Error('username-taken');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'usernames', me.username));
  batch.set(doc(db, 'usernames', name), { uid: me.id });
  batch.update(doc(db, 'users', me.id), { username: name });
  await batch.commit();
}

export async function changePassword(current: string, next: string) {
  const u = auth.currentUser!;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, current));
  await updatePassword(u, next);
}

export async function deleteAccount(password?: string) {
  const u = auth.currentUser!;
  const me = session.get().profile;
  if (password && u.email) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
  const owned = await getDocs(query(collection(db, 'servers'), where('ownerId', '==', u.uid), limit(1)));
  if (!owned.empty) throw new Error('owns-servers');
  const mine = await getDocs(collection(db, 'users', u.uid, 'servers'));
  for (const s of mine.docs) await leaveServer(s.id).catch(() => {});
  const rels = await getDocs(collection(db, 'users', u.uid, 'relationships'));
  for (const r of rels.docs) await removeRelationship(r.id).catch(() => {});
  const batch = writeBatch(db);
  if (me) batch.delete(doc(db, 'usernames', me.username));
  batch.delete(doc(db, 'users', u.uid));
  batch.delete(doc(db, 'userSettings', u.uid));
  batch.delete(doc(db, 'readStates', u.uid));
  await batch.commit();
  await deleteUser(u);
}

// ---------- images & files ----------
export async function avatarFromFile(file: File) {
  const r = await compressImage(file, { max: 256, maxBytes: 120000, square: true, quality: 0.9 });
  return r.dataUrl;
}
export async function bannerFromFile(file: File) {
  const r = await compressImage(file, { max: 960, maxBytes: 250000, quality: 0.86 });
  return r.dataUrl;
}

export const MAX_FILE = 700 * 1024;

export async function uploadFile(file: File): Promise<Attachment> {
  const id = randomId(20);
  let data: string;
  let mime = file.type || 'application/octet-stream';
  let size = file.size;
  let w: number | undefined;
  let h: number | undefined;
  const isImage = /^image\/(png|jpe?g|webp|bmp|avif)$/.test(mime);
  if (isImage) {
    const r = await compressImage(file, { max: 1600, maxBytes: 680000, quality: 0.86 });
    data = r.dataUrl;
    mime = 'image/webp';
    size = r.bytes;
    w = r.width;
    h = r.height;
  } else {
    if (file.size > MAX_FILE) {
      if (!canUploadBig()) throw new Error('too-big');
      // Big files go to the file store (300 MB, 1 GB with Premium), not into the database.
      const max = session.get().profile?.premium ? UPLOAD_MAX_PREMIUM : UPLOAD_MAX;
      if (file.size > max) throw new Error(max === UPLOAD_MAX ? 'too-big-free' : 'too-big-premium');
      uploadProgress$.set(0);
      try {
        const bigId = await uploadBig(file, (p) => uploadProgress$.set(p));
        return { id: bigId, name: file.name.slice(0, 120), mime, size: file.size };
      } catch (e) {
        const m = (e as Error).message;
        throw new Error(m === 'too-big' ? 'too-big-free' : m);
      } finally {
        uploadProgress$.set(null);
      }
    }
    data = await readAsDataUrl(file);
    if (mime === 'image/gif') {
      const dims = await imageSize(data).catch(() => null);
      if (dims) {
        w = dims.w;
        h = dims.h;
      }
    }
  }
  await setDoc(doc(db, 'files', id), { owner: myUid(), data, mime, name: file.name.slice(0, 120), size, createdAt: serverTimestamp() });
  return { id, name: file.name.slice(0, 120), mime, size, ...(w ? { w, h } : {}) };
}

function imageSize(src: string) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = reject;
    img.src = src;
  });
}

const fileCache = new Map<string, Promise<string | null>>();
export function loadFile(id: string) {
  if (id.startsWith(BIG_PREFIX)) return Promise.resolve(bigUrl(id));
  let p = fileCache.get(id);
  if (!p) {
    p = getDoc(doc(db, 'files', id))
      .then((s) => (s.exists() ? (s.data().data as string) : null))
      .catch(() => null);
    fileCache.set(id, p);
  }
  return p;
}

// ---------- servers ----------
type Template = 'gaming' | 'friends' | 'study' | 'club' | 'creators' | 'blank';

const TEMPLATES: Record<Template, { categories: { name: string; channels: [string, ChannelType][] }[] }> = {
  blank: { categories: [{ name: 'Text channels', channels: [['general', 'text']] }] },
  friends: {
    categories: [
      { name: 'Info', channels: [['welcome', 'announcement']] },
      { name: 'Hangout', channels: [['general', 'text'], ['memes', 'text'], ['plans', 'text']] },
    ],
  },
  gaming: {
    categories: [
      { name: 'Info', channels: [['welcome-and-rules', 'announcement'], ['announcements', 'announcement']] },
      { name: 'Text channels', channels: [['general', 'text'], ['clips-and-highlights', 'text'], ['looking-for-group', 'text']] },
    ],
  },
  study: {
    categories: [
      { name: 'Info', channels: [['welcome', 'announcement'], ['notes-and-resources', 'text']] },
      { name: 'Study', channels: [['general', 'text'], ['homework-help', 'text'], ['session-planning', 'text']] },
    ],
  },
  creators: {
    categories: [
      { name: 'Info', channels: [['welcome', 'announcement'], ['announcements', 'announcement']] },
      { name: 'Studio', channels: [['general', 'text'], ['showcase', 'text'], ['feedback', 'text'], ['collabs', 'text']] },
      { name: 'Voice', channels: [['studio-hangout', 'voice']] },
    ],
  },
  club: {
    categories: [
      { name: 'Info', channels: [['welcome-and-rules', 'announcement'], ['announcements', 'announcement'], ['resources', 'text']] },
      { name: 'Community', channels: [['general', 'text'], ['meeting-plans', 'text'], ['off-topic', 'text']] },
    ],
  },
};

export async function createServer(name: string, icon: string | null, template: Template = 'blank') {
  const uid = myUid();
  const sref = doc(collection(db, 'servers'));
  const sid = sref.id;
  const tpl = TEMPLATES[template];
  const categories: Category[] = tpl.categories.map((c) => ({ id: randomId(8), name: c.name }));
  const batch = writeBatch(db);
  batch.set(sref, {
    name: name.trim().slice(0, 100),
    icon,
    ownerId: uid,
    description: '',
    public: false,
    createdAt: serverTimestamp(),
    roles: {},
    permRoles: {},
    categories,
    memberCount: 1,
  });
  batch.set(doc(db, 'servers', sid, 'members', uid), { uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'owner' });
  let pos = 0;
  let firstChannel = '';
  tpl.categories.forEach((c, ci) => {
    for (const [cname, type] of c.channels) {
      const cref = doc(collection(db, 'servers', sid, 'channels'));
      if (!firstChannel && type === 'text') firstChannel = cref.id;
      batch.set(cref, { name: cname, type, topic: '', categoryId: categories[ci].id, position: pos++, lastMessageAt: 0, lastMessageBy: '', createdAt: serverTimestamp() });
    }
  });
  batch.set(doc(db, 'users', uid, 'servers', sid), { joinedAt: serverTimestamp(), position: Date.now() });
  await batch.commit();
  return { sid, firstChannel };
}

export async function resolveInvite(code: string) {
  const inv = await getDoc(doc(db, 'invites', code));
  if (!inv.exists()) return null;
  const serverId = inv.data().serverId as string;
  const s = await getDoc(doc(db, 'servers', serverId));
  if (!s.exists()) return null;
  return { code, server: toServer(s.id, s.data()) };
}

export async function joinServer(sid: string, via: string) {
  const uid = myUid();
  const batch = writeBatch(db);
  batch.set(doc(db, 'servers', sid, 'members', uid), { uid, roles: [], nick: '', joinedAt: serverTimestamp(), via });
  batch.set(doc(db, 'users', uid, 'servers', sid), { joinedAt: serverTimestamp(), position: Date.now() });
  batch.update(doc(db, 'servers', sid), { memberCount: increment(1) });
  await batch.commit();
  // Announce the join in the first text channel.
  try {
    const chans = await getDocs(collection(db, 'servers', sid, 'channels'));
    const first = chans.docs
      .map((d) => toChannel(d.id, d.data()))
      .filter((c) => c.type === 'text' && c.view === 'all' && c.send === 'all' && !c.locked)
      .sort((a, b) => a.position - b.position)[0];
    if (first) await sendMessage({ kind: 'channel', serverId: sid, channelId: first.id, basePath: `servers/${sid}/channels/${first.id}` }, { content: '', kind: 'join' });
  } catch {
    /* non-essential */
  }
}

export async function getOrCreateInvite(sid: string) {
  const uid = myUid();
  const existing = await getDocs(query(collection(db, 'invites'), where('createdBy', '==', uid), where('serverId', '==', sid), limit(1)));
  if (!existing.empty) return existing.docs[0].id;
  const code = randomId(8);
  await setDoc(doc(db, 'invites', code), { serverId: sid, createdBy: uid, createdAt: serverTimestamp() });
  return code;
}

export async function leaveServer(sid: string) {
  const uid = myUid();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'servers', sid, 'members', uid));
  batch.delete(doc(db, 'users', uid, 'servers', sid));
  batch.update(doc(db, 'servers', sid), { memberCount: increment(-1) });
  await batch.commit();
  evict(`q:channels:${sid}`);
  evict(`q:members:${sid}`);
}

/** Remove a stale rail entry (after being kicked or the server being deleted). */
export async function forgetServer(sid: string) {
  await deleteDoc(doc(db, 'users', myUid(), 'servers', sid)).catch(() => {});
}

export async function deleteServer(sid: string) {
  const uid = myUid();
  const [chans, members] = await Promise.all([getDocs(collection(db, 'servers', sid, 'channels')), getDocs(collection(db, 'servers', sid, 'members'))]);
  for (const c of chans.docs) await deleteChannel(sid, c.id).catch(() => {});
  const ops: (() => void)[] = [];
  let batch = writeBatch(db);
  let n = 0;
  const flush = async () => {
    if (n) await batch.commit();
    batch = writeBatch(db);
    n = 0;
  };
  for (const m of members.docs) {
    if (m.id === uid) continue;
    batch.delete(m.ref);
    if (++n >= 400) await flush();
  }
  await flush();
  void ops;
  const last = writeBatch(db);
  last.delete(doc(db, 'servers', sid, 'members', uid));
  last.delete(doc(db, 'servers', sid));
  last.delete(doc(db, 'users', uid, 'servers', sid));
  await last.commit();
}

export async function updateServer(sid: string, patch: Partial<Pick<Server, 'name' | 'icon' | 'description' | 'public' | 'categories' | 'welcome'>>) {
  await updateDoc(doc(db, 'servers', sid), patch);
}

export function permRolesFrom(roles: Record<string, Role>) {
  const out: Partial<Record<Perm, string[]>> = {};
  for (const [id, r] of Object.entries(roles)) for (const p of r.perms) (out[p] ??= []).push(id);
  return out;
}

export async function saveRoles(sid: string, roles: Record<string, Role>) {
  await updateDoc(doc(db, 'servers', sid), { roles, permRoles: permRolesFrom(roles) });
}

export async function setMemberRoles(sid: string, uid: string, roles: string[]) {
  await updateDoc(doc(db, 'servers', sid, 'members', uid), { roles });
}

export async function setNick(sid: string, nick: string) {
  await updateDoc(doc(db, 'servers', sid, 'members', myUid()), { nick: nick.trim().slice(0, 32) });
}

export async function kickMember(sid: string, uid: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'servers', sid, 'members', uid));
  batch.update(doc(db, 'servers', sid), { memberCount: increment(-1) });
  await batch.commit();
}

export async function banMember(sid: string, uid: string, reason: string) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'servers', sid, 'bans', uid), { by: myUid(), reason: reason.slice(0, 200), at: serverTimestamp() });
  batch.delete(doc(db, 'servers', sid, 'members', uid));
  batch.update(doc(db, 'servers', sid), { memberCount: increment(-1) });
  await batch.commit();
}

export const unbanMember = (sid: string, uid: string) => deleteDoc(doc(db, 'servers', sid, 'bans', uid));

export const transferOwnership = (sid: string, uid: string) => updateDoc(doc(db, 'servers', sid), { ownerId: uid });

// ---------- channels ----------
/** While typing a room name: the same rules as slugChannel, but it may be empty and end in a dash. */
export function typingSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-/, '')
    .slice(0, 100);
}

export function slugChannel(name: string) {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^\p{L}\p{N}-]/gu, '')
      .replace(/-+/g, '-')
      .slice(0, 100) || 'channel'
  );
}

export async function createChannel(sid: string, data: { name: string; type: ChannelType; topic?: string; categoryId: string | null; position: number; tags?: string[] }) {
  const ref = doc(collection(db, 'servers', sid, 'channels'));
  await setDoc(ref, {
    name: slugChannel(data.name),
    type: data.type,
    topic: data.topic ?? '',
    categoryId: data.categoryId,
    position: data.position,
    lastMessageAt: 0,
    lastMessageBy: '',
    createdAt: serverTimestamp(),
    ...(data.tags?.length ? { tags: data.tags.slice(0, 20) } : {}),
  });
  return ref.id;
}

export interface ChannelPatch {
  name?: string;
  topic?: string;
  type?: ChannelType;
  categoryId?: string | null;
  position?: number;
  tags?: string[];
  view?: Access;
  viewRoles?: string[];
  send?: Access;
  sendRoles?: string[];
  sync?: boolean;
  locked?: boolean;
  slowmode?: number;
}
export async function updateChannel(sid: string, cid: string, patch: ChannelPatch) {
  const p = { ...patch };
  if (p.name !== undefined) p.name = slugChannel(p.name);
  await updateDoc(doc(db, 'servers', sid, 'channels', cid), p);
}

export async function deleteChannel(sid: string, cid: string) {
  // Delete recent history in chunks, then the channel.
  for (let i = 0; i < 10; i++) {
    const msgs = await getDocs(query(collection(db, 'servers', sid, 'channels', cid, 'messages'), limit(400)));
    if (msgs.empty) break;
    const b = writeBatch(db);
    msgs.docs.forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  await deleteDoc(doc(db, 'servers', sid, 'channels', cid));
}

export async function reorderChannels(sid: string, ordered: { id: string; categoryId: string | null }[]) {
  const batch = writeBatch(db);
  ordered.forEach((c, i) => batch.update(doc(db, 'servers', sid, 'channels', c.id), { position: i, categoryId: c.categoryId }));
  await batch.commit();
}

// ---------- messages ----------
export interface OutgoingMessage {
  content: string;
  replyTo?: ReplyRef | null;
  attachments?: Attachment[];
  mentions?: string[];
  mentionsEveryone?: boolean;
  kind?: 'default' | 'join' | 'mod';
  inboxSnippet?: string;
  sticker?: string;
  gif?: Gif;
  poll?: { q: string; options: PollOption[]; multi: boolean; hours: number };
  forwarded?: { authorId: string; from: string } | null;
  /** Written earlier with "Send later". */
  scheduled?: boolean;
  /** A gift: which one, to whom, and its record. */
  gift?: { id: string; to: string; gid: string };
  /** More writes that must land together with the message (a gift's payment). */
  extraWrites?: (batch: WriteBatch, messagePath: string) => void;
}

/** Stickers, GIFs and polls travel as extra fields on the message. */
function extras(m: OutgoingMessage) {
  return {
    ...(m.sticker ? { sticker: m.sticker } : {}),
    ...(m.gift ? { gift: { id: m.gift.id, to: m.gift.to, gid: m.gift.gid } } : {}),
    ...(m.gif ? { gif: { url: m.gif.url, w: Math.round(m.gif.w), h: Math.round(m.gif.h) } } : {}),
    ...(m.poll
      ? {
          poll: {
            q: m.poll.q.trim().slice(0, 300),
            options: m.poll.options.map((o) => ({ id: o.id, text: o.text.trim().slice(0, 80) })),
            multi: m.poll.multi,
            endsAt: Timestamp.fromMillis(Date.now() + m.poll.hours * 3600000),
          },
        }
      : {}),
  };
}

export async function sendMessage(target: ChatTarget, m: OutgoingMessage) {
  const uid = myUid();
  const ref = doc(collection(db, target.basePath, 'messages'));
  const batch = writeBatch(db);
  batch.set(ref, {
    authorId: uid,
    content: m.content.slice(0, 4000),
    createdAt: serverTimestamp(),
    editedAt: 0,
    replyTo: m.replyTo ?? null,
    attachments: m.attachments ?? [],
    reactions: {},
    mentions: m.mentions ?? [],
    mentionsEveryone: !!m.mentionsEveryone,
    pinned: false,
    kind: m.kind ?? 'default',
    ...(m.forwarded ? { forwarded: m.forwarded } : {}),
    ...(target.kind === 'dm' && target.ttl ? { ttl: target.ttl } : {}),
    ...(m.scheduled ? { scheduled: true } : {}),
    ...extras(m),
  });
  const parent =
    target.kind === 'channel'
      ? doc(db, 'servers', target.serverId!, 'channels', target.channelId)
      : target.kind === 'thread'
        ? doc(db, 'servers', target.serverId!, 'threads', target.channelId)
        : doc(db, 'dms', target.channelId);
  if (target.kind === 'live' || target.kind === 'reel') {
    /* a live's comments have no parent to touch */
  } else if (target.kind === 'dm') {
    const preview = (m.inboxSnippet ?? m.content).trim() || (m.attachments?.length ? '📎' : '');
    batch.update(parent, { lastMessageAt: serverTimestamp(), lastMessageBy: uid, lastSnippet: preview.slice(0, 140) });
  } else if (target.kind === 'thread') batch.update(parent, { lastMessageAt: serverTimestamp(), lastMessageBy: uid, count: increment(1) });
  else batch.update(parent, { lastMessageAt: serverTimestamp(), lastMessageBy: uid });
  m.extraWrites?.(batch, ref.path);
  // Slowmode: the rules check when you last wrote in this room.
  if (target.kind === 'channel' && target.slowmode) batch.set(doc(db, target.basePath, 'slow', uid), { at: serverTimestamp() });
  const notify = new Set(m.mentions ?? []);
  if (m.replyTo && m.replyTo.authorId !== uid) notify.add(m.replyTo.authorId);
  notify.delete(uid);
  if (target.kind === 'channel' || target.kind === 'thread') {
    for (const to of [...notify].slice(0, 20)) {
      batch.set(doc(db, 'users', to, 'inbox', ref.id), {
        authorId: uid,
        serverId: target.serverId,
        channelId: target.kind === 'thread' ? target.parentId : target.channelId,
        ...(target.kind === 'thread' ? { threadId: target.channelId } : {}),
        messageId: ref.id,
        snippet: (m.inboxSnippet ?? m.content).slice(0, 200),
        at: serverTimestamp(),
        kind: (m.mentions ?? []).includes(to) ? 'mention' : 'reply',
      });
    }
  }
  try {
    await batch.commit();
  } catch (e) {
    // Rules published before DM previews existed reject the preview field: send without it.
    if (target.kind !== 'dm' || !String((e as { code?: string }).code).includes('permission')) throw e;
    const retry = writeBatch(db);
    retry.set(ref, {
      authorId: uid,
      content: m.content.slice(0, 4000),
      createdAt: serverTimestamp(),
      editedAt: 0,
      replyTo: m.replyTo ?? null,
      attachments: m.attachments ?? [],
      reactions: {},
      mentions: m.mentions ?? [],
      mentionsEveryone: !!m.mentionsEveryone,
      pinned: false,
      kind: m.kind ?? 'default',
      ...(target.kind === 'dm' && target.ttl ? { ttl: target.ttl } : {}),
      ...extras(m),
    });
    retry.update(parent, { lastMessageAt: serverTimestamp(), lastMessageBy: uid });
    await retry.commit();
  }
  // Notifications for people whose Vexo is closed: everyone else in a DM, or who was mentioned or replied to.
  if ((m.kind ?? 'default') === 'default' && (target.kind === 'dm' || notify.size > 0)) notifyPush(ref.path);
  markRead(target, Date.now() + 1000, true);
  clearTyping(target);
  if ((m.kind ?? 'default') === 'default') recordMessage(ref);
  return ref.id;
}

// ---------- moments ----------
export const MOMENT_MS = 24 * 3600000;
export async function postMoment(m: { text: string; bg: number; file: File | null }, serverId: string | null) {
  let image: string | null = null;
  let thumb: string | null = null;
  if (m.file) {
    const full = await compressImage(m.file, { max: 1080, maxBytes: 520000, quality: 0.84 });
    const small = await compressImage(m.file, { max: 160, maxBytes: 16000, quality: 0.7 });
    image = randomId(20);
    thumb = small.dataUrl;
    await setDoc(doc(db, 'files', image), { owner: myUid(), data: full.dataUrl, mime: 'image/webp', name: 'moment.webp', size: full.bytes, createdAt: serverTimestamp() });
  }
  const col = serverId ? collection(db, 'servers', serverId, 'moments') : collection(db, 'users', myUid(), 'moments');
  await addDoc(col, { authorId: myUid(), text: m.text.trim().slice(0, 200), bg: m.bg, image, thumb, createdAt: serverTimestamp(), seenBy: [] });
}
export function markMomentSeen(m: Moment) {
  const me = myUid();
  if (m.authorId === me || m.seenBy.includes(me)) return;
  updateDoc(doc(db, m.path), { seenBy: arrayUnion(me) }).catch(() => {});
}
export async function deleteMoment(m: Moment) {
  await deleteDoc(doc(db, m.path));
  if (m.image && m.authorId === myUid()) deleteDoc(doc(db, 'files', m.image)).catch(() => {});
}

// ---------- send later ----------
export async function scheduleMessage(target: ChatTarget, m: { content: string; mentions: string[]; mentionsEveryone: boolean; snippet: string }, sendAt: number) {
  await addDoc(collection(db, 'scheduled'), {
    authorId: myUid(),
    basePath: target.basePath,
    target: { kind: target.kind, serverId: target.serverId, channelId: target.channelId, ...(target.parentId ? { parentId: target.parentId } : {}) },
    content: m.content.slice(0, 4000),
    mentions: m.mentions.slice(0, 50),
    mentionsEveryone: m.mentionsEveryone,
    snippet: m.snippet.slice(0, 200),
    sendAt: Timestamp.fromMillis(sendAt),
    createdAt: serverTimestamp(),
  });
}
export const cancelScheduled = (id: string) => deleteDoc(doc(db, 'scheduled', id));

/**
 * Send a scheduled message now. Whoever deletes the entry first sends it, so this app
 * and the push sender (which sends while Vexo is closed) never both do.
 */
export async function sendScheduled(s: Scheduled) {
  const ref = doc(db, 'scheduled', s.id);
  const claimed = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    tx.delete(ref);
    return true;
  });
  if (!claimed) return false;
  let target: ChatTarget = s.target;
  if (target.kind === 'dm') {
    const dm = await getDoc(doc(db, 'dms', target.channelId));
    const ttl = dm.data()?.ttl;
    target = { ...target, ttl: typeof ttl === 'number' ? ttl : 0 };
  }
  await sendMessage(target, { content: s.content, mentions: s.mentions, inboxSnippet: s.snippet, scheduled: true });
  return true;
}

/** Disappearing messages in a DM: 0 (off), an hour, a day or a week. Leaves a note in the chat. */
export const TTL_CHOICES = [0, 3600, 86400, 604800] as const;
export async function setDmTtl(dmId: string, ttl: number) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'dms', dmId), { ttl });
  batch.set(doc(collection(db, 'dms', dmId, 'messages')), {
    authorId: myUid(),
    content: String(ttl),
    createdAt: serverTimestamp(),
    editedAt: 0,
    replyTo: null,
    attachments: [],
    reactions: {},
    mentions: [],
    mentionsEveryone: false,
    pinned: false,
    kind: 'ttl',
  });
  await batch.commit();
}

/** Messages whose time ran out: anyone in the DM may clear them. */
const clearing = new Set<string>();
export function clearExpired(target: ChatTarget, msgs: { id: string; authorId: string; attachments: Attachment[] }[]) {
  for (const m of msgs) {
    const key = `${target.basePath}/${m.id}`;
    if (clearing.has(key)) continue;
    clearing.add(key);
    deleteMessage(target, m.id, m.attachments, m.authorId).catch(() => {});
  }
}

export async function editMessage(target: ChatTarget, mid: string, content: string, mentions: string[], mentionsEveryone: boolean) {
  await updateDoc(doc(db, target.basePath, 'messages', mid), { content: content.slice(0, 4000), editedAt: serverTimestamp(), mentions, mentionsEveryone });
}

export async function deleteMessage(target: ChatTarget, mid: string, attachments: Attachment[], authorId: string) {
  await deleteDoc(doc(db, target.basePath, 'messages', mid));
  if (authorId === myUid()) for (const a of attachments) if (!a.id.startsWith(BIG_PREFIX)) deleteDoc(doc(db, 'files', a.id)).catch(() => {});
}

export async function toggleReaction(target: ChatTarget, mid: string, emoji: string, on: boolean) {
  const uid = myUid();
  const ref = doc(db, target.basePath, 'messages', mid);
  if (on) {
    // Reactions also count toward today's quest, saved together with the reaction.
    const batch = writeBatch(db);
    batch.update(ref, new FieldPath('reactions', emoji), arrayUnion(uid));
    if (addReactionCount(batch, ref.path, emoji)) {
      try {
        await batch.commit();
        return;
      } catch {
        /* fall back to the reaction alone */
      }
    }
  }
  await updateDoc(ref, new FieldPath('reactions', emoji), on ? arrayUnion(uid) : arrayRemove(uid));
}

export const setPinned = (target: ChatTarget, mid: string, pinned: boolean) => updateDoc(doc(db, target.basePath, 'messages', mid), { pinned });

let lastTyping = 0;
export function sendTyping(target: ChatTarget) {
  const now = Date.now();
  if (now - lastTyping < 3500) return;
  lastTyping = now;
  setDoc(doc(db, target.basePath, 'typing', myUid()), { at: now }).catch(() => {});
}
export function clearTyping(target: ChatTarget) {
  lastTyping = 0;
  deleteDoc(doc(db, target.basePath, 'typing', myUid())).catch(() => {});
}

// ---------- read state ----------
const readCache = new Map<string, number>();
/** Conversations the user marked unread: do not mark them read again until they leave or send. */
export const holdUnread = new Set<string>();
const keyOf = (target: { serverId: string | null; channelId: string }) => (target.serverId ? `${target.serverId}:${target.channelId}` : `dm:${target.channelId}`);
let readTimer: ReturnType<typeof setTimeout> | null = null;
const pendingReads: Record<string, number> = {};

export function markRead(target: { serverId: string | null; channelId: string }, at = Date.now(), force = false) {
  const key = keyOf(target);
  if (force) holdUnread.delete(key);
  if (holdUnread.has(key)) return;
  if ((readCache.get(key) ?? 0) >= at) return;
  readCache.set(key, at);
  pendingReads[key] = at;
  if (readTimer) return;
  readTimer = setTimeout(() => {
    readTimer = null;
    const data: Record<string, number | boolean> = {};
    for (const k of Object.keys(pendingReads)) {
      data[k] = pendingReads[k];
      data[`${k}~u`] = false; // reading clears a "mark unread"
      delete pendingReads[k];
    }
    const uid = myUid();
    if (uid) setDoc(doc(db, 'readStates', uid), data, { merge: true }).catch(() => {});
  }, 600);
}

export async function markServerRead(sid: string, channelIds: string[]) {
  const now = Date.now();
  channelIds.forEach((cid) => markRead({ serverId: sid, channelId: cid }, now));
}

// ---------- threads and forum posts ----------
/** A thread under a message (or with no message, in a text channel). */
export async function createThread(sid: string, parentId: string, name: string, messageId: string | null, snippet = '') {
  const ref = doc(collection(db, 'servers', sid, 'threads'));
  await setDoc(ref, {
    name: name.trim().slice(0, 100) || 'thread',
    parentId,
    messageId,
    createdBy: myUid(),
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessageBy: myUid(),
    count: 0,
    archived: false,
    forum: false,
    snippet: snippet.slice(0, 300),
    tags: [],
  });
  return ref.id;
}

/** A post in a forum channel: its title, tags and first message, written together. */
export async function createForumPost(sid: string, channelId: string, title: string, content: string, mentions: string[], tags: string[], snippet: string) {
  const uid = myUid();
  const tref = doc(collection(db, 'servers', sid, 'threads'));
  const mref = doc(collection(db, 'servers', sid, 'threads', tref.id, 'messages'));
  const batch = writeBatch(db);
  batch.set(tref, {
    name: title.trim().slice(0, 100),
    parentId: channelId,
    messageId: null,
    createdBy: uid,
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessageBy: uid,
    count: 1,
    archived: false,
    forum: true,
    snippet: snippet.slice(0, 300),
    tags: tags.slice(0, 5),
  });
  batch.set(mref, {
    authorId: uid,
    content: content.slice(0, 4000),
    createdAt: serverTimestamp(),
    editedAt: 0,
    replyTo: null,
    attachments: [],
    reactions: {},
    mentions: mentions.slice(0, 50),
    mentionsEveryone: false,
    pinned: false,
    kind: 'default',
  });
  await batch.commit();
  return tref.id;
}

export const updateThread = (sid: string, tid: string, patch: { name?: string; archived?: boolean; tags?: string[] }) => updateDoc(doc(db, 'servers', sid, 'threads', tid), patch);
export const deleteThread = (sid: string, tid: string) => deleteDoc(doc(db, 'servers', sid, 'threads', tid));

// ---------- events ----------
export interface EventInput {
  name: string;
  description: string;
  startAt: number;
  endAt: number;
  channelId: string | null;
  place: string;
}
export async function createEvent(sid: string, e: EventInput) {
  const ref = doc(collection(db, 'servers', sid, 'events'));
  await setDoc(ref, {
    name: e.name.trim().slice(0, 100),
    description: e.description.trim().slice(0, 1000),
    startAt: Timestamp.fromMillis(e.startAt),
    endAt: Timestamp.fromMillis(e.endAt),
    channelId: e.channelId,
    place: e.place.trim().slice(0, 200),
    createdBy: myUid(),
    createdAt: serverTimestamp(),
    interested: [myUid()],
  });
  return ref.id;
}
export async function updateEvent(sid: string, eid: string, e: EventInput, createdBy: string, interested: string[]) {
  await setDoc(doc(db, 'servers', sid, 'events', eid), {
    name: e.name.trim().slice(0, 100),
    description: e.description.trim().slice(0, 1000),
    startAt: Timestamp.fromMillis(e.startAt),
    endAt: Timestamp.fromMillis(e.endAt),
    channelId: e.channelId,
    place: e.place.trim().slice(0, 200),
    createdBy,
    interested,
  }, { merge: true });
}
export const deleteEvent = (sid: string, eid: string) => deleteDoc(doc(db, 'servers', sid, 'events', eid));
export const setInterested = (sid: string, eid: string, on: boolean) =>
  updateDoc(doc(db, 'servers', sid, 'events', eid), { interested: on ? arrayUnion(myUid()) : arrayRemove(myUid()) });

// ---------- polls ----------
/** Vote (or change a vote). No choices removes the vote. */
export async function votePoll(target: ChatTarget, mid: string, choices: string[]) {
  const ref = doc(db, target.basePath, 'messages', mid, 'votes', myUid());
  if (!choices.length) await deleteDoc(ref);
  else await setDoc(ref, { choices: choices.slice(0, 10), at: serverTimestamp() });
}

// ---------- custom server emoji ----------
export async function addServerEmoji(sid: string, file: File, name: string) {
  const clean = name.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 32);
  if (clean.length < 2) throw new Error('emoji-name');
  let data: string;
  // Small GIFs stay animated; everything else becomes a 128px image.
  if (file.type === 'image/gif' && file.size <= 100000) data = await readAsDataUrl(file);
  else data = (await compressImage(file, { max: 128, maxBytes: 90000, quality: 0.9 })).dataUrl;
  const ref = doc(collection(db, 'servers', sid, 'emojis'));
  await setDoc(ref, { name: clean, data, by: myUid(), createdAt: serverTimestamp() });
  return ref.id;
}
export const deleteServerEmoji = (sid: string, id: string) => deleteDoc(doc(db, 'servers', sid, 'emojis', id));

// ---------- inbox ----------
export const deleteInboxItem = (id: string) => deleteDoc(doc(db, 'users', myUid(), 'inbox', id));
export async function clearInbox() {
  const items = await getDocs(collection(db, 'users', myUid(), 'inbox'));
  const b = writeBatch(db);
  items.docs.forEach((d) => b.delete(d.ref));
  await b.commit();
}

// ---------- DMs ----------
export async function openDm(other: string) {
  const uid = myUid();
  const id = dmIdFor(uid, other);
  const ref = doc(db, 'dms', id);
  const s = await getDoc(ref);
  if (!s.exists()) {
    const members = [uid, other].sort();
    await setDoc(ref, { type: 'dm', members, name: '', icon: null, ownerId: uid, createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), lastMessageBy: '' });
  }
  return id;
}

export async function createGroupDm(uids: string[]) {
  const uid = myUid();
  const members = [...new Set([uid, ...uids])].slice(0, 10);
  if (members.length === 2) return openDm(members.find((m) => m !== uid)!);
  const ref = doc(collection(db, 'dms'));
  await setDoc(ref, { type: 'group', members, name: '', icon: null, ownerId: uid, createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), lastMessageBy: '' });
  return ref.id;
}

export const renameGroup = (id: string, name: string) => updateDoc(doc(db, 'dms', id), { name: name.trim().slice(0, 100) });

export async function leaveGroup(id: string) {
  const uid = myUid();
  const s = await getDoc(doc(db, 'dms', id));
  if (!s.exists()) return;
  const dm = toDm(s.id, s.data());
  const members = dm.members.filter((m) => m !== uid);
  if (dm.ownerId === uid && members.length) await updateDoc(doc(db, 'dms', id), { members, ownerId: members[0] });
  else await updateDoc(doc(db, 'dms', id), { members });
}

export async function addToGroup(id: string, uids: string[]) {
  await updateDoc(doc(db, 'dms', id), { members: arrayUnion(...uids) });
}

// ---------- friends ----------
export type FriendResult = 'sent' | 'accepted' | 'notFound' | 'self' | 'already' | 'alreadySent' | 'blocked' | 'cannot';

export async function sendFriendRequest(usernameInput: string): Promise<{ result: FriendResult; uid?: string }> {
  const uid = myUid();
  const name = normalizeUsername(usernameInput.replace(/^@/, ''));
  if (!USERNAME_RE.test(name)) return { result: 'notFound' };
  const u = await getDoc(doc(db, 'usernames', name));
  if (!u.exists()) return { result: 'notFound' };
  const other = u.data().uid as string;
  return { ...(await requestFriend(other)), uid: other };
  void uid;
}

export async function requestFriend(other: string): Promise<{ result: FriendResult }> {
  const uid = myUid();
  if (other === uid) return { result: 'self' };
  const mine = await getDoc(doc(db, 'users', uid, 'relationships', other));
  const type = mine.exists() ? (mine.data().type as string) : null;
  if (type === 'friend') return { result: 'already' };
  if (type === 'outgoing') return { result: 'alreadySent' };
  if (type === 'blocked') return { result: 'blocked' };
  if (type === 'incoming') {
    await acceptFriend(other);
    return { result: 'accepted' };
  }
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'relationships', other), { type: 'outgoing', since: serverTimestamp() });
  batch.set(doc(db, 'users', other, 'relationships', uid), { type: 'incoming', since: serverTimestamp() });
  try {
    await batch.commit();
  } catch {
    return { result: 'cannot' };
  }
  return { result: 'sent' };
}

export async function acceptFriend(other: string) {
  const uid = myUid();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'relationships', other), { type: 'friend', since: serverTimestamp() });
  batch.update(doc(db, 'users', other, 'relationships', uid), { type: 'friend', since: serverTimestamp() });
  await batch.commit();
}

export async function removeRelationship(other: string) {
  const uid = myUid();
  await deleteDoc(doc(db, 'users', uid, 'relationships', other));
  await deleteDoc(doc(db, 'users', other, 'relationships', uid)).catch(() => {});
}

export async function blockUser(other: string) {
  const uid = myUid();
  await setDoc(doc(db, 'users', uid, 'relationships', other), { type: 'blocked', since: serverTimestamp() });
  await deleteDoc(doc(db, 'users', other, 'relationships', uid)).catch(() => {});
}

export const unblockUser = (other: string) => deleteDoc(doc(db, 'users', myUid(), 'relationships', other));

export { deleteField };

// ---------- message actions ----------
export async function markUnread(target: ChatTarget, msg: { createdAt: number }) {
  const key = keyOf(target);
  const at = msg.createdAt - 1;
  holdUnread.add(key);
  readCache.set(key, at);
  delete pendingReads[key]; // a queued "read" must not land after this
  await setDoc(doc(db, 'readStates', myUid()), { [key]: at, [`${key}~u`]: true }, { merge: true });
}

export async function forwardMessage(dest: ChatTarget, msg: { content: string; attachments: Attachment[]; authorId: string }, from: string) {
  await sendMessage(dest, { content: msg.content, attachments: msg.attachments, forwarded: { authorId: msg.authorId, from: from.slice(0, 100) } });
}

export async function setBookmark(target: ChatTarget, msg: { id: string; authorId: string; createdAt: number }, snippet: string, on: boolean) {
  const ref = doc(db, 'users', myUid(), 'bookmarks', msg.id);
  if (!on) return deleteDoc(ref);
  await setDoc(ref, {
    basePath: target.basePath,
    url: targetUrl(target),
    serverId: target.serverId,
    channelId: target.channelId,
    authorId: msg.authorId,
    snippet: snippet.slice(0, 300),
    at: msg.createdAt,
    savedAt: serverTimestamp(),
  });
}

export async function addReminder(url: string, snippet: string, due: number) {
  const ref = doc(collection(db, 'users', myUid(), 'reminders'));
  const nativeId = Math.floor(due % 2000000000);
  await setDoc(ref, { due, url, snippet: snippet.slice(0, 300), nativeId, createdAt: serverTimestamp() });
  return nativeId;
}

export const deleteReminder = (id: string) => deleteDoc(doc(db, 'users', myUid(), 'reminders', id));

export async function reportMessage(target: ChatTarget, msg: { id: string; authorId: string }, snippet: string, reason: string) {
  await setDoc(doc(collection(db, 'reports')), {
    reporter: myUid(),
    message: `${target.basePath}/messages/${msg.id}`,
    authorId: msg.authorId,
    snippet: snippet.slice(0, 300),
    reason: reason.slice(0, 300),
    at: serverTimestamp(),
  });
}

// ---------- moderation ----------
/** What a moderation note in a room says: an action, who it was about, and a value. */
export interface ModNote {
  a: 'lock' | 'unlock' | 'slow' | 'clear' | 'topic' | 'kick' | 'ban' | 'unban' | 'timeout' | 'untimeout' | 'role' | 'unrole' | 'nick';
  /** The person it was about, and their name at the time. */
  u?: string;
  n?: string;
  /** Seconds, a count, a role name, a reason or a topic. */
  v?: string | number;
}
export function parseModNote(content: string): ModNote | null {
  try {
    const n = JSON.parse(content);
    return n && typeof n.a === 'string' ? (n as ModNote) : null;
  } catch {
    return null;
  }
}

/** Leave a note in the room ("locked the room") and an entry in the space's moderation log. */
export async function logMod(target: ChatTarget | null, sid: string, note: ModNote) {
  const content = JSON.stringify(note).slice(0, 3900);
  await Promise.all([
    target ? sendMessage(target, { content, kind: 'mod' }).catch(() => {}) : Promise.resolve(),
    addDoc(collection(db, 'servers', sid, 'audit'), {
      by: myUid(),
      action: note.a,
      target: note.u ?? null,
      detail: content.slice(0, 300),
      room: target && target.kind !== 'dm' ? target.channelId : null,
      at: serverTimestamp(),
    }).catch(() => {}),
  ]);
}

export async function setRoomLocked(target: ChatTarget, locked: boolean) {
  await updateDoc(doc(db, 'servers', target.serverId!, 'channels', target.channelId), { locked });
  await logMod(target, target.serverId!, { a: locked ? 'lock' : 'unlock' });
}
export async function setSlowmode(target: ChatTarget, seconds: number) {
  await updateDoc(doc(db, 'servers', target.serverId!, 'channels', target.channelId), { slowmode: seconds });
  await logMod({ ...target, slowmode: 0 }, target.serverId!, { a: 'slow', v: seconds });
}
export async function setTopic(target: ChatTarget, topic: string) {
  await updateDoc(doc(db, 'servers', target.serverId!, 'channels', target.channelId), { topic: topic.slice(0, 1024) });
  await logMod(target, target.serverId!, { a: 'topic', v: topic.slice(0, 300) });
}

/** Delete the last n messages of a conversation (1 to 100). */
export async function purgeMessages(target: ChatTarget, n: number) {
  const count = Math.max(1, Math.min(100, Math.floor(n)));
  const qs = await getDocs(query(collection(db, target.basePath, 'messages'), orderBy('createdAt', 'desc'), limit(count)));
  const batch = writeBatch(db);
  qs.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  if (target.serverId) await logMod(target, target.serverId, { a: 'clear', v: qs.size });
  return qs.size;
}

/** Time someone out for this many minutes (0 lifts it). */
export async function timeoutMember(sid: string, uid: string, name: string, minutes: number, target: ChatTarget | null, reason = '') {
  await updateDoc(doc(db, 'servers', sid, 'members', uid), { timeoutUntil: minutes > 0 ? Timestamp.fromMillis(Date.now() + minutes * 60000) : null });
  await logMod(target, sid, minutes > 0 ? { a: 'timeout', u: uid, n: name, v: minutes * 60 + (reason ? ` ${reason.slice(0, 200)}` : '') } : { a: 'untimeout', u: uid, n: name });
}
export async function setMemberNick(sid: string, uid: string, name: string, nick: string, target: ChatTarget | null) {
  await updateDoc(doc(db, 'servers', sid, 'members', uid), { nick: nick.slice(0, 32) });
  await logMod(target, sid, { a: 'nick', u: uid, n: name, v: nick.slice(0, 32) });
}
export async function unbanByUsername(sid: string, username: string) {
  const name = normalizeUsername(username.replace(/^@/, ''));
  const snap = await getDoc(doc(db, 'usernames', name));
  const uid = snap.data()?.uid as string | undefined;
  if (!uid) throw new Error('not-found');
  await deleteDoc(doc(db, 'servers', sid, 'bans', uid));
  return uid;
}

/** Save a category: its name and who can see it, passed on to the rooms that follow it. */
export async function saveCategory(sid: string, categories: Category[], cat: Category, rooms: Channel[]) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'servers', sid), { categories: categories.map((c) => (c.id === cat.id ? cat : c)) });
  for (const r of rooms) {
    if (r.categoryId !== cat.id || !r.sync) continue;
    batch.update(doc(db, 'servers', sid, 'channels', r.id), { view: cat.view ?? 'all', viewRoles: cat.viewRoles ?? [] });
  }
  await batch.commit();
}

/** Moderation log entries, newest first. */
export async function loadAudit(sid: string) {
  const qs = await getDocs(query(collection(db, 'servers', sid, 'audit'), orderBy('at', 'desc'), limit(100)));
  return qs.docs.map((d) => {
    const x = d.data();
    return { id: d.id, by: String(x.by ?? ''), action: String(x.action ?? ''), detail: String(x.detail ?? ''), room: (x.room as string | null) ?? null, at: (x.at as Timestamp | undefined)?.toMillis?.() ?? 0 };
  });
}
