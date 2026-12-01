import { BarChart3, Check, ExternalLink, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Modal, Switch, toastError } from '../components/ui';
import { loadFile, votePoll } from '../data/api';
import { usePollVotes } from '../data/hooks';
import type { Attachment, ChatTarget, Gif, Message, PollOption } from '../data/types';
import { auth } from '../firebase';
import { t, useT } from '../lib/i18n';
import { randomId } from '../lib/ids';
import { PUSH_URL } from '../lib/push';

// ---------- voice messages ----------
const WAVE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** 0..1 levels → a short string stored with the attachment. */
export function encodeWave(levels: number[], bars = 48) {
  if (!levels.length) return '';
  const out: string[] = [];
  const peak = Math.max(0.02, ...levels);
  for (let i = 0; i < bars; i++) {
    const a = Math.floor((i * levels.length) / bars);
    const b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / bars));
    let m = 0;
    for (let j = a; j < b && j < levels.length; j++) m = Math.max(m, levels[j]);
    out.push(WAVE_CHARS[Math.min(63, Math.round((m / peak) * 63))]);
  }
  return out.join('');
}
export const decodeWave = (s: string) => Array.from(s, (c) => Math.max(0, WAVE_CHARS.indexOf(c)) / 63);
export const formatDur = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

const SPEEDS = [1, 1.5, 2];
export function VoicePlayer({ a }: { a: Attachment }) {
  const tt = useT();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [loading, setLoading] = useState(false);
  const bars = useMemo(() => (a.wave ? decodeWave(a.wave) : Array.from({ length: 40 }, (_, i) => 0.3 + 0.25 * Math.sin(i * 1.3) ** 2)), [a.wave]);
  const dur = a.dur || audio.current?.duration || 0;
  useEffect(() => () => audio.current?.pause(), []);
  const ensure = async () => {
    if (audio.current) return audio.current;
    setLoading(true);
    const src = await loadFile(a.id);
    setLoading(false);
    if (!src) return null;
    const el = new Audio(src);
    el.ontimeupdate = () => setPos(el.currentTime);
    el.onended = () => {
      setPlaying(false);
      setPos(0);
    };
    el.onpause = () => setPlaying(false);
    el.onplay = () => setPlaying(true);
    audio.current = el;
    return el;
  };
  const toggle = async () => {
    const el = await ensure();
    if (!el) return;
    el.playbackRate = speed;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };
  const seek = async (frac: number) => {
    const el = await ensure();
    if (!el || !dur) return;
    el.currentTime = Math.max(0, Math.min(dur, frac * dur));
    setPos(el.currentTime);
  };
  const progress = dur ? pos / dur : 0;
  return (
    <div className={['voice-msg', playing && 'is-playing'].filter(Boolean).join(' ')}>
      <button type="button" className="voice-play" aria-label={playing ? tt('vm.pause') : tt('vm.play')} onClick={toggle} disabled={loading}>
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <div
        className="voice-wave"
        role="slider"
        tabIndex={0}
        aria-label={tt('vm.position')}
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(pos)}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width;
          seek(document.documentElement.dir === 'rtl' ? 1 - x : x);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            seek(progress + (e.key === 'ArrowRight' ? 0.05 : -0.05));
          }
        }}
      >
        {bars.map((v, i) => (
          <i key={i} className={i / bars.length < progress ? 'is-played' : undefined} style={{ height: `${Math.max(12, v * 100)}%` }} />
        ))}
      </div>
      <span className="voice-time">{formatDur(playing || pos ? pos : dur)}</span>
      <button
        type="button"
        className="voice-speed"
        aria-label={tt('vm.speed')}
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
          setSpeed(next);
          if (audio.current) audio.current.playbackRate = next;
        }}
      >
        {speed}×
      </button>
    </div>
  );
}

