// Media and people: a big video sent in a chat goes to the file store (through the real push
// sender code) and plays for the other person; follows and the Followers list; VIBE Premium
// bought with coins raises the upload limit from 300 MB to 1 GB; Reels and Lives are gone.
// Needs a dev server pointing at this test's push sender:
//   VITE_USE_EMULATORS=1 VITE_PUSH_URL=http://127.0.0.1:9996 npx vite --port 5175 --host 127.0.0.1
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { FS, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
const BASE = 'http://127.0.0.1:5175';
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return v;
};

// R2, in memory
const store = new Map();
const REELS = {
  createMultipartUpload(key, opts) {
    const id = 'u' + Math.random().toString(36).slice(2);
    store.set('mp:' + id, { key, opts, parts: new Map() });
    return { uploadId: id };
  },
  resumeMultipartUpload(key, id) {
    const up = store.get('mp:' + id);
    return {
      uploadPart: async (n, body) => (up.parts.set(n, new Uint8Array(body)), { partNumber: n, etag: 'e' + n }),
      complete: async (parts) => {
        const all = parts.map((p) => up.parts.get(p.partNumber));
        const data = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
        let o = 0;
        for (const a of all) (data.set(a, o), (o += a.length));
        store.set(key, { data, type: up.opts?.httpMetadata?.contentType });
        store.delete('mp:' + id);
      },
    };
  },
  async put(key, body, opts) {
    store.set(key, { data: new Uint8Array(body), type: opts?.httpMetadata?.contentType });
  },
  async get(key, opts) {
    const o = store.get(key);
    if (!o) return null;
    const off = opts?.range?.offset ?? 0;
    const len = opts?.range?.length ?? o.data.length - off;
    return { body: o.data.slice(off, off + len), size: o.data.length, httpMetadata: { contentType: o.type }, range: opts?.range ? { offset: off, length: len } : undefined };
  },
};

