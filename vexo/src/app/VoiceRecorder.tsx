import { Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../lib/i18n';
import { encodeWave, formatDur } from './RichMessage';

export const MAX_RECORD_SEC = 120;

export interface Recording {
  file: File;
  dur: number;
  wave: string;
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return '';
}
export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && pickMime() !== null;

/** Records a voice message with a live level meter. */
export function useRecorder() {
  const [live, setLive] = useState<{ start: number; levels: number[] } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const levels = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const done = useRef<((r: Recording | null) => void) | null>(null);
  const keep = useRef(false);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    rec.current = null;
    setLive(null);
  };
  useEffect(() => () => {
    keep.current = false;
    rec.current?.state === 'recording' && rec.current.stop();
    cleanup();
  }, []);

  /** Starts recording; resolves when it is stopped (null if cancelled). */
  const start = async (): Promise<Recording | null> => {
    const mime = pickMime();
    if (mime === null) throw new Error('unsupported');
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    stream.current = s;
    const r = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
    rec.current = r;
    chunks.current = [];
    levels.current = [];
    const began = Date.now();
    try {
      ctx.current = new AudioContext();
      const an = ctx.current.createAnalyser();
      an.fftSize = 512;
      ctx.current.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      timer.current = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        levels.current.push(Math.min(1, Math.sqrt(sum / buf.length) * 4));
        setLive({ start: began, levels: levels.current.slice(-36) });
        if (Date.now() - began >= MAX_RECORD_SEC * 1000) stop(true);
      }, 100);
    } catch {
      /* no meter, still records */
    }
    setLive({ start: began, levels: [] });
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    return new Promise((resolve) => {
      done.current = resolve;
      r.onstop = () => {
        const dur = Math.max(1, Math.round((Date.now() - began) / 1000));
        const type = r.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunks.current, { type });
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const result = keep.current && blob.size > 0 ? { file: new File([blob], `voice-message.${ext}`, { type: type.split(';')[0] }), dur, wave: encodeWave(levels.current) } : null;
        cleanup();
        done.current?.(result);
        done.current = null;
      };
      r.start(250);
    });
  };

  const stop = (send: boolean) => {
    keep.current = send;
    if (rec.current?.state === 'recording') rec.current.stop();
    else cleanup();
  };

  return { live, start, stop };
}

export function RecordingBar({ live, onCancel, onSend }: { live: { start: number; levels: number[] }; onCancel: () => void; onSend: () => void }) {
  const t = useT();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, []);
  const sec = (Date.now() - live.start) / 1000;
  const bars = [...Array(Math.max(0, 36 - live.levels.length)).fill(0), ...live.levels];
  return (
    <div className="recording" role="status" aria-label={t('vm.recording')}>
      <button type="button" className="composer-btn rec-cancel" aria-label={t('vm.discard')} onClick={onCancel}>
        <Trash2 size={20} />
      </button>
      <span className="rec-dot" aria-hidden />
      <span className="rec-time">{formatDur(sec)}</span>
      <span className="rec-bars" aria-hidden>
        {bars.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(10, v * 100)}%` }} />
        ))}
      </span>
      <span className="rec-left">{formatDur(Math.max(0, MAX_RECORD_SEC - sec))}</span>
      <button type="button" className="composer-send rec-send" aria-label={t('vm.send')} onClick={onSend}>
        <Send size={18} className="flip-rtl" />
      </button>
    </div>
  );
}
