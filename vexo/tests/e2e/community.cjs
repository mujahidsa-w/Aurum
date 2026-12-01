// Threads, forum posts, events and the welcome screen, end to end.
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
    await H.register(A, `ma${RUN}@t.dev`, 'Ali', `ma_${RUN}`);
    await H.register(B, `mb${RUN}@t.dev`, 'Bea', `mb_${RUN}`);
    const bea = await H.uidOf(B);
    await A.getByRole('button', { name: 'Add a space' }).click();
    await A.getByRole('button', { name: 'Start from scratch' }).click();
    await A.getByRole('button', { name: 'Create', exact: true }).click();
    await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
    const [sid, general] = A.url().split('/channels/')[1].split('/');
    await H.addMember(sid, bea);
    const box = A.locator('.composer-input');

    await step('start a thread from a message: it opens beside the channel', async () => {
      await box.fill('Who is coming on Friday?');
      await box.press('Enter');
      const msg = A.locator('.msg', { hasText: 'Who is coming on Friday?' });
      await msg.click({ button: 'right' });
      await A.getByRole('menuitem', { name: 'Create thread' }).click();
      await A.waitForURL(/\/t\/[^/]+$/);
      await A.locator('.split-thread .chat.is-thread').waitFor();
      assert(/Who is coming on Friday/.test(await A.locator('.split-thread .chat-title').innerText()), 'thread title');
      const tbox = A.locator('.split-thread .composer-input');
      await tbox.fill(`me! @mb_${RUN} `);
      await tbox.press('Enter');
      await A.locator('.split-thread .msg', { hasText: 'me!' }).waitFor();
      await A.locator('.thread-chip', { hasText: '1 message' }).waitFor({ timeout: 8000 });
      await A.screenshot({ path: `${SP}/shots/community-thread.png` });
    });

    const tid = A.url().split('/t/')[1];
    await step('a mention in a thread reaches the inbox with a link to the thread', async () => {
      const inbox = await H.list(`users/${bea}/inbox`);
      assert(inbox.length === 1 && inbox[0].threadId === tid && inbox[0].channelId === general, JSON.stringify(inbox));
      await B.goto(`${BASE}/channels/@me/mentions`);
      await B.locator('.inbox-row, .inbox-item').first().click();
      await B.waitForURL(new RegExp(`/t/${tid}`));
    });

    await step('threads list, archive and reopen', async () => {
      await A.locator('.chat:not(.is-thread) .thread-btn').click();
      await A.locator('.thread-row', { hasText: 'Who is coming' }).waitFor();
      await A.keyboard.press('Escape');
      await A.locator('.split-thread').getByRole('button', { name: 'Archive thread' }).click();
      await A.getByText('This thread is archived').waitFor();
      await A.locator('.split-thread').getByRole('button', { name: 'Reopen thread' }).click();
      await A.locator('.split-thread .composer-input').waitFor();
      await A.locator('.split-thread').getByRole('button', { name: 'Close' }).click();
      await A.waitForURL((u) => !u.toString().includes('/t/'));
    });

    await step('room name: it can be cleared while typing, spaces become dashes', async () => {
      await A.locator('.category-add').first().click();
      const input = A.getByLabel('Room name');
      await input.click();
      await input.pressSequentially('My Room');
      assert((await input.inputValue()) === 'my-room', `typed: ${await input.inputValue()}`);
      for (let i = 0; i < 8; i++) await input.press('Backspace');
      assert((await input.inputValue()) === '', `after deleting: "${await input.inputValue()}"`);
      assert(await A.getByRole('button', { name: 'Create', exact: true }).isDisabled(), 'create should wait for a name');
      await input.pressSequentially('غرفة الأخبار ');
      assert((await input.inputValue()) === 'غرفة-الأخبار-', `arabic: ${await input.inputValue()}`);
      const before = A.url();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL((u) => u.toString() !== before);
      await A.locator('.channel-link', { hasText: 'غرفة-الأخبار' }).waitFor();
      const chs = await H.list(`servers/${sid}/channels`);
      assert(chs.some((c) => c.name === 'غرفة-الأخبار'), JSON.stringify(chs.map((c) => c.name)));
    });

    await step('forum: create it with tags, post, and filter by tag', async () => {
      await A.locator('.category-add').first().click();
      await A.getByText('Forum', { exact: true }).click();
      await A.getByLabel('Room name').fill('ideas');
      await A.getByLabel('Post tags').fill('feature, bug');
      const before = A.url();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL((u) => u.toString() !== before);
      await A.locator('.chat.is-forum').waitFor();
      await A.getByRole('button', { name: 'New post' }).click();
      await A.locator('.modal').getByLabel('Title', { exact: true }).fill('Dark mode for the shop');
      await A.locator('.modal').getByLabel('Message', { exact: true }).fill('Let the shop follow the theme.');
      await A.locator('.modal .tag-filter', { hasText: 'feature' }).click();
      await A.getByRole('button', { name: 'Post', exact: true }).click();
      await A.waitForURL(/\/t\//);
      await A.locator('.chat.is-thread .msg', { hasText: 'Let the shop follow the theme.' }).waitFor();
      await A.locator('.chat.is-thread').getByRole('button', { name: 'Close' }).click();
      await A.locator('.post-card', { hasText: 'Dark mode for the shop' }).waitFor();
      await A.locator('.forum-tags .tag-filter', { hasText: 'bug' }).click();
      await A.getByText('No posts with this tag.').waitFor();
      await A.locator('.forum-tags .tag-filter', { hasText: 'feature' }).click();
      await A.locator('.post-card').first().waitFor();
      await A.screenshot({ path: `${SP}/shots/community-forum.png` });
    });

    await step('events: plan one, Bea is interested, a live one shows in the sidebar', async () => {
      await A.locator('.events-link').click();
      await A.getByRole('button', { name: 'Create event' }).click();
      await A.getByLabel('Event name').fill('Game night');
      await A.getByLabel('Somewhere else').check({ force: true }).catch(() => A.getByText('Somewhere else').click());
      await A.getByLabel('Somewhere else').last().fill('Online').catch(() => {});
      await A.getByRole('button', { name: 'Create event' }).last().click();
      await A.getByText('Event created.').waitFor();
      await A.locator('.event-card', { hasText: 'Game night' }).waitFor();
      await A.keyboard.press('Escape');
      await B.goto(`${BASE}/channels/${sid}/${general}`);
      await B.locator('.events-link .badge', { hasText: '1' }).waitFor({ timeout: 10000 });
      await B.locator('.events-link').click();
      await B.locator('.event-card').getByRole('button', { name: 'Interested' }).click();
      await B.getByText('2 interested').waitFor({ timeout: 8000 });
      await B.keyboard.press('Escape');
      // one happening right now
      await H.put(`servers/${sid}/events/live1`, { name: 'Open mic', description: '', startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 3600000), channelId: null, place: 'Lounge', createdBy: 'x', interested: [] });
      await B.locator('.event-live', { hasText: 'Open mic' }).waitFor({ timeout: 10000 });
    });

    await step('welcome screen: set it up, a new member sees it once', async () => {
      await A.locator('.server-header-btn').click();
      await A.getByText('Space settings').click();
      await A.getByText('Welcome screen', { exact: true }).first().click();
      await A.getByRole('switch', { name: 'Show the welcome screen to new members' }).click();
      await A.getByLabel('What is this space about?').fill('A place to plan games.');
      await A.getByRole('button', { name: 'Add a room' }).click();
      await A.getByLabel('What happens there').fill('Say hi');
      await A.getByRole('button', { name: 'Save changes', exact: true }).click();
      await A.getByText('Welcome screen saved.').waitFor();
      await A.keyboard.press('Escape');
      await B.evaluate((sid) => localStorage.removeItem(`vexo:welcomed:${sid}`), sid);
      await B.goto(`${BASE}/channels/${sid}/${general}`);
      await B.locator('.welcome').waitFor({ timeout: 10000 });
      assert(/A place to plan games/.test(await B.locator('.welcome').innerText()), 'description');
      await B.locator('.welcome').screenshot({ path: `${SP}/shots/community-welcome.png` });
      await B.locator('.welcome-channel').first().click();
      await B.reload();
      await B.waitForTimeout(2500);
      assert((await B.locator('.welcome').count()) === 0, 'shown twice');
    });

    await step('phone: a thread fills the screen', async () => {
      const P = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
      H.watch(P, 'P');
      await H.register(P, `mp${RUN}@t.dev`, 'Pia', `mp_${RUN}`);
      await H.addMember(sid, await H.uidOf(P));
      await P.goto(`${BASE}/channels/${sid}/${general}/t/${tid}`);
      await P.locator('.chat.is-thread .msg', { hasText: 'me!' }).waitFor({ timeout: 10000 });
      assert((await P.locator('.split-view').count()) === 0, 'split on phone');
      await P.screenshot({ path: `${SP}/shots/community-thread-phone.png` });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
