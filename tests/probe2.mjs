import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox']});
const page = await browser.newPage();
await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await page.goto('http://localhost:8765/clock-studio/', {waitUntil:'networkidle0'});
console.log(await page.evaluate(()=>{const b=document.getElementById('testBadge'); return getComputedStyle(b).top + ' ' + JSON.stringify(b.getBoundingClientRect()) + ' hud ' + JSON.stringify(document.getElementById('hud').getBoundingClientRect()) + ' sheets ' + [...document.styleSheets].map(s=>s.href).join(',')}));
await browser.close();