// ---------- stickers (Noto animated emoji, free under CC BY 4.0) ----------
export const STICKERS: { code: string; e: string }[] = [
  ['1f602', '😂'], ['1f923', '🤣'], ['1f60d', '😍'], ['1f970', '🥰'], ['1f618', '😘'], ['1f60e', '😎'], ['1f929', '🤩'], ['1f973', '🥳'],
  ['1f62d', '😭'], ['1f97a', '🥺'], ['1f631', '😱'], ['1f92f', '🤯'], ['1f914', '🤔'], ['1f644', '🙄'], ['1f62c', '😬'], ['1f605', '😅'],
  ['1f607', '😇'], ['1f608', '😈'], ['1f621', '😡'], ['1f92c', '🤬'], ['1f634', '😴'], ['1f92e', '🤮'], ['1f976', '🥶'], ['1f975', '🥵'],
  ['1f60b', '😋'], ['1f61c', '😜'], ['1f92a', '🤪'], ['1f917', '🤗'], ['1f92d', '🤭'], ['1f910', '🤐'], ['1f480', '💀'], ['1f47b', '👻'],
  ['1f921', '🤡'], ['1f4a9', '💩'], ['1f916', '🤖'], ['1f648', '🙈'], ['1f44b', '👋'], ['1f44d', '👍'], ['1f44f', '👏'], ['1f64f', '🙏'],
  ['1f4aa', '💪'], ['2764_fe0f', '❤️'], ['1f494', '💔'], ['1f525', '🔥'], ['2728', '✨'], ['1f389', '🎉'], ['1f4af', '💯'], ['1f440', '👀'],
].map(([code, e]) => ({ code, e }));
export const stickerUrl = (code: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`;
const stickerEmoji = (code: string) =>
  STICKERS.find((s) => s.code === code)?.e ?? String.fromCodePoint(...code.split('_').map((h) => parseInt(h, 16)).filter((n) => n > 0));

export function StickerView({ code }: { code: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="sticker is-text">{stickerEmoji(code)}</span>;
  return <img className="sticker" src={stickerUrl(code)} alt={stickerEmoji(code)} width={160} height={160} loading="lazy" draggable={false} onError={() => setBroken(true)} />;
}

export function GifView({ gif, onOpen }: { gif: Gif; onOpen: (src: string) => void }) {
  const scale = Math.min(1, 360 / gif.w, 300 / gif.h);
  const style = { width: Math.round(gif.w * scale), aspectRatio: `${gif.w} / ${gif.h}` } as CSSProperties;
  return (
    <button type="button" className="att-image is-gif" style={style} onClick={() => onOpen(gif.url)} aria-label="GIF">
      <img src={gif.url} alt="GIF" loading="lazy" referrerPolicy="no-referrer" draggable={false} />
      <span className="gif-tag">GIF</span>
    </button>
  );
}

// ---------- polls ----------
function untilText(ms: number) {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return t('poll.mins', { n: mins });
  const hours = Math.round(mins / 60);
  if (hours < 48) return t('poll.hours', { n: hours });
  return t('poll.days', { n: Math.round(hours / 24) });
}

export function PollCard({ msg, target, me }: { msg: Message; target: ChatTarget; me: string }) {
  const tt = useT();
  const poll = msg.poll!;
  const votes = usePollVotes(target.basePath, msg.id) ?? [];
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 60000);
    return () => clearInterval(id);
  }, []);
  const ended = Date.now() >= poll.endsAt;
  const mine = votes.find((v) => v.uid === me)?.choices ?? [];
  const counts = new Map<string, number>();
  for (const v of votes) for (const c of v.choices) counts.set(c, (counts.get(c) ?? 0) + 1);
  const voters = votes.length;
  const top = Math.max(0, ...counts.values());
  const showResults = ended || mine.length > 0;
  const choose = (id: string) => {
    if (ended) return;
    const next = poll.multi ? (mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id]) : mine.includes(id) ? [] : [id];
    votePoll(target, msg.id, next).catch(toastError);
  };
  return (
    <div className="poll" role="group" aria-label={poll.q}>
      <p className="poll-q" dir="auto">
        <BarChart3 size={16} aria-hidden /> {poll.q}
      </p>
      <p className="poll-hint">{poll.multi ? tt('poll.pickMany') : tt('poll.pickOne')}</p>
      <ul className="poll-options">
        {poll.options.map((o) => {
          const n = counts.get(o.id) ?? 0;
          const pct = voters ? Math.round((n / voters) * 100) : 0;
          const on = mine.includes(o.id);
          return (
            <li key={o.id}>
              <button
                type="button"
                className={['poll-option', on && 'is-mine', showResults && 'is-results', ended && n === top && n > 0 && 'is-winner'].filter(Boolean).join(' ')}
                onClick={() => choose(o.id)}
                disabled={ended}
                aria-pressed={on}
              >
                {showResults ? <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden /> : null}
                <span className={poll.multi ? 'poll-check is-box' : 'poll-check'} aria-hidden>
                  {on ? <Check size={13} strokeWidth={3} /> : null}
                </span>
                <span className="poll-text" dir="auto">
                  {o.text}
                </span>
                {showResults ? (
                  <span className="poll-pct">
                    {pct}% <small>({n})</small>
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="poll-foot">
        {voters === 1 ? tt('poll.vote1') : tt('poll.votes', { n: voters })} · {ended ? tt('poll.ended') : tt('poll.endsIn', { time: untilText(poll.endsAt - Date.now()) })}
        {mine.length && !ended ? (
          <>
            {' · '}
            <button type="button" className="link-btn" onClick={() => votePoll(target, msg.id, []).catch(toastError)}>
              {tt('poll.remove')}
            </button>
          </>
        ) : null}
      </p>
    </div>
  );
}

const DURATIONS = [1, 4, 8, 24, 72, 168];
export function PollModal({ onClose, onSend }: { onClose: () => void; onSend: (p: { q: string; options: PollOption[]; multi: boolean; hours: number }) => Promise<void> }) {
  const tt = useT();
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<PollOption[]>(() => [
    { id: randomId(6), text: '' },
    { id: randomId(6), text: '' },
  ]);
  const [multi, setMulti] = useState(false);
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const filled = options.filter((o) => o.text.trim());
  const ok = q.trim() && filled.length >= 2;
  return (
    <Modal
      open
      onClose={onClose}
      title={tt('poll.create')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tt('c.cancel')}
          </Button>
          <Button
            disabled={!ok}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSend({ q, options: filled, multi, hours });
                onClose();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {tt('poll.post')}
          </Button>
        </>
      }
    >
      <div className="stack poll-form">
        <label className="field">
          <span className="field-label">{tt('poll.question')}</span>
          <input className="input" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder={tt('poll.questionPh')} autoFocus dir="auto" />
        </label>
        <div className="field">
          <span className="field-label">{tt('poll.answers')}</span>
          <ul className="poll-edit">
            {options.map((o, i) => (
              <li key={o.id}>
                <input
                  className="input"
                  value={o.text}
                  maxLength={80}
                  dir="auto"
                  aria-label={tt('poll.answerN', { n: i + 1 })}
                  placeholder={tt('poll.answerN', { n: i + 1 })}
                  onChange={(e) => setOptions((l) => l.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)))}
                />
                {options.length > 2 ? (
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={tt('c.remove')} onClick={() => setOptions((l) => l.filter((x) => x.id !== o.id))}>
                    <Trash2 size={16} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {options.length < 10 ? (
            <button type="button" className="link-btn poll-add" onClick={() => setOptions((l) => [...l, { id: randomId(6), text: '' }])}>
              <Plus size={15} /> {tt('poll.addAnswer')}
            </button>
          ) : null}
        </div>
        <label className="field">
          <span className="field-label">{tt('poll.duration')}</span>
          <select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {DURATIONS.map((h) => (
              <option key={h} value={h}>
                {untilText(h * 3600000)}
              </option>
            ))}
          </select>
        </label>
        <Switch checked={multi} onChange={setMulti} label={tt('poll.multi')} />
      </div>
    </Modal>
  );
}

// ---------- links ----------
const YT = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
export const youTubeId = (text: string) => YT.exec(text)?.[1] ?? null;

export function YouTubeEmbed({ id }: { id: string }) {
  const tt = useT();
  const [play, setPlay] = useState(false);
  return (
    <div className="embed embed-video">
      {play ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
          title="YouTube"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" className="embed-thumb" onClick={() => setPlay(true)} aria-label={tt('emb.play')}>
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
          <span className="embed-play" aria-hidden>
            <Play size={26} fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}

export interface Preview {
  url: string;
  title: string;
  description: string;
  image: string;
  site: string;
  color: string;
}
const previews = new Map<string, Promise<Preview | null>>();
export function fetchPreview(url: string): Promise<Preview | null> {
  let p = previews.get(url);
  if (p) return p;
  p = (async () => {
    try {
      const cached = sessionStorage.getItem(`vexo:pv:${url}`);
      if (cached) return JSON.parse(cached) as Preview | null;
    } catch {
      /* no storage */
    }
    const user = auth.currentUser;
    if (!PUSH_URL || !user) return null;
    try {
      const res = await fetch(`${PUSH_URL}/preview?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      const body = res.ok ? ((await res.json()) as Preview) : null;
      const value = body && (body.title || body.description) ? body : null;
      try {
        sessionStorage.setItem(`vexo:pv:${url}`, JSON.stringify(value));
      } catch {
        /* full */
      }
      return value;
    } catch {
      return null;
    }
  })();
  previews.set(url, p);
  return p;
}

