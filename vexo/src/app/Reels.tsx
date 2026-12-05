// Reels: short vertical videos. Swipe through them full screen; like, send a gift, share yours.
// The video files live on Cloudflare R2 behind the push sender (/reels/upload, /reels/v/…);
// Firestore holds the record (reels/{id}).
import { collection, deleteDoc, doc, getDoc, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { Eye, Heart, MessageCircle, Plus, Send, Share2, Trash2, UserPlus, Volume2, VolumeX } from 'lucide-react';
import { sendMessage } from '../data/api';
import { toMessage } from '../data/models';
import type { Message } from '../data/types';
import { compressVideo } from '../lib/compressVideo';
import { GiftCard } from '../components/Gifts';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { GiftButton } from '../components/Gifts';
import { Button, confirmDialog, Modal, toast, toastError } from '../components/ui';
import { useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { reelTarget } from '../data/types';
import { auth, db } from '../firebase';
import { useT } from '../lib/i18n';
import { PUSH_URL } from '../lib/push';
import { navigate } from '../lib/router';
import { createStore } from '../lib/store';

export interface Reel {
  id: string;
  author: string;
  key: string;
  caption: string;
  likes: number;
  views: number;
  createdAt: number;
}
const toReel = (d: { id: string; get: (k: string) => unknown }): Reel => ({
  id: d.id,
  author: String(d.get('author') ?? ''),
  key: String(d.get('key') ?? ''),
  caption: String(d.get('caption') ?? ''),
  likes: Number(d.get('likes')) || 0,
  views: Number(d.get('views')) || 0,
  createdAt: (d.get('createdAt') as { toMillis?: () => number })?.toMillis?.() ?? Date.now(),
});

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
  return on ? <NewReel onClose={() => newReel$.set(false)} /> : null;
}
export { useReelsFeed as useAllReels };

function useReels() {
  return useReelsFeed();
}
function useReelsFeed() {
  const [list, setList] = useState<Reel[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'reels'), orderBy('createdAt', 'desc'), limit(100)),
        (qs) => setList(qs.docs.map(toReel)),
        () => setList([]),
      ),
    [],
  );
  return list;
}