(async () => {
  const worker = await import('../../push/worker.js');
  const env = { EMULATOR: '1', REELS, FIRESTORE_URL: 'http://127.0.0.1:8080' };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await worker.default.fetch(new Request(`http://127.0.0.1:9996${req.url}`, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => server.listen(9996, '127.0.0.1', r));
  const b = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = async () => (await b.newContext({ viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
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
  try {
    await register(A, `ma${RUN}@t.dev`, 'Ali', `ma_${RUN}`);
    await register(B, `mb${RUN}@t.dev`, 'Sara', `mb_${RUN}`);
    const ali = await H.uidOf(A);
    const sara = await H.uidOf(B);
    const dm = await H.makeDm(ali, sara);
    const tokenOf = (p) => p.evaluate(async () => (await import('/src/firebase.ts')).auth.currentUser.getIdToken());
    const start = async (p, size) =>
      fetch('http://127.0.0.1:9996/files/upload/start', { method: 'POST', headers: { Authorization: `Bearer ${await tokenOf(p)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'video/mp4', size, name: 'big.mp4' }) });

    await step('Ali sends a video bigger than 700 KB in the chat: it goes to the file store and plays', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.locator('.composer textarea').waitFor();
      await A.locator('.composer input[type=file][multiple]').setInputFiles(path.join(__dirname, '../../public/fx/lion.mp4'));
      await A.locator('.composer-send').click();
      const msg = await until(async () => (await H.list(`dms/${dm}/messages`)).find((m) => m.attachments?.[0]?.id?.startsWith('r2~')));
      assert(msg, 'stored as a big file');
      assert([...store.keys()].some((k) => k.startsWith(`files/${ali}/`)), 'kept under his id');
      await B.goto(`${BASE}/channels/@me/${dm}`);
      const v = B.locator('.att-video video');
      await v.waitFor({ timeout: 15000 });
      assert(/9996\/files\/v\/files\//.test(await v.getAttribute('src')), 'streams from the file store');
      await B.waitForFunction(() => (document.querySelector('.att-video video')?.readyState ?? 0) >= 1, null, { timeout: 15000 });
      await B.screenshot({ path: `${SP}/shots/media-video.png` });
    });

    await step('the server refuses over 300 MB without Premium', async () => {
      const r = await start(A, 400 * 1024 * 1024);
      assert(r.status === 413, `status ${r.status}`);
    });

    await step('Ali buys Premium with coins: 499 coins, 30 days, the crown and 1 GB', async () => {
      await until(async () => (await H.get(`wallets/${ali}`)) !== null);
      await fetch(`${FS}/wallets/${ali}?updateMask.fieldPaths=coins`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '600' } } }) });
      await A.goto(`${BASE}/channels/@me/settings`);
      await A.locator('.st-premium').click();
      await A.getByText('600 coins', { exact: false }).waitFor();
      await A.screenshot({ path: `${SP}/shots/premium.png` });
      await A.getByRole('button', { name: 'Go Premium' }).click();
      await A.locator('.modal').getByRole('button', { name: 'Pay 499 coins' }).click();
      await A.getByText('Welcome to Premium!').waitFor();
      const u = await until(async () => {
        const x = await H.get(`users/${ali}`);
        return x?.premiumUntil ? x : null;
      });
      const days = (Date.parse(u.premiumUntil) - Date.now()) / 86400000;
      assert(days > 29 && days < 31, `days ${days}`);
      assert((await H.get(`wallets/${ali}`)).coins === 101, 'paid 499');
      const r = await start(A, 400 * 1024 * 1024);
      assert(r.status === 200, `now allowed: ${r.status}`);
      const r2 = await start(A, 1100 * 1024 * 1024);
      assert(r2.status === 413, `over 1 GB: ${r2.status}`);
    });

    await step('nobody can give themselves Premium or pay less', async () => {
      const tok = await tokenOf(B);
      const h = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
      const until = new Date(Date.now() + 30 * 86400000).toISOString();
      const w = await fetch(`${FS}/users/${sara}?updateMask.fieldPaths=premiumUntil`, { method: 'PATCH', headers: h, body: JSON.stringify({ fields: { premiumUntil: { timestampValue: until } } }) });
      assert(!w.ok, 'premium for free refused');
      const v = await fetch(`${FS}/users/${sara}?updateMask.fieldPaths=verified`, { method: 'PATCH', headers: h, body: JSON.stringify({ fields: { verified: { booleanValue: true } } }) });
      assert(!v.ok, 'blue tick refused');
    });

    await step('Sara follows Ali; his profile shows her under Followers, with a crown by his name', async () => {
      await B.goto(`${BASE}/channels/@me/profile?u=${ali}`);
      await B.locator('.vp-actions').getByRole('button', { name: 'Follow', exact: true }).click();
      assert(await until(async () => await H.get(`follows/${sara}_${ali}`)), 'follow stored');
      await B.locator('.vp-name .premium-mark').waitFor();
      await B.locator('.vp-stats button', { hasText: 'Followers' }).click();
      await B.locator('.vp-spaces .vp-space', { hasText: 'Sara' }).waitFor();
      await B.screenshot({ path: `${SP}/shots/profile-followers.png` });
    });

    await step('Ali sees the new follower in Notifications', async () => {
      await A.goto(`${BASE}/channels/@me/activity`);
      await A.locator('.act-row', { hasText: 'Sara' }).waitFor({ timeout: 15000 });
    });

    await step('no Reels or Lives anywhere: the old links land on Explore', async () => {
      await A.goto(`${BASE}/channels/@me/reels`);
      await A.locator('.explore-page').waitFor();
      assert(!(await A.locator('.tabbar').getByText(/reel/i).count()), 'no reels tab');
      await A.goto(`${BASE}/channels/@me/profile`);
      await A.locator('.vp-tabs button').first().waitFor();
      const tabs = await A.locator('.vp-tabs button').allInnerTexts();
      assert(tabs.join(',') === 'Spaces,Followers,Following,About', tabs.join(','));
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
  server.close();
})();
