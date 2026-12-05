// Reels: short vertical videos. Swipe through them full screen; like, send a gift, share yours.
// The video files live on Cloudflare R2 behind the push sender (/reels/upload, /reels/v/…);
// Firestore holds the record (reels/{id}).
import { collection, deleteDoc, doc, getDoc, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { Heart, Plus, Trash2, Volume2, VolumeX } from 'lucide-react';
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

export interface Reel {
  id: string;
  author: string;
  key: string;
  caption: string;
  likes: number;
  createdAt: number;
}
export const MAX_REEL_SECONDS = 60;
export const MAX_REEL_BYTES = 600 * 1024 * 1024;
export const reelUrl = (key: string) => `${PUSH_URL}/reels/v/${key}`;

function useReels() {
  const [list, setList] = useState<Reel[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'reels'), orderBy('createdAt', 'desc'), limit(50)),
        (qs) =>
          setList(
            qs.docs.map((d) => ({
              id: d.id,
              author: String(d.get('author') ?? ''),
              key: String(d.get('key') ?? ''),
              caption: String(d.get('caption') ?? ''),
              likes: Number(d.get('likes')) || 0,
              createdAt: d.get('createdAt')?.toMillis?.() ?? Date.now(),
            })),
          ),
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

function ReelItem({ r, muted, onMute }: { r: Reel; muted: boolean; onMute: () => void }) {
  const t = useT();
  const author = useUser(r.author);
  const ref = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(false);
  const [burst, setBurst] = useState(0);
  const mine = r.author === myUid();
  // Plays only while it fills the screen.
  useEffect(() => {
    const el = ref.current;
    const v = video.current;
    if (!el || !v) return;
    const io = new IntersectionObserver(([e]) => (e.intersectionRatio > 0.6 ? v.play().catch(() => {}) : v.pause()), { threshold: [0, 0.6, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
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
          <span>{Math.max(0, r.likes)}</span>
        </button>
        {!mine ? <GiftButton target={reelTarget(r.id)} to={r.author} className="reel-act reel-gift" /> : null}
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
        </div>
        {r.caption ? (
          <p className="reel-caption" dir="auto">
            {r.caption}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function NewReel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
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
              await postReel(file, caption, setProgress);
              toast(t('reel.posted'), 'success');
              onClose();
            } catch (e) {
              setProgress(null);
              toast((e as Error).message === 'reels-not-configured' ? t('reel.notReady') : t('reel.failed'), 'error');
            }
          }}
        >
          {progress === null ? t('reel.post') : `${Math.round(progress * 100)}%`}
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

export function ReelsPage() {
  const t = useT();
  const reels = useReels();
  const [muted, setMuted] = useState(true);
  const [adding, setAdding] = useState(false);
  return (
    <div className="reels-page">
      <button type="button" className="reels-add" aria-label={t('reel.new')} onClick={() => setAdding(true)}>
        <Plus size={22} /> <span>{t('reel.new')}</span>
      </button>
      {reels === null ? null : reels.length === 0 ? (
        <div className="reels-empty">
          <p>{t('reel.none')}</p>
          <Button onClick={() => setAdding(true)}>{t('reel.new')}</Button>
        </div>
      ) : (
        <div className="reels-feed">
          {reels.map((r) => (
            <ReelItem key={r.id} r={r} muted={muted} onMute={() => setMuted((m) => !m)} />
          ))}
        </div>
      )}
      {adding ? <NewReel onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
