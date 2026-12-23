// End-to-end checks for Clock Studio. Usage: node tests/e2e.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:8765/clock-studio/';
const out = 'tests/artifacts';
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, pass: !!cond, detail }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const viewports = {
  'phone-portrait-390x844': { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'phone-landscape-844x390': { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'tablet-820x1180': { width: 820, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'desktop-1440x900': { width: 1440, height: 900 },
  'ultrawide-2560x1080': { width: 2560, height: 1080 },
};

async function newPage(vp) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('http ' + r.status() + ' ' + r.url()); });
  page.errors = errors;
  return page;
}

// ---------- layout across viewports, all faces ----------
for (const [vpName, vp] of Object.entries(viewports)) {
  const page = await newPage(vp);
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const C = window.ClockStudio; C.setFmt('both'); C.setTestHMS(10, 10, 30); C.state.playing = false; });
  const n = await page.evaluate(() => window.ClockStudio.FACES.length);
  let problems = [];
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => window.ClockStudio.showFace(i), i);
    await sleep(350);
    const chk = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight;
      const de = document.documentElement;
      const issues = [];
      if (de.scrollWidth > W || de.scrollHeight > H || document.body.scrollWidth > W) issues.push('page scrolls');
      const vis = (e) => e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
      // HUD controls inside viewport
      document.querySelectorAll('#hud button, #hud .seg').forEach((b) => {
        if (!vis(b)) return;
        const r = b.getBoundingClientRect();
        if (r.left < -0.5 || r.right > W + 0.5 || r.top < -0.5 || r.bottom > H + 0.5) issues.push('hud clipped: ' + (b.id || b.className || b.textContent));
      });
      // HUD groups must not overlap
      const a = document.querySelector('.hud-left').getBoundingClientRect(), c = document.querySelector('.hud-right').getBoundingClientRect();
      const overlap = !(a.right <= c.left || c.right <= a.left || a.bottom <= c.top || c.bottom <= a.top);
      if (overlap) issues.push('hud groups overlap');
      // face content inside viewport
      const face = document.querySelector('.face');
      face.querySelectorAll('svg, .flip-digit, .nixie-tube, .led-digit, .ed-num, .word-grid, .bin-cell, .neon-time').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) issues.push('face element clipped: ' + (e.getAttribute('class') || e.tagName));
      });
      const ro = document.getElementById('readout');
      if (vis(ro)) { const r = ro.getBoundingClientRect(); if (r.bottom > H + 1 || r.left < -1) issues.push('readout clipped'); }
      return { face: document.body.dataset.face, issues: [...new Set(issues)] };
    });
    if (chk.issues.length) problems.push(chk.face + ': ' + chk.issues.join(', '));
    await page.screenshot({ path: out + '/' + vpName + '-' + String(i).padStart(2, '0') + '-' + chk.face + '.png' });
  }
  ok(vpName + ': ' + n + ' faces fit without scroll/clipping', problems.length === 0, problems.join(' | '));
  // tester + picker open
  await page.click('#testBtn'); await sleep(300);
  const tOk = await page.evaluate(() => { const r = document.getElementById('tester').getBoundingClientRect(); return !document.getElementById('tester').hidden && r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5; });
  await page.screenshot({ path: out + '/' + vpName + '-tester.png' });
  ok(vpName + ': tester panel fully visible', tOk);
  await page.evaluate(() => { document.getElementById('tester').hidden = true; });
  await page.click('#faceBtn'); await sleep(300);
  const pOk = await page.evaluate(() => { const p = document.getElementById('picker'); const r = p.getBoundingClientRect(); return !p.hidden && p.querySelectorAll('.pick').length === window.ClockStudio.FACES.length && r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; });
  await page.screenshot({ path: out + '/' + vpName + '-picker.png' });
  ok(vpName + ': face picker fully visible with all faces', pOk);
  ok(vpName + ': no console/page/network errors', page.errors.length === 0, page.errors.join(' | '));
  await page.close();
}

