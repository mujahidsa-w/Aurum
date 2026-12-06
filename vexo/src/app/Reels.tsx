// Reels: short vertical videos. Swipe through them full screen; like, send a gift, share yours.
// The video files live on Cloudflare R2 behind the push sender (/reels/upload, /reels/v/…);
// Firestore holds the record (reels/{id}).
import { collection, deleteDoc, doc, getDoc, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { BadgeCheck, Bookmark, Eye, Heart, MessageCircle, Music2, MapPin, MoreHorizontal, Flag, Ban, Plus, Send, Share2, Trash2, VolumeX } from 'lucide-react';
import { sendMessage } from '../data/api';
import { toMessage } from '../data/models';
import type { Message } from '../data/types';
import { GiftCard } from '../components/Gifts';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { GiftButton } from '../components/Gifts';
import { Button, closeSheet, confirmDialog, Modal, openSheet, SheetGroup, SheetItem, toast, toastError } from '../components/ui';
import { useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { reelTarget } from '../data/types';
import { auth, db } from '../firebase';
import { useT } from '../lib/i18n';
import { PUSH_URL } from '../lib/push';
import { navigate } from '../lib/router';
import { createStore } from '../lib/store';
import { useRelationships } from '../data/hooks';
import { blockPerson, openReport } from '../components/Report';
import { CreatePost } from './Create';

export interface Reel {
  id: string;
  author: string;
  key: string;
  caption: string;
  likes: number;
  views: number;
  createdAt: number;
  kind: 'video' | 'photo';
  audience: 'all' | 'me' | 'draft';
  location: string;
  comments: boolean;
  cover: number;
}
export const toReel = (d: { id: string; get: (k: string) => unknown }): Reel => ({
  id: d.id,
  author: String(d.get('author') ?? ''),
  key: String(d.get('key') ?? ''),
  caption: String(d.get('caption') ?? ''),
  likes: Number(d.get('likes')) || 0,
  views: Number(d.get('views')) || 0,
  createdAt: (d.get('createdAt') as { toMillis?: () => number })?.toMillis?.() ?? Date.now(),
  kind: d.get('kind') === 'photo' ? 'photo' : 'video',
  audience: d.get('audience') === 'me' ? 'me' : d.get('audience') === 'draft' ? 'draft' : 'all',
  location: String(d.get('location') ?? ''),
  comments: d.get('comments') !== false,
  cover: Number(d.get('cover')) || 0.5,
});

/** A still for grids: the photo, or the video at its chosen cover frame. */
export function ReelThumb({ r }: { r: Reel }) {
  return r.kind === 'photo' ? <img src={reelUrl(r.key)} alt="" loading="lazy" /> : <video src={`${reelUrl(r.key)}#t=${r.cover}`} preload="metadata" muted playsInline />;
}

// ---------- following ----------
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

/** "For you": newer and more liked and watched first. */
const score = (r: Reel) => r.likes * 4 + r.views * 0.3 - (Date.now() - r.createdAt) / 3600000;
export const MAX_REEL_SECONDS = 60;
export const MAX_REEL_BYTES = 600 * 1024 * 1024;
export const reelUrl = (key: string) => `${PUSH_URL}/reels/v/${key}`;
/** The ＋ in the tab bar opens "New reel" from anywhere. */
export const newReel$ = createStore(false);
export const openNewReel = () => newReel$.set(true);
export function NewReelHost() {
  const on = newReel$.use();
  return on ? <CreatePost onClose={() => newReel$.set(false)} /> : null;
}
export { useReelsFeed as useAllReels };
/** People I blocked: their posts and comments are hidden from me. */
export function useBlocked() {
  const rels = useRelationships();
  return new Set((rels ?? []).filter((r) => r.type === 'blocked').map((r) => r.id));
}

function useReels() {
  return useReelsFeed();
}
function useReelsFeed() {
  const [list, setList] = useState<Reel[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'reels'), where('audience', '==', 'all'), orderBy('createdAt', 'desc'), limit(100)),
        (qs) => setList(qs.docs.map(toReel)),
        () => setList([]),
      ),
    [],
  );
  return list;
}

