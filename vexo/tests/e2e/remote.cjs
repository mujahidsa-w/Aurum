// Remote control of a shared screen, end to end and for real: Ali's computer is a virtual
// display (Xvfb) running VIBE Remote; Ali shares the whole screen in a call; Bea (on a phone)
// asks for control; Ali allows it; Bea's taps, drags, long press, scrolling and typing move
// the real pointer and press real keys on that display. Then Ali stops it.
// Needs Xvfb and remote-helper/node_modules (cd remote-helper && npm install).
const { spawn } = require('child_process');
const path = require('path');
const { chromium, devices } = require('playwright');
const WebSocket = require(path.join(__dirname, '../../remote-helper/node_modules/ws'));
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
const DISPLAY = ':97';
const W = 1280;
const HT = 800;

const procs = [];
const helperUp = () => {
  const p = spawn(process.execPath, [path.join(__dirname, '../../remote-helper/helper.mjs'), '--dev'], { env: { ...process.env, DISPLAY, VIBE_REMOTE_TEST: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, bad) => {
    p.stdout.on('data', (d) => /is on/.test(String(d)) && ok(p));
    p.stderr.on('data', (d) => process.stderr.write('helper: ' + d));
    p.on('exit', (c) => bad(new Error('helper exited ' + c)));
  });
};
/** Ask VIBE Remote (test mode) where the pointer is and what it did. */
function probe(origin = 'http://127.0.0.1:5174') {
  return new Promise((ok, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:47811', { origin });
    ws.on('open', () => ws.send(JSON.stringify({ t: 'state' })));
    ws.on('message', (m) => {
      const d = JSON.parse(String(m));
      if (d.t === 'state') {
        ws.close();
        ok(d);
      }
    });
    ws.on('error', bad);
    ws.on('unexpected-response', (_req, res) => {
      ws.terminate();
      bad(new Error('refused ' + res.statusCode));
    });
  });
}
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return v;
};

