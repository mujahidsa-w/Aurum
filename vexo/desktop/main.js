// VIBE for the desktop: the VIBE web app in its own window, plus what a browser cannot do:
// choosing what to share (screen or window) and, when you allow someone in a call, moving
// the real mouse and keyboard for them (remote control).
const { app, BrowserWindow, desktopCapturer, ipcMain, Menu, screen, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_URL = process.env.VIBE_URL || 'https://vexo-3d60f.web.app';
const APP_ORIGIN = new URL(APP_URL).origin;
const AUTH_HOSTS = [/(^|\.)accounts\.google\.com$/, /(^|\.)firebaseapp\.com$/, /^vexo-3d60f\.web\.app$/, /(^|\.)apple\.com$/];
const ours = (url) => {
  try {
    return new URL(url).origin === APP_ORIGIN;
  } catch {
    return false;
  }
};

// Tests run each time with a fresh profile.
if (process.env.VIBE_USER_DATA) app.setPath('userData', process.env.VIBE_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let picker = null;
/** The screen being shared (from the picker), so control lands on the right monitor. */
let shared = null; // { kind: 'screen' | 'window', displayId: string }

// ---------- window ----------
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const visible = screen.getAllDisplays().some((d) => b.x < d.bounds.x + d.bounds.width && b.x + b.width > d.bounds.x && b.y < d.bounds.y + d.bounds.height && b.y + b.height > d.bounds.y);
    return visible ? b : null;
  } catch {
    return null;
  }
}

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b?.width ?? 1280,
    height: b?.height ?? 820,
    x: b?.x,
    y: b?.y,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#080808',
    title: 'VIBE',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  if (b?.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const save = () => {
    if (!win || win.isMinimized()) return;
    try {
      fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
    } catch {
      /* not important */
    }
  };
  win.on('close', save);

  // Links to other sites open in the normal browser; sign-in pop-ups stay in the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return { action: 'deny' };
    }
    if (ours(url) || AUTH_HOSTS.some((r) => r.test(host)))
      return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, backgroundColor: '#ffffff' } };
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!ours(url) && !AUTH_HOSTS.some((r) => r.test(new URL(url).hostname))) {
      e.preventDefault();
      void shell.openExternal(url);
    }
  });
  win.loadURL(APP_URL + '/channels/@me');
}

// ---------- choosing what to share ----------
function pickSource() {
  return new Promise(async (done) => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
    const list = sources
      .filter((s) => s.id.startsWith('screen') || (s.name && !s.name.startsWith('Choose what to share') && s.name !== 'اختر شو بدك تشارك'))
      .map((s, i) => ({ id: s.id, name: s.name, kind: s.id.startsWith('screen') ? 'screen' : 'window', displayId: s.display_id, n: i, thumb: s.thumbnail.toDataURL() }));
    if (picker) picker.close();
    picker = new BrowserWindow({
      parent: win,
      modal: true,
      width: 760,
      height: 560,
      resizable: false,
      minimizable: false,
      maximizable: false,
      title: 'Choose what to share',
      backgroundColor: '#111111',
      autoHideMenuBar: true,
      show: false,
      webPreferences: { preload: path.join(__dirname, 'picker-preload.js'), contextIsolation: true, sandbox: true },
    });
    let answered = false;
    const finish = (choice) => {
      if (answered) return;
      answered = true;
      done(choice);
      if (picker && !picker.isDestroyed()) picker.close();
      picker = null;
    };
    ipcMain.once('picker:choose', (_e, id) => finish(sources.find((s) => s.id === id) ?? null));
    picker.on('closed', () => finish(null));
    picker.once('ready-to-show', () => picker?.show());
    picker.loadFile(path.join(__dirname, 'picker.html'), { query: { lang: app.getLocale().startsWith('ar') ? 'ar' : 'en' } });
    picker.webContents.once('did-finish-load', () => picker?.webContents.send('picker:list', list));
  });
}

// ---------- remote control ----------
let nut = null;
async function nutLib() {
  if (!nut) {
    nut = await import('@nut-tree-fork/nut-js');
    nut.mouse.config.autoDelayMs = 0;
    nut.mouse.config.mouseSpeed = 1e6;
    nut.keyboard.config.autoDelayMs = 0;
  }
  return nut;
}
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
function keyOf(Key, code) {
  if (typeof code !== 'string') return undefined;
  let name = CODES[code];
  if (!name && /^Key[A-Z]$/.test(code)) name = code.slice(3);
  if (!name && /^Digit[0-9]$/.test(code)) name = 'Num' + code.slice(5);
  if (!name && /^F([1-9]|1[0-2])$/.test(code)) name = code;
  return name && Key[name] !== undefined ? Key[name] : undefined;
}
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const held = { buttons: new Set(), keys: new Set() };
const log = [];
const TEST = process.env.VIBE_REMOTE_TEST === '1';

/** Where a point (0..1 of the shared monitor) is on the real screen, in the units the OS cursor uses. */
function toScreenPoint(x, y) {
  const displays = screen.getAllDisplays();
  const d = displays.find((s) => String(s.id) === String(shared?.displayId)) ?? screen.getPrimaryDisplay();
  const dip = { x: Math.round(d.bounds.x + x * (d.bounds.width - 1)), y: Math.round(d.bounds.y + y * (d.bounds.height - 1)) };
  return process.platform === 'win32' ? screen.dipToScreenPoint(dip) : dip;
}

