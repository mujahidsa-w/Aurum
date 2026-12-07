#!/usr/bin/env node
// VIBE Remote: runs on the computer that shares its screen in a VIBE call. When you allow
// someone in the call to control your screen, the VIBE page (open in your browser) passes
// their taps, clicks, scrolling and typing to this program, which moves your real mouse and
// presses your real keys. It only listens on this computer (127.0.0.1) and only to the VIBE
// website, and VIBE only sends anything while you have allowed someone. Close this window
// (or press Ctrl+C) to turn it off completely.
import { WebSocketServer } from 'ws';
import os from 'node:os';

const PORT = Number(process.env.VIBE_REMOTE_PORT) || 47811;
const args = process.argv.slice(2);
const DEV = args.includes('--dev');
const TEST = process.env.VIBE_REMOTE_TEST === '1';

const ORIGINS = new Set([
  'https://vexo-3d60f.web.app',
  'https://vexo-3d60f.firebaseapp.com',
  ...String(process.env.VIBE_REMOTE_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ...args.filter((a, i) => args[i - 1] === '--origin'),
]);
const allowed = (origin) => {
  if (!origin) return false;
  if (ORIGINS.has(origin)) return true;
  return DEV && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
};

const nut = await import('@nut-tree-fork/nut-js');
const { mouse, keyboard, screen, Point, Button, Key } = nut;
mouse.config.autoDelayMs = 0;
mouse.config.mouseSpeed = 1e6;
keyboard.config.autoDelayMs = 0;

const BUTTONS = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
const CODES = {
  Enter: 'Enter', NumpadEnter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', Escape: 'Escape', Space: 'Space',
  ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ShiftLeft: 'LeftShift', ShiftRight: 'RightShift', ControlLeft: 'LeftControl', ControlRight: 'RightControl',
  AltLeft: 'LeftAlt', AltRight: 'RightAlt', MetaLeft: 'LeftSuper', MetaRight: 'RightSuper',
  Minus: 'Minus', Equal: 'Equal', BracketLeft: 'LeftBracket', BracketRight: 'RightBracket', Backslash: 'Backslash',
  Semicolon: 'Semicolon', Quote: 'Quote', Comma: 'Comma', Period: 'Period', Slash: 'Slash', Backquote: 'Grave',
  CapsLock: 'CapsLock', ContextMenu: 'Menu', PrintScreen: 'Print',
};
function keyOf(code) {
  if (typeof code !== 'string') return undefined;
  let name = CODES[code];
  if (!name && /^Key[A-Z]$/.test(code)) name = code.slice(3);
  if (!name && /^Digit[0-9]$/.test(code)) name = 'Num' + code.slice(5);
  if (!name && /^F([1-9]|1[0-2])$/.test(code)) name = code;
  return name && Key[name] !== undefined ? Key[name] : undefined;
}

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
let size = { w: await screen.width(), h: await screen.height() };
const log = [];
const note = (a) => {
  if (TEST) log.push(a);
};

// Everything runs one after another; a newer pointer position replaces one still waiting.
let chain = Promise.resolve();
let pendingMove = null;
const run = (fn) => {
  chain = chain.then(fn).catch((e) => console.error('  !', e?.message || e));
  return chain;
};

const held = { buttons: new Set(), keys: new Set() };
async function releaseAll() {
  for (const b of held.buttons) await mouse.releaseButton(BUTTONS[b]).catch(() => {});
  for (const k of held.keys) await keyboard.releaseKey(k).catch(() => {});
  held.buttons.clear();
  held.keys.clear();
}

async function act(m) {
  switch (m.t) {
    case 'move': {
      const x = num(m.x, 0, 1);
      const y = num(m.y, 0, 1);
      if (x === null || y === null) return;
      const p = new Point(Math.round(x * (size.w - 1)), Math.round(y * (size.h - 1)));
      await mouse.setPosition(p);
      note(`move ${p.x},${p.y}`);
      return;
    }
    case 'down':
    case 'up': {
      const b = num(m.b, 0, 2) ?? 0;
      if (m.t === 'down') {
        await mouse.pressButton(BUTTONS[b]);
        held.buttons.add(b);
      } else {
        await mouse.releaseButton(BUTTONS[b]);
        held.buttons.delete(b);
      }
      note(`${m.t} ${b}`);
      return;
    }
    case 'click': {
      const b = num(m.b, 0, 2) ?? 0;
      const n = m.n === 2 ? 2 : 1;
      if (n === 2 && b === 0) await mouse.doubleClick(Button.LEFT);
      else await mouse.click(BUTTONS[b]);
      note(`click ${b}${n === 2 ? ' x2' : ''}`);
      return;
    }
    case 'wheel': {
      const dy = Math.round(num(m.dy, -50, 50) ?? 0);
      const dx = Math.round(num(m.dx, -50, 50) ?? 0);
      if (dy > 0) await mouse.scrollDown(dy);
      if (dy < 0) await mouse.scrollUp(-dy);
      if (dx > 0) await mouse.scrollRight(dx);
      if (dx < 0) await mouse.scrollLeft(-dx);
      note(`wheel ${dx},${dy}`);
      return;
    }
    case 'key': {
      const k = keyOf(m.code);
      if (k === undefined) return;
      if (m.down) {
        await keyboard.pressKey(k);
        held.keys.add(k);
      } else {
        await keyboard.releaseKey(k);
        held.keys.delete(k);
      }
      note(`key ${m.code} ${m.down ? 'down' : 'up'}`);
      return;
    }
    case 'type': {
      const s = typeof m.s === 'string' ? m.s.slice(0, 500) : '';
      if (s) await keyboard.type(s);
      note(`type ${s}`);
      return;
    }
    case 'release':
      await releaseAll();
      note('release');
      return;
  }
}

const wss = new WebSocketServer({
  host: '127.0.0.1',
  port: PORT,
  maxPayload: 16 * 1024,
  verifyClient: ({ origin }, done) => {
    if (allowed(origin)) return done(true);
    console.log(`  Refused a connection from ${origin || 'an unknown page'}.`);
    done(false, 403, 'Not VIBE');
  },
});

let current = null;
wss.on('connection', (ws, req) => {
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      // One VIBE page at a time: the one that said hello last.
      if (current && current !== ws) current.close(4000, 'replaced');
      current = ws;
      console.log(`  VIBE connected (${req.headers.origin}).`);
      void (async () => {
        size = { w: await screen.width(), h: await screen.height() };
        ws.send(JSON.stringify({ t: 'hello', v: 1, w: size.w, h: size.h, os: os.platform() }));
      })();
      return;
    }
    if (m.t === 'who') {
      if (m.name) console.log(`  ${String(m.name).slice(0, 60)} can now control this computer.`);
      else console.log('  Control ended.');
      return;
    }
    if (ws !== current && !(TEST && m.t === 'state')) return;
    if (TEST && m.t === 'state') {
      void run(async () => {
        const p = await mouse.getPosition();
        ws.send(JSON.stringify({ t: 'state', x: p.x, y: p.y, log: log.splice(0) }));
      });
      return;
    }
    if (m.t === 'move') {
      const waiting = pendingMove;
      pendingMove = m;
      if (waiting) return;
      void run(async () => {
        const latest = pendingMove;
        pendingMove = null;
        if (latest) await act(latest);
      });
      return;
    }
    void run(() => act(m));
  });
  ws.on('close', () => {
    if (current !== ws) return;
    current = null;
    void run(releaseAll);
    console.log('  VIBE disconnected.');
  });
});

wss.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`VIBE Remote is already running (port ${PORT}).`);
  else console.error(e.message);
  process.exit(1);
});
wss.on('listening', () => {
  console.log('');
  console.log('  VIBE Remote is on.');
  console.log(`  Screen ${size.w} x ${size.h}. Waiting for VIBE in your browser...`);
  console.log('  Nobody can control this computer until you press Allow in a VIBE call.');
  console.log('  Close this window or press Ctrl+C to turn it off.');
  console.log('');
});
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    void run(releaseAll).then(() => process.exit(0));
  });
