import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox']});
const page = await browser.newPage();
await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await page.goto('http://localhost:8765/clock-studio/', {waitUntil:'networkidle0'});
await page.evaluate(()=>{ window.ClockStudio.showFace(6); window.ClockStudio.setTestHMS(10,10,30); window.ClockStudio.state.playing=false; });
await new Promise(r=>setTimeout(r,500));
console.log(await page.evaluate(()=>{ const w=document.querySelector('.ed-wrap'); return [...w.children].map(c=>c.className+' '+JSON.stringify(c.getBoundingClientRect())+' fs='+getComputedStyle(c).fontSize+' '+c.outerHTML.slice(0,200)).join('\n') + '\n hudR ' + JSON.stringify(document.querySelector('.hud-right').getBoundingClientRect()) + ' hudL '+ JSON.stringify(document.querySelector('.hud-left').getBoundingClientRect()); }));
await browser.close();