let chain = Promise.resolve();
let pendingMove = null;
const run = (fn) => (chain = chain.then(fn).catch((e) => console.error('remote:', e?.message || e)));

async function act(m) {
  const { mouse, keyboard, Point, Button, Key } = await nutLib();
  const BUTTONS = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
  switch (m.t) {
    case 'move': {
      const x = num(m.x, 0, 1);
      const y = num(m.y, 0, 1);
      if (x === null || y === null) return;
      const p = toScreenPoint(x, y);
      await mouse.setPosition(new Point(p.x, p.y));
      if (TEST) log.push(`move ${p.x},${p.y}`);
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
      if (TEST) log.push(`${m.t} ${b}`);
      return;
    }
    case 'click': {
      const b = num(m.b, 0, 2) ?? 0;
      if (m.n === 2 && b === 0) await mouse.doubleClick(Button.LEFT);
      else await mouse.click(BUTTONS[b]);
      if (TEST) log.push(`click ${b}`);
      return;
    }
    case 'wheel': {
      const dy = Math.round(num(m.dy, -50, 50) ?? 0);
      const dx = Math.round(num(m.dx, -50, 50) ?? 0);
      if (dy > 0) await mouse.scrollDown(dy);
      if (dy < 0) await mouse.scrollUp(-dy);
      if (dx > 0) await mouse.scrollRight(dx);
      if (dx < 0) await mouse.scrollLeft(-dx);
      if (TEST) log.push(`wheel ${dx},${dy}`);
      return;
    }
    case 'key': {
      const k = keyOf(Key, m.code);
      if (k === undefined) return;
      if (m.down) {
        await keyboard.pressKey(k);
        held.keys.add(k);
      } else {
        await keyboard.releaseKey(k);
        held.keys.delete(k);
      }
      if (TEST) log.push(`key ${m.code} ${m.down ? 'down' : 'up'}`);
      return;
    }
    case 'type': {
      const s = typeof m.s === 'string' ? m.s.slice(0, 500) : '';
      if (s) await keyboard.type(s);
      if (TEST) log.push(`type ${s}`);
      return;
    }
    case 'release':
      await releaseAll();
      if (TEST) log.push('release');
  }
}
async function releaseAll() {
  if (!nut) return;
  const BUTTONS = [nut.Button.LEFT, nut.Button.MIDDLE, nut.Button.RIGHT];
  for (const b of held.buttons) await nut.mouse.releaseButton(BUTTONS[b]).catch(() => {});
  for (const k of held.keys) await nut.keyboard.releaseKey(k).catch(() => {});
  held.buttons.clear();
  held.keys.clear();
}

// Only the VIBE page in the main window may use these.
const fromApp = (e) => !!win && e.sender === win.webContents && ours(e.senderFrame?.url ?? e.sender.getURL());
ipcMain.handle('remote:hello', async (e) => {
  if (!fromApp(e)) return null;
  try {
    await nutLib();
    return { v: 1, os: process.platform, shared };
  } catch (err) {
    console.error('remote: cannot control input here', err?.message || err);
    return null;
  }
});
ipcMain.on('remote:send', (e, m) => {
  if (!fromApp(e) || !m || typeof m.t !== 'string') return;
  if (m.t === 'move') {
    const waiting = pendingMove;
    pendingMove = m;
    if (waiting) return;
    run(async () => {
      const latest = pendingMove;
      pendingMove = null;
      if (latest) await act(latest);
    });
    return;
  }
  run(() => act(m));
});
ipcMain.handle('remote:shared', (e) => (fromApp(e) ? shared : null));
ipcMain.handle('remote:state', async (e) => {
  if (!TEST || !fromApp(e)) return null;
  await chain;
  const { mouse } = await nutLib();
  const p = await mouse.getPosition();
  return { x: p.x, y: p.y, log: log.splice(0) };
});

// ---------- start ----------
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // A plain Chrome user agent, so sign-in pages treat VIBE like a browser.
  const ua = session.defaultSession.getUserAgent().replace(/\s*Electron\/\S+/, '').replace(/\s*vibe-desktop\/\S+/i, '');
  session.defaultSession.setUserAgent(ua);
  session.defaultSession.setPermissionRequestHandler((wc, permission, ok, details) => {
    const url = details?.requestingUrl || wc.getURL();
    ok(ours(url) && ['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'display-capture', 'pointerLock', 'speaker-selection'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => ours(origin) && ['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission));
  session.defaultSession.setDisplayMediaRequestHandler(
    async (req, callback) => {
      if (!ours(req.securityOrigin || req.frame?.url || '')) return callback(null);
      const auto = process.env.VIBE_SHARE_AUTO === 'screen';
      let source = null;
      if (auto) source = (await desktopCapturer.getSources({ types: ['screen'] }))[0] ?? null;
      else source = await pickSource();
      if (!source) {
        shared = null;
        return callback(null);
      }
      shared = { kind: source.id.startsWith('screen') ? 'screen' : 'window', displayId: source.display_id || String(screen.getPrimaryDisplay().id) };
      win?.webContents.send('remote:shared', shared);
      callback({ video: source });
    },
    { useSystemPicker: false },
  );
  createWindow();
});
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.on('window-all-closed', () => {
  void releaseAll().finally(() => app.quit());
});
