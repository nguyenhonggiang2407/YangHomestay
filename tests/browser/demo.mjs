import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const base = new URL(process.env.QA_BASE_URL || 'http://127.0.0.1:18778');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Local demonstration only.');
const output = path.resolve(import.meta.dirname, '../../docs/screenshots/immersive/after');
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: base.href, viewport: { width: 1440, height: 900 }, recordVideo: { dir: output, size: { width: 1440, height: 900 } } });
const page = await context.newPage();
const video = page.video();
try {
  await page.goto('/customer/');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1600);
  await page.locator('#districts').scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await page.goto('/customer/homestays.html?district=' + encodeURIComponent('Tây Hồ'));
  await expect(page.locator('#results .card').first()).toBeVisible();
  await page.waitForTimeout(800);
  await page.goto('/customer/unit-detail.html?id=1');
  await page.locator('.gallery-open').click();
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.goto('/customer/yangmatch.html');
  for (const [question, value] of [['district', 'Tây Hồ'], ['q4', '0'], ['q1', 'couple'], ['q3', 'workspace'], ['q2', 'quiet']]) {
    await page.locator(`[data-q="${question}"] [data-val="${value}"]`).click();
    await page.waitForTimeout(500);
    await page.locator('#q-next').click();
  }
  await expect(page.locator('#results .card').first()).toBeVisible();
  await page.waitForTimeout(1100);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/customer/');
  await page.waitForLoadState('networkidle');
  await page.locator('#hamburger').click();
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await page.goto('/customer/homestays.html');
  await page.locator('#filter-open').click();
  await page.waitForTimeout(900);
} finally {
  await context.close();
  await video.saveAs(path.join(output, 'public-ui-demo.webm'));
  await fs.unlink(await video.path());
  await browser.close();
}
console.log('Recorded real local public UI: home, search, gallery, YangMatch and mobile. No production writes; authenticated dashboards are outside this video.');
