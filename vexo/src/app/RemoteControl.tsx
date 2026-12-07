// Controlling someone's shared screen: ask, they allow, then a full-screen view where your
// touches, clicks, scrolling and typing reach their computer (through VIBE Remote there).
import { Download, Keyboard, Maximize, MousePointer2, MousePointerClick, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { Button, Modal, Portal, toast } from '../components/ui';
import { useUser } from '../data/hooks';
import { useCall } from '../lib/call';
import { useT, t as tr } from '../lib/i18n';
import { haptic } from '../lib/haptics';
import { allowControl, cancelRequest, denyControl, HELPER_DOWNLOAD, remote$, WINDOWS_APP, remoteView$, requestControl, revokeControl, sendInput, stopControlling } from '../lib/remote';

/** On someone's screen share: ask to control it, wait, or open the control view. */
export function RemoteTileButton({ uid, onOpen }: { uid: string; onOpen: () => void }) {
  const t = useT();
  const s = remote$.use();
  const linked = useCall((c) => c.links[uid] === 'connected');
  if (!linked) return null;
  const mine = s.controlling === uid;
  const waiting = s.asked === uid;
  return (
    <button
      type="button"
      className={['remote-ask', mine && 'is-on', waiting && 'is-wait'].filter(Boolean).join(' ')}
      onClick={(e) => {
        e.stopPropagation();
        haptic('press');
        if (mine) onOpen();
        else if (waiting) cancelRequest();
        else if (!requestControl(uid)) toast(t('rc.notReady'), 'error');
      }}
    >
      <MousePointer2 size={15} aria-hidden />
      {mine ? t('rc.open') : waiting ? t('rc.waiting') : t('rc.ask')}
    </button>
  );
}

/** Mounted once: the owner's Allow / Deny cards and banner, toasts, and the control view. */
export function RemoteHost() {
  const t = useT();
  const s = remote$.use();
  const open = remoteView$.use();
  const setOpen = remoteView$.set;
  const [help, setHelp] = useState(false);
  const last = useRef(0);
  const controlledBy = useUser(s.controller ?? undefined);
  const controlling = useUser(s.controlling ?? undefined);

  useEffect(() => {
    const ev = s.event;
    if (!ev || ev.n === last.current) return;
    last.current = ev.n;
    if (ev.kind === 'granted') {
      setOpen(true);
      toast(tr('rc.granted'), 'success');
    } else if (ev.kind === 'denied') toast(ev.why === 'off' ? tr('rc.deniedOff') : tr('rc.denied'), 'info');
    else if (ev.kind === 'ended') {
      setOpen(false);
      toast(tr('rc.ended'), 'info');
    } else if (ev.kind === 'stopped') toast(tr('rc.youStopped'), 'info');
  }, [s.event]);
  useEffect(() => {
    if (!s.controlling) setOpen(false);
  }, [s.controlling]);

  return (
    <>
      {s.requests.map((uid) => (
        <RequestCard key={uid} uid={uid} onNeedHelper={() => setHelp(true)} />
      ))}
      {s.controller ? (
        <Portal>
          <div className="remote-banner" role="status">
            <Avatar user={controlledBy} size={26} />
            <span>{t('rc.controlledBy', { name: controlledBy?.displayName ?? '…' })}</span>
            <button type="button" onClick={revokeControl}>
              <Square size={14} fill="currentColor" /> {t('rc.stop')}
            </button>
          </div>
        </Portal>
      ) : null}
      {s.controlling && !open ? (
        <Portal>
          <button type="button" className="remote-resume" onClick={() => setOpen(true)}>
            <MousePointer2 size={16} /> {t('rc.resume', { name: controlling?.displayName ?? '…' })}
          </button>
        </Portal>
      ) : null}
      {s.controlling && open ? <RemoteView uid={s.controlling} name={controlling?.displayName ?? ''} onHide={() => setOpen(false)} /> : null}
      {help ? <HelperHelp onClose={() => setHelp(false)} /> : null}
    </>
  );
}

function RequestCard({ uid, onNeedHelper }: { uid: string; onNeedHelper: () => void }) {
  const t = useT();
  const u = useUser(uid);
  const [busy, setBusy] = useState(false);
  const name = u?.displayName ?? '…';
  return (
    <Portal>
      <div className="remote-req" role="alertdialog" aria-label={t('rc.reqTitle', { name })}>
        <div className="remote-req-head">
          <Avatar user={u} size={40} />
          <div>
            <strong>{t('rc.reqTitle', { name })}</strong>
            <p>{t('rc.reqSub')}</p>
          </div>
        </div>
        <div className="remote-req-actions">
          <Button variant="secondary" onClick={() => denyControl(uid)}>
            {t('rc.deny')}
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const err = await allowControl(uid, name);
              setBusy(false);
              if (err === 'surface') toast(t('rc.needScreen'), 'error');
              else if (err === 'helper') onNeedHelper();
              else if (err === 'gone') toast(t('rc.gone'), 'info');
            }}
          >
            {t('rc.allow')}
          </Button>
        </div>
      </div>
    </Portal>
  );
}

