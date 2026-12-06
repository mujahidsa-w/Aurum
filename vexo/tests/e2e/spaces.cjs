// Spaces journey: create a space step by step (kind, details and privacy, ready screen with the
// invite link), the event tabs (Upcoming, Interested, Past, Created) and the member list tabs.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const A = await ctx.newPage();
  const B = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(A, SP + '/shots');
  let sid = '';
  try {
    await H.register(A, `sa${RUN}@t.dev`, 'Sami', `sa_${RUN}`);
    await H.register(B, `sb${RUN}@t.dev`, 'Lina', `sb_${RUN}`);
    const lina = await H.uidOf(B);

    await step('create a space: kind, details with description, public, then the ready screen', async () => {
      await A.getByRole('button', { name: 'Add a space' }).click();
      await A.getByText('What kind of space are you creating?').waitFor();
      await A.screenshot({ path: `${SP}/shots/spaces-kind.png` });
      await A.getByRole('button', { name: /Creators/ }).click();
      await A.getByLabel('Space name').fill('Pixel Makers');
      await A.getByLabel('Description').fill('Artists sharing pixel art');
      await A.getByRole('radio', { name: /Show in Discover/ }).click();
      await A.screenshot({ path: `${SP}/shots/spaces-details.png` });
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.getByText('Your space is ready!').waitFor();
      await A.screenshot({ path: `${SP}/shots/spaces-ready.png` });
      await A.getByRole('button', { name: 'Share invite link' }).click();
      await A.getByText('Invite link copied').waitFor();
      const clip = await A.evaluate(() => navigator.clipboard.readText());
      assert(/\/invite\/[A-Za-z0-9]+$/.test(clip), `clipboard: ${clip}`);
      await A.getByRole('button', { name: 'Go to space' }).click();
      await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
      sid = A.url().split('/channels/')[1].split('/')[0];
      const s = await H.get(`servers/${sid}`);
      assert(s.public === true && s.description === 'Artists sharing pixel art', JSON.stringify({ p: s.public, d: s.description }));
      const chs = await H.list(`servers/${sid}/channels`);
      const names = chs.map((c) => c.name);
      assert(['showcase', 'feedback', 'collabs'].every((n) => names.includes(n)), names.join(','));
      const inv = await H.get(`invites/${clip.split('/invite/')[1]}`);
      assert(inv && inv.serverId === sid, 'invite points at the new space');
    });

    await step('start from scratch still goes straight into the new space', async () => {
      await A.getByRole('button', { name: 'Add a space' }).click();
      await A.getByRole('button', { name: 'Start from scratch' }).click();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL((u) => !u.toString().includes(sid) && /channels\/(?!@me)[^/]+\/[^/]+$/.test(u.toString()));
      const other = A.url().split('/channels/')[1].split('/')[0];
      assert((await H.get(`servers/${other}`)).public === false, 'private by default');
      await A.goto(`${BASE}/channels/${sid}`);
    });

    await step('events tabs: upcoming, interested, past and created', async () => {
      await H.addMember(sid, lina);
      const day = 86400000;
      await H.put(`servers/${sid}/events/soon`, { name: 'Draw jam', description: '', startAt: new Date(Date.now() + day), endAt: new Date(Date.now() + day + 7200000), channelId: null, place: 'Online', createdBy: lina, interested: [lina] });
      await H.put(`servers/${sid}/events/old`, { name: 'Kickoff', description: '', startAt: new Date(Date.now() - 3 * day), endAt: new Date(Date.now() - 3 * day + 3600000), channelId: null, place: 'Online', createdBy: 'x', interested: [] });
      await A.locator('.events-link').click();
      const modal = A.locator('.modal');
      await modal.locator('.event-card', { hasText: 'Draw jam' }).waitFor();
      assert(!(await modal.locator('.event-card', { hasText: 'Kickoff' }).count()), 'past event is not upcoming');
      await modal.getByRole('tab', { name: /Interested/ }).click();
      await modal.getByText('Tap Interested on an event to keep it here.').waitFor();
      await modal.getByRole('tab', { name: /Upcoming/ }).click();
      await modal.locator('.event-card').getByRole('button', { name: 'Interested' }).click();
      await modal.getByRole('tab', { name: /Interested/ }).click();
      await modal.locator('.event-card', { hasText: 'Draw jam' }).waitFor();
      await modal.getByRole('tab', { name: /Past/ }).click();
      await modal.locator('.event-card', { hasText: 'Kickoff' }).waitFor();
      await A.screenshot({ path: `${SP}/shots/spaces-events.png` });
      await modal.getByRole('tab', { name: /Created/ }).click();
      await modal.getByText('Events you create show up here.').waitFor();
      await A.keyboard.press('Escape');
    });

    await step('members: All shows everyone, Online hides the offline, search narrows it', async () => {
      await B.close();
      const list = A.locator('.members');
      if (!(await list.isVisible().catch(() => false))) await A.locator('.members-btn').click();
      await list.locator('.member', { hasText: 'Lina' }).waitFor();
      await list.getByRole('tab', { name: 'Online' }).click();
      await list.locator('.member', { hasText: 'Sami' }).waitFor();
      await list.getByRole('tab', { name: 'All' }).click();
      await list.getByLabel('Search members').fill('lin');
      await list.locator('.member', { hasText: 'Lina' }).waitFor();
      assert(!(await list.locator('.member', { hasText: 'Sami' }).count()), 'search filters');
      await list.getByLabel('Search members').fill('');
      await list.getByRole('tab', { name: 'Roles' }).click();
      await list.getByText('Nobody here has a displayed role yet.').waitFor();
      await A.screenshot({ path: `${SP}/shots/spaces-members.png` });
    });
  } finally {
    await b.close();
    H.summary();
  }
})();
