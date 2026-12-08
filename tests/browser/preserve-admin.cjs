/* Genuine local portal acceptance and private video; no operational writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const root = path.resolve(__dirname,'../..');
const base = new URL(process.env.YANG_PRESERVE_BASE_URL || 'https://refuse.invalid');
const output = path.resolve(process.env.YANG_PRESERVE_OUTPUT || root);
if (process.env.YANG_PRESERVE_LOCAL !== '1' || base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password || !path.relative(root,output).startsWith('..'))
  throw Error('Requires opted-in loopback fixture and private output outside Git.');
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({headless:true}), results=[];
  try {
    for(const width of (process.env.YANG_PRESERVE_WIDTHS || '1920,1440,768,390').split(',').map(Number)) {
      const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce',recordVideo:width===1440?{dir:output,size:{width:1280,height:890}}:undefined});
      const page=await context.newPage(), errors=[], writes=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',request=>{if(request.method()==='POST' && request.url().includes('/backend/api.php') && !/[?&]action=(?:login|logout)(?:&|$)/.test(request.url()))writes.push(request.url())});
      try {
        await page.goto(base.origin+'/admin/login.html');
        await page.locator('#identifier').fill('preserve-admin');
        await page.locator('#password').fill('Smoke fixture 7! no external account');
        await page.locator('#btn').click();
        await page.waitForURL('**/admin/index.html');
        await page.locator('.kpi .value').first().waitFor();
        const api=await (await context.request.get(base.origin+'/backend/api.php?action=dashboard')).json();
        assert.equal(api.success,true);assert.ok(api.data.units_total>=16);
        for(const [section,ready] of [['dashboard','.kpi'],['bookings','#b-table tbody tr'],['calendar','#cal-body table'],['units','table tbody tr']]) {
          if(section!=='dashboard') {
            if(width<=900 && await page.locator('#sidebar').evaluate(el=>el.getBoundingClientRect().right<=1))await page.locator('#menu-btn').click();
            await page.locator(`[data-sec="${section}"]`).click();
          }
          await page.locator('#content '+ready).first().waitFor();
          const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
          if(overflow) {
            const diagnostics=await page.evaluate(()=>[...document.querySelectorAll('body *')].map(el=>({tag:el.tagName,id:el.id,className:el.className,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width})).filter(el=>el.right>innerWidth+1).slice(0,18));
            await page.screenshot({path:path.join(output,`admin-${section}-${width}-failure.png`),fullPage:true});
            results.push({width,section,passed:false,overflow,diagnostics});
            console.log(JSON.stringify({width,section,overflow,diagnostics}));
          }
          assert.equal(overflow,false);
          await page.screenshot({path:path.join(output,`admin-${section}-${width}.png`),fullPage:true});
          if(width===1440)await page.waitForTimeout(850);
          results.push({width,section,populated:await page.locator('#content '+ready).count(),passed:true});
        }
        assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
        console.log(`PASS admin ${width}: real login, populated dashboard/bookings/calendar/units; read-only`);
      } finally {
        const video=page.video();await context.close();
        if(video)await fs.copyFile(await video.path(),path.join(output,'YangHomestay-restored-admin.webm'));
      }
    }
  } finally {
    await browser.close();
    await fs.writeFile(path.join(output,'results.json'),JSON.stringify({recordedAt:new Date().toISOString(),base:base.origin,environment:'Synthetic local PHP/PostgREST fixture; no cloud data; no operational writes',results},null,2));
  }
})().catch(e=>{console.error(e);process.exitCode=1});
