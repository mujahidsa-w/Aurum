/**
 * Remote control of a shared screen, inside a call.
 *
 * Someone watching your screen share asks for control; you allow it; their taps, clicks,
 * scrolling and typing then come straight over the call's own connection (a WebRTC data
 * channel, not through any server) to your VIBE page, which hands them to VIBE Remote, a
 * small program on your computer that moves the real mouse and keyboard. A web page cannot
 * do that by itself, which is why the program is needed. Only a whole-screen share can be
 * controlled (a window or tab share would put the clicks in the wrong place).
 */
import { call$, onControlChannel, screenSurface, sendControl } from './call';
import { createStore } from './store';

export const HELPER_URL = 'ws://127.0.0.1:47811';
export const HELPER_DOWNLOAD = '/vibe-remote.zip';
/** VIBE for Windows: the installer (control works in it with nothing else to run). */
export const WINDOWS_APP = 'https://github.com/mujahidsa-w/Aurum/releases/download/vibe-windows/VIBE-Setup.exe';

export type DenyWhy = 'no' | 'off' | 'busy';
export interface RemoteState {
  /** Controller: whose screen I asked to control. */
  asked: string | null;
  /** Controller: whose screen I control now. */
  controlling: string | null;
  /** Sharer: people asking to control my screen. */
  requests: string[];
  /** Sharer: who controls my screen now. */
  controller: string | null;
  /** Sharer: VIBE Remote on this computer. */
  helper: 'off' | 'connecting' | 'on';
  /** Last thing to tell the user about (shown once as a toast). */
  event: { kind: 'granted' | 'denied' | 'ended' | 'stopped'; uid: string; why?: DenyWhy; n: number } | null;
}
const EMPTY: RemoteState = { asked: null, controlling: null, requests: [], controller: null, helper: 'off', event: null };
export const remote$ = createStore<RemoteState>(EMPTY);
/** The full-screen control view is open (for the one in control). */
export const remoteView$ = createStore(false);
const patch = (p: Partial<RemoteState> | ((s: RemoteState) => Partial<RemoteState>)) =>
  remote$.set((s) => ({ ...s, ...(typeof p === 'function' ? p(s) : p) }));
let n = 0;
const event = (kind: NonNullable<RemoteState['event']>['kind'], uid: string, why?: DenyWhy) => patch({ event: { kind, uid, why, n: ++n } });

const INPUT = new Set(['move', 'down', 'up', 'click', 'wheel', 'key', 'type']);

// ---------- VIBE for Windows/Mac (the desktop app does it itself) ----------
interface DesktopBridge {
  platform: string;
  remoteHello: () => Promise<{ v: number } | null>;
  remoteSend: (m: unknown) => void;
  remoteShared: () => Promise<{ kind: 'screen' | 'window'; displayId: string } | null>;
}
const desk = typeof window !== 'undefined' ? (window as unknown as { vibeDesktop?: DesktopBridge }).vibeDesktop : undefined;
/** Running inside the VIBE desktop app. */
export const inDesktopApp = !!desk;
let deskWhole = false;
/** Shared the whole screen (not a window or tab)? */
function wholeScreen() {
  return desk ? deskWhole && call$.get().screen : screenSurface() === 'monitor';
}

// ---------- VIBE Remote (the program on the sharer's computer) ----------
let ws: WebSocket | null = null;
function helperSend(msg: unknown) {
  if (desk) {
    if (remote$.get().helper === 'on') desk.remoteSend(msg);
    return;
  }
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
/** Connect to VIBE Remote on this computer. Resolves false if it is not running. */
export async function connectHelper(timeout = 2500): Promise<boolean> {
  if (desk) {
    const ok = !!(await desk.remoteHello().catch(() => null));
    patch({ helper: ok ? 'on' : 'off' });
    return ok;
  }
  return connectSocket(timeout);
}
function connectSocket(timeout: number): Promise<boolean> {
  if (ws?.readyState === WebSocket.OPEN && remote$.get().helper === 'on') return Promise.resolve(true);
  return new Promise((done) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      patch({ helper: ok ? 'on' : 'off' });
      done(ok);
    };
    let sock: WebSocket;
    try {
      sock = new WebSocket(HELPER_URL);
    } catch {
      finish(false);
      return;
    }
    patch({ helper: 'connecting' });
    const timer = setTimeout(() => {
      sock.close();
      finish(false);
    }, timeout);
    sock.onopen = () => sock.send(JSON.stringify({ t: 'hello' }));
    sock.onmessage = (e) => {
      try {
        if (JSON.parse(String(e.data)).t === 'hello') {
          ws = sock;
          finish(true);
        }
      } catch {
        /* not VIBE Remote */
      }
    };
    sock.onerror = () => finish(false);
    sock.onclose = () => {
      finish(false);
      if (ws === sock) {
        ws = null;
        patch({ helper: 'off' });
        // The program was closed: control ends.
        const c = remote$.get().controller;
        if (c) revokeControl();
      }
    };
  });
}
function closeHelper() {
  helperSend({ t: 'release' });
  helperSend({ t: 'who' });
  if (desk) {
    patch({ helper: 'off' });
    return;
  }
  ws?.close();
  ws = null;
  patch({ helper: 'off' });
}

