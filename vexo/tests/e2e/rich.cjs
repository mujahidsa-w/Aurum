// Rich messages end to end: voice message, sticker, GIF tab, poll voting, server emoji, YouTube embed.
const { chromium } = require('playwright');
const path = require('path');
const H = require('./helpers.cjs');
const { BASE, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();
const REACT = 'Add reaction';

(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const mk = async () => (await b.newContext({ viewport: { width: 1360, height: 900 }, permissions: ['microphone', 'camera'] })).newPage();
  const A = await mk();
  const B = await mk();
  H.watch(A, 'A');
  H.watch(B, 'B');
  try {
    await H.register(A, `ra${RUN}@t.dev`, 'Ali', `ra_${RUN}`);
    await H.register(B, `rb${RUN}@t.dev`, 'Bea', `rb_${RUN}`);
    const ali = await H.uidOf(A);
    const bea = await H.uidOf(B);
    const dm = await H.makeDm(ali, bea);
    await A.goto(`${BASE}/channels/@me/${dm}`);
    await B.goto(`${BASE}/channels/@me/${dm}`);
    await A.locator('.composer-input').waitFor();

    await step('voice message: record, send, and Bea plays it', async () => {
      await A.getByRole('button', { name: 'Record a voice message' }).click();
      await A.locator('.recording').waitFor();
      await A.waitForTimeout(2300);
      await A.getByRole('button', { name: 'Send voice message' }).click();
      await B.locator('.voice-msg').waitFor({ timeout: 15000 });
      const time = await B.locator('.voice-time').innerText();
      assert(/^0:0[1-3]$/.test(time), 'duration ' + time);
      assert((await B.locator('.voice-wave i').count()) === 48, 'waveform bars');
      await B.getByRole('button', { name: 'Play', exact: true }).click();
      await B.waitForFunction(() => document.querySelectorAll('.voice-wave i.is-played').length > 0, null, { timeout: 8000 });
    });

    await step('sticker from the picker', async () => {
      await A.getByRole('button', { name: 'Emoji', exact: true }).click();
      await A.getByRole('tab', { name: 'Stickers' }).click();
      await A.locator('.sticker-cell').first().click();
      await B.locator('.sticker').waitFor({ timeout: 10000 });
    });

    await step('GIF tab explains search is not set up and offers upload', async () => {
      await A.getByRole('button', { name: 'Emoji', exact: true }).click();
      await A.getByRole('tab', { name: 'GIFs' }).click();
      await A.getByText('GIF search is not set up yet').waitFor();
      await A.getByRole('button', { name: 'Upload a GIF' }).waitFor();
      await A.keyboard.press('Escape');
    });

    await step('poll: create, vote, change vote, see results live', async () => {
      await A.getByRole('button', { name: 'Upload a file or create a poll' }).or(A.locator('.composer-btn').first()).first().click();
      await A.getByText('Create a poll').click();
      await A.getByLabel('Question').fill('Pizza or shawarma?');
      await A.getByLabel('Answer 1').fill('Pizza');
      await A.getByLabel('Answer 2').fill('Shawarma');
      await A.getByRole('button', { name: 'Add an answer' }).click();
      await A.getByLabel('Answer 3').fill('Both');
      await A.getByRole('button', { name: 'Post poll' }).click();
      await B.locator('.poll').waitFor({ timeout: 10000 });
      await B.locator('.poll-option', { hasText: 'Shawarma' }).click();
      await A.waitForFunction(() => /1 vote\b/.test(document.querySelector('.poll-foot')?.textContent ?? ''), null, { timeout: 8000 });
      assert(!/%/.test(await A.locator('.poll').innerText()), 'results shown before voting');
      await B.locator('.poll-option', { hasText: 'Shawarma' }).filter({ hasText: '100%' }).waitFor({ timeout: 8000 });
      await B.locator('.poll-option', { hasText: 'Both' }).click();
      await A.locator('.poll-option', { hasText: 'Pizza' }).click();
      await A.waitForFunction(() => /50%/.test([...document.querySelectorAll('.poll-option')].find((o) => /Both/.test(o.textContent))?.textContent ?? ''), null, { timeout: 8000 });
      assert(/2 votes/.test(await A.locator('.poll-foot').innerText()), 'two voters');
      assert(/0%/.test(await A.locator('.poll-option', { hasText: 'Shawarma' }).innerText()), 'moved vote');
      await A.locator('.poll').screenshot({ path: `${SP}/shots/rich-poll.png` });
    });

    await step('YouTube links show a video card', async () => {
      const box = A.locator('.composer-input');
      await box.fill('look https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await box.press('Enter');
      await B.locator('.embed-video .embed-thumb').waitFor({ timeout: 8000 });
    });

    await step('server emoji: upload in settings, use in a message and as a reaction', async () => {
      await A.getByRole('button', { name: 'Add a space' }).click();
      await A.getByRole('button', { name: 'Start from scratch' }).click();
      await A.getByRole('button', { name: 'Create', exact: true }).click();
      await A.waitForURL(/channels\/(?!@me)[^/]+\/[^/]+$/);
      await A.locator('.server-header-btn').click();
      await A.getByText('Space settings').click();
      await A.getByText('Emoji', { exact: true }).first().click();
      await A.locator('input[type=file][accept*="image/gif"]').last().setInputFiles(path.join(__dirname, '../../public/icon-192.png'));
      await A.getByText('Added 1 emoji.').waitFor({ timeout: 10000 });
      await A.locator('.emoji-row code', { hasText: ':icon_192:' }).waitFor();
      await A.keyboard.press('Escape');
      const box = A.locator('.composer-input');
      await box.fill('party :icon_1');
      await A.locator('.suggest-item img.custom-emoji').first().waitFor();
      await box.press('Enter');
      await box.press('Enter');
      await A.locator('.msg-content img.md-emoji').first().waitFor({ timeout: 8000 });
      const msg = A.locator('.msg', { has: A.locator('img.md-emoji') }).last();
      await msg.hover();
      await msg.locator('.msg-tools .msg-tool[aria-label="' + REACT + '"]').click();
      await A.locator('.emoji-picker section[data-cat="custom"] .emoji-cell').first().click();
      await A.locator('.reaction img.custom-emoji').first().waitFor({ timeout: 8000 });
      await A.screenshot({ path: `${SP}/shots/rich-emoji.png` });
    });
    await B.screenshot({ path: `${SP}/shots/rich-dm.png` });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