/** How long a picked video is (seconds), from its metadata. */
function durationOf(file: File) {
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

export async function postReel(file: File, caption: string, onProgress?: (p: number) => void) {
  const token = await auth.currentUser?.getIdToken();
  if (!token || !PUSH_URL) throw new Error('not-ready');
  const call = async (path: string, init: RequestInit) => {
    const r = await fetch(`${PUSH_URL}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `upload ${r.status}`);
    return j;
  };
  // Big videos go up in parts (a server takes at most 100 MB at once), with progress.
  const start = await call('/reels/upload/start', { method: 'POST', body: JSON.stringify({ type: file.type || 'video/mp4', size: file.size }) });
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
  await setDoc(ref, { author: myUid(), key, caption: caption.trim().slice(0, 300), createdAt: serverTimestamp(), likes: 0 });
  return ref.id;
}

async function toggleLike(r: Reel, liked: boolean) {
  const b = writeBatch(db);
  const like = doc(db, 'reels', r.id, 'likes', myUid());
  if (liked) b.delete(like);
  else b.set(like, { at: serverTimestamp() });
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
        {list.map((m) => (m.gift ? <li key={m.id}><GiftCard msg={m} /></li> : <CommentRow key={m.id} m={m} />))}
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
function CommentRow({ m }: { m: Message }) {
  const u = useUser(m.authorId);
  return (
    <li className="reel-c">
      <Avatar user={u} size={30} />
      <span>
        <strong>{u?.displayName ?? '…'}</strong>
        <span dir="auto">{m.content}</span>
      </span>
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
  const mine = r.author === myUid();
  // Plays only while it fills the screen; counts one view per session.
  useEffect(() => {
    const el = ref.current;
    const v = video.current;
    if (!el || !v) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio > 0.6) {
          v.play().catch(() => {});
          if (!viewed.has(r.id)) {
            viewed.add(r.id);
            updateDoc(doc(db, 'reels', r.id), { views: increment(1) }).catch(() => {});
          }
        } else v.pause();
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
    void getDoc(doc(db, 'reels', r.id, 'likes', myUid()))
      .then((d) => setLiked(d.exists()))
      .catch(() => {});
  }, [r.id]);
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
      <video ref={video} className="reel-video" src={reelUrl(r.key)} loop playsInline muted={muted} preload="metadata" onDoubleClick={() => !liked && void like()} onClick={onMute} />
      {burst ? <Heart key={burst} className="reel-burst" size={110} fill="currentColor" aria-hidden /> : null}
      <div className="reel-side">
        <button type="button" className={liked ? 'reel-act is-on' : 'reel-act'} aria-pressed={liked} aria-label={t('reel.like')} onClick={() => void like()}>
          <Heart size={28} fill={liked ? 'currentColor' : 'none'} />
          <span>{fmtN(r.likes)}</span>
        </button>
        <button type="button" className="reel-act" aria-label={t('reel.comment')} onClick={() => setComments(true)}>
          <MessageCircle size={28} />
        </button>
        {!mine ? <GiftButton target={reelTarget(r.id)} to={r.author} className="reel-act reel-gift" /> : null}
        <button type="button" className="reel-act" aria-label={t('reel.share')} onClick={() => void shareReel(r, t)}>
          <Share2 size={26} />
        </button>
        <button type="button" className="reel-act" aria-label={muted ? t('reel.unmute') : t('reel.mute')} onClick={onMute}>
          {muted ? <VolumeX size={26} /> : <Volume2 size={26} />}
        </button>
        {mine ? (
          <button
            type="button"
            className="reel-act"
            aria-label={t('reel.delete')}
            onClick={async () => {
              if (await confirmDialog({ title: t('reel.delete'), body: t('reel.deleteSure'), danger: true, confirmLabel: t('reel.delete') })) await deleteDoc(doc(db, 'reels', r.id)).catch(toastError);
            }}
          >
            <Trash2 size={24} />
          </button>
        ) : null}
      </div>
      <div className="reel-info">
        <div className="reel-author">
          <Avatar user={author} size={34} />
          <strong>{author?.displayName ?? '…'}</strong>
          {!mine && !following.has(r.author) ? (
            <button type="button" className="reel-follow" onClick={() => void setFollow(r.author, true).catch(toastError)}>
              <UserPlus size={14} aria-hidden /> {t('reel.follow')}
            </button>
          ) : null}
        </div>
        <span className="reel-views">
          <Eye size={13} aria-hidden /> {fmtN(r.views)}
        </span>
        {r.caption ? (
          <p className="reel-caption" dir="auto">
            {r.caption}
          </p>
        ) : null}
      </div>
      {comments ? <Comments r={r} onClose={() => setComments(false)} /> : null}
    </section>
  );
}

function NewReel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<'compress' | 'upload'>('upload');
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('video/')) return toast(t('reel.videoOnly'), 'error');
    if (f.size > MAX_REEL_BYTES) return toast(t('reel.tooBig'), 'error');
    if ((await durationOf(f)) > MAX_REEL_SECONDS + 0.5) return toast(t('reel.tooLong', { n: MAX_REEL_SECONDS }), 'error');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  return (
    <Modal
      open
      onClose={() => progress === null && onClose()}
      title={t('reel.new')}
      size="sm"
      footer={
        <Button
          disabled={!file}
          loading={progress !== null}
          onClick={async () => {
            if (!file) return;
            setProgress(0);
            try {
              // Small first, like short-video apps: big videos are re-encoded at up to 720p.
              let up = file;
              if (file.size > 20 * 1024 * 1024) {
                setStage('compress');
                up = (await compressVideo(file, setProgress)) ?? file;
              }
              setStage('upload');
              setProgress(0);
              await postReel(up, caption, setProgress);
              toast(t('reel.posted'), 'success');
              onClose();
            } catch (e) {
              setProgress(null);
              toast((e as Error).message === 'reels-not-configured' ? t('reel.notReady') : t('reel.failed'), 'error');
            }
          }}
        >
          {progress === null ? t('reel.post') : `${stage === 'compress' ? t('reel.compressing') : t('reel.uploading')} ${Math.round(progress * 100)}%`}
        </Button>
      }
    >
      <div className="reel-new">
        {preview ? <video className="reel-new-preview" src={preview} controls playsInline /> : null}
        <label className="btn btn-secondary reel-pick">
          {file ? t('reel.change') : t('reel.pick', { n: MAX_REEL_SECONDS })}
          <input type="file" accept="video/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <input className="input" placeholder={t('reel.captionPh')} value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} dir="auto" />
      </div>
    </Modal>
  );
}

export { score as reelScore, fmtN };
export function ReelsPage() {
  const t = useT();
  const all = useReels();
  const following = useFollowing();
  const [muted, setMuted] = useState(true);
  const [tab, setTab] = useState<'foryou' | 'following'>('foryou');
  // A shared link (?r=…) opens on that reel.
  const [first] = useState(() => new URLSearchParams(location.search).get('r'));
  let reels = all;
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
        query(collection(db, 'reels'), where('author', '==', uid)),
        (qs) => setList(qs.docs.map(toReel).sort((a, b) => b.createdAt - a.createdAt)),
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
                <video src={`${reelUrl(r.key)}#t=0.5`} preload="metadata" muted playsInline />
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
