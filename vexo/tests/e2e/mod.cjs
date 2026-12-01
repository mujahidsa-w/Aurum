// Moderation end to end: commands, lock, slowmode, timeouts, room and category
// permissions, the long-press menu on phones, and the moderation log.
const { chromium, devices } = require('playwright');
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
    await H.register(A, `oa${RUN}@t.dev`, 'Ali', `oa_${RUN}`);
    await H.register(B, `ob${RUN}@t.dev`, 'Bea', `ob_${RUN}`);
    const bea = await H.uidOf(B);
    await A.getByRole('button', { name: 'Add a space' }).click();
    await A.getByRole('button', { name: 'Start from scratch' }).click();
    await A.getByRole('button', { name: 'Create', exact: true }).click();
    await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
    const [sid, general] = A.url().split('/channels/')[1].split('/');
    await H.addMember(sid, bea);
    await B.goto(`${BASE}/channels/${sid}/${general}`);
    const boxA = A.locator('.composer-input');
    const boxB = B.locator('.composer-input');
    const run = async (cmd) => {
      await boxA.fill(cmd);
      await boxA.press('Escape');
      await boxA.press('Enter');
      // done when the box is empty again
      await A.waitForFunction(() => document.querySelector('.composer-input')?.value === '', null, { timeout: 10000 });
    };

    await step('typing / lists the commands you may use', async () => {
      await boxA.fill('/');
      await A.locator('.suggest-item', { hasText: '/clear' }).waitFor();
      assert((await A.locator('.suggest-item').count()) >= 12, `owner sees ${await A.locator('.suggest-item').count()}`);
      await boxB.fill('/');
      await B.locator('.suggest-item', { hasText: '/invite' }).waitFor();
      assert((await B.locator('.suggest-item', { hasText: '/ban' }).count()) === 0, 'member sees /ban');
      await boxB.fill('/ban @x');
      await boxB.press('Enter');
      await B.getByText('You do not have permission for that command.').waitFor();
      await boxB.fill('');
      await boxA.fill('/time');
      await A.locator('.suggest-item', { hasText: '/timeout' }).click();
      assert((await boxA.inputValue()) === '/timeout ', await boxA.inputValue());
      await A.locator('.command-hint', { hasText: '@user 10m' }).waitFor();
      await A.screenshot({ path: `${SP}/shots/mod-commands.png` });
      await boxA.fill('');
    });

    await step('/clear 3 deletes the last three messages and says so', async () => {
      for (const n of [1, 2, 3, 4, 5]) {
        await boxA.fill(`message ${n}`);
        await boxA.press('Enter');
      }
      await A.locator('.msg', { hasText: 'message 5' }).waitFor();
      await run('/clear 3');
      await A.getByText('Deleted 3 messages.', { exact: true }).waitFor();
      await A.locator('.msg-system.is-mod', { hasText: 'deleted 3 messages' }).waitFor();
      await B.locator('.msg', { hasText: 'message 2' }).waitFor();
      await B.locator('.msg', { hasText: 'message 3' }).waitFor({ state: 'detached', timeout: 8000 });
      await B.locator('.msg', { hasText: 'message 5' }).waitFor({ state: 'detached', timeout: 8000 });
    });

    await step('/lock stops members writing; /unlock lets them back', async () => {
      await run('/lock');
      await B.locator('.composer-disabled', { hasText: 'This room is locked. Only moderators can write.' }).waitFor({ timeout: 8000 }).catch(async (e) => {
        await B.screenshot({ path: `${SP}/shots/fail-b-lock.png` });
        throw e;
      });
      await A.locator('.room-flag', { hasText: 'Locked' }).waitFor();
      await run('/unlock');
      await B.locator('.composer-input').waitFor({ timeout: 8000 });
    });

    await step('/slowmode 30s: one message, then a wait', async () => {
      await run('/slowmode 30s');
      await B.getByText('Slowmode is on: one message every 30 sec.').waitFor({ timeout: 8000 });
      await B.locator('.composer-input').fill('first');
      await B.locator('.composer-input').press('Enter');
      await B.locator('.msg', { hasText: 'first' }).waitFor();
      await B.locator('.composer-input').fill('second');
      await B.locator('.composer-input').press('Enter');
      await B.getByText(/Wait \d+s before your next message/).waitFor();
      await run('/slowmode off');
      await A.getByText('Slowmode is off.', { exact: true }).waitFor();
    });

    await step('/timeout someone, then /untimeout', async () => {
      await run(`/timeout @ob_${RUN} 10m spamming`);
      await A.getByText(/Bea is timed out for 10 min/).waitFor();
      await A.locator('.msg-system.is-mod', { hasText: 'timed out Bea for 10 min. Reason: spamming' }).waitFor();
      await B.locator('.composer-disabled', { hasText: /You are timed out until/ }).waitFor({ timeout: 8000 });
      await run(`/untimeout @ob_${RUN}`);
      await B.locator('.composer-input').waitFor({ timeout: 8000 });
    });

    await step('room settings: make a room admins-only; the member no longer sees it', async () => {
      await A.locator('.category-add').first().click();
      await A.getByLabel('Room name').fill('staff');
      const before = A.url();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL((u) => u.toString() !== before);
      const staff = A.url().split('/').pop();
      await B.locator('.channel-link', { hasText: 'staff' }).waitFor({ timeout: 8000 });
      await A.locator('.channel', { hasText: 'staff' }).click({ button: 'right' });
      await A.getByRole('menuitem', { name: 'Room settings' }).click();
      await A.locator('.settings-nav-item', { hasText: 'Permissions' }).click();
      await A.locator('.access-picker').first().getByText('Only admins').click();
      await A.getByRole('button', { name: 'Save changes' }).click();
      await A.getByText('Room settings saved.').waitFor();
      await A.screenshot({ path: `${SP}/shots/mod-room-settings.png` });
      await A.keyboard.press('Escape');
      await B.locator('.channel-link', { hasText: 'staff' }).waitFor({ state: 'detached', timeout: 8000 });
      await A.locator('.channel-link', { hasText: 'staff' }).locator('.channel-flag').waitFor();
      await B.goto(`${BASE}/channels/${sid}/${staff}`);
      await B.getByText('This room is private.').waitFor();
    });

    await step('category settings: rooms that follow it take its setting', async () => {
      const cats = (await H.get(`servers/${sid}`)).categories;
      const cat = cats[0];
      assert(cat, 'no category in the new space');
      await A.goto(`${BASE}/channels/${sid}/${general}`);
      await A.locator('.category', { hasText: cat.name }).click({ button: 'right' });
      await A.getByRole('menuitem', { name: 'Category settings' }).click();
      await A.locator('.settings-nav-item', { hasText: 'Permissions' }).click();
      await A.locator('.access-picker').getByText('Only admins').click();
      await A.getByRole('button', { name: 'Save changes' }).click();
      await A.getByText('Category saved.').waitFor();
      await A.keyboard.press('Escape');
      const inCat = (await H.list(`servers/${sid}/channels`)).filter((c) => c.categoryId === cat.id && c.sync !== false);
      assert(inCat.length && inCat.every((c) => c.view === 'admins'), JSON.stringify(inCat.map((c) => [c.name, c.view])));
      await B.goto(`${BASE}/channels/${sid}/home`);
      for (const c of inCat) await B.locator('.channel-link', { hasText: c.name }).waitFor({ state: 'detached', timeout: 8000 });
      // back to everyone
      await A.locator('.category', { hasText: cat.name }).click({ button: 'right' });
      await A.getByRole('menuitem', { name: 'Category settings' }).click();
      await A.locator('.settings-nav-item', { hasText: 'Permissions' }).click();
      await A.locator('.access-picker').getByText('Everyone', { exact: true }).click();
      await A.getByRole('button', { name: 'Save changes' }).click();
      await A.getByText('Category saved.').waitFor();
      await A.keyboard.press('Escape');
      await B.locator('.channel-link', { hasText: inCat[0].name }).waitFor({ timeout: 8000 });
    });

    await step('phone: hold a room for its menu', async () => {
      const P = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
      H.watch(P, 'P');
      H.shootOnFail(P, SP + '/shots');
      await H.register(P, `op${RUN}@t.dev`, 'Pia', `op_${RUN}`);
      await P.goto(`${BASE}/channels/@me/spaces`);
      await P.locator('.page-head').getByRole('button', { name: 'Add a space' }).click();
      await P.getByRole('button', { name: 'Start from scratch' }).click();
      await P.getByRole('button', { name: 'Create', exact: true }).click();
      await P.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
      await P.locator('.chat-back').click();
      const link = P.locator('.channel', { hasText: 'general' });
      await link.waitFor();
      await link.click({ trial: true }); // waits until the drawer has finished sliding in
      const box = await link.boundingBox();
      const cdp = await P.context().newCDPSession(P);
      const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
      await P.waitForTimeout(700);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await P.locator('.sheet .sheet-title', { hasText: '#general' }).waitFor();
      await P.locator('.sheet').getByRole('button', { name: 'Room settings' }).waitFor();
      await P.locator('.sheet').getByRole('button', { name: 'Lock room' }).waitFor();
      await P.screenshot({ path: `${SP}/shots/mod-phone-sheet.png` });
      await P.locator('.sheet').getByRole('button', { name: 'Room settings' }).click();
      await P.locator('.settings-nav-item', { hasText: 'Permissions' }).waitFor();
    });

    H.shootOnFail(A, SP + '/shots');
    await step('/kick removes someone; the log lists what happened', async () => {
      await A.goto(`${BASE}/channels/${sid}/${general}`);
      await run(`/kick @ob_${RUN}`);
      await A.getByText('Bea was removed.').waitFor();
      for (let i = 0; i < 20 && (await H.get(`servers/${sid}/members/${bea}`)); i++) await A.waitForTimeout(300);
      assert(!(await H.get(`servers/${sid}/members/${bea}`)), 'still a member');
      await A.locator('.server-header-btn').click();
      await A.getByText('Space settings').click();
      await A.locator('.settings-nav-item', { hasText: 'Moderation log' }).click();
      await A.locator('.audit-row', { hasText: 'removed Bea from the space' }).waitFor();
      await A.locator('.audit-row', { hasText: 'Ali locked this room' }).waitFor();
      await A.locator('.audit-row', { hasText: 'deleted 3 messages' }).waitFor();
      await A.screenshot({ path: `${SP}/shots/mod-audit.png` });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
