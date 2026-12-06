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
    await register(A, `ra${RUN}@t.dev`, 'Ali', `ra_${RUN}`);
    await register(B, `rb${RUN}@t.dev`, 'Sara', `rb_${RUN}`);
    const ali = await H.uidOf(A);
    const sara = await H.uidOf(B);
    let rid = '';
    await step('Ali posts a reel: the video goes to storage, the record to the database', async () => {
      await A.goto(`${BASE}/channels/@me/reels`);
      await A.locator('.tab-create').click();
      await A.locator('.cr-pick input[type=file]').setInputFiles(path.join(__dirname, '../../public/fx/lion.mp4'));
      await A.locator('video.cr-media').waitFor();
      await A.locator('.cr-frames button').nth(2).click({ timeout: 15000 });
      await A.locator('.cr-caption').fill('My lion 🦁 ');
      await A.getByRole('button', { name: 'Hashtags' }).click();
      await A.waitForTimeout(200);
      await A.keyboard.type('wild');
      await A.getByRole('button', { name: 'Location' }).click();
      await A.locator('.cr-place input').fill('Amman');
      await A.waitForTimeout(400);
      await A.screenshot({ path: `${SP}/shots/vibe-create.png` });
      await A.getByRole('button', { name: 'Publish' }).click();
      await A.getByText('Your reel is up!').waitFor({ timeout: 20000 });
      assert([...store.keys()].some((k) => k.startsWith(`reels/${ali}/`)), 'stored under his id');
      const rec = await until(async () => (await H.list('reels')).find((x) => x.author === ali));
      rid = rec?.id;
      assert(rid, 'record made');
      assert(rec.caption === 'My lion 🦁 #wild' && rec.location === 'Amman' && rec.audience === 'all' && rec.kind === 'video' && rec.cover > 0.5, JSON.stringify(rec));
    });
    await step('Ali posts a photo for "only me" and keeps one as a draft: Sara sees neither', async () => {
      await A.locator('.tab-create').click();
      await A.locator('.cr-pick input[type=file]').setInputFiles(path.join(__dirname, '../../public/icon-512.png'));
      await A.locator('img.cr-media').waitFor();
      await A.locator('.cr-caption').fill('secret pic');
      await A.getByRole('radio', { name: 'Only me' }).click();
      await A.getByRole('button', { name: 'Publish' }).click();
      const pic = await until(async () => (await H.list('reels')).find((x) => x.caption === 'secret pic' && x.author === ali));
      assert(pic && pic.kind === 'photo' && pic.audience === 'me' && /\.(jpg|png)$/.test(pic.key), JSON.stringify(pic));
      await A.locator('.tab-create').click();
      await A.locator('.cr-pick input[type=file]').setInputFiles(path.join(__dirname, '../../public/icon-512.png'));
      await A.locator('.cr-caption').fill('later pic');
      await A.getByRole('button', { name: 'Save draft' }).click();
      await A.getByText('Saved to drafts').waitFor({ timeout: 20000 });
      const draft = await until(async () => (await H.list('reels')).find((x) => x.caption === 'later pic' && x.author === ali));
      assert(draft?.audience === 'draft', 'draft stored');
      // Sara sees only the public one on his profile.
      await B.goto(`${BASE}/channels/@me/profile?u=${ali}`);
      await B.locator('.vp-grid .vp-tile').first().waitFor();
      assert((await B.locator('.vp-grid .vp-tile').count()) === 1, 'only the public reel shows to Sara');
      // Ali publishes the draft from the drafts sheet.
      await A.locator('.tab-create').click();
      await A.locator('.cr-drafts-btn').click();
      await A.locator('.cr-drafts li', { hasText: 'later pic' }).getByRole('button', { name: 'Publish' }).click();
      assert(await until(async () => (await H.list('reels')).find((x) => x.id === draft.id && x.audience === 'all')), 'draft published');
      await A.locator('.cr-top').getByRole('button', { name: 'Close' }).click();
    });
    await step('Sara sees it play in the feed', async () => {
      await B.goto(`${BASE}/channels/@me/reels?r=${rid}`);
      await B.locator('.reel').first().waitFor();
      const ok = await until(() => B.evaluate(() => { const v = document.querySelector('.reel-video'); return !!v && v.videoWidth > 0 && !v.paused; }), 20000);
      assert(ok, 'the reel plays');
      await B.getByText('My lion 🦁').first().waitFor();
      await B.waitForTimeout(600);
      await B.screenshot({ path: `${SP}/shots/reels.png` });
    });
    await step('one tap turns the sound on, the next pauses and plays; the line moves', async () => {
      const reel = B.locator('.reel').first();
      const vid = () => B.evaluate(() => { const v = document.querySelector('.reel-video'); return { muted: v.muted, paused: v.paused }; });
      await reel.locator('.reel-tap').click({ position: { x: 150, y: 300 } });
      assert(await until(async () => (await vid()).muted === false, 3000), 'sound on');
      await B.waitForTimeout(400);
      await reel.locator('.reel-tap').click({ position: { x: 150, y: 300 } });
      assert(await until(async () => (await vid()).paused, 3000), 'paused');
      assert(await reel.evaluate((el) => el.classList.contains('is-paused')), 'shows paused');
      await B.waitForTimeout(400);
      await reel.locator('.reel-tap').click({ position: { x: 150, y: 300 } });
      assert(await until(async () => !(await vid()).paused, 3000), 'plays again');
      const moved = await until(() => B.evaluate(() => /scaleX\(0\.[0-9]*[1-9]/.test(document.querySelector('.reel-prog-track i')?.style.transform || '')), 5000);
      assert(moved, 'progress line moves');
    });
    await step('Sara double-taps it: a heart where she tapped, and one like', async () => {
      await B.locator('.reel').first().locator('.reel-tap').dblclick({ position: { x: 120, y: 380 } });
      await B.locator('.reel-burst-at .reel-burst').first().waitFor({ timeout: 3000 });
      await B.screenshot({ path: `${SP}/shots/reels-heart.png` });
      const r = await until(async () => (await H.list('reels')).find((x) => x.id === rid && x.likes === 1));
      assert(r, 'one like');
      assert(await B.locator('.reel').first().getByRole('button', { name: 'Like' }).getAttribute('aria-pressed') === 'true', 'shows liked');
    });
    await step('watching counts a view', async () => {
      const r = await until(async () => (await H.list('reels')).find((x) => x.id === rid && x.views >= 1));
      assert(r, 'a view was counted');
    });
    await step('Sara comments on the reel; it shows in the comments', async () => {
      await B.locator('.reel').first().getByRole('button', { name: 'Comments' }).click();
      await B.locator('.reel-c-send input').fill('Nice lion!');
      await B.locator('.reel-c-send input').press('Enter');
      await B.locator('.reel-c', { hasText: 'Nice lion!' }).first().waitFor({ timeout: 10000 });
      await B.keyboard.press('Escape');
    });
    await step('Sara follows Ali: his reel is in her Following tab and his profile counts her', async () => {
      await B.locator('.reel').first().locator('.reel-creator-follow').click();
      assert(await until(async () => (await H.get(`follows/${sara}_${ali}`))?.to === ali), 'follow saved');
      await B.getByRole('tab', { name: 'Following' }).click();
      await B.locator('.reel').first().waitFor();
      await B.getByText('My lion 🦁').first().waitFor();
      await B.goto(`${BASE}/channels/@me/reels?r=${rid}`);
      await B.locator('.reel').first().waitFor();
    });
    await step('Sara saves it: it is in her profile, under Saved', async () => {
      await B.locator('.reel').first().getByRole('button', { name: 'Save' }).click();
      assert(await until(async () => (await H.get(`saves/${sara}_${rid}`))), 'save stored');
      await B.goto(`${BASE}/channels/@me/profile`);
      await B.getByRole('tab', { name: 'Saved' }).click();
      await B.locator('.vp-grid .vp-tile').first().waitFor({ timeout: 10000 });
    });
    await step("Ali's profile page: 1 follower, 1 like, his video in the grid", async () => {
      await B.goto(`${BASE}/channels/@me/profile?u=${ali}`);
      await B.locator('.vp-stats').getByText('Followers').waitFor();
      const stats = await B.locator('.vp-stats').innerText();
      assert(/1\s*Followers/.test(stats) && /1\s*Likes/.test(stats), stats);
      await B.locator('.vp-grid .vp-tile').first().waitFor();
      await B.waitForTimeout(800);
      await B.screenshot({ path: `${SP}/shots/vibe-profile.png` });
      await B.goto(`${BASE}/channels/@me/reels?r=${rid}`);
      await B.locator('.reel').first().waitFor();
    });
    await step('Sara sends a rose: Ali gets 7 coins', async () => {
      await fetch(`${FS}/wallets/${sara}?updateMask.fieldPaths=coins`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '50' } } }) });
      await B.waitForTimeout(800);
      await B.locator('.reel-gift').first().click();
      await B.locator('.gift-tile', { hasText: 'Rose' }).click();
      assert(await until(async () => (await H.get(`wallets/${ali}`))?.coins === 7), `Ali has ${(await H.get(`wallets/${ali}`))?.coins}`);
    });
    await step('Ali sees it all in Activity: like, comment, gift and new follower', async () => {
      await A.goto(`${BASE}/channels/@me/messages`);
      await A.locator('.sq-btn[aria-label="Activity"] .sq-dot').waitFor({ timeout: 10000 });
      await A.locator('.sq-btn[aria-label="Activity"]').click();
      const list = A.locator('.act-list');
      await list.getByText('liked your video.').waitFor({ timeout: 10000 });
      await list.getByText('Nice lion!').waitFor();
      await list.getByText(/sent you .*Rose/).waitFor();
      await list.getByText('started following you.').waitFor();
      await A.waitForTimeout(500);
      await A.screenshot({ path: `${SP}/shots/vibe-activity.png` });
      await A.getByRole('tab', { name: 'Followers' }).click();
      assert((await A.locator('.act-row').count()) === 1, 'one follower row');
    });
    await step('Sara reports the post; Ali (an admin) sees it in Reports and dismisses it', async () => {
      await B.goto(`${BASE}/channels/@me/reels?r=${rid}`);
      await B.locator('.reel').first().getByRole('button', { name: 'More' }).click();
      await B.getByRole('button', { name: 'Report this post' }).click();
      await B.getByRole('radio', { name: 'Spam' }).click();
      await B.locator('.rp-note').fill('test report');
      await B.getByRole('button', { name: 'Send report' }).click();
      await B.getByText('Thanks — we').waitFor();
      const rep = await until(async () => (await H.list('reports')).find((x) => x.by === sara && x.target === rid));
      assert(rep?.reason === 'spam' && rep.owner === ali, JSON.stringify(rep));
      await H.put(`admins/${ali}`, { at: new Date() });
      await A.goto(`${BASE}/channels/@me/moderation`);
      const row = A.locator('.mod-row', { hasText: 'test report' });
      await row.waitFor({ timeout: 15000 });
      await A.screenshot({ path: `${SP}/shots/vibe-mod.png` });
      await row.getByRole('button', { name: 'Dismiss' }).click();
      assert(await until(async () => (await H.get(`reports/${rep.id}`))?.status === 'dismissed'), 'dismissed');
    });
    await step('Ali gives Sara the blue tick from her profile', async () => {
      await A.goto(`${BASE}/channels/@me/profile?u=${sara}`);
      await A.getByRole('button', { name: 'Give verified badge' }).click();
      assert(await until(async () => (await H.get(`users/${sara}`))?.verified === true), 'verified');
      await A.locator('.vp-name .verified').waitFor();
    });
    await step('Sara cannot verify herself or read reports', async () => {
      const tok = await B.evaluate(async () => (await import('/src/firebase.ts')).auth.currentUser.getIdToken());
      const h = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
      const w = await fetch(`${FS}/users/${sara}?updateMask.fieldPaths=verified`, { method: 'PATCH', headers: h, body: JSON.stringify({ fields: { verified: { booleanValue: false } } }) });
      const rd = await fetch(`${FS}/reports`, { headers: h });
      const r = [w.ok ? 'wrote' : 'denied', rd.ok ? 'read' : 'denied'];
      assert(r[0] === 'denied' && r[1] === 'denied', r.join(','));
    });
    await step("Sara blocks Ali: his posts leave her feed", async () => {
      await B.goto(`${BASE}/channels/@me/profile?u=${ali}`);
      await B.getByRole('button', { name: 'More' }).click();
      await B.getByRole('button', { name: /^Block / }).click();
      await B.locator('.modal').getByRole('button', { name: 'Block' }).click();
      assert(await until(async () => (await H.get(`users/${sara}/relationships/${ali}`))?.type === 'blocked'), 'blocked');
      await B.goto(`${BASE}/channels/@me/reels?r=${rid}`);
      await B.waitForTimeout(2500);
      assert(!(await B.getByText(`@ra_${RUN}`).count()), 'his reels are hidden');
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
  server.close();
})();