// ---------- the sharer ----------
export type AllowError = 'surface' | 'helper' | 'gone';
/** Let uid control my screen. Needs a whole-screen share and VIBE Remote running. */
export async function allowControl(uid: string, name: string): Promise<AllowError | null> {
  if (desk) deskWhole = (await desk.remoteShared().catch(() => null))?.kind === 'screen';
  if (!wholeScreen()) return 'surface';
  if (!(await connectHelper())) return 'helper';
  const s = remote$.get();
  if (!s.requests.includes(uid)) return 'gone';
  if (s.controller && s.controller !== uid) sendControl(s.controller, { t: 'stop' });
  if (!sendControl(uid, { t: 'grant' })) return 'gone';
  patch((x) => ({ controller: uid, requests: x.requests.filter((r) => r !== uid) }));
  helperSend({ t: 'who', name });
  return null;
}
export function denyControl(uid: string) {
  sendControl(uid, { t: 'deny', why: 'no' });
  patch((s) => ({ requests: s.requests.filter((r) => r !== uid) }));
}
/** Take control back. */
export function revokeControl() {
  const c = remote$.get().controller;
  if (!c) return;
  sendControl(c, { t: 'stop' });
  patch({ controller: null });
  closeHelper();
  event('stopped', c);
}

// ---------- the one in control ----------
export function requestControl(uid: string) {
  if (!sendControl(uid, { t: 'req' })) return false;
  patch({ asked: uid });
  return true;
}
export function cancelRequest() {
  const a = remote$.get().asked;
  if (a) sendControl(a, { t: 'cancel' });
  patch({ asked: null });
}
export function stopControlling() {
  const c = remote$.get().controlling;
  if (!c) return;
  sendControl(c, { t: 'end' });
  patch({ controlling: null });
}
/** One input: pointer position (0..1 of their screen), buttons, wheel, keys or text. */
export function sendInput(msg: { t: string; [k: string]: unknown }) {
  const c = remote$.get().controlling;
  if (c && INPUT.has(msg.t)) sendControl(c, msg);
}

// ---------- messages from the call ----------
function onMessage(uid: string, data: string) {
  let m: { t?: unknown; why?: unknown } & Record<string, unknown>;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  const s = remote$.get();
  switch (m.t) {
    case 'req':
      if (!call$.get().screen) sendControl(uid, { t: 'deny', why: 'off' });
      else if (!s.requests.includes(uid)) patch({ requests: [...s.requests, uid] });
      return;
    case 'cancel':
      patch({ requests: s.requests.filter((r) => r !== uid) });
      return;
    case 'grant':
      if (s.asked === uid) {
        patch({ asked: null, controlling: uid });
        event('granted', uid);
      } else sendControl(uid, { t: 'end' });
      return;
    case 'deny':
      if (s.asked === uid) {
        patch({ asked: null });
        event('denied', uid, m.why === 'off' || m.why === 'busy' ? m.why : 'no');
      }
      return;
    case 'stop':
      if (s.controlling === uid) {
        patch({ controlling: null });
        event('ended', uid);
      }
      return;
    case 'end':
      if (s.controller === uid) {
        patch({ controller: null });
        closeHelper();
      }
      return;
    default:
      // Input counts only from the person I allowed, while my whole screen is shared.
      if (typeof m.t === 'string' && INPUT.has(m.t) && s.controller === uid && wholeScreen()) helperSend(m);
  }
}
function onGone(uid: string) {
  const s = remote$.get();
  if (s.controller === uid) {
    patch({ controller: null });
    closeHelper();
  }
  patch((x) => ({
    requests: x.requests.filter((r) => r !== uid),
    asked: x.asked === uid ? null : x.asked,
    controlling: x.controlling === uid ? null : x.controlling,
  }));
}
onControlChannel(onMessage, onGone);

// Stopping the share (or leaving the call) ends control.
call$.subscribe(() => {
  const c = call$.get();
  const s = remote$.get();
  if (c.phase === 'idle') {
    if (s.controller) closeHelper();
    if (s !== EMPTY && (s.controller || s.controlling || s.asked || s.requests.length)) remote$.set({ ...EMPTY, event: s.event });
    return;
  }
  if (!c.screen && (s.controller || s.requests.length)) {
    if (s.controller) revokeControl();
    for (const r of remote$.get().requests) sendControl(r, { t: 'deny', why: 'off' });
    patch({ requests: [] });
  }
});
