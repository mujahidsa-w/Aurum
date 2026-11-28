const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [,, scale = '1', out = 'preview.png', pdf] = process.argv;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 3000, height: 1000 }, deviceScaleFactor: Number(scale) });
  await page.goto('file://' + path.resolve('billboard.html') + (process.env.ARROW ? '#' + process.env.ARROW : ''));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  // report text box geometry for layout checks
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.kicker,.headline,.sub,.services,.footer,.promise,.call,.svc .lbl')].map(e => {
    const r = e.getBoundingClientRect(); return `${e.className.padEnd(10)} x=${Math.round(r.left)}..${Math.round(r.right)} y=${Math.round(r.top)}..${Math.round(r.bottom)}`; }));
  console.log(boxes.join('\n'));
  const fontsOk = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.weight + ':' + f.unicodeRange.slice(0,8)).join(' '));
  console.log('fonts loaded:', fontsOk);
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 3000, height: 1000 } });
  if (pdf) await page.pdf({ path: pdf, width: '3000px', height: '1000px', printBackground: true, pageRanges: '1' });
  await browser.close();
})();
