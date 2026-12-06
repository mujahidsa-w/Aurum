// Create: the full-screen place to make a post. Pick a video or photo from the gallery, or
// record one with the camera, or go live. Write a caption (with # and @ suggestions), add a
// place, pick the cover frame, choose who sees it and whether people can comment, then
// publish it or keep it as a draft.
import { collection, deleteDoc, doc, limit, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { AtSign, Camera, Check, FileClock, Hash, Image as ImageIcon, MapPin, MessageCircle, Radio, RefreshCw, Trash2, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Portal, toast, toastError } from '../components/ui';
import { toUser } from '../data/models';
import { myUid } from '../data/session';
import type { UserProfile } from '../data/types';
import { db } from '../firebase';
import { compressVideo } from '../lib/compressVideo';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { goLive } from './Live';
import { durationOf, MAX_REEL_BYTES, MAX_REEL_SECONDS, postReel, ReelThumb, toReel, useAllReels, type Reel } from './Reels';

type Audience = 'all' | 'me';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Photos go up as a JPEG of at most 1440 px on the long side. */
async function shrinkPhoto(f: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, 1440 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
    return blob && blob.size < f.size ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : f;
  } catch {
    return f;
  }
}

/** Six stills across a video, for choosing the cover. */
async function framesOf(url: string, duration: number, n = 6): Promise<{ at: number; src: string }[]> {
  const v = document.createElement('video');
  v.src = url;
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  await new Promise<void>((ok) => {
    v.onloadeddata = () => ok();
    v.onerror = () => ok();
  });
  const out: { at: number; src: string }[] = [];
  const c = document.createElement('canvas');
  const scale = 160 / Math.max(1, v.videoHeight);
  c.width = Math.max(1, Math.round(v.videoWidth * scale));
  c.height = 160;
  const g = c.getContext('2d');
  for (let i = 0; i < n && g && v.videoWidth; i++) {
    const at = Math.round(((duration * (i + 0.5)) / n) * 10) / 10;
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, 1500);
      v.onseeked = () => {
        clearTimeout(t);
        ok();
      };
      v.currentTime = at;
    });
    g.drawImage(v, 0, 0, c.width, c.height);
    out.push({ at, src: c.toDataURL('image/jpeg', 0.7) });
  }
  v.removeAttribute('src');
  return out;
}

/** The word being typed at the caret, if it starts with # or @. */
function tokenAt(text: string, caret: number) {
  const m = /(^|\s)([#@])([\p{L}\p{N}_.]{0,30})$/u.exec(text.slice(0, caret));
  return m ? { sign: m[2] as '#' | '@', word: m[3], start: caret - m[3].length - 1 } : null;
}

function usePeople(prefix: string | null) {
  const [list, setList] = useState<UserProfile[]>([]);
  useEffect(() => {
    if (prefix === null) return setList([]);
    const s = prefix.toLowerCase();
    return onSnapshot(
      query(collection(db, 'users'), where('username', '>=', s), where('username', '<=', s + ''), limit(6)),
      (qs) => setList(qs.docs.map((d) => toUser(d.id, d.data()))),
      () => setList([]),
    );
  }, [prefix]);
  return list;
}

function useDrafts(on: boolean) {
  const [list, setList] = useState<Reel[]>([]);
  useEffect(() => {
    if (!on) return;
    return onSnapshot(
      query(collection(db, 'reels'), where('author', '==', myUid()), where('audience', '==', 'draft')),
      (qs) => setList(qs.docs.map(toReel).sort((a, b) => b.createdAt - a.createdAt)),
      () => setList([]),
    );
  }, [on]);
  return list;
}

/** Records up to a minute with the camera, front or back. */
function CameraRecorder({ onDone }: { onDone: (f: File) => void }) {
  const t = useT();
  const view = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState(false);
  const [secs, setSecs] = useState<number | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    let s: MediaStream | null = null;
    let dead = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
      .then((m) => {
        if (dead) return m.getTracks().forEach((x) => x.stop());
        s = m;
        setStream(m);
        setError(false);
      })
      .catch(() => setError(true));
    if (!navigator.mediaDevices) setError(true);
    return () => {
      dead = true;
      s?.getTracks().forEach((x) => x.stop());
    };
  }, [facing]);
  useEffect(() => {
    if (view.current && stream) {
      view.current.srcObject = stream;
      view.current.play().catch(() => {});
    }
  }, [stream]);
  useEffect(() => {
    if (secs === null) return;
    if (secs >= MAX_REEL_SECONDS) return void rec.current?.stop();
    const id = setTimeout(() => setSecs((x) => (x === null ? x : x + 1)), 1000);
    return () => clearTimeout(id);
  }, [secs]);
  const toggle = () => {
    if (rec.current) return rec.current.stop();
    if (!stream || typeof MediaRecorder === 'undefined') return toast(t('cr.noCamera'), 'error');
    const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x)) ?? '';
    const r = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      rec.current = null;
      setSecs(null);
      const blobType = (r.mimeType || 'video/webm').split(';')[0];
      const blob = new Blob(chunks, { type: blobType });
      if (blob.size) onDone(new File([blob], `camera.${blobType === 'video/mp4' ? 'mp4' : 'webm'}`, { type: blobType }));
    };
    r.start(500);
    rec.current = r;
    setSecs(0);
  };
  if (error) return <div className="cr-empty"><Camera size={40} aria-hidden /><p>{t('cr.noCamera')}</p></div>;
  return (
    <div className="cr-camera">
      <video ref={view} className={facing === 'user' ? 'is-mirror' : ''} autoPlay playsInline muted />
      {secs !== null ? <span className="cr-rec-time">● {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span> : null}
      <div className="cr-camera-bar">
        <span />
        <button type="button" className={secs !== null ? 'cr-shutter is-rec' : 'cr-shutter'} aria-label={secs !== null ? t('cr.stop') : t('cr.record')} onClick={toggle}>
          <span />
        </button>
        <button type="button" className="cr-flip" aria-label={t('cr.flip')} disabled={secs !== null} onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}>
          <RefreshCw size={22} />
        </button>
      </div>
    </div>
  );
}

function DraftsSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const drafts = useDrafts(true);
  return (
    <div className="cr-sheet" role="dialog" aria-label={t('cr.drafts')}>
      <div className="cr-sheet-head">
        <strong>{t('cr.drafts')}</strong>
        <button type="button" className="cr-icon" aria-label={t('c.close')} onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {drafts.length === 0 ? (
        <p className="cr-sheet-empty">{t('cr.noDrafts')}</p>
      ) : (
        <ul className="cr-drafts">
          {drafts.map((r) => (
            <li key={r.id}>
              <span className="cr-draft-thumb">
                <ReelThumb r={r} />
              </span>
              <span className="cr-draft-text" dir="auto">
                {r.caption || t('cr.noCaption')}
              </span>
              <button
                type="button"
                className="cr-draft-go"
                onClick={async () => {
                  try {
                    await updateDoc(doc(db, 'reels', r.id), { audience: 'all' });
                    toast(t('reel.posted'), 'success');
                  } catch (e) {
                    toastError(e);
                  }
                }}
              >
                {t('cr.publish')}
              </button>
              <button type="button" className="cr-icon" aria-label={t('reel.delete')} onClick={() => void deleteDoc(doc(db, 'reels', r.id)).catch(toastError)}>
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CreatePost({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<'gallery' | 'camera'>('gallery');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [frames, setFrames] = useState<{ at: number; src: string }[]>([]);
  const [cover, setCover] = useState(0.5);
  const [caption, setCaption] = useState('');
  const [caret, setCaret] = useState(0);
  const [place, setPlace] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>('all');
  const [comments, setComments] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<'compress' | 'upload'>('upload');
  const [drafts, setDrafts] = useState(false);
  const [going, setGoing] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const reels = useAllReels();
  const draftCount = useDrafts(true).length;
  const photo = file?.type.startsWith('image/') ?? false;
  const busy = progress !== null;

  const token = tokenAt(caption, caret);
  const people = usePeople(token?.sign === '@' ? token.word : null);
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of reels ?? []) for (const h of r.caption.match(/#[\p{L}\p{N}_]{2,30}/gu) ?? []) m.set(h.toLowerCase(), (m.get(h.toLowerCase()) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
  }, [reels]);
  const tagHints = token?.sign === '#' ? tags.filter((h) => h.slice(1).startsWith(token.word.toLowerCase()) && h.slice(1) !== token.word.toLowerCase()).slice(0, 8) : [];

  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (PHOTO_TYPES.includes(f.type)) {
      setFile(f);
      setPreview(URL.createObjectURL(f));
      setFrames([]);
      setMode('gallery');
      return;
    }
    if (!f.type.startsWith('video/')) return toast(t('cr.typeOnly'), 'error');
    if (f.size > MAX_REEL_BYTES) return toast(t('reel.tooBig'), 'error');
    const d = await durationOf(f);
    if (d > MAX_REEL_SECONDS + 0.5) return toast(t('reel.tooLong', { n: MAX_REEL_SECONDS }), 'error');
    const url = URL.createObjectURL(f);
    setFile(f);
    setPreview(url);
    setCover(Math.min(0.5, d / 2));
    setMode('gallery');
    setFrames([]);
    if (d > 0) void framesOf(url, d).then(setFrames);
  };

  const insert = (text: string, replaceToken = true) => {
    const tk = replaceToken ? tokenAt(caption, caret) : null;
    const start = tk ? tk.start : caret;
    const next = caption.slice(0, start) + text + caption.slice(caret);
    setCaption(next.slice(0, 2200));
    const at = start + text.length;
    setCaret(at);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(at, at);
    });
  };
  const startToken = (sign: '#' | '@') => {
    const before = caption.slice(0, caret);
    insert((before && !/\s$/.test(before) ? ' ' : '') + sign, false);
  };

  const publish = async (asDraft: boolean) => {
    if (!file || busy) return;
    setProgress(0);
    try {
      let up = file;
      if (photo) up = await shrinkPhoto(file);
      else if (file.size > 20 * 1024 * 1024) {
        setStage('compress');
        up = (await compressVideo(file, setProgress)) ?? file;
      }
      setStage('upload');
      setProgress(0);
      const id = await postReel(up, caption, setProgress, { audience: asDraft ? 'draft' : audience, location: place ?? '', comments, cover: photo ? 0 : cover });
      toast(asDraft ? t('cr.draftSaved') : t('reel.posted'), 'success');
      onClose();
      if (!asDraft && audience === 'all') navigate(`/channels/@me/reels?r=${id}`);
    } catch (e) {
      setProgress(null);
      const m = (e as Error).message;
      toast(m === 'reels-not-configured' ? t('reel.notReady') : m === 'bad-type' ? t('cr.typeOnly') : `${t('reel.failed')} (${m.slice(0, 140)})`, 'error');
    }
  };

  const live = async () => {
    if (going) return;
    setGoing(true);
    try {
      await goLive(caption.replace(/\s+/g, ' ').trim());
      onClose();
    } catch (e) {
      if ((e as Error).message === 'unsupported') toast(t('call.unsupported'), 'error');
      else toastError(e);
    } finally {
      setGoing(false);
    }
  };

  return (
    <Portal>
      <div className="cr" role="dialog" aria-label={t('cr.title')}>
        <header className="cr-top">
          <button type="button" className="cr-icon" aria-label={t('c.close')} disabled={busy} onClick={onClose}>
            <X size={24} />
          </button>
          <h1>{t('cr.title')}</h1>
          <button type="button" className="cr-drafts-btn" onClick={() => setDrafts(true)}>
            <FileClock size={18} aria-hidden /> {t('cr.drafts')}
            {draftCount ? <b>{draftCount}</b> : null}
          </button>
        </header>

        <div className="cr-scroll">
          <div className="cr-stage">
            {mode === 'camera' && !file ? (
              <CameraRecorder onDone={(f) => void pick(f)} />
            ) : file ? (
              <>
                {photo ? <img className="cr-media" src={preview} alt="" /> : <video key={preview} className="cr-media" src={`${preview}#t=${cover}`} controls playsInline preload="metadata" />}
                <button
                  type="button"
                  className="cr-remove"
                  aria-label={t('cr.remove')}
                  disabled={busy}
                  onClick={() => {
                    setFile(null);
                    setPreview('');
                    setFrames([]);
                  }}
                >
                  <X size={18} />
                </button>
              </>
            ) : (
              <label className="cr-empty cr-pick">
                <span className="cr-pick-ring">
                  <ImageIcon size={34} aria-hidden />
                </span>
                <strong>{t('cr.pickTitle')}</strong>
                <span>{t('cr.pickSub', { n: MAX_REEL_SECONDS })}</span>
                <input type="file" accept="video/*,image/jpeg,image/png,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
              </label>
            )}
          </div>

          {file && !photo && frames.length ? (
            <div className="cr-block">
              <span className="cr-label">{t('cr.cover')}</span>
              <div className="cr-frames" role="radiogroup" aria-label={t('cr.cover')}>
                {frames.map((f) => (
                  <button key={f.at} type="button" role="radio" aria-checked={Math.abs(cover - f.at) < 0.05} className={Math.abs(cover - f.at) < 0.05 ? 'is-on' : ''} onClick={() => setCover(f.at)}>
                    <img src={f.src} alt="" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="cr-block cr-write">
            <textarea
              ref={area}
              className="cr-caption"
              placeholder={t('cr.captionPh')}
              value={caption}
              maxLength={2200}
              rows={3}
              dir="auto"
              onChange={(e) => {
                setCaption(e.target.value);
                setCaret(e.target.selectionStart ?? e.target.value.length);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            />
            {token?.sign === '@' && people.length ? (
              <ul className="cr-suggest">
                {people.map((u) => (
                  <li key={u.id}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`@${u.username} `)}>
                      <Avatar user={u} size={28} />
                      <span>
                        <strong>{u.displayName}</strong> <span>@{u.username}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {tagHints.length ? (
              <div className="cr-suggest-tags">
                {tagHints.map((h) => (
                  <button key={h} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`${h} `)} dir="auto">
                    {h}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="cr-chips">
              <button type="button" className="cr-chip" onClick={() => startToken('#')}>
                <Hash size={16} aria-hidden /> {t('cr.hashtags')}
              </button>
              <button type="button" className="cr-chip" onClick={() => startToken('@')}>
                <AtSign size={16} aria-hidden /> {t('cr.mention')}
              </button>
              <button type="button" className={place !== null ? 'cr-chip is-on' : 'cr-chip'} onClick={() => setPlace((p) => (p === null ? '' : p))}>
                <MapPin size={16} aria-hidden /> {t('cr.location')}
              </button>
              <span className="cr-count">{caption.length}/2200</span>
            </div>
            {place !== null ? (
              <label className="cr-place">
                <MapPin size={16} aria-hidden />
                <input autoFocus placeholder={t('cr.locationPh')} value={place} maxLength={60} onChange={(e) => setPlace(e.target.value)} dir="auto" />
                <button type="button" className="cr-icon" aria-label={t('cr.remove')} onClick={() => setPlace(null)}>
                  <X size={16} />
                </button>
              </label>
            ) : null}
          </div>

          <div className="cr-block cr-settings">
            <div className="cr-row">
              <Users size={20} aria-hidden />
              <span>{t('cr.audience')}</span>
              <div className="cr-seg" role="radiogroup" aria-label={t('cr.audience')}>
                {(['all', 'me'] as const).map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={audience === a} className={audience === a ? 'is-on' : ''} onClick={() => setAudience(a)}>
                    {t(a === 'all' ? 'cr.everyone' : 'cr.onlyMe')}
                  </button>
                ))}
              </div>
            </div>
            <label className="cr-row">
              <MessageCircle size={20} aria-hidden />
              <span>{t('cr.allowComments')}</span>
              <input type="checkbox" className="cr-switch" checked={comments} onChange={(e) => setComments(e.target.checked)} />
            </label>
          </div>
        </div>

        <footer className="cr-foot">
          {file ? (
            <div className="cr-publish-row">
              <button type="button" className="cr-draft" disabled={busy} onClick={() => void publish(true)}>
                {t('cr.saveDraft')}
              </button>
              <button type="button" className="cr-publish" disabled={busy} onClick={() => void publish(false)}>
                {busy ? (
                  `${stage === 'compress' ? t('reel.compressing') : t('reel.uploading')} ${Math.round((progress ?? 0) * 100)}%`
                ) : (
                  <>
                    <Check size={18} aria-hidden /> {t('cr.publish')}
                  </>
                )}
              </button>
            </div>
          ) : null}
          <nav className="cr-modes" aria-label={t('cr.title')}>
            <label className={mode === 'gallery' ? 'cr-mode is-on' : 'cr-mode'}>
              <ImageIcon size={22} aria-hidden />
              <span>{t('cr.gallery')}</span>
              <input type="file" accept="video/*,image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <button
              type="button"
              className={mode === 'camera' ? 'cr-mode is-on' : 'cr-mode'}
              disabled={busy}
              onClick={() => {
                setFile(null);
                setPreview('');
                setMode('camera');
              }}
            >
              <Camera size={22} aria-hidden />
              <span>{t('cr.camera')}</span>
            </button>
            <button type="button" className="cr-mode is-live" disabled={busy || going} onClick={() => void live()}>
              <Radio size={22} aria-hidden />
              <span>{t('cr.live')}</span>
            </button>
          </nav>
        </footer>
        {drafts ? <DraftsSheet onClose={() => setDrafts(false)} /> : null}
      </div>
    </Portal>
  );
}
