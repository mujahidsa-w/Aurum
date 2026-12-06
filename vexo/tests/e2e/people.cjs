// Someone else's profile: tap them in a chat, open their full profile (followers, following),
// follow them, and as an app admin verify them from the card and from the page.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const A = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const B = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(A, SP + '/shots');
  try {
    await H.register(A, `pa${RUN}@t.dev`, 'Admin', `pa_${RUN}`);
    await H.register(B, `pb${RUN}@t.dev`, 'Nour', `pb_${RUN}`);
    const admin = await H.uidOf(A);
    const nour = await H.uidOf(B);
    await H.put(`admins/${admin}`, { at: new Date() });
    const dm = await H.makeDm(admin, nour);
    await B.goto(`${BASE}/channels/@me/${dm}`);
    await B.locator('.composer-input').fill('hello there');
    await B.locator('.composer-input').press('Enter');

    await step('in a chat, the card of the person opens their full profile page', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.reload();
      await A.locator('.msg', { hasText: 'hello there' }).waitFor();
      await A.locator('.side-profile .profile-open').click();
      await A.waitForURL(new RegExp(`profile\\?u=${nour}`));
      await A.locator('.vp-name', { hasText: 'Nour' }).waitFor();
      await A.locator('.vp-handle', { hasText: `@pb_${RUN}` }).waitFor();
    });

    await step('their followers and following: follow them and you show in their Followers', async () => {
      await A.locator('.vp-actions').getByRole('button', { name: 'Follow', exact: true }).click();
      await A.locator('.vp-stats button', { hasText: 'Followers' }).click();
      await A.locator('.vp-spaces .vp-space', { hasText: 'Admin' }).waitFor({ timeout: 8000 });
      await A.getByRole('tab', { name: 'Following' }).click();
      await A.getByText('Not following anyone yet.').or(A.locator('.vp-empty')).first().waitFor();
    });

    await step('admin verifies from the profile page: the blue tick shows', async () => {
      await A.locator('.vp-actions').getByRole('button', { name: 'Give verified badge' }).click();
      await A.locator('.vp-name .verified').waitFor({ timeout: 8000 });
      assert((await H.get(`users/${nour}`)).verified === true, 'verified saved');
      await A.screenshot({ path: `${SP}/shots/people-verified.png` });
    });

    await step('admin un-verifies from the card beside the chat', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      const card = A.locator('.side-profile');
      await card.locator('.profile-name .verified').waitFor();
      await card.getByRole('button', { name: 'Remove verified badge' }).click();
      await A.locator('.profile-name .verified').waitFor({ state: 'detached', timeout: 8000 });
      assert((await H.get(`users/${nour}`)).verified === false, 'unverified saved');
    });

    await step('a normal user sees no verify button', async () => {
      await B.goto(`${BASE}/channels/@me/profile?u=${admin}`);
      await B.locator('.vp-name', { hasText: 'Admin' }).waitFor();
      await B.waitForTimeout(800);
      assert(!(await B.locator('.vp-actions .vp-square[aria-label*="erif"]').count()), 'no verify for non-admins');
    });
  } finally {
    await b.close();
    H.summary();
  }
})();