function HelperHelp({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <Modal
      open
      onClose={onClose}
      title={t('rc.helperTitle')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('c.close')}
          </Button>
          <a className="btn btn-primary" href={HELPER_DOWNLOAD} download>
            <Download size={16} /> {t('rc.download')}
          </a>
        </>
      }
    >
      <p className="remote-help-lead">{t('rc.helperWhy')}</p>
      {/Windows/.test(navigator.userAgent) ? (
        <a className="remote-win-app" href={WINDOWS_APP} target="_blank" rel="noopener noreferrer">
          <Download size={18} />
          <span>
            <b>{t('rc.winApp')}</b>
            <small>{t('rc.winAppSub')}</small>
          </span>
        </a>
      ) : null}
      <ol className="remote-steps">
        <li>{t('rc.step1')}</li>
        <li>{t('rc.step2')}</li>
        <li>{t('rc.step3')}</li>
        {/Windows/.test(navigator.userAgent) ? <li>{t('rc.stepWin')}</li> : null}
        <li>{t('rc.step4')}</li>
      </ol>
    </Modal>
  );
}

// ---------- the control view ----------
const SPECIAL: Record<string, string> = {
  Enter: 'Enter',
  Backspace: 'Backspace',
  Tab: 'Tab',
  Escape: 'Escape',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
};
const capture = (el: Element, id: number) => {
  try {
    el.setPointerCapture(id);
  } catch {
    /* that pointer is already gone */
  }
};
const press = (code: string) => {
  sendInput({ t: 'key', code, down: true });
  sendInput({ t: 'key', code, down: false });
};

/** Where a point lands on their screen (0..1), allowing for the bars around the picture. */
function toScreen(video: HTMLVideoElement, x: number, y: number) {
  const r = video.getBoundingClientRect();
  const vw = video.videoWidth || r.width;
  const vh = video.videoHeight || r.height;
  const k = Math.min(r.width / vw, r.height / vh);
  const w = vw * k;
  const h = vh * k;
  const nx = (x - r.left - (r.width - w) / 2) / w;
  const ny = (y - r.top - (r.height - h) / 2) / h;
  if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return null;
  return { x: Math.round(nx * 10000) / 10000, y: Math.round(ny * 10000) / 10000 };
}

