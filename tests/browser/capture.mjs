import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || '@playwright/test');
const base = new URL(process.env.QA_BASE_URL || 'http://127.0.0.1:18778');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Local QA destinations only.');
const phase = process.argv[2] || 'before';
if (!['before', 'after'].includes(phase)) throw Error('Expected before or after');
const output = path.resolve(import.meta.dirname, '../../docs/screenshots/immersive', phase);
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const observations = [];
try {
  for (const [name, route, width] of [
    ['home-desktop', '/customer/', 1440], ['home-mobile', '/customer/', 390],
    ['search-desktop', '/customer/homestays.html', 1440],
    ['detail-desktop', '/customer/unit-detail.html?id=1', 1440],
    ['yangmatch-desktop', '/customer/yangmatch.html', 1440],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(new URL(route, base).href, { waitUntil: 'networkidle', timeout: 45000 });
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight && y < 50000; y += innerHeight) {
        scrollTo(0, y);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      await Promise.all([...document.images].filter(image => image.currentSrc || image.src)
        .map(image => image.decode().catch(() => {})));
      scrollTo(0, 0);
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const details = await page.evaluate(() => ({
      heading: document.querySelector('h1')?.innerText,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      images: [...document.images].filter(image => image.currentSrc || image.getAttribute('src'))
        .map(image => ({ alt: image.alt, loaded: image.complete && image.naturalWidth > 0 })),
    }));
    await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false });
    observations.push({ page: name, width, height: 1000, status: response.status(), ...details, errors });
    await context.close();
  }
} finally { await browser.close(); }
await fs.writeFile(path.join(output, 'observations.json'), JSON.stringify({
  capturedAt: new Date().toISOString(), base: base.href,
  note: 'Real local Java/PostgreSQL API; no response fixtures. Frontend source selected by the local QA launcher.',
  pages: observations,
}, null, 2));
console.log(JSON.stringify(observations.map(({ images, ...page }) => ({ ...page, imagesLoaded: images.filter(i => i.loaded).length, imagesTotal: images.length })), null, 2));
