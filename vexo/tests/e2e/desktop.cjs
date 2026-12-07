// VIBE for the desktop, laptop to laptop: Ali runs the desktop app (Electron) on a virtual
// display, shares the entire screen with the app's own picker, and allows Bea (on another
// laptop, in a browser) to control it. Bea's mouse, wheel and keyboard move the real pointer
// and press real keys on Ali's display, with no separate helper. Then Ali stops it.
// Needs Xvfb and desktop/node_modules (cd desktop && npm install).
const { spawn } = require('child_process');
const path = require('path');
const { chromium, _electron } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
const DISPLAY = ':95';
const W = 1280;
const HT = 800;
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
  await new Promise((r) => setTimeout(r, 800));
  const dir = path.join(__dirname, '../../desktop');
  const app = await _electron.launch({
    executablePath: require(path.join(dir, 'node_modules/electron')),
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', dir],
    env: { ...process.env, DISPLAY, VIBE_URL: BASE, VIBE_REMOTE_TEST: '1', VIBE_USER_DATA: require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'vibe-desktop-')) },
  });
  const laptop = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const B = await (await laptop.newContext({ viewport: { width: 1366, height: 800 }, permissions: ['microphone', 'camera'] })).newPage();
  let A;
  // Everything VIBE did on Ali's computer since the last step (the app hands it over once).
  let seen = [];
  const state = async () => {
    const d = await A.evaluate(() => window.vibeDesktop.remoteState());
    seen.push(...d.log);
    return { ...d, log: seen };
  };
  const fresh = () => {
    seen = [];
  };
  try {
    A = await app.firstWindow();
    H.watch(A, 'A');
    H.watch(B, 'B');
    H.shootOnFail(B, SP + '/shots');

    await step('the desktop app opens VIBE, with the bridge and a plain browser user agent', async () => {
      await A.waitForURL(/127\.0\.0\.1/);
      assert(await A.evaluate(() => !!window.vibeDesktop && typeof window.vibeDesktop.remoteSend === 'function'), 'bridge');
      assert(!/Electron/.test(await A.evaluate(() => navigator.userAgent)), 'user agent');
      assert(await A.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined'), 'no Node in the page');
    });

    await H.register(A, `da${RUN}@t.dev`, 'Ali', `da_${RUN}`);
    await H.register(B, `db${RUN}@t.dev`, 'Bea', `db_${RUN}`);
    const ali = await H.uidOf(A);
    const bea = await H.uidOf(B);
    const dm = await H.makeDm(ali, bea);

    await step('call, then share: the app asks what to share, Ali picks the entire screen', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.getByRole('button', { name: 'Start voice call' }).click();
      await B.goto(`${BASE}/channels/@me`);
      await B.locator('.incoming').waitFor({ timeout: 10000 });
      await B.getByRole('button', { name: 'Accept', exact: true }).click();
      await A.waitForFunction(() => !document.querySelector('.tile-connecting') && document.querySelectorAll('.stage .tile').length === 2, null, { timeout: 40000 });
      const pickerOpened = app.waitForEvent('window');
      await A.getByRole('button', { name: 'Share your screen' }).click();
      const P = await pickerOpened;
      await P.waitForSelector('.src');
      assert((await P.locator('#tabScreen').innerText()) === 'Entire screen', 'picker tabs');
      await P.screenshot({ path: `${SP}/shots/desktop-picker.png` });
      // The picker closes as soon as you share.
      await P.locator('#share').click({ noWaitAfter: true }).catch((e) => {
        if (!/closed/.test(e.message)) throw e;
      });
      await A.getByRole('button', { name: 'Stop sharing' }).waitFor({ timeout: 10000 });
      const sh = await A.evaluate(() => window.vibeDesktop.remoteShared());
      assert(sh && sh.kind === 'screen', JSON.stringify(sh));
    });

    await step('Bea asks; Ali allows; no helper needed in the app', async () => {
      await B.getByRole('button', { name: 'Request control' }).click({ timeout: 20000 });
      await A.locator('.remote-req', { hasText: 'Bea wants to control your screen' }).waitFor({ timeout: 10000 });
      await A.getByRole('button', { name: 'Allow', exact: true }).click();
      await A.locator('.remote-banner', { hasText: 'Bea is controlling your screen' }).waitFor({ timeout: 8000 });
      assert(!(await A.getByText('Turn on VIBE Remote').count()), 'no helper dialog');
      await B.locator('.remote-view').waitFor({ timeout: 8000 });
      await B.waitForFunction(() => (document.querySelector('.remote-video')?.videoWidth ?? 0) > 0, null, { timeout: 15000 });
      await state();
    });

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
    const near = (a, b, tol = 6) => Math.abs(a - b) <= tol;

    fresh();
    await step('Bea\'s mouse: the pointer follows and a click lands in the same place', async () => {
      const p = await spot(0.75, 0.25);
      await B.mouse.move(p.x - 40, p.y - 40);
      await B.mouse.move(p.x, p.y, { steps: 5 });
      await B.mouse.click(p.x, p.y);
      const s = await until(async () => {
        const d = await state();
        return d.log.includes('up 0') ? d : null;
      });
      assert(s && s.log.includes('down 0'), JSON.stringify(s?.log));
      assert(near(s.x, 0.75 * (W - 1)) && near(s.y, 0.25 * (HT - 1)), `pointer at ${s.x},${s.y}`);
    });

    fresh();
    await step('right click and the wheel', async () => {
      const p = await spot(0.4, 0.6);
      await B.mouse.click(p.x, p.y, { button: 'right' });
      await B.mouse.wheel(0, 240);
      const s = await until(async () => {
        const d = await state();
        return d.log.some((l) => /^wheel 0,[1-9]/.test(l)) ? d : null;
      });
      assert(s && s.log.includes('down 2') && s.log.includes('up 2'), JSON.stringify(s?.log));
    });

    fresh();
    await step('Bea\'s keyboard: typing, and shortcuts like Ctrl+A', async () => {
      await B.keyboard.type('Hi!');
      await B.keyboard.press('Control+A');
      await B.keyboard.press('Enter');
      const s = await until(async () => {
        const d = await state();
        return d.log.includes('key Enter up') ? d : null;
      });
      const log = s?.log ?? [];
      assert(log.filter((l) => l.startsWith('type')).join('|') === 'type H|type i|type !', JSON.stringify(log));
      const ctrl = log.indexOf('key ControlLeft down');
      const a = log.indexOf('key KeyA down');
      assert(ctrl >= 0 && a > ctrl && log.indexOf('key ControlLeft up') > a, JSON.stringify(log));
    });

    fresh();
    await step('Ali presses Stop: control ends for Bea and everything held is let go', async () => {
      await A.locator('.remote-banner').getByRole('button', { name: 'Stop' }).click();
      await B.locator('.remote-view').waitFor({ state: 'detached', timeout: 8000 });
      const s = await until(async () => {
        const d = await state();
        return d.log.includes('release') ? d : null;
      });
      assert(s, 'released');
      await A.screenshot({ path: `${SP}/shots/desktop-app.png` });
    });

    await step('sharing a window cannot be controlled (checked only where the system lists windows)', async () => {
      await A.getByRole('button', { name: 'Stop sharing' }).click();
      const pickerOpened = app.waitForEvent('window');
      await A.getByRole('button', { name: 'Share your screen' }).click();
      const P = await pickerOpened;
      await P.waitForSelector('.src');
      await P.locator('#tabWindow').click();
      const wins = await P.locator('.src').count();
      if (!wins) {
        // A bare virtual display has no window manager, so the system lists no windows.
        console.log('SKIP window share: this display lists no windows');
        await P.locator('#cancel').click({ noWaitAfter: true }).catch(() => {});
        return;
      }
      await P.locator('.src').first().click();
      await P.locator('#share').click({ noWaitAfter: true }).catch((e) => {
        if (!/closed/.test(e.message)) throw e;
      });
      await A.getByRole('button', { name: 'Stop sharing' }).waitFor({ timeout: 10000 });
      await B.getByRole('button', { name: 'Request control' }).click({ timeout: 20000 });
      await A.getByRole('button', { name: 'Allow', exact: true }).click();
      await A.getByText('Share your entire screen (not a window or tab) so they can control it.').waitFor({ timeout: 8000 });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  } finally {
    H.summary();
    await app.close().catch(() => {});
    await laptop.close().catch(() => {});
    xvfb.kill();
  }
})();
