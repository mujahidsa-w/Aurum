// Phone feel: swipe the drawer open and shut, accent colours, new messages sliding in.
const { chromium, devices } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

async function swipe(page, from, to, steps = 8, ms = 16) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const pane = (p) => p.locator('.shell').getAttribute('data-pane');

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const P = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  H.watch(P, 'P');
  H.shootOnFail(P, SP + '/shots');
  try {
    await H.register(P, `fp${RUN}@t.dev`, 'Pia', `fp_${RUN}`);
    const me = await H.uidOf(P);
    const other = 'feelbot' + RUN;
    await H.put(`users/${other}`, { displayName: 'Bot', username: `bot_${RUN}`, status: 'online' });
    const dm = await H.makeDm(me, other);
    await P.goto(`${BASE}/channels/@me/${dm}`);
    await P.locator('.composer-input').waitFor();
    await P.waitForTimeout(600);

    await step('swipe right on the chat pulls the drawer out', async () => {
      assert((await pane(P)) === 'main', 'starts on the chat');
      await swipe(P, { x: 60, y: 400 }, { x: 330, y: 410 });
      await P.waitForTimeout(500);
      assert((await pane(P)) === 'nav', 'pane ' + (await pane(P)));
      await P.screenshot({ path: `${SP}/shots/feel-drawer.png` });
    });

    await step('a short slow swipe back snaps the drawer open again', async () => {
      await swipe(P, { x: 300, y: 400 }, { x: 260, y: 402 }, 10, 40);
      await P.waitForTimeout(500);
      assert((await pane(P)) === 'nav', 'closed too easily');
    });

    await step('a quick flick left closes it', async () => {
      await swipe(P, { x: 300, y: 400 }, { x: 180, y: 402 }, 4, 8);
      await P.waitForTimeout(500);
      assert((await pane(P)) === 'main', 'pane ' + (await pane(P)));
    });

    await step('vertical scrolling on the chat does not open the drawer', async () => {
      await swipe(P, { x: 200, y: 500 }, { x: 230, y: 250 });
      await P.waitForTimeout(400);
      assert((await pane(P)) === 'main', 'opened on a scroll');
    });

    await step('Arabic (right to left): the drawer comes from the right', async () => {
      await P.evaluate(() => localStorage.setItem('vexo:prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('vexo:prefs') || '{}'), locale: 'ar' })));
      await P.reload();
      await P.locator('.composer-input').waitFor();
      await P.waitForTimeout(600);
      await swipe(P, { x: 330, y: 400 }, { x: 60, y: 410 });
      await P.waitForTimeout(500);
      assert((await pane(P)) === 'nav', 'rtl pane ' + (await pane(P)));
      await swipe(P, { x: 80, y: 400 }, { x: 250, y: 402 }, 4, 8);
      await P.waitForTimeout(500);
      assert((await pane(P)) === 'main', 'rtl close');
      await P.evaluate(() => localStorage.setItem('vexo:prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('vexo:prefs') || '{}'), locale: 'en' })));
      await P.reload();
      await P.locator('.composer-input').waitFor();
    });

    await step('new messages slide in; earlier ones do not', async () => {
      const box = P.locator('.composer-input');
      await box.fill('hello there');
      await box.press('Enter');
      await P.locator('.msg.is-fresh', { hasText: 'hello there' }).waitFor({ timeout: 8000 });
      await P.reload();
      await P.locator('.msg', { hasText: 'hello there' }).waitFor();
      assert((await P.locator('.msg.is-fresh').count()) === 0, 'history animates');
    });

    await step('accent colour: pick Ocean in Appearance', async () => {
      await P.goto(`${BASE}/channels/@me`);
      await P.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('vexo:prefs') || '{}');
        localStorage.setItem('vexo:prefs', JSON.stringify({ ...s, accent: 'ocean' }));
      });
      await P.reload();
      await P.locator('.shell').waitFor();
      const accent = await P.evaluate(() => [document.documentElement.dataset.accent, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()]);
      assert(accent[0] === 'ocean' && accent[1] === '#4da3ff', JSON.stringify(accent));
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
    await P.screenshot({ path: `${SP}/shots/feel-error.png` }).catch(() => {});
  }
  // Desktop: accent picker in settings
  const D = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  H.watch(D, 'D');
  try {
    await H.register(D, `fd${RUN}@t.dev`, 'Dee', `fd_${RUN}`);
    await step('desktop: accent swatches in Appearance switch the colour live', async () => {
      await D.getByRole('button', { name: 'User settings' }).click();
      await D.getByRole('button', { name: 'Appearance' }).click();
      await D.getByRole('radio', { name: 'Violet' }).click();
      const v = await D.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
      assert(v === '#9b7bff', v);
      await D.screenshot({ path: `${SP}/shots/feel-accent.png` });
      await D.getByRole('radio', { name: 'Ember' }).click();
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