/** Title, description and picture of the first link in a message (needs the push sender). */
export function LinkPreview({ url }: { url: string }) {
  const [p, setP] = useState<Preview | null>(null);
  useEffect(() => {
    let live = true;
    fetchPreview(url).then((v) => live && setP(v));
    return () => {
      live = false;
    };
  }, [url]);
  if (!p) return null;
  return (
    <div className="embed embed-link" style={p.color ? ({ '--embed': p.color } as CSSProperties) : undefined}>
      <div className="embed-text">
        {p.site ? <span className="embed-site">{p.site}</span> : null}
        {p.title ? (
          <a className="embed-title" href={p.url} target="_blank" rel="noreferrer noopener" dir="auto">
            {p.title} <ExternalLink size={13} aria-hidden />
          </a>
        ) : null}
        {p.description ? (
          <p className="embed-desc" dir="auto">
            {p.description}
          </p>
        ) : null}
      </div>
      {p.image ? <img className="embed-img" src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
    </div>
  );
}

/** The first plain link worth previewing (not an image, not YouTube). */
export function firstLink(text: string) {
  const m = /https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/.exec(text.replace(/\|\|[\s\S]+?\|\|/g, ''));
  if (!m) return null;
  const u = m[0];
  if (/\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(u) || YT.test(u)) return null;
  return u;
}

// ---------- custom emoji ----------
export const CUSTOM_EMOJI = /^<:([A-Za-z0-9_]{2,32}):([A-Za-z0-9]{4,40})>$/;
/** An emoji for reactions and pickers: a normal one, or a server's own picture. */
export function EmojiGlyph({ e, lookup, size = 20 }: { e: string; lookup?: (id: string) => string | undefined; size?: number }) {
  const m = CUSTOM_EMOJI.exec(e);
  if (!m) return <>{e}</>;
  const src = lookup?.(m[2]);
  if (!src) return <span className="emoji-missing">:{m[1]}:</span>;
  return <img className="custom-emoji" src={src} alt={`:${m[1]}:`} width={size} height={size} draggable={false} />;
}
