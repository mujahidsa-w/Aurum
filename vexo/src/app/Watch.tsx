// Watch together: a YouTube video that plays at the same moment for everyone in a
// voice room. One shared document holds what is playing, where, and what is next;
// anyone can pause, seek or skip, and every player follows it.
import { deleteDoc, doc, runTransaction, setDoc } from 'firebase/firestore';
import { ListVideo, Pause, Play, SkipForward, Square, Tv, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, toast, toastError } from '../components/ui';
import { useLiveDoc } from '../data/live';
import { myUid } from '../data/session';
import { db } from '../firebase';
import { useT, t as tr } from '../lib/i18n';
import { fetchPreview, youTubeId } from './RichMessage';
import { PUSH_URL } from '../lib/push';

export interface WatchItem {
  id: string;
  title: string;
  by: string;
}
export interface WatchState {
  videoId: string | null;
  title: string;
  playing: boolean;
  /** Seconds into the video at `at` (the writer's clock, in ms). */
  pos: number;
  at: number;
  by: string;
  queue: WatchItem[];
}

const pathOf = (sid: string, cid: string) => `servers/${sid}/channels/${cid}/watch/state`;
const toWatch = (_id: string, d: Record<string, unknown>): WatchState => ({
  videoId: typeof d.videoId === 'string' ? d.videoId : null,
  title: typeof d.title === 'string' ? d.title : '',
  playing: d.playing === true,
  pos: typeof d.pos === 'number' ? d.pos : 0,
  at: typeof d.at === 'number' ? d.at : Date.now(),
  by: typeof d.by === 'string' ? d.by : '',
  queue: Array.isArray(d.queue) ? (d.queue as WatchItem[]).filter((q) => q && typeof q.id === 'string').slice(0, 20) : [],
});
export const useWatch = (sid: string, cid: string) => useLiveDoc(pathOf(sid, cid), toWatch);

/** Where the video should be right now. */
export const expectedPos = (s: WatchState, now = Date.now()) => s.pos + (s.playing ? Math.max(0, now - s.at) / 1000 : 0);

async function titleOf(id: string) {
  const p = await Promise.race([fetchPreview(`https://www.youtube.com/watch?v=${id}`), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
  return (p?.title || tr('wt.video')).replace(/ - YouTube$/, '').slice(0, 200);
}

function write(sid: string, cid: string, s: WatchState) {
  return setDoc(doc(db, pathOf(sid, cid)), { ...s, by: myUid(), at: Date.now(), queue: s.queue.slice(0, 20) });
}

/** Play the next video in the queue, or stop when there is none. Only once, whoever asks first. */
async function playNext(sid: string, cid: string, after: string | null) {
  const ref = doc(db, pathOf(sid, cid));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const s = toWatch('state', snap.data());
    if (after !== null && s.videoId !== after) return;
    const [next, ...rest] = s.queue;
    tx.set(ref, next ? { videoId: next.id, title: next.title, playing: true, pos: 0, at: Date.now(), by: myUid(), queue: rest } : { ...s, playing: false, pos: 0, at: Date.now(), by: myUid() });
  });
}

// ---------- the YouTube player ----------
interface YTPlayer {
  loadVideoById(id: string, start?: number): void;
  cueVideoById(id: string, start?: number): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allow: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { video_id?: string };
  destroy(): void;
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: unknown) => YTPlayer; PlayerState: { ENDED: number; PLAYING: number; PAUSED: number } };
    onYouTubeIframeAPIReady?: () => void;
  }
}
let apiReady: Promise<boolean> | null = null;
function loadApi() {
  apiReady ??= new Promise((resolve) => {
    if (window.YT?.Player) return resolve(true);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(true);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(!!window.YT?.Player), 15000);
  });
  return apiReady;
}

// ---------- the player page on the push sender ----------
// YouTube shows "error 153" inside apps, which have no https address. The push sender
// serves a small page with the YouTube player; this side drives it with messages.
const YT_PAGE = PUSH_URL ? `${PUSH_URL}/yt` : '';
const YT_ORIGIN = YT_PAGE ? new URL(YT_PAGE).origin : '';

class RemotePlayer implements YTPlayer {
  time = 0;
  dur = 0;
  st = -1;
  vid = '';
  at = Date.now();
  constructor(private frame: HTMLIFrameElement) {}
  private send(m: Record<string, unknown>) {
    this.frame.contentWindow?.postMessage({ vexoYT: 1, ...m }, YT_ORIGIN);
  }
  update(m: { time?: number; duration?: number; state?: number; id?: string }) {
    if (typeof m.time === 'number') this.time = m.time;
    if (typeof m.duration === 'number') this.dur = m.duration;
    if (typeof m.state === 'number') this.st = m.state;
    if (typeof m.id === 'string' && m.id) this.vid = m.id;
    this.at = Date.now();
  }
  loadVideoById(id: string, start = 0) {
    this.vid = id;
    this.time = start;
    this.send({ cmd: 'load', id, t: start });
  }
  cueVideoById(id: string, start = 0) {
    this.vid = id;
    this.time = start;
    this.send({ cmd: 'cue', id, t: start });
  }
  playVideo() {
    this.send({ cmd: 'play' });
  }
  pauseVideo() {
    this.send({ cmd: 'pause' });
  }
  seekTo(t: number) {
    this.time = t;
    this.at = Date.now();
    this.send({ cmd: 'seek', t });
  }
  getCurrentTime() {
    return this.time + (this.st === 1 ? (Date.now() - this.at) / 1000 : 0);
  }
  getDuration() {
    return this.dur;
  }
  getPlayerState() {
    return this.st;
  }
  getVideoData() {
    return { video_id: this.vid };
  }
  destroy() {
    this.frame.remove();
  }
}

