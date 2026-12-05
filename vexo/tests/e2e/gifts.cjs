// Gifts: paid with coins, the recipient's app claims 70%, and the big ones play full screen.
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
const coinsOf = async (uid) => (await H.get(`wallets/${uid}`))?.coins;
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return v;
}

(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
  const A = await (await b.newContext({ viewport: { width: 1300, height: 860 } })).newPage();
  const B = await (await b.newContext({ viewport: { width: 1300, height: 860 } })).newPage();
  H.watch(A, 'A');
  H.watch(B, 'B');
  H.shootOnFail(A, SP + '/shots');
  try {
    await H.register(A, `ga${RUN}@t.dev`, 'Ali', `ga_${RUN}`);
    await H.register(B, `gb${RUN}@t.dev`, 'Sara', `gb_${RUN}`);
    const ali = await H.uidOf(A);
    const sara = await H.uidOf(B);
    const dm = await H.makeDm(ali, sara);
    await until(async () => (await coinsOf(ali)) !== undefined && (await coinsOf(sara)) !== undefined);
    await setCoins(ali, 12000);
    await A.goto(`${BASE}/channels/@me/${dm}`);
    await A.getByText('12,000').first().waitFor({ timeout: 10000 }).catch(() => {});

    await step('a gift button in the conversation opens the gifts, with your coins', async () => {
      await A.locator('.composer-gift').click();
      await A.locator('.gift-modal .gift-tile').first().waitFor();
      assert((await A.locator('.gift-tile').count()) === 11, 'eleven gifts');
      assert(/12,000/.test(await A.locator('.gift-balance').innerText()), 'balance');
    });

    await step('send the lion: it plays full screen and the coins go down by its price', async () => {
      await A.locator('.gift-tile', { hasText: 'King of the jungle' }).click();
      await A.locator('.modal').getByRole('button', { name: 'Send gift' }).click();
      await A.locator('.gift-show.is-big video').waitFor({ timeout: 10000 });
      await A.waitForTimeout(1200);
      await A.screenshot({ path: `${SP}/shots/gift-show.png` });
      assert((await until(async () => (await coinsOf(ali)) === 2001)) === true, `Ali has ${await coinsOf(ali)}`);
      await A.locator('.gift-card.is-big').waitFor({ timeout: 10000 });
    });

    await step('Sara, elsewhere in Vexo, gets 70% and sees the gift', async () => {
      await B.locator('.gift-show').waitFor({ timeout: 15000 });
      assert((await until(async () => (await coinsOf(sara)) === 6999)) === true, `Sara has ${await coinsOf(sara)}`);
      const g = (await H.list('gifts')).find((x) => x.to === sara);
      assert(g && g.claimed === true && g.share === 6999 && g.price === 9999, JSON.stringify(g));
    });

    await step('a small gift: a rose, 10 coins, 7 for Sara', async () => {
      await A.waitForTimeout(5500);
      await A.locator('.composer-gift').click();
      await A.locator('.gift-tile', { hasText: 'Rose' }).click();
      await A.locator('.gift-show').waitFor();
      assert((await until(async () => (await coinsOf(ali)) === 1991)) === true, `Ali has ${await coinsOf(ali)}`);
      assert((await until(async () => (await coinsOf(sara)) === 7006)) === true, `Sara has ${await coinsOf(sara)}`);
    });

    await step('Sara opens the chat: the gift cards are there', async () => {
      await B.goto(`${BASE}/channels/@me/${dm}`);
      await B.locator('.gift-card').nth(1).waitFor({ timeout: 10000 });
      await B.locator('.gift-card.is-big').screenshot({ path: `${SP}/shots/gift-card.png` });
    });

    const walletOf = (uid) => H.get(`wallets/${uid}`);
    const cashOut = async (coins) => {
      await B.goto(`${BASE}/channels/@me/shop`);
      await B.locator('.earn-card').getByRole('button', { name: 'Cash out' }).click();
      await B.locator('.po-form input[type=number]').fill(String(coins));
      await B.locator('.po-form').getByLabel('PayPal email').fill('sara@pay.test');
      await B.locator('.po-adult input').check();
      await B.locator('.modal').getByRole('button', { name: /^Request \$/ }).click();
    };

    await step('Sara cashes out her gift coins: they leave her wallet with the request', async () => {
      const w0 = await walletOf(sara);
      assert(w0.cashable === 7006, JSON.stringify({ cashable: w0.cashable }));
      await cashOut(7000);
      const w = await until(async () => {
        const x = await walletOf(sara);
        return x.coins === 6 && x.cashable === 6 ? x : null;
      });
      assert(w, JSON.stringify(await walletOf(sara)));
      const p = (await H.list('payouts')).find((x) => x.uid === sara);
      assert(p && p.status === 'pending' && p.cents === 3500 && p.method === 'paypal', JSON.stringify(p));
    });

    await step('an admin refuses it: the coins come back to Sara on their own', async () => {
      await H.put(`admins/${ali}`, { at: new Date() });
      await A.goto(`${BASE}/channels/@me/payouts`);
      await A.locator('.po-row', { hasText: 'Sara' }).getByRole('button', { name: 'Refuse' }).click();
      await A.locator('.modal').getByRole('button', { name: 'Refuse' }).click();
      const w = await until(async () => {
        const x = await walletOf(sara);
        return x.coins === 7006 && x.cashable === 7006 ? x : null;
      });
      assert(w, JSON.stringify(await walletOf(sara)));
      const p = (await H.list('payouts')).find((x) => x.uid === sara);
      assert(p.status === 'rejected' && p.refunded === true, JSON.stringify(p));
    });

    await step('Sara asks again; the admin pays and marks it paid', async () => {
      await cashOut(2000);
      await until(async () => (await walletOf(sara)).cashable === 5006);
      await A.goto(`${BASE}/channels/@me/payouts`);
      await A.locator('.po-row', { hasText: '$10.00' }).getByRole('button', { name: 'Paid' }).click();
      await A.locator('.modal').getByRole('button', { name: 'Paid' }).click();
      await B.locator('.po-status.is-paid').waitFor({ timeout: 10000 });
      await B.locator('.earnings').screenshot({ path: `${SP}/shots/earnings.png` });
    });
  } catch (e) {
    console.log('ERROR', e.message.split('\n')[0]);
  }
  H.summary();
  await b.close();
})();