/** How long a picked video is (seconds), from its metadata. */
export function durationOf(file: File) {
  return new Promise<number>((ok) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      ok(v.duration || 0);
      URL.revokeObjectURL(v.src);
    };
    v.onerror = () => ok(0);
    v.src = URL.createObjectURL(file);
  });
}

export interface PostOptions {
  audience?: 'all' | 'me' | 'draft';
  location?: string;
  comments?: boolean;
  cover?: number;
}
export async function postReel(file: File, caption: string, onProgress?: (p: number) => void, o: PostOptions = {}) {
  const token = await auth.currentUser?.getIdToken();
  if (!token || !PUSH_URL) throw new Error('not-ready');
  const call = async (path: string, init: RequestInit) => {
    const r = await fetch(`${PUSH_URL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `upload ${r.status}`);
    return j;
  };
  // Big videos go up in parts (a server takes at most 100 MB at once), with progress.
  const start = await call('/reels/upload/start', { method: 'POST', body: JSON.stringify({ type: file.type || 'video/mp4', size: file.size }) }).catch((e: Error) => {
    throw e.message === 'video-only' ? new Error('bad-type') : e;
  });
  const partSize: number = start.partSize;
  const parts: { partNumber: number; etag: string }[] = [];
  let sent = 0;
  for (let n = 1, at = 0; at < file.size; n++, at += partSize) {
    const blob = file.slice(at, Math.min(file.size, at + partSize));
    const part = await new Promise<{ partNumber: number; etag: string }>((ok, fail) => {
      const x = new XMLHttpRequest();
      x.open('PUT', `${PUSH_URL}/reels/upload/part?key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}&n=${n}`);
      x.setRequestHeader('Authorization', `Bearer ${token}`);
      x.upload.onprogress = (e) => onProgress?.((sent + e.loaded) / file.size);
      x.onload = () => {
        try {
          const j = JSON.parse(x.responseText);
          if (x.status === 200 && j.etag) ok(j);
          else fail(new Error(j.error || `upload ${x.status}`));
        } catch {
          fail(new Error(`upload ${x.status}`));
        }
      };
      x.onerror = () => fail(new Error('network'));
      x.send(blob);
    });
    sent += blob.size;
    parts.push(part);
  }
  const { key } = await call('/reels/upload/done', { method: 'POST', body: JSON.stringify({ key: start.key, uploadId: start.uploadId, parts }) });
  const ref = doc(collection(db, 'reels'));
  await setDoc(ref, {
    author: myUid(),
    key,
    caption: caption.trim().slice(0, 2200),
    createdAt: serverTimestamp(),
    likes: 0,
    kind: file.type.startsWith('image/') ? 'photo' : 'video',
    audience: o.audience ?? 'all',
    location: (o.location ?? '').trim().slice(0, 60),
    comments: o.comments ?? true,
    cover: Math.max(0, Math.round((o.cover ?? 0.5) * 10) / 10),
  });
  return ref.id;
}

async function toggleLike(r: Reel, liked: boolean) {
  const b = writeBatch(db);
  const like = doc(db, 'likes', `${myUid()}_${r.id}`);
  if (liked) b.delete(like);
  else b.set(like, { uid: myUid(), reel: r.id, at: serverTimestamp() });
  b.update(doc(db, 'reels', r.id), { likes: increment(liked ? -1 : 1) });
  await b.commit();
}

const viewed = new Set<string>();
const fmtN = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.max(0, n)));

async function shareReel(r: Reel, t: ReturnType<typeof useT>) {
  const url = `${location.origin}/channels/@me/reels?r=${r.id}`;
  try {
    if (navigator.share) await navigator.share({ title: 'VIBE', text: r.caption || 'VIBE', url });
    else {
      await navigator.clipboard.writeText(url);
      toast(t('reel.copied'), 'success');
    }
  } catch {
    /* closed */
  }
}

function Comments({ r, onClose }: { r: Reel; onClose: () => void }) {
  const t = useT();
  const blocked = useBlocked();
  const [list, setList] = useState<Message[]>([]);
  const [text, setText] = useState('');
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'reels', r.id, 'messages'), orderBy('createdAt', 'desc'), limit(100)),
        (qs) => setList(qs.docs.map((d) => toMessage(d.id, d.data())).reverse()),
        () => {},
      ),
    [r.id],
  );
  const send = async () => {
    const c = text.trim();
    if (!c) return;
    setText('');
    await sendMessage(reelTarget(r.id), { content: c }).catch(toastError);
  };
  return (
    <Modal open onClose={onClose} title={t('reel.comments', { n: list.filter((m) => !m.gift).length })} size="sm" className="reel-comments-modal">
      <ul className="reel-comments">
        {list.length === 0 ? <li className="reel-c-empty">{t('reel.noComments')}</li> : null}
        {list.filter((m) => !blocked.has(m.authorId)).map((m) => (m.gift ? <li key={m.id}><GiftCard msg={m} /></li> : <CommentRow key={m.id} m={m} reelId={r.id} />))}
      </ul>
      <div className="reel-c-send">
        <input className="input" placeholder={t('reel.commentPh')} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} dir="auto" />
        <button type="button" className="composer-send" aria-label={t('msg.send')} onClick={() => void send()}>
          <Send size={18} />
        </button>
      </div>
    </Modal>
  );
}
function CommentRow({ m, reelId }: { m: Message; reelId: string }) {
  const t = useT();
  const u = useUser(m.authorId);
  return (
    <li className="reel-c">
      <Avatar user={u} size={30} />
      <span>
        <strong>{u?.displayName ?? '…'}</strong>
        <span dir="auto">{m.content}</span>
      </span>
      {m.authorId !== myUid() ? (
        <button type="button" className="reel-c-flag" aria-label={t('rp.report')} onClick={() => openReport({ kind: 'comment', target: m.id, owner: m.authorId, path: `reels/${reelId}/messages/${m.id}` })}>
          <Flag size={14} />
        </button>
      ) : null}
    </li>
  );
}

function ReelItem({ r, muted, onMute, following }: { r: Reel; muted: boolean; onMute: () => void; following: Set<string> }) {
  const t = useT();
  const author = useUser(r.author);
  const ref = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(false);
  const [burst, setBurst] = useState(0);
  const [comments, setComments] = useState(false);
  const [saved, setSaved] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [broken, setBroken] = useState(false);
  useEffect(() => onSnapshot(collection(db, 'reels', r.id, 'messages'), (qs) => setCommentCount(qs.size), () => {}), [r.id]);
  const mine = r.author === myUid();
  // Plays only while it fills the screen; counts one view per session.
  useEffect(() => {
    const el = ref.current;
    const v = video.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio > 0.6) {
          v?.play().catch(() => {});
          if (!viewed.has(r.id)) {
            viewed.add(r.id);
            updateDoc(doc(db, 'reels', r.id), { views: increment(1) }).catch(() => {});
          }
        } else v?.pause();
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [r.id]);
  useEffect(() => {
    if (video.current) video.current.muted = muted;
  }, [muted]);
  useEffect(() => {
    void getDoc(doc(db, 'likes', `${myUid()}_${r.id}`))
      .then((d) => setLiked(d.exists()))
      .catch(() => {});
    void getDoc(doc(db, 'saves', `${myUid()}_${r.id}`))
      .then((d) => setSaved(d.exists()))
      .catch(() => {});
  }, [r.id]);
  const save = async () => {
    const was = saved;
    setSaved(!was);
    const ref = doc(db, 'saves', `${myUid()}_${r.id}`);
    try {
      if (was) await deleteDoc(ref);
      else {
        await setDoc(ref, { uid: myUid(), reel: r.id, at: serverTimestamp() });
        toast(t('reel.saved'), 'success');
      }
    } catch {
      setSaved(was);
    }
  };
  const openAuthor = () => navigate(`/channels/@me/profile?u=${r.author}`);
  const like = async () => {
    const was = liked;
    setLiked(!was);
    if (!was) setBurst((n) => n + 1);
    try {
      await toggleLike(r, was);
    } catch {
      setLiked(was);
    }
  };
  return (
    <section className="reel" ref={ref}>
      {r.kind === 'photo' ? (
        <img className="reel-video reel-photo" src={reelUrl(r.key)} alt="" onDoubleClick={() => !liked && void like()} />
      ) : (
        <video ref={video} className="reel-video" src={reelUrl(r.key)} loop playsInline muted={muted} preload="metadata" onDoubleClick={() => !liked && void like()} onClick={onMute} onError={() => setBroken(true)} />
      )}
      {broken ? <div className="reel-broken">{t('reel.broken')}</div> : null}
      {burst ? <Heart key={burst} className="reel-burst" size={110} fill="currentColor" aria-hidden /> : null}
      <div className="reel-side">
        <div className="reel-creator">
          <button type="button" className="reel-creator-pic" aria-label={author?.displayName} onClick={openAuthor}>
            <Avatar user={author} size={48} noFrame />
          </button>
          {!mine && !following.has(r.author) ? (
            <button type="button" className="reel-creator-follow" aria-label={t('reel.follow')} onClick={() => void setFollow(r.author, true).catch(toastError)}>
              <Plus size={14} strokeWidth={3} />
            </button>
          ) : null}
        </div>
        <button type="button" className={liked ? 'reel-act is-on' : 'reel-act'} aria-pressed={liked} aria-label={t('reel.like')} onClick={() => void like()}>
          <Heart size={32} fill={liked ? 'currentColor' : '#fff'} strokeWidth={liked ? 2 : 0} />
          <span>{fmtN(r.likes)}</span>
        </button>
        <button type="button" className="reel-act" aria-label={t('reel.comment')} disabled={!r.comments} title={r.comments ? undefined : t('cr.commentsOff')} onClick={() => setComments(true)}>
          <MessageCircle size={32} fill="#fff" strokeWidth={0} />
          <span>{fmtN(commentCount)}</span>
        </button>
        <button type="button" className="reel-act" aria-label={t('reel.share')} onClick={() => void shareReel(r, t)}>
          <Share2 size={30} />
          <span>{t('reel.share')}</span>
        </button>
        <button type="button" className={saved ? 'reel-act is-saved' : 'reel-act'} aria-pressed={saved} aria-label={t('reel.save')} onClick={() => void save()}>
          <Bookmark size={30} fill={saved ? 'currentColor' : '#fff'} strokeWidth={0} />
          <span>{saved ? t('reel.savedShort') : t('reel.save')}</span>
        </button>
        {!mine ? <GiftButton target={reelTarget(r.id)} to={r.author} className="reel-act reel-gift" /> : null}
        {!mine ? (
          <button
            type="button"
            className="reel-act reel-more"
            aria-label={t('rp.more')}
            onClick={() =>
              openSheet(
                <SheetGroup>
                  <SheetItem
                    icon={<Flag size={18} />}
                    label={t('rp.reportPost')}
                    onSelect={() => {
                      closeSheet();
                      openReport({ kind: 'reel', target: r.id, owner: r.author });
                    }}
                  />
                  <SheetItem
                    icon={<Ban size={18} />}
                    danger
                    label={t('rp.blockName', { name: author?.displayName ?? '' })}
                    onSelect={() => {
                      closeSheet();
                      void blockPerson(r.author, t);
                    }}
                  />
                </SheetGroup>,
              )
            }
          >
            <MoreHorizontal size={28} />
          </button>
        ) : null}
        {mine ? (
          <button
            type="button"
            className="reel-act"
            aria-label={t('reel.delete')}
            onClick={async () => {
              if (await confirmDialog({ title: t('reel.delete'), body: t('reel.deleteSure'), danger: true, confirmLabel: t('reel.delete') })) await deleteDoc(doc(db, 'reels', r.id)).catch(toastError);
            }}
          >
            <Trash2 size={26} />
          </button>
        ) : null}
        <button type="button" className="reel-disc" aria-label={muted ? t('reel.unmute') : t('reel.mute')} onClick={onMute}>
          <Avatar user={author} size={30} noFrame />
          {muted ? <VolumeX size={12} className="reel-disc-mute" aria-hidden /> : null}
        </button>
      </div>
      <div className="reel-info">
        <button type="button" className="reel-author" onClick={openAuthor}>
          <strong>@{author?.username ?? '…'}</strong>
          {author?.verified ? <BadgeCheck size={16} className="verified" aria-label={t('vp.verified')} /> : null}
        </button>
        {r.caption ? (
          <p className="reel-caption" dir="auto">
            {r.caption.split(/(#[\p{L}\p{N}_]+)/u).map((part, k) => (part.startsWith('#') ? <b key={k}>{part}</b> : part))}
          </p>
        ) : null}
        {r.location ? (
          <span className="reel-place" dir="auto">
            <MapPin size={13} aria-hidden /> {r.location}
          </span>
        ) : null}
        <span className="reel-sound">
          <Music2 size={14} aria-hidden /> {t('reel.originalSound', { name: author?.displayName ?? '' })} · <Eye size={13} aria-hidden /> {fmtN(r.views)}
        </span>
      </div>
      {comments ? <Comments r={r} onClose={() => setComments(false)} /> : null}
    </section>
  );
}

export { score as reelScore, fmtN };
export function ReelsPage() {
  const t = useT();
  const all = useReels();
  const following = useFollowing();
  const blocked = useBlocked();
  const [muted, setMuted] = useState(true);
  const [tab, setTab] = useState<'foryou' | 'following'>('foryou');
  // A shared link (?r=…) opens on that reel.
  const [first] = useState(() => new URLSearchParams(location.search).get('r'));
  let reels = all?.filter((r) => !blocked.has(r.author)) ?? null;
  if (reels) {
    reels = tab === 'following' ? reels.filter((r) => following.has(r.author)) : [...reels].sort((a, b) => score(b) - score(a));
    if (first) reels = [...reels.filter((r) => r.id === first), ...reels.filter((r) => r.id !== first)];
  }
  return (
    <div className="reels-page">
      <div className="reels-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'following'} className={tab === 'following' ? 'is-on' : ''} onClick={() => setTab('following')}>
          {t('reel.following')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'foryou'} className={tab === 'foryou' ? 'is-on' : ''} onClick={() => setTab('foryou')}>
          {t('reel.forYou')}
        </button>
      </div>
      <button type="button" className="reels-add" aria-label={t('reel.new')} onClick={openNewReel}>
        <Plus size={22} /> <span>{t('reel.new')}</span>
      </button>
      {reels === null ? null : reels.length === 0 ? (
        <div className="reels-empty">
          <p>{tab === 'following' ? t('reel.noneFollowing') : t('reel.none')}</p>
          <Button onClick={openNewReel}>{t('reel.new')}</Button>
        </div>
      ) : (
        <div className="reels-feed">
          {reels.map((r) => (
            <ReelItem key={r.id} r={r} muted={muted} onMute={() => setMuted((m) => !m)} following={following} />
          ))}
        </div>
      )}
    </div>
  );
}

/** On a profile: followers, follow, and the person's reels. */
export function ProfileReels({ uid, onOpen }: { uid: string; onOpen?: () => void }) {
  const t = useT();
  const [list, setList] = useState<Reel[]>([]);
  const [followers, setFollowers] = useState(0);
  const following = useFollowing();
  const mine = uid === myUid();
  useEffect(
    () =>
      onSnapshot(
        uid === myUid() ? query(collection(db, 'reels'), where('author', '==', uid)) : query(collection(db, 'reels'), where('author', '==', uid), where('audience', '==', 'all')),
        (qs) => setList(qs.docs.map(toReel).filter((r) => r.audience !== 'draft').sort((a, b) => b.createdAt - a.createdAt)),
        () => {},
      ),
    [uid],
  );
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'follows'), where('to', '==', uid)),
        (qs) => setFollowers(qs.size),
        () => {},
      ),
    [uid],
  );
  const on = following.has(uid);
  return (
    <section className="profile-section profile-reels">
      <div className="pr-head">
        <h4>{t('reel.title')}</h4>
        <span className="pr-count">{t('reel.followers', { n: fmtN(followers) })}</span>
        {!mine ? (
          <Button size="sm" variant={on ? 'secondary' : 'primary'} onClick={() => void setFollow(uid, !on).catch(toastError)}>
            {on ? t('reel.followingOne') : t('reel.follow')}
          </Button>
        ) : null}
      </div>
      {list.length ? (
        <ul className="pr-grid">
          {list.slice(0, 9).map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="pr-item"
                onClick={() => {
                  onOpen?.();
                  navigate(`/channels/@me/reels?r=${r.id}`);
                }}
              >
                <ReelThumb r={r} />
                <span>
                  <Eye size={11} aria-hidden /> {fmtN(r.views)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