const fmt = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** In a voice room you are in: start a video, or watch the one that is on. */
export function WatchPanel({ serverId, channelId }: { serverId: string; channelId: string }) {
  const t = useT();
  const state = useWatch(serverId, channelId);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const id = youTubeId(link.trim()) ?? (/^[A-Za-z0-9_-]{11}$/.test(link.trim()) ? link.trim() : null);
    if (!id) return toast(t('wt.badLink'), 'error');
    setBusy(true);
    try {
      const title = await titleOf(id);
      if (state?.videoId) {
        await write(serverId, channelId, { ...state, pos: expectedPos(state), queue: [...state.queue, { id, title, by: myUid() }] });
        toast(t('wt.queued', { title }), 'success');
      } else await write(serverId, channelId, { videoId: id, title, playing: true, pos: 0, at: Date.now(), by: myUid(), queue: state?.queue ?? [] });
      setLink('');
      setOpen(false);
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <form className="watch-add" onSubmit={add}>
      <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('wt.paste')} aria-label={t('wt.paste')} autoFocus={open} />
      <Button type="submit" size="sm" loading={busy} disabled={!link.trim()}>
        {state?.videoId ? t('wt.addQueue') : t('wt.start')}
      </Button>
    </form>
  );

  if (!state?.videoId) {
    return (
      <div className="watch-bar">
        {open ? (
          <>
            {form}
            <button type="button" className="icon-btn" aria-label={t('c.close')} onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </>
        ) : (
          <button type="button" className="watch-open" onClick={() => setOpen(true)}>
            <Tv size={18} aria-hidden /> {t('wt.title')}
            <span>{t('wt.hint')}</span>
          </button>
        )}
      </div>
    );
  }
  return (
    <section className="watch" aria-label={t('wt.title')}>
      <Player state={state} serverId={serverId} channelId={channelId} />
      <div className="watch-side">
        <div className="watch-now">
          <span className="live-badge">
            <Tv size={13} aria-hidden /> {t('wt.together')}
          </span>
          <strong dir="auto">{state.title}</strong>
        </div>
        {form}
        {state.queue.length ? (
          <div className="watch-queue">
            <h4>
              <ListVideo size={15} aria-hidden /> {t('wt.next')}
            </h4>
            <ol>
              {state.queue.map((q, i) => (
                <li key={`${q.id}${i}`}>
                  <img src={`https://i.ytimg.com/vi/${q.id}/default.jpg`} alt="" referrerPolicy="no-referrer" loading="lazy" />
                  <span dir="auto">{q.title}</span>
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={t('c.remove')} onClick={() => write(serverId, channelId, { ...state, pos: expectedPos(state), queue: state.queue.filter((_, j) => j !== i) }).catch(toastError)}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Player({ state, serverId, channelId }: { state: WatchState; serverId: string; channelId: string }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [ready, setReady] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [, tick] = useState(0);
  const [duration, setDuration] = useState(0);

  // Create the player once: the push sender's player page when there is one.
  useEffect(() => {
    if (!YT_PAGE || !host.current) return;
    const s = stateRef.current;
    const frame = document.createElement('iframe');
    frame.className = 'watch-iframe';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.title = 'YouTube';
    frame.src = `${YT_PAGE}?v=${encodeURIComponent(s.videoId ?? '')}&t=${Math.floor(expectedPos(s))}&tap=${encodeURIComponent(t('wt.tapToJoin'))}`;
    host.current.appendChild(frame);
    const remote = new RemotePlayer(frame);
    player.current = remote;
    const failed = setTimeout(() => setReady((r) => (r ? r : false)), 15000);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.contentWindow) return;
      const m = e.data as { vexoYT?: number; type?: string; state?: number; time?: number; duration?: number; id?: string };
      if (!m || !m.vexoYT) return;
      remote.update(m);
      if (m.type === 'ready') {
        clearTimeout(failed);
        setReady(true);
      } else if (m.type === 'error') setReady(false);
      else if (m.type === 'state' && m.state === 0) {
        const cur = stateRef.current;
        // The person who started it moves on; anyone else after a short wait.
        setTimeout(() => playNext(serverId, channelId, cur.videoId).catch(() => {}), cur.by === myUid() ? 0 : 2500);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearTimeout(failed);
      window.removeEventListener('message', onMessage);
      remote.destroy();
      player.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId, channelId]);

  // Without a push sender: YouTube's own script in this page (works on the website).
  useEffect(() => {
    if (YT_PAGE) return;
    let alive = true;
    loadApi().then((ok) => {
      if (!alive) return;
      if (!ok || !window.YT || !host.current) return setReady(false);
      const el = document.createElement('div');
      host.current.appendChild(el);
      const s = stateRef.current;
      player.current = new window.YT.Player(el, {
        videoId: s.videoId,
        playerVars: { controls: 0, playsinline: 1, rel: 0, modestbranding: 1, disablekb: 1, start: Math.floor(expectedPos(s)) },
        events: {
          onReady: () => alive && setReady(true),
          onStateChange: (e: { data: number }) => {
            if (e.data === window.YT!.PlayerState.ENDED) {
              const cur = stateRef.current;
              // The person who started it moves on; anyone else after a short wait.
              setTimeout(() => playNext(serverId, channelId, cur.videoId).catch(() => {}), cur.by === myUid() ? 0 : 2500);
            }
          },
        },
      });
    });
    return () => {
      alive = false;
      player.current?.destroy();
      player.current = null;
    };
  }, [serverId, channelId]);

  // Follow the shared state.
  useEffect(() => {
    const sync = () => {
      const p = player.current;
      const s = stateRef.current;
      tick((x) => x + 1);
      if (!p || !ready || !s.videoId) return;
      const want = expectedPos(s);
      const current = p.getVideoData?.().video_id;
      if (current !== s.videoId) {
        if (s.playing) p.loadVideoById(s.videoId, want);
        else p.cueVideoById(s.videoId, want);
        return;
      }
      const d = p.getDuration();
      if (d && d !== duration) setDuration(d);
      if (Math.abs(p.getCurrentTime() - want) > 1.5) p.seekTo(want, true);
      const playing = p.getPlayerState() === 1;
      if (s.playing && !playing && p.getPlayerState() !== 3) {
        p.playVideo();
        // Browsers can refuse to start sound without a tap (the player page shows its own button).
        if (!YT_PAGE) setTimeout(() => setBlocked(stateRef.current.playing && player.current?.getPlayerState() !== 1), 1500);
      } else if (!s.playing && playing) p.pauseVideo();
      if (s.playing && playing) setBlocked(false);
    };
    sync();
    const id = setInterval(sync, 1000);
    return () => clearInterval(id);
  }, [state, ready, duration]);

  const pos = Math.min(expectedPos(state), duration || Infinity);
  const toggle = () => write(serverId, channelId, { ...state, playing: !state.playing, pos: expectedPos(state) }).catch(toastError);
  return (
    <div className="watch-player">
      <div className="watch-frame" ref={host}>
        {ready === false ? (
          <div className="watch-fallback">
            <img src={`https://i.ytimg.com/vi/${state.videoId}/hqdefault.jpg`} alt="" referrerPolicy="no-referrer" />
            <p>{t('wt.noPlayer')}</p>
          </div>
        ) : null}
        {blocked ? (
          <button type="button" className="watch-unblock" onClick={() => player.current?.playVideo()}>
            <Play size={22} fill="currentColor" aria-hidden /> {t('wt.tapToJoin')}
          </button>
        ) : null}
      </div>
      <div className="watch-controls">
        <button type="button" className="icon-btn" aria-label={state.playing ? t('wt.pause') : t('wt.play')} onClick={toggle}>
          {state.playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <span className="watch-time">{fmt(pos)}</span>
        <input
          type="range"
          className="watch-seek"
          min={0}
          max={Math.max(1, Math.floor(duration || pos + 1))}
          step={1}
          value={Math.floor(pos)}
          aria-label={t('wt.seek')}
          onChange={(e) => write(serverId, channelId, { ...state, pos: Number(e.target.value) }).catch(toastError)}
        />
        <span className="watch-time">{duration ? fmt(duration) : '--:--'}</span>
        <button type="button" className="icon-btn" aria-label={t('wt.skip')} onClick={() => playNext(serverId, channelId, null).catch(toastError)}>
          <SkipForward size={20} />
        </button>
        <button type="button" className="icon-btn" aria-label={t('wt.stop')} onClick={() => deleteDoc(doc(db, pathOf(serverId, channelId))).catch(toastError)}>
          <Square size={18} />
        </button>
        <span className="watch-status">{state.playing ? t('wt.playing') : t('wt.paused')}</span>
      </div>
    </div>
  );
}

/** Under a voice room in the sidebar: what is on. */
export function WatchLine({ serverId, channelId }: { serverId: string; channelId: string }) {
  const t = useT();
  const s = useWatch(serverId, channelId);
  if (!s?.videoId) return null;
  return (
    <p className="watch-line" dir="auto">
      <Tv size={13} aria-hidden /> {t('wt.on', { title: s.title })}
    </p>
  );
}
