const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [,, scale = '1', out = 'hero.png', bg = ''] = process.argv;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: Number(scale) });
  await page.goto('file://' + path.resolve('hero.html'));
  if (bg) await page.addStyleTag({ content: `html,body{background:${bg} !important}` });
  await page.waitForTimeout(300);
  await page.screenshot({ path: out, omitBackground: !bg });
  await browser.close();
})();