// ---------- functional checks (desktop) ----------
const page = await newPage(viewports['desktop-1440x900']);
await page.goto(base, { waitUntil: 'networkidle0' });
const names = await page.evaluate(() => window.ClockStudio.FACES.map((f) => f.name));
ok('13 faces registered', names.length === 13, names.join(', '));

// live clock accuracy
const live = await page.evaluate(() => ({ hms: window.ClockStudio.hms(), mode: window.ClockStudio.state.mode }));
const now = new Date();
ok('starts in Live mode showing current time', live.mode === 'live' && live.hms.slice(0, 5) === String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), live.hms);

// formats
const fmtText = async () => page.evaluate(() => { const r = document.getElementById('readout'); return { p: r.querySelector('.ro-primary').textContent, s: r.querySelector('.ro-secondary').hidden ? null : r.querySelector('.ro-secondary').textContent, fmt: window.ClockStudio.state.fmt }; });
await page.evaluate(() => { window.ClockStudio.showFace(0); window.ClockStudio.setTestHMS(22, 10, 30); window.ClockStudio.state.playing = false; });
await sleep(200);
await page.evaluate(() => window.ClockStudio.setFmt('both')); await sleep(100);
let ft = await fmtText();
ok('Both mode: readout shows 12h and 24h', /10:10:30 PM/.test(ft.p) && /22:10:30/.test(ft.s || ''), JSON.stringify(ft));
await page.click('#fmtToggle button[data-fmt="12"]'); await sleep(100);
ft = await fmtText();
ok('12H mode: only 12h shown', /10:10:30 PM/.test(ft.p) && ft.s === null, JSON.stringify(ft));
await page.click('#fmtToggle button[data-fmt="24"]'); await sleep(100);
ft = await fmtText();
ok('24H mode: only 24h shown', /22:10:30/.test(ft.p) && ft.s === null, JSON.stringify(ft));
// digital faces companion
for (const i of [3, 4, 5, 6, 11]) {
  await page.evaluate((i) => { window.ClockStudio.showFace(i); window.ClockStudio.setFmt('both'); }, i);
  await sleep(300);
  const txt = await page.evaluate(() => document.querySelector('.face').innerText.replace(/\s+/g, ' '));
  const nm = names[i];
  ok(nm + ': Both mode shows 12h and 24h', /10:10/.test(txt) && /22:10/.test(txt), txt);
  await page.evaluate(() => window.ClockStudio.setFmt('24')); await sleep(200);
  const txt24 = await page.evaluate(() => document.querySelector('.face').innerText.replace(/\s+/g, ' '));
  ok(nm + ': 24H mode primary is 24h', /22:10/.test(txt24), txt24);
  await page.screenshot({ path: out + '/fmt24-' + nm.replace(/\W+/g, '') + '.png' });
}
// persistence
await page.evaluate(() => { window.ClockStudio.setFmt('12'); window.ClockStudio.showFace(12); });
await page.reload({ waitUntil: 'networkidle0' }); await sleep(300);
const persisted = await page.evaluate(() => ({ fmt: window.ClockStudio.state.fmt, face: window.ClockStudio.state.face }));
ok('format + face persist across reload (localStorage)', persisted.fmt === '12' && persisted.face === 12, JSON.stringify(persisted));
await page.evaluate(() => window.ClockStudio.setFmt('both'));

// navigation: keyboard + buttons
await page.evaluate(() => window.ClockStudio.showFace(0));
await page.keyboard.press('ArrowRight'); await sleep(300);
let fi = await page.evaluate(() => window.ClockStudio.state.face);
await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await sleep(300);
let fi2 = await page.evaluate(() => window.ClockStudio.state.face);
ok('keyboard Left/Right switches faces (wraps)', fi === 1 && fi2 === 12, fi + ',' + fi2);
await page.click('#nextFace'); await sleep(200);
ok('next button switches face', (await page.evaluate(() => window.ClockStudio.state.face)) === 0);

