import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:8788/';
const prefix = process.argv[3] || 'frosted3';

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

const info = await page.evaluate(() => {
  const faceIdx = window.ClockStudio.FACES.findIndex(f => f.id === 'frosted-marker');
  const frosted = window.CLOCK_FACE_FROSTED;
  const counts = { sit: 0, walk: 0, move: 0 };
  const sample = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m++) {
      const p = frosted.getMinutePlan(h, m);
      counts[p.mode]++;
      if (h === 10 && m < 30) {
        sample.push({ hm: `10:${String(m).padStart(2, '0')}`, mode: p.mode, sx0: p.stoolXStart, sx1: p.stoolXEnd });
      }
    }
  }
  return {
    gsapVersion: window.gsap ? window.gsap.version : null,
    faceCount: window.ClockStudio.FACES.length,
    faceIdx,
    counts,
    sample,
  };
});

console.log('INFO:', JSON.stringify({ gsapVersion: info.gsapVersion, faceCount: info.faceCount, faceIdx: info.faceIdx, counts: info.counts }));
console.log('10:00-10:29 SAMPLE:', JSON.stringify(info.sample));

// Pick showcase minutes cleanly from 10:00..10:29
const walkMin = info.sample.find(x => x.mode === 'walk');
const moveMin = info.sample.find(x => x.mode === 'move' && x.sx1 !== 500);
const sitNonCenter = info.sample.find(x => x.mode === 'sit' && x.sx0 !== 500) || moveMin;

console.log('SELECTED:', { walkMin, moveMin, sitNonCenter });

// Wait for all frosted WebP sprites to decode
await page.evaluate(() => new Promise(r => setTimeout(r, 600)));

async function snap(name, h, m, s, vp) {
  if (vp) await page.setViewport(vp);
  await page.evaluate((idx, h, m, s) => {
    window.ClockStudio.showFace(idx);
    window.ClockStudio.setTestHMS(h, m, s);
    window.ClockStudio.state.playing = false;
  }, info.faceIdx, h, m, s);
  await new Promise(r => setTimeout(r, 450));
  const out = `tests/artifacts/${prefix}-${name}.png`;
  await page.screenshot({ path: out });
  console.log('SAVED:', out);
}

const parseM = (x) => Number(x.hm.split(':')[1]);

await snap('walk', 10, parseM(walkMin), 18, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('carry', 10, parseM(moveMin), 10, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('sit-new', 10, parseM(moveMin), 26, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('wipe-with-stool', 10, parseM(moveMin), 50, { width: 1440, height: 900, deviceScaleFactor: 1 });
await snap('mobile', 10, parseM(walkMin), 18, { width: 390, height: 844, deviceScaleFactor: 2 });

// Verify zero stool swinging while seated (compare lower half of canvas at :22 vs :26 vs :30)
const stoolDiff = await page.evaluate(async (idx, m) => {
  window.ClockStudio.showFace(idx);
  window.ClockStudio.state.playing = false;
  const grabLower = async (s) => {
    window.ClockStudio.setTestHMS(10, m, s);
    await new Promise(r => setTimeout(r, 120));
    const c = document.querySelector('#faceHost canvas');
    const ctx = c.getContext('2d');
    // Sample lower stool leg band (y = 70%..86% of canvas height)
    const y0 = Math.floor(c.height * 0.70);
    const h = Math.floor(c.height * 0.16);
    return ctx.getImageData(0, y0, c.width, h).data;
  };
  const d1 = await grabLower(22);
  const d2 = await grabLower(26);
  let maxDiff = 0;
  for (let i = 0; i < d1.length; i++) {
    const diff = Math.abs(d1[i] - d2[i]);
    if (diff > maxDiff) maxDiff = diff;
  }
  return maxDiff;
}, info.faceIdx, parseM(moveMin));
console.log('SEATED_STOOL_MAX_PIXEL_DIFF (expect 0):', stoolDiff);

console.log('ERRORS:', JSON.stringify(errors));
await browser.close();
