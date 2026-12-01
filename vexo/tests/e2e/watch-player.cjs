// Watch together with the player page from the push sender (the fix for YouTube's
// error 153 in the apps). YouTube itself is not reachable from tests, so its script is
// replaced by a small stand-in that behaves like the real player.
//
// Needs a second dev server pointing at this test's push sender:
//   VITE_USE_EMULATORS=1 VITE_PUSH_URL=http://127.0.0.1:9996 npx vite --port 5175 --host 127.0.0.1
const http = require('http');
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
const BASE = 'http://127.0.0.1:5175';

const STUB = `
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 }, Player: function (el, o) {
  var st = -1, t = o.playerVars.start || 0, vid = o.videoId, last = Date.now(), ev = o.events || {};
  function now() { return st === 1 ? t + (Date.now() - last) / 1000 : t; }
  function set(s) { t = now(); last = Date.now(); st = s; ev.onStateChange && ev.onStateChange({ data: s }); }
  this.getCurrentTime = now; this.getDuration = function () { return 120; };
  this.getPlayerState = function () { return st; }; this.getVideoData = function () { return { video_id: vid }; };
  this.playVideo = function () { set(1); }; this.pauseVideo = function () { set(2); };
  this.seekTo = function (x) { t = x; last = Date.now(); };
  this.loadVideoById = function (id, s) { vid = id; t = s || 0; last = Date.now(); set(1); };
  this.cueVideoById = function (id, s) { vid = id; t = s || 0; last = Date.now(); set(5); };
  window.__player = this;
  setTimeout(function () { ev.onReady && ev.onReady(); }, 50);
} };
setTimeout(function () { window.onYouTubeIframeAPIReady(); }, 0);`;

(async () => {
  const worker = await import('../../push/worker.js');
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/stub.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(STUB);
    }
    if (req.url.startsWith('/yt')) {
      const r = worker.ytPage(new Request(`http://127.0.0.1:9996${req.url}`));
      const html = (await r.text()).replace('https://www.youtube.com/iframe_api', '/stub.js');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(html);
    }
    // Everything else the app asks the push sender (relay servers, link previews): empty answers.
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(req.url.startsWith('/turn') ? '{"iceServers":[]}' : '{}');
  });
  await new Promise((r) => server.listen(9996, '127.0.0.1', r));

  const b = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const page = async () => (await b.newContext({ viewport: { width: 1300, height: 860 }, permissions: ['microphone', 'camera'] })).newPage();
  const A = await page();
  const B = await page();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(B, SP + '/shots');
  const register = async (p, email, name, username) => {
    await p.goto(BASE + '/register');
    await p.fill('input[type=email]', email);
    await p.getByLabel('Display name').fill(name);
    await p.waitForTimeout(300);
    await p.getByLabel('Username').fill(username);
    await p.fill('input[type=password]', 'secret123');
    await p.click('button[type=submit]');
    await p.waitForURL(/channels\/@me/, { timeout: 20000 });
  };
  const playerIn = (p) => p.frameLocator('iframe.watch-iframe');
  const stateOf = async (p) => {
    const frame = await (await p.locator('iframe.watch-iframe').elementHandle()).contentFrame();
    return frame.evaluate(() => ({ st: window.__player.getPlayerState(), t: window.__player.getCurrentTime(), id: window.__player.getVideoData().video_id }));
  };
  try {
    await register(A, `wa${RUN}@t.dev`, 'Ali', `wa_${RUN}`);
    await register(B, `wb${RUN}@t.dev`, 'Bea', `wb_${RUN}`);
    const bea = await H.uidOf(B);
    await A.getByRole('button', { name: 'Add a space' }).click();
    await A.getByRole('button', { name: 'Start from scratch' }).click();
    await A.getByRole('button', { name: 'Create', exact: true }).click();
    await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
    const sid = A.url().split('/channels/')[1].split('/')[0];
    await H.addMember(sid, bea);
    await H.put(`servers/${sid}/channels/lounge`, { name: 'lounge', type: 'voice', topic: '', categoryId: null, position: 5, lastMessageAt: new Date(0), lastMessageBy: '' });

    await step('the player comes from the push sender, not from youtube.com in the app', async () => {
      for (const P of [A, B]) {
        await P.goto(`${BASE}/channels/${sid}/lounge`);
        await P.getByRole('button', { name: 'Join voice' }).click();
        await P.locator('.watch-open').waitFor({ timeout: 15000 });
      }
      await A.locator('.watch-open').click();
      await A.getByLabel('Paste a YouTube link').fill('https://youtu.be/dQw4w9WgXcQ');
      await A.getByRole('button', { name: 'Watch', exact: true }).click();
      for (const P of [A, B]) {
        const src = await P.locator('iframe.watch-iframe').getAttribute('src', { timeout: 10000 });
        assert(src.startsWith('http://127.0.0.1:9996/yt?v=dQw4w9WgXcQ'), src);
      }
    });

    await step('both players play the same video', async () => {
      for (const P of [A, B]) {
        await playerIn(P).locator('#p').waitFor({ state: 'attached' });
        let s;
        for (let i = 0; i < 30; i++) {
          s = await stateOf(P).catch(() => null);
          if (s && s.st === 1) break;
          await P.waitForTimeout(300);
        }
        assert(s && s.st === 1 && s.id === 'dQw4w9WgXcQ', JSON.stringify(s));
      }
    });

    await step('pause on one side pauses the other; seeking moves both', async () => {
      await B.getByRole('button', { name: 'Pause for everyone' }).click();
      let s;
      for (let i = 0; i < 20; i++) {
        s = await stateOf(A);
        if (s.st === 2) break;
        await A.waitForTimeout(300);
      }
      assert(s.st === 2, `A did not pause: ${JSON.stringify(s)}`);
      await A.locator('.watch-seek').evaluate((el) => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(el, '60');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      for (let i = 0; i < 20; i++) {
        s = await stateOf(B);
        if (Math.abs(s.t - 60) < 2) break;
        await B.waitForTimeout(300);
      }
      assert(Math.abs(s.t - 60) < 2, `B is at ${s.t}`);
      await A.getByRole('button', { name: 'Play for everyone' }).click();
      for (let i = 0; i < 20; i++) {
        s = await stateOf(B);
        if (s.st === 1) break;
        await B.waitForTimeout(300);
      }
      assert(s.st === 1, `B did not play: ${JSON.stringify(s)}`);
      await B.screenshot({ path: `${SP}/shots/watch-player.png` });
    });

    await step('the next video in the queue reaches both players', async () => {
      await A.locator('.watch .watch-add input').fill('https://youtu.be/9bZkp7q19f0');
      await A.getByRole('button', { name: 'Add to queue' }).click();
      await B.getByRole('button', { name: 'Next video' }).click();
      let s;
      for (const P of [A, B]) {
        for (let i = 0; i < 30; i++) {
          s = await stateOf(P);
          if (s.id === '9bZkp7q19f0' && s.st === 1) break;
          await P.waitForTimeout(300);
        }
        assert(s.id === '9bZkp7q19f0' && s.st === 1, JSON.stringify(s));
      }
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
  server.close();
})();
