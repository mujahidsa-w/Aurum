// The admin dashboard: only app admins see it; it shows live platform counts and links to
// the reports queue. A normal user is told it is for admins only.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert, put } = H;
const SP = process.argv[2] || require('os').tmpdir();

(async () => {
  const browser = await chromium.launch();
  const A = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const B = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(A, SP + '/shots');
  try {
    await H.register(A, `ad${RUN}@t.dev`, 'Ada', `ad_${RUN}`);
    await H.register(B, `nb${RUN}@t.dev`, 'Nab', `nb_${RUN}`);
    const ada = await H.uidOf(A);
    const nab = await H.uidOf(B);

    await step('a normal user cannot open the dashboard', async () => {
      await B.goto(`${BASE}/channels/@me/admin`);
      await B.getByText('Only app admins can see this.').waitFor({ timeout: 10000 });
      assert(!(await B.locator('.admin-card').count()), 'no stats for non-admins');
    });

    await step('an admin sees live counts, including a new report', async () => {
      await put(`admins/${ada}`, { at: Date.now() });
      await put(`reports/r${RUN}`, { by: nab, kind: 'user', target: ada, owner: ada, reason: 'spam', note: '', path: `users/${ada}`, status: 'open', at: new Date() });
      await A.goto(`${BASE}/channels/@me/admin`);
      await A.locator('.admin-card').first().waitFor({ timeout: 10000 });
      await A.waitForFunction(() => [...document.querySelectorAll('.admin-num')].every((n) => /\d/.test(n.textContent)), null, { timeout: 15000 });
      const nums = await A.locator('.admin-card').evaluateAll((els) => els.map((e) => [e.querySelector('.admin-label').textContent, e.querySelector('.admin-num').textContent]));
      const get = (l) => Number((nums.find((n) => n[0] === l) || [])[1]?.replace(/\D/g, ''));
      assert(get('Users') >= 2, JSON.stringify(nums));
      assert(get('Open reports') >= 1, JSON.stringify(nums));
      await A.screenshot({ path: `${SP}/shots/admin-dashboard.png` });
    });

    await step('the reports card opens the reports queue', async () => {
      await A.locator('.admin-card', { hasText: 'Open reports' }).click();
      await A.waitForURL(/\/moderation$/);
      await A.locator('.mod-list li').first().waitFor({ timeout: 10000 });
    });

    await step('Settings shows the dashboard only to admins', async () => {
      await A.goto(`${BASE}/channels/@me/settings`);
      await A.getByText('Admin dashboard').first().waitFor({ timeout: 10000 });
      await B.goto(`${BASE}/channels/@me/settings`);
      await B.waitForTimeout(1500);
      assert(!(await B.getByText('Admin dashboard').count()), 'hidden for normal users');
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  } finally {
    H.summary();
    await browser.close();
  }
})();
