// Lives: go live, a viewer sees the video, comments, sends a gift, and the end closes it.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, FS, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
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
(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = () => b.newContext({ viewport: { width: 1200, height: 820 }, permissions: ['microphone', 'camera'] });
  const A = await (await ctx()).newPage();
  const B = await (await ctx()).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(B, SP + '/shots');
  try {
    await H.register(A, `la${RUN}@t.dev`, 'Ali', `la_${RUN}`);
    await H.register(B, `lb${RUN}@t.dev`, 'Sara', `lb_${RUN}`);
    const ali = await H.uidOf(A);
    const sara = await H.uidOf(B);
    await step('Ali goes live with his camera', async () => {
      await A.goto(`${BASE}/channels/@me/lives`);
      await A.getByRole('button', { name: 'Go live' }).click();
      await A.locator('.modal input').fill('Evening chat');
      await A.getByRole('button', { name: 'Start', exact: true }).click();
      await A.locator('.live-view .live-video').waitFor({ timeout: 15000 });
    });
    await step('Sara finds it in Lives and sees his video', async () => {
      await B.goto(`${BASE}/channels/@me/lives`);
      await B.locator('.live-card', { hasText: 'Evening chat' }).click();
      const ok = await until(() => B.evaluate(() => { const v = document.querySelector('.live-view .live-video'); return !!v && v.videoWidth > 0; }), 20000);
      assert(ok, 'the host video plays for the viewer');
      await B.waitForTimeout(800);
      await B.screenshot({ path: `${SP}/shots/live-viewer.png` });
    });
    await step('Sara comments; Ali sees it', async () => {
      await B.locator('.live-send input').fill('Hi Ali!');
      await B.locator('.live-send input').press('Enter');
      await A.locator('.live-comment', { hasText: 'Hi Ali!' }).waitFor({ timeout: 10000 });
    });
    await step('Sara sends a rose in the live; Ali gets 7 coins', async () => {
      await until(async () => (await H.get(`wallets/${sara}`))?.coins !== undefined);
      await fetch(`${FS}/wallets/${sara}?updateMask.fieldPaths=coins`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '100' } } }) });
      await B.waitForTimeout(800);
      await B.locator('.live-gift').click();
      await B.locator('.gift-tile', { hasText: 'Rose' }).click();
      assert(await until(async () => (await H.get(`wallets/${ali}`))?.coins === 7), `Ali has ${(await H.get(`wallets/${ali}`))?.coins}`);
      await A.locator('.live-view .gift-card').waitFor({ timeout: 10000 });
    });
    await step('Ali ends the live: it closes for Sara and leaves the list', async () => {
      await A.locator('.live-close').click();
      await B.locator('.live-view').waitFor({ state: 'detached', timeout: 15000 });
      await B.locator('.live-card').waitFor({ state: 'detached', timeout: 10000 });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
