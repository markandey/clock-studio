import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:8792/';
const prefix = process.argv[3] || 'frosted2';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox']
});
const errors = [];
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('requestfailed', r => errors.push('reqfail: ' + r.url()));
page.on('response', r => { if (r.status() >= 400) errors.push('http' + r.status() + ': ' + r.url()); });

await page.goto(base, { waitUntil: 'networkidle0' });
const faceCount = await page.evaluate(() => window.ClockStudio.FACES.length);
const faceIdx = await page.evaluate(() => window.ClockStudio.FACES.findIndex(f => f.id === 'frosted-marker'));
console.log('FACES:', faceCount, 'frostedIdx:', faceIdx);

// Wait a tick for all frosted WebP sprites to decode
await page.evaluate(() => new Promise(r => setTimeout(r, 400)));

async function snap(name, h, m, s, vp) {
  if (vp) await page.setViewport(vp);
  await page.evaluate((idx, h, m, s) => {
    window.ClockStudio.showFace(idx);
    window.ClockStudio.setTestHMS(h, m, s);
    window.ClockStudio.state.playing = false;
  }, faceIdx, h, m, s);
  await new Promise(r => setTimeout(r, 450));
  const out = `tests/artifacts/${prefix}-${name}.png`;
  await page.screenshot({ path: out });
  console.log('SAVED:', out);
}

await snap('sit-1010', 10, 10, 25, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('tiptoe-1200', 12, 0, 57, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('kneel-0630', 6, 30, 57, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('wipe-1010', 10, 10, 50, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('mobile', 6, 30, 57, { width: 390, height: 844, deviceScaleFactor: 2 });

console.log('ERRORS:', JSON.stringify(errors));
await browser.close();
