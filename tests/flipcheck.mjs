import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox']});
const page = await browser.newPage();
await page.setViewport({width:1440,height:900});
await page.goto((process.argv[2] || 'http://localhost:8765/clock-studio/') + '?nocache=' + Date.now(), {waitUntil:'networkidle0'});
const read = () => page.evaluate(()=>[...document.querySelectorAll('.flip-digit')].map(d=>{const t=d.querySelector('.fd-half.top span').textContent, b=d.querySelector('.fd-half.bottom span').textContent; return t===b?t:t+'/'+b;}).join(''));
await page.evaluate(()=>{const C=window.ClockStudio; C.showFace(3); C.setFmt('both'); C.setTestHMS(22,10,30); C.state.playing=false;});
await new Promise(r=>setTimeout(r,1200));
console.log('both paused', await read());
await page.evaluate(()=>{window.ClockStudio.setSpeed(600); window.ClockStudio.state.playing=true;});
await new Promise(r=>setTimeout(r,3000));
await page.evaluate(()=>{window.ClockStudio.state.playing=false;});
await new Promise(r=>setTimeout(r,1500));
console.log('after 600x', await read(), await page.evaluate(()=>window.ClockStudio.hms()));
for (const f of ['24','12','both','24','both']) { await page.evaluate(f=>window.ClockStudio.setFmt(f), f); await new Promise(r=>setTimeout(r,80)); }
await new Promise(r=>setTimeout(r,1500));
console.log('after toggles', await read(), await page.evaluate(()=>window.ClockStudio.hms()));
// live mode, normal ticking across a few seconds
await page.evaluate(()=>{window.ClockStudio.backToLive();});
await new Promise(r=>setTimeout(r,3500));
console.log('live', await read(), await page.evaluate(()=>window.ClockStudio.hms()));
await page.screenshot({path:'tests/artifacts/flip-fixed.png'});
await browser.close();
