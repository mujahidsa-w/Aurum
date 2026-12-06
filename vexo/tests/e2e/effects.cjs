// The shop after effects moved to gifts: rings, themes, names and badges; old effects stay hidden.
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

    await step('shop: rings, themes, names and badges only; no profile effects or backgrounds', async () => {
      const heads = (await A.locator('.rewards-section h2').allInnerTexts()).filter((h) => h !== 'Buy coins' && h !== 'Your earnings');
      assert(JSON.stringify(heads) === JSON.stringify(['Avatar rings', 'Profile themes', 'Name colours', 'Badges']), JSON.stringify(heads));
      assert(!(await A.locator('.item-preview.is-legend, .item-preview.is-fx, .item-preview.is-aura').count()), 'no effect previews');
      await A.screenshot({ path: `${SP}/shots/fx-shop.png` });
    });

    const buy = async (name) => {
      const card = A.locator('.shop-item', { hasText: name });
      await card.getByRole('button', { name: /Buy/ }).click();
      await A.locator('.modal').getByRole('button', { name: /Buy/ }).click();
      await A.getByText(`Bought ${name}`).waitFor({ timeout: 10000 }).catch(() => {});
      await card.getByText('In use').waitFor({ timeout: 10000 });
    };

    await step('buy a rainbow name: coins go down and it is worn', async () => {
      await buy('Rainbow name');
      const w = await H.get(`wallets/${uid}`);
      assert(w.coins === 6000 - 800 && w.owned.includes('name_rainbow'), JSON.stringify({ c: w.coins, o: w.owned }));
    });

    await step('an effect bought before stays hidden: nothing animates on the avatar or the profile', async () => {
      const r = await fetch(`${FS}/users/${uid}?updateMask.fieldPaths=cosmetics.effect&updateMask.fieldPaths=cosmetics.aura`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { cosmetics: { mapValue: { fields: { effect: { stringValue: 'effect_lion' }, aura: { stringValue: 'aura_starfield' } } } } } }),
      });
      assert(r.ok, await r.text());
      await A.goto(`${BASE}/channels/@me/profile`);
      await A.locator('.vp-name').waitFor();
      await A.waitForTimeout(1500);
      assert(!(await A.locator('.fx-legend, .lg-scene, .profile-aura, .avatar.has-fx').count()), 'effects are off');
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
