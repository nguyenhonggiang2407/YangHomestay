/* Private, real PHP/PostgREST design acceptance. Never writes screenshots into Git. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const root = path.resolve(__dirname, '../..');
const base = new URL(process.env.YANG_PRESERVE_BASE_URL || 'https://refuse.invalid');
const phase = process.env.YANG_PRESERVE_PHASE || 'after';
const output = path.resolve(process.env.YANG_PRESERVE_OUTPUT || root);
if (process.env.YANG_PRESERVE_LOCAL !== '1' || base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password ||
    !['before', 'after'].includes(phase) || !path.relative(root, output).startsWith('..'))
  throw Error('Requires an explicitly opted-in loopback fixture and private output outside the repository.');
const photoManifest = require('../../ORIGINAL_ASSETS_MANIFEST.json');
function collectPhotos(value, result = new Set()) {
  if (!value || typeof value !== 'object') return result;
  if (typeof value.path === 'string' && /^assets\/images\/.+\.(jpe?g|webp)$/i.test(value.path)) result.add('/' + value.path);
  for (const item of Object.values(value)) if (typeof item === 'object') collectPhotos(item, result);
  return result;
}
const knownPhotos = collectPhotos(photoManifest);
const routes = [
  ['home', '/customer/index.html', '#featured-units .stay-card'],
  ['search', '/customer/homestays.html', '#results .card'],
  ['detail', '/customer/unit-detail.html?id=1', '#thumbs .thumb-btn'],
  ['yangmatch', '/customer/yangmatch.html', '.quiz-option'],
  ['login', '/customer/login.html', '#login-form'],
  ['register', '/customer/register.html', '#reg-form'],
  ['contact', '/customer/contact.html', 'form'],
];
(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const width of [1920, 1440, 768, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      for (const [name, route, populated] of routes) {
        const page = await context.newPage(), errors = [], failedResources = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('response', response => { if (response.status() >= 400 && /\.(js|css|woff2|webp|jpe?g)(\?|$)/.test(response.url())) failedResources.push({ url: response.url(), status: response.status() }); });
        try {
          const response = await page.goto(base.origin + route, { waitUntil: 'networkidle' });
          assert.equal(response.status(), 200);
          await page.locator(populated).first().waitFor({ state: 'visible' });
          await page.evaluate(() => document.fonts.ready);
          // Load actual offscreen photographs by using the page normally.
          for (const image of await page.locator('img').all()) if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
          await page.evaluate(() => scrollTo(0, 0));
          await page.waitForFunction(() => [...document.images].filter(img => img.getBoundingClientRect().width > 0).every(img => img.complete && img.naturalWidth > 0), null, { timeout:phase === 'before' ? 5000 : 30000 });
          const observed = await page.evaluate(() => {
            const css = getComputedStyle(document.body), hero = document.querySelector('.hero-media'), copy = document.querySelector('.hero-copy');
            const rect = element => { if (!element) return null; const r = element.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom }; };
            return { background:css.backgroundColor,font:css.fontFamily,primary:css.getPropertyValue('--primary').trim(),overflow:document.documentElement.scrollWidth > innerWidth + 1,
              notices:document.querySelectorAll('#portfolio-demo-notice').length,photo:rect(hero),copy:rect(copy),heroSrc:document.querySelector('.hero-bg')?.currentSrc,
              images:[...document.images].filter(img => img.getBoundingClientRect().width > 0).map(img => ({ src:img.currentSrc,loaded:img.complete && img.naturalWidth > 0,width:img.naturalWidth,height:img.naturalHeight })) };
          });
          assert.deepEqual(errors, []); assert.deepEqual(failedResources, []); assert.equal(observed.overflow, false);
          for (const img of observed.images) { assert.equal(img.loaded, true); assert.equal(knownPhotos.has(new URL(img.src).pathname), true, 'Unknown or non-photographic image: ' + img.src); }
          if (phase === 'after') {
            assert.equal(observed.notices, 0);
            assert.equal(observed.background, name === 'yangmatch' ? 'rgb(236, 238, 230)' : 'rgb(247, 245, 239)');
            assert.equal(observed.primary.toLowerCase(), '#315646');
            assert.match(observed.font, /Be Vietnam Pro/);
            assert.equal(await page.locator('body').getAttribute('data-preserve-design'), 'original-split');
            if (name === 'home') {
              assert.match(await page.locator('h1').textContent(), /Một góc Hà Nội/);
              assert.equal(new URL(observed.heroSrc).pathname, '/assets/images/homestays/hero-hanoi-boutique.jpg');
              assert.ok(width > 680 ? observed.photo.x >= observed.copy.right - 1 : observed.photo.y >= observed.copy.bottom - 1, 'Original split/stacked layout is preserved');
            }
          }
          const screenshot = `${name}-${width}.png`;
          await page.screenshot({ path: path.join(output, screenshot), fullPage: true });
          results.push({ name,width,populatedCount:await page.locator(populated).count(),...observed,screenshot,passed:true });
          console.log(`PASS ${phase} ${name} ${width}: populated content, original registered photographs, fonts and no overflow`);
        } catch (error) {
          await page.screenshot({ path:path.join(output,`${name}-${width}-failure.png`),fullPage:true }).catch(() => {});
          const diagnostics = await page.evaluate(() => [...document.images].map(img => ({ src:img.currentSrc || img.src,loaded:img.complete && img.naturalWidth > 0,width:img.getBoundingClientRect().width,height:img.getBoundingClientRect().height }))).catch(() => []);
          results.push({ name,width,passed:false,error:error.message,errors,failedResources,diagnostics,screenshot:`${name}-${width}-failure.png` });
          if (phase === 'after') throw error;
          console.warn(`OBSERVED baseline failure ${name} ${width}: ${error.message.split('\n')[0]}`);
        } finally { await page.close(); }
      }
      await context.close();
    }
  } finally {
    await fs.writeFile(path.join(output,'results.json'),JSON.stringify({ recordedAt:new Date().toISOString(),phase,base:base.origin,environment:'Disposable local PHP/PostgREST/PostgreSQL; private evidence; no cloud configuration',results },null,2));
    await browser.close();
  }
})().catch(error => { console.error(error);process.exitCode=1; });