// tester
await page.click('#testBtn'); await sleep(200);
ok('Test Time opens tester panel', await page.evaluate(() => !document.getElementById('tester').hidden));
const presetCount = await page.$$eval('#presets button', (b) => b.map((x) => x.dataset.preset));
ok('presets include 09:15:00 and the 9 required positions', ['09:15:00','10:10:30','12:00:00','00:00:00','03:15:45','06:30:00','08:45:15','11:59:55','23:59:55','18:28:48'].every((p) => presetCount.includes(p)), presetCount.join(' '));
await page.click('#presets button[data-preset="09:15:00"]'); await sleep(200);
let st = await page.evaluate(() => ({ hms: window.ClockStudio.hms(), mode: window.ClockStudio.state.mode, badge: !document.getElementById('testBadge').hidden }));
ok('preset 09:15:00 enters Test mode at 09:15:00 with badge', st.hms === '09:15:00' && st.mode === 'test' && st.badge, JSON.stringify(st));
for (const p of ['23:59:55', '00:00:00', '18:28:48']) {
  await page.click('#presets button[data-preset="' + p + '"]'); await sleep(100);
  ok('preset ' + p, (await page.evaluate(() => window.ClockStudio.hms())) === p);
}
// sliders
await page.evaluate(() => { const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; set('slH', 7); set('slM', 45); set('slS', 15); });
await sleep(100);
ok('sliders set 07:45:15', (await page.evaluate(() => window.ClockStudio.hms())) === '07:45:15', await page.evaluate(() => window.ClockStudio.hms()));
// direct input
await page.evaluate(() => { const e = document.getElementById('timeInput'); e.value = '18:28:48'; e.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(100);
ok('HH:MM:SS input sets 18:28:48', (await page.evaluate(() => window.ClockStudio.hms())) === '18:28:48');
// nudges
await page.click('[data-nudge="3600"]'); await page.click('[data-nudge="-60"]'); await sleep(100);
ok('nudge +1h, -1m -> 19:27:48', (await page.evaluate(() => window.ClockStudio.hms())) === '19:27:48', await page.evaluate(() => window.ClockStudio.hms()));
// pause / play / speed
await page.click('#presets button[data-preset="11:59:55"]');
await page.evaluate(() => { if (window.ClockStudio.state.playing) document.getElementById('playBtn').click(); });
await sleep(1200);
ok('Pause freezes test time', (await page.evaluate(() => window.ClockStudio.hms())) === '11:59:55');
await page.click('#speedSeg button[data-speed="60"]');
await page.click('#playBtn');
await sleep(1000);
const adv = await page.evaluate(() => window.ClockStudio.hms());
ok('Play at 60x advances ~60s in 1s (rollover 11:59:55 -> 12:00:5x)', /^12:00:5\d$/.test(adv) || /^12:01:0\d$/.test(adv), adv);
await page.screenshot({ path: out + '/tester-rollover.png' });
await page.click('#backLive'); await sleep(100);
st = await page.evaluate(() => ({ mode: window.ClockStudio.state.mode, badge: !document.getElementById('testBadge').hidden }));
ok('Back to Live returns to live mode and hides badge', st.mode === 'live' && !st.badge, JSON.stringify(st));

// zen
await page.evaluate(() => { document.getElementById('tester').hidden = true; });
await page.keyboard.press('z'); await sleep(300);
ok('Zen mode hides HUD', await page.evaluate(() => document.body.dataset.zen === '1' && getComputedStyle(document.getElementById('hud')).opacity === '0'));
await page.screenshot({ path: out + '/zen-mode.png' });
await page.keyboard.press('Escape'); await sleep(200);
ok('Escape exits Zen mode', await page.evaluate(() => document.body.dataset.zen === '0'));
ok('Fullscreen button present', await page.evaluate(() => !!document.getElementById('fsBtn')));

// swipe (touch emulation via pointer events)
await page.evaluate(() => window.ClockStudio.showFace(0));
const stage = await page.$('#stage');
const box = await stage.boundingBox();
await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 8 });
await page.mouse.up(); await sleep(300);
ok('swipe left goes to next face', (await page.evaluate(() => window.ClockStudio.state.face)) === 1);

