// Calls end to end: two browsers with fake camera/mic, DM call with ringing, video, mute,
// hanging up; then a voice channel with two people.
const { chromium, devices } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const mk = async (opts = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, permissions: ['microphone', 'camera'], ...opts });
    return ctx.newPage();
  };
  const A = await mk();
  const B = await mk();
  H.watch(A, 'A');
  H.watch(B, 'B');
  try {
    await H.register(A, `ca${RUN}@t.dev`, 'Ali', `ca_${RUN}`);
    await H.register(B, `cb${RUN}@t.dev`, 'Bea', `cb_${RUN}`);
    H.shootOnFail(A, SP + '/shots');
    const ali = await H.uidOf(A);
    const bea = await H.uidOf(B);
    const dm = await H.makeDm(ali, bea);

    await step('Ali starts a voice call from the DM', async () => {
      await A.goto(`${BASE}/channels/@me/${dm}`);
      await A.getByRole('button', { name: 'Start voice call' }).click();
      await A.getByText('Calling…').first().waitFor({ timeout: 8000 });
      assert((await A.locator('.stage .tile').count()) === 1, 'tiles');
      await A.locator('.voice-bar').waitFor();
      let d;
      for (let i = 0; i < 20 && !d?.call; i++) {
        d = await H.get(`dms/${dm}`);
        await A.waitForTimeout(250);
      }
      assert(d.call && d.call.by === ali && d.call.video === false, 'dm.call ' + JSON.stringify(d.call));
    });

    await step('Bea gets the incoming call card with ringing', async () => {
      await B.locator('.incoming').waitFor({ timeout: 8000 });
      const txt = await B.locator('.incoming').innerText();
      assert(/Ali/.test(txt) && /Incoming voice call/.test(txt), txt);
      await B.screenshot({ path: `${SP}/shots/call-incoming.png` });
    });

    await step('Bea answers: both connect peer to peer with audio', async () => {
      await B.getByRole('button', { name: 'Accept', exact: true }).click();
      await B.waitForURL(new RegExp(dm));
      await A.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 2, null, { timeout: 15000 });
      await B.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 2, null, { timeout: 15000 });
      await A.waitForFunction(() => !document.querySelector('.tile-connecting'), null, { timeout: 40000 });
      await B.waitForFunction(() => !document.querySelector('.tile-connecting'), null, { timeout: 40000 });
      const audio = await B.evaluate(() => [...document.querySelectorAll('.call-audio audio')].map((a) => a.srcObject?.getAudioTracks().filter((t) => t.readyState === 'live').length));
      assert(audio.length === 1 && audio[0] === 1, 'remote audio ' + JSON.stringify(audio));
      assert((await A.getByText('Calling…').count()) === 0, 'still calling');
      assert(/Voice connected/.test(await A.locator('.voice-bar').innerText()), 'voice bar');
    });

    await step('Ali turns on the camera: Bea sees video', async () => {
      await A.getByRole('button', { name: 'Turn on camera' }).click();
      await B.waitForFunction(() => document.querySelectorAll('.stage .tile.has-video').length === 1, null, { timeout: 15000 });
      await A.waitForFunction(() => document.querySelectorAll('.stage .tile.has-video').length === 1, null, { timeout: 5000 });
      await B.waitForTimeout(800);
      await B.screenshot({ path: `${SP}/shots/call-dm-video.png` });
    });

    await step('Ali mutes: Bea sees the muted mark', async () => {
      await A.getByRole('button', { name: 'Mute', exact: true }).first().click();
      await B.waitForFunction(() => [...document.querySelectorAll('.stage .tile')].some((t) => t.querySelector('.tile-label [aria-label="Muted"]') && /Ali/.test(t.textContent)), null, { timeout: 8000 });
    });

    await step('Bea hangs up, then Ali: the call ends for the DM', async () => {
      await B.getByRole('button', { name: 'Leave call' }).first().click();
      await A.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 1, null, { timeout: 10000 });
      await A.getByRole('button', { name: 'Leave call' }).first().click();
      await A.waitForTimeout(1200);
      assert((await A.locator('.stage, .voice-bar').count()) === 0, 'stage still shown');
      const d = await H.get(`dms/${dm}`);
      assert(!d.call, 'dm.call not cleared: ' + JSON.stringify(d.call));
      assert((await H.list(`dms/${dm}/peers`)).length === 0, 'peers left');
    });

    await step('declining ends the ringing for the caller', async () => {
      await A.getByRole('button', { name: 'Start video call' }).click();
      await B.locator('.incoming').waitFor({ timeout: 8000 });
      assert(/Incoming video call/.test(await B.locator('.incoming').innerText()), 'video call text');
      await B.getByRole('button', { name: 'Decline' }).click();
      await A.getByText('Call declined.').waitFor({ timeout: 8000 });
      assert((await A.locator('.stage').count()) === 0, 'caller still in call');
    });

    let sid, cid;
    await step('voice channel: create it, Ali clicks it and is connected', async () => {
      await A.getByRole('button', { name: 'Add a space' }).click();
      await A.getByRole('button', { name: 'Start from scratch' }).click();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
      sid = A.url().split('/channels/')[1].split('/')[0];
      await A.locator('.category-add').first().click();
      await A.getByText('Voice', { exact: true }).click();
      await A.getByLabel('Room name').fill('lounge');
      const before = A.url();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL((u) => u.toString() !== before);
      cid = A.url().split('/').pop();
      await A.getByRole('button', { name: 'Join voice' }).waitFor();
      await A.locator('.channel-link', { hasText: 'lounge' }).click();
      await A.locator('.stage .tile').first().waitFor({ timeout: 8000 });
      await A.locator('.voice-people .voice-person').first().waitFor({ timeout: 8000 });
    });

    await step('Bea joins the voice channel from its lobby and they connect', async () => {
      await H.addMember(sid, bea);
      await B.goto(`${BASE}/channels/${sid}/${cid}`);
      await B.getByText('1 in the room now').waitFor({ timeout: 10000 });
      await B.getByRole('button', { name: 'Join voice' }).click();
      await B.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 2 && !document.querySelector('.tile-connecting'), null, { timeout: 40000 });
      await A.waitForFunction(() => document.querySelectorAll('.voice-people .voice-person').length === 2, null, { timeout: 10000 });
      await A.waitForTimeout(1500);
      await A.screenshot({ path: `${SP}/shots/call-voice-channel.png` });
    });

    await step('moving around Vexo keeps the call going', async () => {
      await B.goto(`${BASE}/channels/@me`).catch(() => {});
      // a full page load leaves (the page is gone); navigating inside the app keeps it
      await B.goto(`${BASE}/channels/${sid}/${cid}`);
      await B.getByRole('button', { name: 'Join voice' }).click();
      await B.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 2, null, { timeout: 20000 });
      await B.locator('.server-rail, .rail').first().waitFor();
      await B.evaluate(() => {
        history.pushState(null, '', '/channels/@me');
        dispatchEvent(new PopStateEvent('popstate'));
      });
      await B.waitForTimeout(1000);
      assert((await B.locator('.voice-bar').count()) === 1, 'voice bar gone after navigating');
      assert(/lounge/.test(await B.locator('.voice-bar').innerText()), 'room name');
    });

    await step('phone: incoming call fills the screen', async () => {
      const P = await (await b.newContext({ ...devices['iPhone 13'], permissions: ['microphone', 'camera'] })).newPage();
      H.watch(P, 'P');
      await H.register(P, `cp${RUN}@t.dev`, 'Phone', `cp_${RUN}`);
      const pu = await H.uidOf(P);
      const dm2 = await H.makeDm(ali, pu);
      await A.goto(`${BASE}/channels/@me/${dm2}`);
      await A.getByRole('button', { name: 'Start voice call' }).click();
      await P.locator('.incoming').waitFor({ timeout: 8000 });
      await P.waitForTimeout(500);
      await P.screenshot({ path: `${SP}/shots/call-incoming-phone.png` });
      await P.getByRole('button', { name: 'Accept', exact: true }).click();
      await P.waitForFunction(() => document.querySelectorAll('.stage .tile').length === 2 && !document.querySelector('.tile-connecting'), null, { timeout: 40000 });
      await P.screenshot({ path: `${SP}/shots/call-dm-phone.png` });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
