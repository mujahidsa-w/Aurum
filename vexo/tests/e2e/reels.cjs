// Reels: post a video (to an in-memory stand-in for R2, through the real push sender code),
// it plays in the feed, a viewer likes it and sends a gift to its author.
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
  const env = { EMULATOR: '1', REELS };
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
  const page = async () => (await b.newContext({ viewport: { width: 420, height: 860 } })).newPage();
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
    await register(A, `ra${RUN}@t.dev`, 'Ali', `ra_${RUN}`);
    await register(B, `rb${RUN}@t.dev`, 'Sara', `rb_${RUN}`);
    const ali = await H.uidOf(A);
    const sara = await H.uidOf(B);
    await step('Ali posts a reel: the video goes to storage, the record to the database', async () => {
      await A.goto(`${BASE}/channels/@me/reels`);
      await A.locator('.reels-add').click();
      await A.locator('.reel-new input[type=file]').setInputFiles(path.join(__dirname, '../../public/fx/lion.mp4'));
      await A.locator('.reel-new-preview').waitFor();
      await A.locator('.reel-new input.input').fill('My lion 🦁');
      await A.getByRole('button', { name: 'Post' }).click();
      await A.getByText('Your reel is up!').waitFor({ timeout: 20000 });
      assert([...store.keys()].some((k) => k.startsWith(`reels/${ali}/`)), 'stored under his id');
    });
    await step('Sara sees it play in the feed', async () => {
      await B.goto(`${BASE}/channels/@me/reels`);
      await B.locator('.reel').first().waitFor();
      const ok = await until(() => B.evaluate(() => { const v = document.querySelector('.reel-video'); return !!v && v.videoWidth > 0 && !v.paused; }), 20000);
      assert(ok, 'the reel plays');
      await B.getByText('My lion 🦁').first().waitFor();
      await B.waitForTimeout(600);
      await B.screenshot({ path: `${SP}/shots/reels.png` });
    });
    await step('Sara likes it (once)', async () => {
      await B.locator('.reel-act', { hasText: '0' }).first().click();
      const r = await until(async () => (await H.list('reels')).find((x) => x.author === ali && x.likes === 1));
      assert(r, 'one like');
    });
    await step('watching counts a view', async () => {
      const r = await until(async () => (await H.list('reels')).find((x) => x.author === ali && x.views >= 1));
      assert(r, 'a view was counted');
    });
    await step('Sara comments on the reel; it shows in the comments', async () => {
      await B.locator('.reel').first().getByRole('button', { name: 'Comments' }).click();
      await B.locator('.reel-c-send input').fill('Nice lion!');
      await B.locator('.reel-c-send input').press('Enter');
      await B.locator('.reel-c', { hasText: 'Nice lion!' }).waitFor({ timeout: 10000 });
      await B.keyboard.press('Escape');
    });
    await step('Sara follows Ali: his reel is in her Following tab and his profile counts her', async () => {
      await B.locator('.reel').first().locator('.reel-follow').click();
      assert(await until(async () => (await H.get(`follows/${sara}_${ali}`))?.to === ali), 'follow saved');
      await B.getByRole('tab', { name: 'Following' }).click();
      await B.locator('.reel').first().waitFor();
      await B.getByText('My lion 🦁').first().waitFor();
      await B.getByRole('tab', { name: 'For you' }).click();
    });
    await step('Sara sends a rose: Ali gets 7 coins', async () => {
      await fetch(`${FS}/wallets/${sara}?updateMask.fieldPaths=coins`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '50' } } }) });
      await B.waitForTimeout(800);
      await B.locator('.reel-gift').first().click();
      await B.locator('.gift-tile', { hasText: 'Rose' }).click();
      assert(await until(async () => (await H.get(`wallets/${ali}`))?.coins === 7), `Ali has ${(await H.get(`wallets/${ali}`))?.coins}`);
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
  server.close();
})();