function RemoteView({ uid, name, onHide }: { uid: string; name: string; onHide: () => void }) {
  const t = useT();
  const stream = useCall((s) => s.streams[uid] ?? null);
  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    },
    [],
  );
  const video = useRef<HTMLVideoElement>(null);
  const typer = useRef<HTMLTextAreaElement>(null);
  const [right, setRight] = useState(false);
  const [kb, setKb] = useState(false);
  // touch gestures
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: 'tap' | 'drag' | 'scroll'; x0: number; y0: number; t0: number; long: ReturnType<typeof setTimeout> | null; done: boolean; mid?: { x: number; y: number } } | null>(null);
  const lastMove = useRef(0);

  useEffect(() => {
    const v = video.current;
    if (v && v.srcObject !== stream) v.srcObject = stream;
    v?.play().catch(() => {});
  }, [stream]);

  const at = (x: number, y: number) => (video.current ? toScreen(video.current, x, y) : null);
  const moveTo = (x: number, y: number, force = false) => {
    const p = at(x, y);
    if (!p) return null;
    const now = performance.now();
    if (force || now - lastMove.current > 16) {
      lastMove.current = now;
      sendInput({ t: 'move', ...p });
    }
    return p;
  };

  // Keys from a real keyboard (computer or tablet keyboard).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown';
      const chord = e.ctrlKey || e.metaKey || e.altKey;
      const modifier = e.key === 'Control' || e.key === 'Meta' || e.key === 'Alt';
      // The on-screen keyboard's box types text itself; shortcuts still go from here.
      if (e.target === typer.current && !chord && !modifier) return;
      if ((e.target as HTMLElement)?.closest?.('.remote-bar') && (e.key === 'Enter' || e.key === ' ')) return;
      e.preventDefault();
      e.stopPropagation();
      if (!chord && e.key.length === 1) {
        if (down) sendInput({ t: 'type', s: e.key });
        return;
      }
      sendInput({ t: 'key', code: e.code, down });
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, []);

  // Mouse (computer): the pointer follows, buttons and wheel go through.
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      if (!moveTo(e.clientX, e.clientY, true)) return;
      capture(e.currentTarget, e.pointerId);
      sendInput({ t: 'down', b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0 });
      return;
    }
    // Touch: one finger taps or drags; two fingers scroll; hold for a right click.
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    capture(e.currentTarget, e.pointerId);
    const g = gesture.current;
    if (touches.current.size === 2) {
      if (g?.long) clearTimeout(g.long);
      if (g?.kind === 'drag') sendInput({ t: 'up', b: 0 });
      const pts = [...touches.current.values()];
      gesture.current = { kind: 'scroll', x0: 0, y0: 0, t0: Date.now(), long: null, done: false, mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } };
      return;
    }
    if (touches.current.size > 2) return;
    const next = { kind: 'tap' as const, x0: e.clientX, y0: e.clientY, t0: Date.now(), long: null as ReturnType<typeof setTimeout> | null, done: false };
    next.long = setTimeout(() => {
      // Held still: a right click where the finger is.
      if (gesture.current !== next || next.kind !== 'tap') return;
      next.done = true;
      if (moveTo(next.x0, next.y0, true)) {
        sendInput({ t: 'click', b: 2 });
        haptic('press');
      }
    }, 550);
    gesture.current = next;
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      moveTo(e.clientX, e.clientY);
      return;
    }
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g || g.done) return;
    if (g.kind === 'scroll' && touches.current.size >= 2 && g.mid) {
      const pts = [...touches.current.values()];
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const dy = Math.trunc((g.mid.y - mid.y) / 24);
      const dx = Math.trunc((g.mid.x - mid.x) / 24);
      if (dx || dy) {
        sendInput({ t: 'wheel', dx, dy });
        g.mid = { x: g.mid.x - dx * 24, y: g.mid.y - dy * 24 };
      }
      return;
    }
    if (g.kind === 'tap' && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 10) {
      // Moved: press where the finger started and drag.
      if (g.long) clearTimeout(g.long);
      if (!moveTo(g.x0, g.y0, true)) {
        g.done = true;
        return;
      }
      sendInput({ t: 'down', b: right ? 2 : 0 });
      g.kind = 'drag';
    }
    if (g.kind === 'drag') moveTo(e.clientX, e.clientY);
  };
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      moveTo(e.clientX, e.clientY, true);
      sendInput({ t: 'up', b: e.button === 2 ? 2 : e.button === 1 ? 1 : 0 });
      return;
    }
    touches.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.long) clearTimeout(g.long);
    if (g.kind === 'scroll') {
      if (touches.current.size === 0) gesture.current = null;
      return;
    }
    if (!g.done) {
      if (g.kind === 'drag') {
        moveTo(e.clientX, e.clientY, true);
        sendInput({ t: 'up', b: right ? 2 : 0 });
      } else if (moveTo(g.x0, g.y0, true)) {
        sendInput({ t: 'click', b: right ? 2 : 0 });
        if (right) setRight(false);
      }
    }
    gesture.current = null;
  };

  return (
    <Portal>
      <div className="remote-view" role="dialog" aria-modal="true" aria-label={t('rc.viewTitle', { name })}>
        <div
          className="remote-surface"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={(e) => {
            const dy = Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 60));
            const dx = Math.sign(e.deltaX) * Math.max(Math.abs(e.deltaX) > 4 ? 1 : 0, Math.round(Math.abs(e.deltaX) / 60));
            if (e.deltaY || dx) sendInput({ t: 'wheel', dx, dy: e.deltaY ? dy : 0 });
          }}
          onDoubleClick={(e) => e.preventDefault()}
        >
          <video ref={video} className="remote-video" autoPlay playsInline muted />
        </div>
        <div className="remote-bar">
          <span className="remote-bar-name">
            <MousePointer2 size={15} aria-hidden /> {t('rc.controlling', { name })}
          </span>
          <button type="button" className={right ? 'is-on' : ''} aria-pressed={right} onClick={() => setRight((v) => !v)} title={t('rc.rightClick')}>
            <MousePointerClick size={18} /> <span>{t('rc.rightClick')}</span>
          </button>
          <button
            type="button"
            className={kb ? 'is-on' : ''}
            aria-pressed={kb}
            onClick={() => {
              setKb((v) => !v);
              setTimeout(() => typer.current?.focus(), 0);
            }}
            title={t('rc.keyboard')}
          >
            <Keyboard size={18} /> <span>{t('rc.keyboard')}</span>
          </button>
          {kb
            ? (['Escape', 'Tab', 'Enter', 'Backspace'] as const).map((k) => (
                <button key={k} type="button" className="remote-key" onClick={() => press(k)}>
                  {k === 'Escape' ? 'Esc' : k === 'Backspace' ? '⌫' : k === 'Enter' ? '↵' : 'Tab'}
                </button>
              ))
            : null}
          <button
            type="button"
            title={t('rc.full')}
            onClick={async () => {
              const el = document.querySelector('.remote-view');
              try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else {
                  await el?.requestFullscreen();
                  // Phones: turn sideways so their screen is as big as it can be.
                  await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {});
                }
              } catch {
                /* not allowed here */
              }
            }}
          >
            <Maximize size={18} /> <span>{t('rc.full')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
              onHide();
            }}
            title={t('rc.hide')}
          >
            <X size={18} /> <span>{t('rc.hide')}</span>
          </button>
          <button type="button" className="is-danger" onClick={stopControlling}>
            <Square size={14} fill="currentColor" /> <span>{t('rc.stop')}</span>
          </button>
        </div>
        {kb ? (
          <textarea
            ref={typer}
            className="remote-typer"
            aria-label={t('rc.keyboard')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onKeyDown={(e) => {
              const code = SPECIAL[e.key];
              if (code) {
                e.preventDefault();
                press(code);
              }
            }}
            onInput={(e) => {
              const el = e.currentTarget;
              if (el.value) sendInput({ t: 'type', s: el.value });
              el.value = '';
            }}
          />
        ) : null}
      </div>
    </Portal>
  );
}
