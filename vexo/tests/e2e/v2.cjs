// Vexo 2.0 features, end to end: disappearing messages, focus modes, muting, send later.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = () => b.newContext({ viewport: { width: 1400, height: 900 }, permissions: ['microphone', 'camera'] });
  const A = await (await ctx()).newPage();
  const B = await (await ctx()).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(A, SP + '/shots');
  try {
    await H.register(A, `va${RUN}@t.dev`, 'Ali', `va_${RUN}`);
    await H.register(B, `vb${RUN}@t.dev`, 'Bea', `vb_${RUN}`);
    const ali = await H.uidOf(A);
    const bea = await H.uidOf(B);
    const dm = await H.makeDm(ali, bea);
    let sid = '';

    await step('disappearing messages: turn on, the note shows, new messages carry the timer', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.getByRole('button', { name: 'Disappearing messages' }).click();
      await A.getByRole('menuitemcheckbox', { name: '1 hour' }).click();
      await A.locator('.msg-system', { hasText: 'set messages to disappear after 1 hour' }).waitFor();
      await A.locator('.ttl-pill', { hasText: '1 hour' }).waitFor();
      const box = A.locator('.composer-input');
      assert((await box.getAttribute('placeholder')).includes('disappears after 1 hour'), 'placeholder');
      await box.fill('this will vanish');
      await box.press('Enter');
      await A.locator('.msg', { hasText: 'this will vanish' }).locator('.msg-ttl').waitFor();
      let m;
      for (let i = 0; i < 20 && !m; i++) {
        m = (await H.list(`dms/${dm}/messages`)).find((x) => x.content === 'this will vanish');
        if (!m) await A.waitForTimeout(300);
      }
      assert(m && m.ttl === 3600, `stored: ${JSON.stringify(m)}`);
      await B.goto(`${BASE}/channels/@me/${dm}`);
      await B.locator('.msg', { hasText: 'this will vanish' }).waitFor();
      await A.screenshot({ path: `${SP}/shots/v2-ttl.png` });
    });

    await step('an expired message disappears for both and is deleted', async () => {
      await H.put(`dms/${dm}/messages/old1`, { authorId: ali, content: 'from long ago', createdAt: new Date(Date.now() - 2 * 3600000), editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default', ttl: 3600 });
      await B.reload();
      await B.locator('.msg', { hasText: 'this will vanish' }).waitFor();
      assert((await B.locator('.msg', { hasText: 'from long ago' }).count()) === 0, 'expired one shown');
      for (let i = 0; i < 20 && (await H.get(`dms/${dm}/messages/old1`)); i++) await B.waitForTimeout(300);
      assert(!(await H.get(`dms/${dm}/messages/old1`)), 'expired message still stored');
    });

    await step('turning it off leaves a note and new messages keep', async () => {
      await A.getByRole('button', { name: 'Disappearing messages' }).click();
      await A.getByRole('menuitemcheckbox', { name: 'Off' }).click();
      await A.locator('.msg-system', { hasText: 'turned off disappearing messages' }).waitFor();
      assert((await A.locator('.ttl-pill').count()) === 0, 'pill still there');
    });

    await step('send later: schedule from the composer, it waits, then the open app sends it', async () => {
      const box = A.locator('.composer-input');
      await box.fill('happy birthday Bea!');
      await A.getByRole('button', { name: 'Add files or a poll' }).click().catch(() => A.locator('.composer-btn').first().click());
      await A.getByRole('menuitem', { name: 'Send later' }).click();
      await A.locator('.later-preview', { hasText: 'happy birthday Bea!' }).waitFor();
      await A.getByRole('radio', { name: /In an hour/ }).click();
      await A.getByRole('button', { name: 'Schedule', exact: true }).click();
      await A.getByText(/Scheduled for/).waitFor();
      assert((await box.inputValue()) === '', 'box cleared');
      await A.locator('.scheduled-pill', { hasText: 'happy birthday Bea!' }).waitFor();
      const [s] = await H.list('scheduled').then((l) => l.filter((x) => x.authorId === ali));
      assert(s && s.basePath === `dms/${dm}`, JSON.stringify(s));
      await A.screenshot({ path: `${SP}/shots/v2-later.png` });
      // bring it forward: the open app sends it at its time
      await H.put(`scheduled/${s.id}`, { ...s, id: undefined, sendAt: new Date(Date.now() + 4000) });
      await B.locator('.msg', { hasText: 'happy birthday Bea!' }).waitFor({ timeout: 15000 });
      await B.locator('.msg', { hasText: 'happy birthday Bea!' }).locator('.msg-ttl').waitFor();
      await A.locator('.scheduled-pill').waitFor({ state: 'detached' });
      assert(!(await H.get(`scheduled/${s.id}`)), 'entry still there');
    });

    await step('send later: cancel one from the list', async () => {
      const box = A.locator('.composer-input');
      await box.fill('maybe not');
      await A.locator('.composer-btn').first().click();
      await A.getByRole('menuitem', { name: 'Send later' }).click();
      await A.getByRole('button', { name: 'Schedule', exact: true }).click();
      await A.locator('.scheduled-pill', { hasText: 'maybe not' }).click();
      await A.getByRole('button', { name: 'Cancel this message' }).click();
      await A.getByText('Scheduled message cancelled.').waitFor();
      await A.locator('.scheduled-pill').waitFor({ state: 'detached' });
    });

    await step('focus modes: add Study from the presets, edit it to be on all day', async () => {
      await A.goto(`${BASE}/channels/@me`);
      await A.getByRole('button', { name: 'User settings' }).click().catch(() => A.locator('.user-panel .icon-btn').last().click());
      await A.locator('.settings-nav-item', { hasText: 'Focus modes' }).click();
      await A.getByRole('button', { name: /^Study/ }).click();
      await A.locator('.focus-card', { hasText: 'Study' }).waitFor();
      await A.locator('.focus-card').getByRole('button', { name: 'Edit' }).click();
      await A.getByLabel('From').fill('00:00');
      await A.getByLabel('To').fill('23:59');
      for (const d of ['Sat', 'Fri']) if ((await A.locator('.day-chip', { hasText: d }).getAttribute('aria-pressed')) !== 'true') await A.locator('.day-chip', { hasText: d }).click();
      await A.getByRole('button', { name: 'Save changes' }).click();
      await A.locator('.focus-status.is-on', { hasText: 'Study' }).waitFor({ timeout: 8000 });
      const me = await H.get(`users/${ali}`);
      assert(me.focus.length === 1 && me.focus[0].from === 0 && me.focus[0].to === 1439 && me.tz, JSON.stringify(me.focus));
      await A.screenshot({ path: `${SP}/shots/v2-focus.png` });
      await A.keyboard.press('Escape');
    });

    await step('focus shows on the profile others see', async () => {
      await B.goto(`${BASE}/channels/@me/${dm}`);
      await B.locator('.side-profile .focus-line', { hasText: 'In focus: Study' }).waitFor({ timeout: 10000 });
    });

    await step('mute a space from its menu: the rail dims it and settings lists it', async () => {
      await A.getByRole('button', { name: 'Add a space' }).click();
      await A.getByRole('button', { name: 'Start from scratch' }).click();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
      sid = A.url().split('/channels/')[1].split('/')[0];
      await A.locator('.server-header-btn').click();
      await A.getByRole('menuitem', { name: 'Mute space' }).click();
      await A.locator('.rail-item.is-muted').waitFor();
      const s = await H.get(`userSettings/${ali}`);
      assert(s.muted.includes(sid), JSON.stringify(s));
      await A.locator('.server-header-btn').click();
      await A.getByRole('menuitem', { name: 'Unmute' }).click();
      await A.locator('.rail-item.is-muted').waitFor({ state: 'detached' });
    });

    await step('space home: a new member lands on the front page with what is going on', async () => {
      const now = Date.now();
      await H.put(`servers/${sid}/channels/news`, { name: 'news', type: 'announcement', topic: '', categoryId: null, position: 0, lastMessageAt: new Date(now), lastMessageBy: ali });
      await H.put(`servers/${sid}/channels/news/messages/n1`, { authorId: ali, content: 'Tournament on Friday at 9!', createdAt: new Date(now), editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default' });
      await H.put(`servers/${sid}/events/e1`, { name: 'Friday tournament', description: '', startAt: new Date(now + 86400000), endAt: new Date(now + 90000000), channelId: null, place: 'Lounge', createdBy: ali, interested: [ali] });
      const channels = await H.list(`servers/${sid}/channels`);
      const general = channels.find((c) => c.name === 'general');
      await H.put(`servers/${sid}/threads/t1`, { name: 'Team line-up', parentId: general.id, messageId: null, createdBy: ali, createdAt: new Date(now), lastMessageAt: new Date(now), lastMessageBy: ali, count: 6, archived: false, forum: false, snippet: '', tags: [] });
      await H.addMember(sid, bea);
      await B.goto(`${BASE}/channels/${sid}`);
      await B.waitForURL(new RegExp(`/channels/${sid}/home$`));
      await B.locator('.space-hero h2').waitFor();
      await B.locator('.home-announce', { hasText: 'Tournament on Friday at 9!' }).waitFor();
      await B.locator('.home-post', { hasText: 'Team line-up' }).waitFor();
      await B.getByRole('tab', { name: 'Events' }).click();
      await B.locator('.home-event', { hasText: 'Friday tournament' }).waitFor();
      await B.locator('.home-event').getByRole('button', { name: 'Interested' }).click();
      await B.locator('.home-event', { hasText: '2 interested' }).waitFor({ timeout: 8000 });
      await B.screenshot({ path: `${SP}/shots/v2-space-home.png` });
      await B.getByRole('tab', { name: 'Rooms' }).click();
      await B.locator('.cm-room', { hasText: 'general' }).click();
      await B.waitForURL(new RegExp(`/channels/${sid}/${general.id}$`));
      await B.locator('.composer-input').waitFor(); // the room is open (after the cross-fade)
      // next time, the room you were in
      await B.goto(`${BASE}/channels/@me`);
      await B.goto(`${BASE}/channels/${sid}`);
      await B.waitForURL(new RegExp(`/channels/${sid}/${general.id}$`));
      await B.locator('.home-link-side').click();
      await B.waitForURL(new RegExp(`/channels/${sid}/home$`));
    });

    await step('profile 2.0: checking in raises your level; level, streak and games show on your profile', async () => {
      await A.goto(`${BASE}/channels/@me/quests`);
      await A.locator('.quest', { hasText: 'Check in today' }).getByRole('button', { name: /Claim 1\b/ }).click();
      for (let i = 0; i < 20; i++) {
        const w = await H.get(`wallets/${ali}`);
        if (w?.earned === 1) break;
        await A.waitForTimeout(300);
      }
      const w = await H.get(`wallets/${ali}`);
      assert(w.earned === 1 && w.coins === 1, `wallet ${JSON.stringify({ e: w.earned, c: w.coins })}`);
      // the admin gives coins (as if earned over time); the app copies the level to the profile
      const day = Math.floor(Date.now() / 86400000);
      await H.put(`wallets/${ali}`, { ...w, coins: 1300, earned: 1300, streak: 9, daily: day });
      for (let i = 0; i < 30; i++) {
        if ((await H.get(`users/${ali}`))?.xp === 1300) break;
        await A.waitForTimeout(300);
      }
      const u = await H.get(`users/${ali}`);
      assert(u.xp === 1300 && u.streak === 9 && u.streakDay === day, `profile stats ${JSON.stringify({ xp: u.xp, s: u.streak })}`);
      await A.getByRole('button', { name: 'User settings' }).click();
      await A.locator('.settings-nav-item', { hasText: 'Profile' }).click();
      const games = A.locator('#games-input');
      await games.fill('Valorant');
      await games.press('Enter');
      await games.fill('Minecraft');
      await games.press('Enter');
      await A.getByRole('button', { name: 'Save changes' }).click();
      await A.getByText('Saved').first().waitFor();
      await A.keyboard.press('Escape');
      await B.goto(`${BASE}/channels/@me/${dm}`);
      const card = B.locator('.side-profile');
      await card.locator('.level-badge', { hasText: 'Level 8' }).waitFor({ timeout: 10000 });
      await card.locator('.pf-badge', { hasText: '9-day streak' }).waitFor();
      await card.locator('.game-chip', { hasText: 'Valorant' }).waitFor();
      await card.locator('.game-chip', { hasText: 'Minecraft' }).waitFor();
      await card.screenshot({ path: `${SP}/shots/v2-profile.png` });
    });


    await step('moments: share a line with friends; a friend watches it; you see who saw it', async () => {
      const since = new Date();
      await H.put(`users/${ali}/relationships/${bea}`, { type: 'friend', since });
      await H.put(`users/${bea}/relationships/${ali}`, { type: 'friend', since });
      await A.goto(`${BASE}/channels/@me`);
      await A.locator('.today-head').waitFor();
      await A.getByRole('button', { name: 'Add a moment', exact: true }).first().click();
      await A.getByLabel("What's happening?").fill('Exam done!');
      await A.getByRole('radio', { name: 'Background 3' }).click();
      await A.getByRole('button', { name: 'Share', exact: true }).click();
      await A.getByText('Moment shared.').waitFor();
      await B.goto(`${BASE}/channels/@me`);
      const ring = B.locator('.moment-bubble', { hasText: 'Ali' }).locator('.moment-ring:not(.is-seen)');
      await ring.waitFor({ timeout: 10000 });
      await ring.click();
      await B.locator('.moment-viewer .moment-text', { hasText: 'Exam done!' }).waitFor();
      await B.screenshot({ path: `${SP}/shots/v2-moment.png` });
      await B.keyboard.press('Escape');
      await B.locator('.moment-bubble', { hasText: 'Ali' }).locator('.moment-ring.is-seen').waitFor();
      await A.getByRole('button', { name: 'Your moment' }).click();
      await A.getByRole('button', { name: 'Seen by 1' }).click();
      await A.locator('.moment-seen-list', { hasText: 'Bea' }).waitFor();
      await A.keyboard.press('Escape');
    });

    await step('moments: a photo shared with a space shows on its home page, and on the profile', async () => {
      await A.getByRole('button', { name: 'Add a moment', exact: true }).first().click();
      const png = await A.screenshot({ clip: { x: 0, y: 0, width: 120, height: 90 } });
      await A.locator('.moment-tools input[type=file]').setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png });
      await A.locator('.moment-compose img').waitFor();
      await A.getByLabel('Add a caption').fill('Our setup');
      await A.locator('.moment-where label', { hasText: 'space' }).click();
      await A.getByRole('button', { name: 'Share', exact: true }).click();
      await A.getByText('Moment shared.').waitFor();
      let ms = [];
      for (let i = 0; i < 20 && !ms.length; i++) {
        ms = await H.list(`servers/${sid}/moments`);
        if (!ms.length) await A.waitForTimeout(300);
      }
      const friendsOnes = await H.list(`users/${ali}/moments`);
      assert(ms.length === 1 && ms[0].image && ms[0].thumb, `space: ${ms.length}, friends: ${friendsOnes.length} ${JSON.stringify(friendsOnes.map((m) => m.text))}`);
      await B.goto(`${BASE}/channels/${sid}/home`);
      await B.locator('.space-home .moment-bubble', { hasText: 'Ali' }).click();
      await B.locator('.moment-viewer .moment-caption', { hasText: 'Our setup' }).waitFor();
      await B.locator('.moment-viewer img.moment-img:not(.is-thumb)').waitFor({ timeout: 10000 });
      await B.keyboard.press('Escape');
      await B.goto(`${BASE}/channels/@me/${dm}`);
      await B.locator('.side-profile .profile-moment').first().waitFor({ timeout: 10000 });
    });

    await step('today: mentions, busy rooms and the most reacted message, all in one place', async () => {
      const channels = await H.list(`servers/${sid}/channels`);
      const general = channels.find((c) => c.name === 'general');
      const now = Date.now();
      await H.put(`servers/${sid}/channels/${general.id}/messages/hot1`, { authorId: ali, content: 'Who wants pizza tonight?', createdAt: new Date(now - 60000), editedAt: 0, replyTo: null, attachments: [], reactions: { '🍕': [ali, bea, 'x1'], '🔥': ['x2'] }, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default' });
      await H.put(`servers/${sid}/channels/${general.id}/messages/m9`, { authorId: ali, content: `see you <@${bea}>`, createdAt: new Date(now), editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [bea], mentionsEveryone: false, pinned: false, kind: 'default' });
      await H.put(`servers/${sid}/channels/${general.id}`, { ...general, id: undefined, lastMessageAt: new Date(now), lastMessageBy: ali });
      await H.put(`users/${bea}/inbox/m9`, { authorId: ali, serverId: sid, channelId: general.id, messageId: 'm9', snippet: 'see you @Bea', at: new Date(now), kind: 'mention' });
      await B.goto(`${BASE}/channels/@me`);
      const missed = B.locator('.missed-list');
      await missed.locator('.missed-item', { hasText: 'mentioned you' }).waitFor({ timeout: 10000 });
      await missed.locator('.missed-item', { hasText: 'Most reacted' }).filter({ hasText: 'Who wants pizza tonight?' }).waitFor({ timeout: 10000 });
      await missed.locator('.missed-item', { hasText: 'new messages in' }).waitFor();
      await B.locator('.catchup-dm', { hasText: 'Ali' }).waitFor();
      await B.screenshot({ path: `${SP}/shots/v2-today.png` });
      await missed.locator('.missed-item', { hasText: 'mentioned you' }).click();
      await B.waitForURL(new RegExp(`/channels/${sid}/${general.id}`));
      await B.locator('.msg', { hasText: 'see you' }).waitFor();
      // friends moved to their own page
      await B.goto(`${BASE}/channels/@me/friends`);
      await B.locator('.side-link.is-active', { hasText: 'Friends' }).waitFor();
    });

    await step('watch together: start a video in a voice room; pause, queue and skip reach everyone', async () => {
      const channels = await H.list(`servers/${sid}/channels`);
      let voice = channels.find((c) => c.type === 'voice');
      if (!voice) {
        await H.put(`servers/${sid}/channels/lounge`, { name: 'lounge', type: 'voice', topic: '', categoryId: null, position: 5, lastMessageAt: new Date(0), lastMessageBy: '' });
        voice = { id: 'lounge', name: 'lounge' };
      }
      for (const P of [A, B]) {
        await P.goto(`${BASE}/channels/${sid}/${voice.id}`);
        await P.getByRole('button', { name: 'Join voice' }).click();
        await P.locator('.watch-open').waitFor({ timeout: 15000 });
      }
      await A.locator('.watch-open').click();
      await A.getByLabel('Paste a YouTube link').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await A.getByRole('button', { name: 'Watch', exact: true }).click();
      await A.locator('.watch .watch-now').waitFor({ timeout: 10000 });
      await B.locator('.watch .watch-now').waitFor({ timeout: 10000 });
      const st = await H.get(`servers/${sid}/channels/${voice.id}/watch/state`);
      assert(st.videoId === 'dQw4w9WgXcQ' && st.playing === true && st.by === ali, JSON.stringify(st));
      await B.locator('.watch-status', { hasText: 'Playing for everyone' }).waitFor();
      // Bea pauses for everyone
      await B.getByRole('button', { name: 'Pause for everyone' }).click();
      await A.locator('.watch-status', { hasText: 'Paused' }).waitFor({ timeout: 8000 });
      // Ali queues another video, Bea sees it and skips to it
      await A.locator('.watch .watch-add input').fill('https://youtu.be/9bZkp7q19f0');
      await A.getByRole('button', { name: 'Add to queue' }).click();
      await B.locator('.watch-queue li').first().waitFor({ timeout: 8000 });
      await B.getByRole('button', { name: 'Next video' }).click();
      for (let i = 0; i < 20; i++) {
        if ((await H.get(`servers/${sid}/channels/${voice.id}/watch/state`))?.videoId === '9bZkp7q19f0') break;
        await B.waitForTimeout(300);
      }
      const st2 = await H.get(`servers/${sid}/channels/${voice.id}/watch/state`);
      assert(st2.videoId === '9bZkp7q19f0' && st2.queue.length === 0 && st2.playing, JSON.stringify(st2));
      await A.locator('.watch-queue').waitFor({ state: 'detached', timeout: 8000 });
      await A.screenshot({ path: `${SP}/shots/v2-watch.png` });
      // the sidebar says what is on
      await B.locator('.watch-line').waitFor();
      await A.getByRole('button', { name: 'Stop watching' }).click();
      await B.locator('.watch-open').waitFor({ timeout: 8000 });
      await A.locator('.voice-bar-leave').click().catch(() => {});
      await B.locator('.voice-bar-leave').click().catch(() => {});
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
