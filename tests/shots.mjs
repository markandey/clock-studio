import puppeteer from 'puppeteer-core';
const base = 'http://localhost:8765/clock-studio/';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox']});
const errors = [];
const vps = { portrait: {width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}, landscape:{width:844,height:390,deviceScaleFactor:2,isMobile:true,hasTouch:true}, desktop:{width:1440,height:900} };
const [vpName, faceArg, fmt='both', time='10:10:30'] = process.argv.slice(2);
const vp = vps[vpName];
const page = await browser.newPage();
await page.setViewport(vp);
page.on('console', m => { if (['error','warning'].includes(m.type())) errors.push(m.type()+': '+m.text()); });
page.on('pageerror', e => errors.push('pageerror: '+e.message));
page.on('requestfailed', r => errors.push('reqfail: '+r.url()));
await page.goto(base, {waitUntil:'networkidle0'});
await page.evaluate((fmt,time)=>{ window.ClockStudio.setFmt(fmt); const [h,m,s]=time.split(':').map(Number); window.ClockStudio.setTestHMS(h,m,s); window.ClockStudio.state.playing=false; }, fmt, time);
const faces = faceArg === 'all' ? [...Array(13).keys()] : faceArg.split(',').map(Number);
for (const i of faces) {
  await page.evaluate(i=>window.ClockStudio.showFace(i), i);
  await new Promise(r=>setTimeout(r,700));
  const info = await page.evaluate(()=>{
    const de=document.documentElement; 
    const host=document.getElementById('faceHost').getBoundingClientRect();
    return {face: document.body.dataset.face, scroll: de.scrollWidth>innerWidth || de.scrollHeight>innerHeight, host:[Math.round(host.width),Math.round(host.height)]};
  });
  await page.screenshot({path:`tests/artifacts/${vpName}-${fmt}-${String(i).padStart(2,'0')}-${info.face}.png`});
  console.log(JSON.stringify(info));
}
const sw = await page.evaluate(async()=>{ const r = await navigator.serviceWorker.getRegistration(); return r ? {scope:r.scope, active: !!r.active, state: r.active && r.active.state} : null; });
console.log('SW', JSON.stringify(sw));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