(async () => {
  const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', `${W}x${HT}x24`], { stdio: 'ignore' });
  procs.push(xvfb);
  await new Promise((r) => setTimeout(r, 800));
  // Ali: a real (headed) browser on the virtual display, sharing the entire screen.
  const share = await chromium.launch({
    headless: false,
    env: { ...process.env, DISPLAY },
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--auto-select-desktop-capture-source=Entire screen', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${HT}`, '--window-position=0,0'],
  });
  const phone = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const A = await (await share.newContext({ viewport: null, permissions: ['microphone', 'camera'] })).newPage();
  const B = await (await phone.newContext({ ...devices['Pixel 7'], permissions: ['microphone', 'camera'] })).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(B, SP + '/shots');
  let ali;
  try {
    await H.register(A, `ra${RUN}@t.dev`, 'Ali', `ra_${RUN}`);
    await H.register(B, `rb${RUN}@t.dev`, 'Bea', `rb_${RUN}`);
    ali = await H.uidOf(A);
    const bea = await H.uidOf(B);
    const dm = await H.makeDm(ali, bea);

    await step('call, and Ali shares the entire screen', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.getByRole('button', { name: 'Start voice call' }).click();
      await B.goto(`${BASE}/channels/@me`);
      await B.locator('.incoming').waitFor({ timeout: 10000 });
      await B.getByRole('button', { name: 'Accept', exact: true }).click();
      await A.waitForFunction(() => !document.querySelector('.tile-connecting') && document.querySelectorAll('.stage .tile').length === 2, null, { timeout: 40000 });
      await A.getByRole('button', { name: 'Share your screen' }).click();
      await A.getByRole('button', { name: 'Stop sharing' }).waitFor({ timeout: 10000 });
    });

    await step('Bea asks for control; without VIBE Remote running, Ali is shown how to get it', async () => {
      await B.getByRole('button', { name: 'Request control' }).click({ timeout: 20000 });
      await A.locator('.remote-req', { hasText: 'Bea wants to control your screen' }).waitFor({ timeout: 10000 });
      await A.getByRole('button', { name: 'Allow', exact: true }).click();
      await A.getByText('Turn on VIBE Remote').waitFor({ timeout: 8000 });
      const href = await A.locator('a[href="/vibe-remote.zip"]').getAttribute('href');
      const res = await A.request.get(BASE + href);
      assert(res.ok() && (await res.body()).subarray(0, 2).toString() === 'PK', 'zip downloads');
      await A.keyboard.press('Escape');
      await A.getByText('Turn on VIBE Remote').waitFor({ state: 'detached' });
      await B.getByRole('button', { name: /Waiting/ }).waitFor();
    });

    await step('with VIBE Remote on, Ali allows it (only works for a whole-screen share): Bea gets the control view, Ali a Stop banner', async () => {
      await helperUp();
      await A.getByRole('button', { name: 'Allow', exact: true }).click();
      await A.locator('.remote-banner', { hasText: 'Bea is controlling your screen' }).waitFor({ timeout: 8000 });
      await B.locator('.remote-view').waitFor({ timeout: 8000 });
      await B.waitForFunction(() => (document.querySelector('.remote-video')?.videoWidth ?? 0) > 0, null, { timeout: 15000 });
      await B.waitForTimeout(500);
      await B.screenshot({ path: `${SP}/shots/remote-phone.png` });
      await A.screenshot({ path: `${SP}/shots/remote-sharer.png` });
    });

    // Where a fraction of Ali's screen sits on Bea's phone.
    const spot = async (fx, fy) =>
      B.evaluate(
        ([fx, fy]) => {
          const v = document.querySelector('.remote-video');
          const r = v.getBoundingClientRect();
          const k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
          const w = v.videoWidth * k;
          const h = v.videoHeight * k;
          return { x: r.left + (r.width - w) / 2 + fx * w, y: r.top + (r.height - h) / 2 + fy * h };
        },
        [fx, fy],
      );
    const touch = (type, id, x, y) =>
      B.evaluate(
        ([type, id, x, y]) => {
          const el = document.querySelector('.remote-surface');
          el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
        },
        [type, id, x, y],
      );
    const near = (a, b, tol = 6) => Math.abs(a - b) <= tol;

    await step('a tap clicks exactly there on Ali\'s screen', async () => {
      await probe();
      const p = await spot(0.25, 0.5);
      await B.touchscreen.tap(p.x, p.y);
      const s = await until(async () => {
        const d = await probe();
        return d.log.some((l) => l.startsWith('click 0')) ? d : null;
      });
      assert(s, 'no click');
      assert(near(s.x, 0.25 * (W - 1)) && near(s.y, 0.5 * (HT - 1)), `pointer at ${s.x},${s.y}`);
    });

    await step('drag with one finger: press, move, release', async () => {
      const a = await spot(0.1, 0.1);
      const b = await spot(0.6, 0.7);
      await touch('pointerdown', 1, a.x, a.y);
      for (let i = 1; i <= 6; i++) {
        await touch('pointermove', 1, a.x + ((b.x - a.x) * i) / 6, a.y + ((b.y - a.y) * i) / 6);
        await B.waitForTimeout(30);
      }
      await touch('pointerup', 1, b.x, b.y);
      const s = await until(async () => {
        const d = await probe();
        return d.log.includes('up 0') ? d : null;
      });
      assert(s && s.log.includes('down 0'), JSON.stringify(s?.log));
      assert(near(s.x, 0.6 * (W - 1)) && near(s.y, 0.7 * (HT - 1)), `pointer at ${s.x},${s.y}`);
    });

    await step('hold still for a right click', async () => {
      const p = await spot(0.5, 0.3);
      await touch('pointerdown', 1, p.x, p.y);
      await B.waitForTimeout(800);
      await touch('pointerup', 1, p.x, p.y);
      const s = await until(async () => {
        const d = await probe();
        return d.log.some((l) => l.startsWith('click 2')) ? d : null;
      });
      assert(s, 'no right click');
    });

    await step('two fingers scroll', async () => {
      const p = await spot(0.5, 0.6);
      await touch('pointerdown', 1, p.x - 30, p.y);
      await touch('pointerdown', 2, p.x + 30, p.y);
      for (let i = 1; i <= 5; i++) {
        await touch('pointermove', 1, p.x - 30, p.y - i * 25);
        await touch('pointermove', 2, p.x + 30, p.y - i * 25);
      }
      await touch('pointerup', 1, p.x - 30, p.y - 125);
      await touch('pointerup', 2, p.x + 30, p.y - 125);
      const s = await until(async () => {
        const d = await probe();
        return d.log.some((l) => /^wheel 0,[1-9]/.test(l)) ? d : null;
      });
      assert(s, 'no scroll');
    });

    await step('the keyboard types text and sends Enter and Backspace', async () => {
      await B.getByRole('button', { name: 'Keyboard' }).click();
      await B.locator('.remote-typer').pressSequentially('hi 5');
      await B.getByRole('button', { name: '↵' }).click();
      const s = await until(async () => {
        const d = await probe();
        return d.log.includes('key Enter up') ? d : null;
      });
      assert(s && s.log.filter((l) => l.startsWith('type')).join('') === 'type htype itype  type 5', JSON.stringify(s?.log));
    });

    await step('VIBE Remote refuses pages that are not VIBE', async () => {
      const err = await probe('https://evil.example').then(() => null, (e) => e.message);
      assert(err && /refused 403/.test(err), 'should refuse: ' + err);
    });

    await step('Ali presses Stop: control ends for Bea, held keys and buttons are let go', async () => {
      await A.locator('.remote-banner').getByRole('button', { name: 'Stop' }).click();
      await B.locator('.remote-view').waitFor({ state: 'detached', timeout: 8000 });
      await B.getByText('Control ended').waitFor({ timeout: 8000 });
      const s = await until(async () => {
        const d = await probe();
        return d.log.includes('release') ? d : null;
      });
      assert(s, 'released');
      // Input after Stop goes nowhere.
      assert(!(await B.locator('.remote-ask.is-on').count()), 'no longer in control');
    });

    await step('ask again and Ali says no', async () => {
      await B.getByRole('button', { name: 'Request control' }).click();
      await A.locator('.remote-req').getByRole('button', { name: 'Deny' }).click();
      await B.getByText('They said no').waitFor({ timeout: 8000 });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  } finally {
    H.summary();
    await share.close().catch(() => {});
    await phone.close().catch(() => {});
    for (const p of procs) p.kill();
  }
})();
