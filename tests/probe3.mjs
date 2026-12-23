import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox']});
const page = await browser.newPage();
await page.setViewport({width:1440,height:900});
await page.goto(process.argv[2] || 'https://markandey.github.io/clock-studio/', {waitUntil:'networkidle0'});
const out=[];
for (const i of [3,4,5,11]) for (const fmt of ['both','24','12']) {
  await page.evaluate((i,fmt)=>{const C=window.ClockStudio; C.showFace(i); C.setTestHMS(22,10,30); C.state.playing=false; C.setFmt(fmt);}, i, fmt);
  await new Promise(r=>setTimeout(r,900));
  const txt = await page.evaluate(()=>{
    const f=document.querySelector('.face');
    const flip=[...f.querySelectorAll('.flip-digit')].map(d=>d.querySelector('.fd-half.top span').textContent).join('');
    const nixie=[...f.querySelectorAll('.nixie-tube')].map(t=>[...t.querySelectorAll('span')].findIndex(s=>s.classList.contains('on'))).join('');
    const led=[...f.querySelectorAll('.led-digit')].length;
    return {text:f.innerText.replace(/\s+/g,' '), flip, nixie, html: f.querySelector('.neon-time') ? f.querySelector('.neon-time').textContent : ''};
  });
  out.push(i+' '+fmt+' '+JSON.stringify(txt));
  await page.screenshot({path:'tests/artifacts/live-fmt-'+i+'-'+fmt+'.png'});
}
console.log(out.join('\n'));
await browser.close();
