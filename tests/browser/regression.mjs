import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { chromium, firefox, webkit, expect } from '@playwright/test';

const base = new URL(process.env.QA_BASE_URL || 'http://127.0.0.1:18778');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Writes are restricted to the isolated local QA database.');
const output = path.resolve(process.env.YANGHOMESTAY_BROWSER_OUTPUT || path.join(os.tmpdir(), 'yang-browser-regression'));
const screenshots = path.join(output, 'screenshots');
await fs.mkdir(output, { recursive: true });
await fs.mkdir(screenshots, { recursive: true });
const observations = [];
const arrival = new Date(Date.now() + 43 * 86400000).toISOString().slice(0, 10);
const departure = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);

async function context(browser, options = {}) {
  return browser.newContext({ baseURL: base.href, viewport: { width: 390, height: 844 }, ...options });
}
function watch(page) {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === base.origin && /\.(?:js|css|woff2?|webp|jpe?g|png|svg)$/.test(url.pathname) && response.status() >= 400) {
      problems.push(`Static resource ${response.status()}: ${url.pathname}`);
    }
  });
  return problems;
}
async function api(ctx, action, payload) {
  const uri = '/backend/customer-api.php?action=' + encodeURIComponent(action);
  if (payload === undefined) return (await ctx.request.get(uri)).json();
  const csrf = await (await ctx.request.get('/backend/customer-api.php?action=get-csrf')).json();
  return (await ctx.request.post(uri, { data: payload, headers: { 'X-CSRF-Token': csrf.data.token } })).json();
}
async function settled(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

await test('real customer UI: register, login, favorite, quote, one booking submission, history and cancellation', async () => {
  const browser = await chromium.launch();
  const ctx = await context(browser, { viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  const problems = watch(page);
  const email = `browser-${Date.now()}@example.test`;
  let bookingId;
  try {
    await page.goto('/customer/register.html');
    await page.locator('#full_name').fill('Khách Kiểm Thử');
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('0900000000');
    await page.locator('#password').fill('Only-Local-QA-123');
    await page.locator('#confirm_password').fill('Only-Local-QA-123');
    await page.locator('#btn').click();
    await page.waitForURL('**/login.html');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('Only-Local-QA-123');
    await page.locator('#btn').click();
    await page.waitForURL('**/index.html');
    assert.equal((await api(ctx, 'check-auth')).authenticated, true);
    const heart = page.locator('.heart-btn').first();
    await expect(heart).toBeVisible();
    const favoriteUnit = Number(await heart.getAttribute('data-unit'));
    const favoriteResponse = page.waitForResponse(response => response.url().includes('action=add-favorite'));
    await heart.click();
    assert.equal((await (await favoriteResponse).json()).success, true);
    await page.goto('/customer/favorites.html');
    await expect(page.locator(`a[href="unit-detail.html?id=${favoriteUnit}"]`).first()).toBeVisible();

    await page.goto('/customer/unit-detail.html?id=1');
    await expect(page.locator('#u-name')).not.toHaveText('Đang tải…');
    await page.locator('#bk-checkin').fill(arrival);
    await page.locator('#bk-checkout').fill(departure);
    await page.locator('#bk-guests').selectOption('2');
    await expect(page.locator('#bk-submit')).toBeEnabled({ timeout: 15000 });
    const quote = await (await ctx.request.get(`/backend/customer-api.php?action=booking-quote&unit_id=1&check_in=${arrival}&check_out=${departure}&guests=2`)).json();
    assert.equal(quote.success, true);
    let writes = 0;
    page.on('request', request => { if (request.method() === 'POST' && request.url().includes('action=create-booking')) writes++; });
    // Capture the real upstream body before receipt navigation can evict it
    // from the browser's network resources.
    let created;
    await page.route('**/backend/customer-api.php?action=create-booking', async route => {
      const response = await route.fetch();
      created = await response.json();
      await route.fulfill({ response });
    });
    const createdResponse = page.waitForResponse(response => response.url().includes('action=create-booking'));
    await page.locator('#bk-submit').dblclick();
    await createdResponse;
    assert.equal(created.success, true);
    bookingId = created.data.id;
    assert.equal(created.data.total_amount, quote.data.total_amount);
    await page.waitForURL('**/booking-success.html?**');
    await expect(page.locator('#booking-summary')).toBeVisible();
    await expect(page.locator('#success-mark')).toBeVisible();
    await expect(page.locator('#s-ref')).toHaveText(created.data.booking_reference);
    assert.equal(writes, 1, 'Rapid repeated clicks must submit one request.');
    await page.goto('/customer/bookings.html');
    const cancel = page.locator(`[data-act="cancel"][data-id="${bookingId}"]`);
    await expect(cancel).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    const cancelledResponse = page.waitForResponse(response => response.url().includes('action=cancel-booking'));
    await cancel.click();
    assert.equal((await (await cancelledResponse).json()).success, true);
    await expect(page.locator('.status-cancelled')).toBeVisible();
    assert.equal((await api(ctx, 'my-bookings')).data.find(booking => booking.id === bookingId).status, 'cancelled');
    await page.goto(`/customer/booking-success.html?id=${bookingId}`);
    await expect(page.locator('#booking-summary')).toBeVisible();
    await expect(page.locator('#success-mark')).not.toBeVisible();
    await expect(page.locator('#success-status')).toContainText('Đã hủy');
    assert.deepEqual(problems, []);
    observations.push({ name: 'customer-ui-flow', passed: true, bookingId, total: created.data.total_amount, requests: writes, data: 'fictional local account; booking cancelled' });
  } finally {
    if (bookingId) await api(ctx, 'cancel-booking', { id: bookingId }).catch(() => {});
    await browser.close();
  }
});

for (const [engine, launcher] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  await test(`${engine}: mobile menu, filter dialog, gallery and district-aware YangMatch with reduced motion`, async () => {
    const browser = await launcher.launch();
    const ctx = await context(browser, { reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const problems = watch(page);
    try {
      await page.goto('/customer/');
      await settled(page);
      await expect(page.locator('#hamburger span').first()).toBeVisible();
      await page.locator('#hamburger').click();
      await expect(page.locator('#hamburger')).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(page.locator('#hamburger')).toBeFocused();
      await expect(page.locator('#hamburger')).toHaveAttribute('aria-expanded', 'false');

      await page.goto('/customer/homestays.html');
      await page.locator('#filter-open').click();
      const drawer = page.getByRole('dialog', { name: 'Bộ lọc', exact: true });
      await expect(drawer).toBeVisible();
      await page.locator('#f-max').fill('1');
      await page.locator('#btn-apply').click();
      await expect(drawer).not.toBeVisible();
      await expect(page.locator('#empty-clear')).toBeVisible();
      await page.locator('#empty-clear').click();
      await expect(page.locator('#results .card').first()).toBeVisible();
      await page.locator('#filter-open').click();
      await page.keyboard.press('Escape');
      await expect(page.locator('#filter-open')).toBeFocused();

      await page.goto('/customer/unit-detail.html?id=1');
      const opener = page.locator('.gallery-open');
      await expect(opener).toBeVisible();
      await opener.click();
      const gallery = page.getByRole('dialog', { name: 'Bộ ảnh homestay', exact: true });
      await expect(gallery).toBeVisible();
      const firstCount = await page.locator('#viewer-count').innerText();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('#viewer-count')).not.toHaveText(firstCount);
      await gallery.getByRole('button', { name: 'Phóng to', exact: true }).click();
      await expect(gallery.getByRole('button', { name: 'Thu gọn', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(gallery).not.toBeVisible();
      await expect(opener).toBeFocused();

      await page.goto('/customer/yangmatch.html');
      await page.locator('[data-q="district"] [data-val="Tây Hồ"]').click();
      await expect(page.locator('#quiz-progress-label')).toHaveText('1 / 6');
      await page.locator('#q-next').click();
      await page.locator('[data-q="q4"] [data-val="0"]').click();
      await page.locator('#q-next').click();
      await page.locator('[data-q="q1"] [data-val="couple"]').click();
      await page.locator('#q-next').click();
      await page.locator('[data-q="q3"] [data-val="workspace"]').click();
      await page.locator('#q-next').click();
      await page.locator('[data-q="q2"] [data-val="quiet"]').click();
      const capabilities = (await api(ctx, 'get-csrf')).data?.capabilities || {};
      const staySearch = capabilities.yangmatch_stay_search === true;
      if (process.env.YANGHOMESTAY_TEST_BACKEND === 'java') assert.equal(staySearch, true, 'Java preview must retain trip-aware YangMatch');
      // PHP and Java advertise their supported recommendation contract.
      // Java must still exercise dates; PHP keeps its existing preference flow.
      if (staySearch) {
        await page.locator('#match-check-in').fill(arrival);
        await page.locator('#match-check-out').fill(departure);
      }
      const resultResponse = page.waitForResponse(response => response.url().includes('action=yangmatch') && response.request().method() === 'POST');
      await page.locator('#q-next').click();
      const result = await (await resultResponse).json();
      assert.equal(result.success, true);
      assert.ok(result.data.matches.length > 0);
      for (const match of result.data.matches) assert.equal(match.unit.property.district, 'Tây Hồ');
      await expect(page.locator('#results .card').first()).toBeVisible();
      await expect(page.locator('#quiz-progress-label')).toHaveText(/^6\s*\/\s*6/);
      assert.deepEqual(problems, []);
      observations.push({ name: `${engine}-dialogs-quiz-reduced-motion`, passed: true, matches: result.data.matches.length, staySearchAvailable: staySearch, tripDatesTested: staySearch });
    } catch (error) {
      const diagnostic = await page.evaluate(() => {
        const button = document.getElementById('hamburger');
        const rect = button?.getBoundingClientRect();
        const style = button && getComputedStyle(button);
        return { viewport: [innerWidth, innerHeight], readyState: document.readyState,
          fonts: document.fonts.status, button: rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
            display: style.display, visibility: style.visibility, opacity: style.opacity } };
      }).catch(() => ({}));
      observations.push({ name: `${engine}-dialogs-quiz-reduced-motion`, passed: false, error: error.message, diagnostic });
      await fs.writeFile(path.join(output, `browser-failure-${engine}.json`), JSON.stringify({ engine, error: error.message, diagnostic, problems }, null, 2));
      await page.screenshot({ path: path.join(screenshots, `browser-failure-${engine}.png`), timeout: 10000 }).catch(() => {});
      throw error;
    } finally { await browser.close(); }
  });
}

await test('booking receipt never claims success for an absent or inaccessible booking', async () => {
  const browser = await chromium.launch();
  const ctx = await context(browser);
  const page = await ctx.newPage();
  try {
    for (const suffix of ['', '?id=99999999&ref=UNVERIFIED']) {
      await page.goto('/customer/booking-success.html' + suffix);
      await expect(page.locator('#success-title')).toHaveText('Chưa xác minh được yêu cầu');
      await expect(page.locator('#success-mark')).not.toBeVisible();
      await expect(page.locator('#booking-summary')).not.toBeVisible();
    }
    observations.push({ name: 'receipt-negative-cases', passed: true, cases: ['missing ID', 'inaccessible ID'] });
  } finally { await browser.close(); }
});

await test('search recovers from a real transport failure; missing GSAP preserves content and navigation', async () => {
  const browser = await chromium.launch();
  const ctx = await context(browser);
  const page = await ctx.newPage();
  try {
    const failure = async route => new URL(route.request().url()).searchParams.get('action') === 'units' ? route.abort('failed') : route.continue();
    await page.route('**/backend/customer-api.php?**', failure);
    await page.goto('/customer/homestays.html');
    await expect(page.locator('#results-retry')).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'search-network-error-390.png'), fullPage: true });
    await page.unroute('**/backend/customer-api.php?**', failure);
    await page.locator('#results-retry').click();
    await expect(page.locator('#results .card').first()).toBeVisible();
    let blockedLibraries = 0;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.route('**/assets/js/vendor/**', route => { blockedLibraries++; return route.abort('failed'); });
    await page.goto('/customer/');
    await expect(page.locator('h1')).toBeVisible();
    await expect.poll(() => blockedLibraries, { timeout: 15000 }).toBeGreaterThan(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#hamburger').click();
    await expect(page.locator('#main-nav')).toBeVisible();
    await page.getByRole('link', { name: 'Homestay', exact: true }).first().click();
    await page.waitForURL('**/homestays.html');
    await expect(page.locator('#results .card').first()).toBeVisible();
    observations.push({ name: 'transport-retry-and-missing-gsap', passed: true, note: 'Only failed transports were injected; successful results came from the real local API.' });
  } finally { await browser.close(); }
});

await test('six-width layout matrix on four real customer pages', async () => {
  const browser = await chromium.launch();
  const failures = [];
  try {
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      const ctx = await context(browser, { viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      for (const [name, route] of [['home', '/customer/'], ['search', '/customer/homestays.html'], ['detail', '/customer/unit-detail.html?id=1'], ['yangmatch', '/customer/yangmatch.html']]) {
        const page = await ctx.newPage();
        const problems = watch(page);
        const response = await page.goto(route);
        await settled(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        const result = { name, width, status: response.status(), overflow, problems };
        observations.push(result);
        if (overflow || problems.length || response.status() !== 200) failures.push(result);
        if ([390, 1440].includes(width)) await page.screenshot({ path: path.join(screenshots, `${name}-${width}.png`), fullPage: true });
        await page.close();
      }
      await ctx.close();
    }
    assert.deepEqual(failures, []);
  } finally { await browser.close(); }
});

after(async () => {
  await fs.writeFile(path.join(output, 'browser-regression.json'), JSON.stringify({ testedAt: new Date().toISOString(), base: base.href, environment: 'Real local Java/PostgreSQL; no production writes; cross-engine and responsive checks run sequentially.', observations }, null, 2));
});