// binary guides toggle
await page.evaluate(() => window.ClockStudio.showFace(9)); await sleep(300);
const g1 = await page.evaluate(() => document.querySelectorAll('.bin-guide').length);
await page.click('.bin-toggle'); await sleep(200);
const g2 = await page.evaluate(() => document.querySelectorAll('.bin-guide').length);
ok('Binary guides toggle', g1 !== g2, g1 + ' -> ' + g2);
await page.click('.bin-toggle');

// word clock phrase
await page.evaluate(() => { window.ClockStudio.showFace(7); window.ClockStudio.setTestHMS(10, 10, 0); }); await sleep(200);
const phrase = await page.evaluate(() => document.querySelector('.word-grid').getAttribute('aria-label'));
ok('Word clock spells IT IS TEN PAST TEN at 10:10', phrase === 'IT IS TEN PAST TEN', phrase);
await page.evaluate(() => window.ClockStudio.setTestHMS(9, 17, 0)); await sleep(200);
const phrase2 = await page.evaluate(() => document.querySelector('.word-grid').getAttribute('aria-label') + ' dots=' + document.querySelectorAll('.word-dot.on').length);
ok('Word clock at 9:17 = QUARTER PAST NINE + 2 dots', phrase2 === 'IT IS QUARTER PAST NINE dots=2', phrase2);

// manifest + SW
const man = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const r = await fetch(l.href); return { href: l.href, status: r.status, json: await r.json() }; });
const mj = man.json;
ok('manifest served & valid', man.status === 200 && mj.start_url === './' && mj.scope === './' && mj.display === 'standalone' && mj.theme_color && mj.background_color, man.href);
const iconSrcs = mj.icons.map((i) => i.sizes + ':' + (i.purpose || 'any'));
const iconChecks = await Promise.all(mj.icons.map(async (i) => { const r = await fetch(new URL(i.src, man.href)); return r.status; }));
ok('manifest icons (192, 512, maskable) all 200', iconChecks.every((s) => s === 200) && iconSrcs.some((s) => s.startsWith('192')) && iconSrcs.some((s) => s.startsWith('512')) && mj.icons.some((i) => i.purpose === 'maskable'), iconSrcs.join(' '));
await sleep(1000);
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); const keys = await caches.keys(); const c = keys.length ? await caches.open(keys[0]) : null; const cached = c ? (await c.keys()).map((k) => new URL(k.url).pathname) : []; return { scope: r && r.scope, state: r && r.active && r.active.state, keys, cached }; });
ok('service worker active with subpath scope', sw.state === 'activated' && sw.scope.endsWith('/clock-studio/'), JSON.stringify({ scope: sw.scope, state: sw.state }));
const need = ['css/app.css', 'js/app.js', 'js/faces.js', 'manifest.webmanifest', 'fonts/anton.woff', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
ok('precache contains all app assets', need.every((n) => sw.cached.some((c) => c.endsWith('/clock-studio/' + n))) && sw.cached.some((c) => c.endsWith('/clock-studio/')), sw.cached.length + ' entries');

// offline
await page.setOfflineMode(true);
await page.reload({ waitUntil: 'networkidle0' }).catch((e) => page.errors.push('offline reload: ' + e.message));
await sleep(800);
const off = await page.evaluate(() => ({ faces: window.ClockStudio && window.ClockStudio.FACES.length, rendered: !!document.querySelector('.face svg, .face div'), font: document.fonts.check('16px Anton') }));
await page.evaluate(() => { window.ClockStudio.showFace(6); }); await sleep(300);
await page.screenshot({ path: out + '/offline-reload.png' });
ok('app reloads and renders offline (fonts available)', off.faces === 13 && off.rendered && off.font, JSON.stringify(off));
await page.setOfflineMode(false);
ok('functional: no console/page errors', page.errors.filter((e) => !/favicon/.test(e)).length === 0, page.errors.join(' | '));
await browser.close();
const failed = results.filter((r) => !r.pass);
console.log('\nSUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
fs.writeFileSync(out + '/e2e-results.json', JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
