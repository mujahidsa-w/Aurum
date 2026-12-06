// Profile effects from the shop: buy with coins, wear them, see them on the profile.
const { chromium } = require('playwright');
const H = require('./helpers.cjs');
const { BASE, FS, RUN, step, assert } = H;
const SP = process.argv[2] || require('os').tmpdir();

async function setCoins(uid, coins) {
  const r = await fetch(`${FS}/wallets/${uid}?updateMask.fieldPaths=coins`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { coins: { integerValue: String(coins) } } }),
  });
  if (!r.ok) throw new Error(await r.text());
}

(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  const A = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  H.watch(A, 'A');
  H.shootOnFail(A, SP + '/shots');
  try {
    await H.register(A, `fx${RUN}@t.dev`, 'Mujahid', `fx_${RUN}`);
    const uid = await H.uidOf(A);
    await A.goto(`${BASE}/channels/@me/shop`);
    await A.locator('.shop-item').first().waitFor();
    await A.waitForTimeout(800);
    await setCoins(uid, 6000);
    await A.getByText('6,000').first().waitFor({ timeout: 8000 });

    await step('shop shows the legendary effects first (after coins and earnings), then avatar effects and backgrounds', async () => {
      const heads = (await A.locator('.rewards-section h2').allInnerTexts()).filter((h) => h !== 'Buy coins' && h !== 'Your earnings');
      assert(heads[0] === 'Legendary effects' && heads[1] === 'Avatar effects' && heads[2] === 'Profile backgrounds', JSON.stringify(heads));
      assert((await A.locator('.item-preview.is-legend .lg-scene video').count()) >= 1, 'legendary footage');
      assert((await A.locator('.item-preview.is-fx .avatar.has-fx').count()) === 5, 'effect previews');
      assert((await A.locator('.item-preview.is-aura .profile-aura').count()) === 4, 'aura previews');
      await A.screenshot({ path: `${SP}/shots/fx-shop.png` });
    });

    const buy = async (name) => {
      const card = A.locator('.shop-item', { hasText: name });
      await card.getByRole('button', { name: /Buy/ }).click();
      await A.locator('.modal').getByRole('button', { name: /Buy/ }).click();
      await A.getByText(`Bought ${name}`).waitFor({ timeout: 10000 }).catch(() => {});
      await card.getByText('In use').waitFor({ timeout: 10000 });
    };

    await step('buy and wear Stardust: it shows on your avatar', async () => {
      await buy('Stardust');
      await A.locator('.user-panel .avatar.fx-stars').waitFor({ timeout: 8000 });
    });

    await step('buy a starfield background and a rainbow name: your profile shows both', async () => {
      await buy('Starfield');
      await buy('Rainbow name');
      await A.getByRole('button', { name: 'User settings' }).click();
      await A.getByRole('button', { name: 'Profile', exact: true }).first().click();
      await A.locator('.profile .profile-aura.aura-starfield').first().waitFor({ timeout: 8000 });
      await A.locator('.profile .profile-name.name-fx-rainbow').first().waitFor({ timeout: 8000 });
      await A.waitForTimeout(700);
      await A.locator('.profile').first().screenshot({ path: `${SP}/shots/fx-profile.png` });
    });

    await step('coins went down by the right amount', async () => {
      const w = await H.get(`wallets/${uid}`);
      assert(w.coins === 6000 - 1500 - 1000 - 800, 'coins ' + w.coins);
      assert(['effect_stars', 'aura_starfield', 'name_rainbow'].every((x) => w.owned.includes(x)), JSON.stringify(w.owned));
    });

    await step('buy the Lion: real footage fills your profile banner and a ring glows round your picture', async () => {
      await setCoins(uid, 8100);
      await A.getByText('8,100').first().waitFor({ timeout: 8000 });
      await A.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
      await A.keyboard.press('Escape');
      await A.goto(`${BASE}/channels/@me/shop`);
      await buy('Lion');
      await A.locator('.user-panel .avatar.fx-lion.fx-legend').waitFor({ timeout: 8000 });
      await A.getByRole('button', { name: 'User settings' }).click();
      await A.getByRole('button', { name: 'Profile', exact: true }).first().click();
      await A.locator('.profile .lg-scene.lg-lion').first().waitFor({ timeout: 8000 });
      await A.locator('.profile .avatar.fx-legend.fx-lion').first().waitFor({ timeout: 8000 });
      const playing = await A.locator('.profile .lg-scene video').first().evaluate((v) => new Promise((ok) => { if (!v.paused) return ok(true); v.addEventListener('playing', () => ok(true), { once: true }); setTimeout(() => ok(!v.paused), 6000); }));
      assert(playing, 'the lion footage plays');
      const w = await H.get(`wallets/${uid}`);
      assert(w.coins === 100 && w.owned.includes('effect_lion'), JSON.stringify(w));
      await A.waitForTimeout(800);
      await A.locator('.profile').first().screenshot({ path: `${SP}/shots/fx-lion.png` });
    });

    await step('badges climb with your level: silver at level 10, then gold at 20 with a shine', async () => {
      await A.keyboard.press('Escape');
      const patch = (n) => fetch(`${FS}/wallets/${uid}?updateMask.fieldPaths=earned`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { earned: { integerValue: String(n) } } }) });
      await patch(25 * 9 * 9); // level 10
      await A.goto(`${BASE}/channels/@me/you`);
      await A.locator('.rank-list .rank-item').first().locator('.rank.rank-t3').waitFor({ timeout: 10000 });
      await A.getByText('Silver', { exact: true }).waitFor();
      await A.getByText('Gold at level 20').waitFor();
      await patch(25 * 19 * 19); // level 20
      await A.locator('.rank-list .rank-item').first().locator('.rank.rank-t4').waitFor({ timeout: 10000 });
      await A.getByText('Your Level badge is now Gold!').waitFor({ timeout: 8000 });
      const shine = await A.locator('.rank-list .rank.rank-t4 .rank-gem').first().evaluate((el) => getComputedStyle(el, '::after').animationName);
      assert(shine === 'rank-sweep', shine);
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
