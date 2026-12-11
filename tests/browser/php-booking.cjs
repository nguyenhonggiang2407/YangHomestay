/* Real PHP/PostgREST browser acceptance. Requires an explicitly opted-in disposable loopback stack. */
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('@playwright/test');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const base = new URL(process.env.YANGHOMESTAY_TEST_BASE_URL || 'https://refuse.invalid');
if (process.env.YANGHOMESTAY_BROWSER_SMOKE !== '1' || base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.username || base.password)
  throw new Error('Refusing browser writes outside the explicitly opted-in disposable loopback stack.');
const unit = Number(process.env.YANGHOMESTAY_TEST_UNIT_ID || 301);
const output = path.resolve(process.env.YANGHOMESTAY_BROWSER_OUTPUT || path.join(root, 'test-results/browser'));
const api = base.origin + '/backend/customer-api.php';
const engines = { chromium, firefox, webkit };
const engine = process.env.YANGHOMESTAY_TEST_BROWSER || 'chromium';
if (!engines[engine]) throw new Error('Unsupported browser engine');
const now = new Date();
function day(offset) { const d = new Date(now); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); }
async function post(request, action, data) {
  const csrf = await (await request.get(api + '?action=get-csrf')).json();
  return request.post(api + '?action=' + action, { data, headers: { 'X-CSRF-Token': csrf.data.token } });
}

async function checkRoomTakenWhileLoggingIn(browser, width, offset) {
  const guest = await browser.newContext({ viewport: { width, height: width > 1000 ? 1000 : 844 } });
  try {
    const other = await browser.newContext();
    try {
      const password = 'BrowserFixture@12345';
      const email = `room-race-guest-${crypto.randomUUID()}@example.invalid`;
      const otherEmail = `room-race-other-${crypto.randomUUID()}@example.invalid`;
      for (const [request, account, phone] of [
        [guest.request, email, '0900000002'],
        [other.request, otherEmail, '0900000003']
      ]) {
        const accountCreated = await post(request, 'register', { full_name: 'Room Race Fixture', email: account, phone, password, confirm_password: password });
        assert.equal(accountCreated.status(), 201);
      }
      assert.equal((await post(other.request, 'login', { email: otherEmail, password })).status(), 200);

      const page = await guest.newPage();
      const errors = [];
      let createPosts = 0;
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        if (request.method() === 'POST' && request.url() === api + '?action=create-booking') createPosts++;
      });
      await page.goto(base.origin + '/customer/unit-detail.html?id=' + unit);
      const checkIn = day(offset), checkOut = day(offset + 2);
      const submit = page.locator('#bk-submit');
      await page.locator('#bk-checkin').fill(checkIn);
      await page.locator('#bk-checkout').fill(checkOut);
      await page.locator('#bk-checkout').blur();
      await page.locator('#bk-avail.ok').waitFor();
      await submit.click();
      await page.waitForURL('**/login.html?**');
      assert.equal(createPosts, 0);

      // A separate account really commits a booking in the disposable database
      // while the first guest is on the login screen.
      const bookedResponse = await post(other.request, 'create-booking', {
        unit_id: unit, check_in: checkIn, check_out: checkOut, adults: 2,
        idempotency_key: crypto.randomUUID()
      });
      assert.equal(bookedResponse.status(), 201);
      const booked = (await bookedResponse.json()).data;
      assert.ok(booked.id);
      const otherHistory = await (await other.request.get(api + '?action=my-bookings')).json();
      assert.equal(otherHistory.success, true);
      assert.ok(otherHistory.data.some(booking => booking.id === booked.id));

      await page.locator('#email').fill(email);
      await page.locator('#password').fill(password);
      const availability = page.waitForResponse(response => {
        const url = new URL(response.url());
        return url.origin + url.pathname === api && url.searchParams.get('action') === 'availability'
          && url.searchParams.get('check_in') === checkIn && url.searchParams.get('check_out') === checkOut
          && response.status() === 200;
      });
      await page.locator('#login-form button[type=submit]').click();
      const refreshed = await (await availability).json();
      assert.equal(refreshed.success, true);
      assert.equal(refreshed.data.available, false);
      await page.getByText('✕ Căn này đã kín trong khoảng ngày đã chọn', { exact: true }).waitFor();
      assert.equal(await page.locator('#bk-checkin').inputValue(), checkIn);
      assert.equal(await page.locator('#bk-checkout').inputValue(), checkOut);
      assert.equal(await submit.textContent(), 'Chọn ngày khác');
      assert.equal(await submit.isDisabled(), true);

      // The original guest can pick a different available stay without
      // placing either booking automatically.
      await page.locator('#bk-checkin').fill(day(offset + 3));
      await page.locator('#bk-checkout').fill(day(offset + 5));
      await page.locator('#bk-checkout').blur();
      await page.locator('#bk-avail.ok').waitFor();
      assert.equal(await submit.isEnabled(), true);
      assert.equal(createPosts, 0);
      const guestHistory = await (await guest.request.get(api + '?action=my-bookings')).json();
      assert.equal(guestHistory.success, true);
      assert.deepEqual(guestHistory.data, []);
      assert.deepEqual(errors, []);
      assert.equal((await post(other.request, 'cancel-booking', { id: booked.id })).status(), 200);
    } finally { await other.close(); }
  } finally { await guest.close(); }
}

(async () => {
  await mkdir(output, { recursive: true });
  const browser = await engines[engine].launch({ headless: true });
  const results = [];
  try {
    for (const width of [1440, 390, 360]) {
      const context = await browser.newContext({ viewport: { width, height: width > 1000 ? 1000 : 844 },
        reducedMotion: 'reduce', recordVideo: process.env.YANGHOMESTAY_RECORD_VIDEO === '1' && width === 1440 ? { dir: output, size: { width: 1280, height: 800 } } : undefined });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        const email = `browser-${crypto.randomUUID()}@example.invalid`, password = 'BrowserFixture@12345';
        assert.equal((await post(context.request, 'register', { full_name: 'Browser Fixture', email, phone: '0900000001', password, confirm_password: password })).status(), 201);
        await page.goto(base.origin + '/customer/unit-detail.html?id=' + unit);
        await page.locator('.gallery-open').waitFor();
        await page.locator('.gallery-open').click();
        const dialog = page.getByRole('dialog');
        assert.equal(await dialog.isVisible(), true);
        await page.keyboard.press('End');
        assert.match(await dialog.locator('#viewer-count').textContent(), /\d+ \/ \d+/);
        await dialog.getByRole('button', { name: 'Phóng to', exact: true }).click();
        assert.equal(await dialog.getByRole('button', { name: 'Thu gọn', exact: true }).getAttribute('aria-pressed'), 'true');
        const countBeforePan = await dialog.locator('#viewer-count').textContent();
        await page.keyboard.press('ArrowRight');
        assert.equal(await dialog.locator('#viewer-count').textContent(), countBeforePan);
        await page.screenshot({ path: path.join(output, `gallery-${engine}-${width}.png`) });
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(await dialog.isVisible(), false);
        await page.waitForFunction(() => document.querySelector('.gallery-open') === document.activeElement);
        assert.equal(await page.locator('.gallery-open').evaluate(el => el === document.activeElement), true);
        const offset = Number(process.env.YANGHOMESTAY_TEST_DAY_OFFSET || 300) + [1440, 390, 360].indexOf(width) * 10 + (engine === 'firefox' ? 50 : engine === 'webkit' ? 100 : 0);
        await page.locator('#bk-checkin').fill(day(offset));
        await page.locator('#bk-checkout').fill(day(offset + 91));
        await page.locator('#bk-checkout').blur();
        await page.getByText('Mỗi lần đặt phòng tối đa 90 đêm.', { exact: true }).waitFor();
        await page.locator('#bk-checkout').fill(day(offset + 2));
        await page.locator('#bk-checkout').blur();
        await page.waitForFunction(() => !document.getElementById('bk-submit').disabled);
        // Guest action must save only dates, never post a booking, then restore
        // the same dates after genuine UI login and request a fresh quote.
        let createPosts = 0;
        page.on('request', request => {
          if (request.method() === 'POST' && request.url() === api + '?action=create-booking') createPosts++;
        });
        await page.locator('#bk-submit').click();
        await page.waitForURL('**/login.html?**');
        let saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('yang-booking-login-dates')));
        assert.deepEqual(Object.keys(saved).sort(), ['check_in', 'check_out', 'expires_at', 'unit_id']);
        assert.equal(saved.unit_id, unit);
        assert.equal(saved.check_in, day(offset));
        assert.equal(saved.check_out, day(offset + 2));
        await page.locator('#email').fill(email);
        await page.locator('#password').fill(password);
        const newQuote = page.waitForResponse(response => response.url().startsWith(api + '?action=booking-quote') && response.status() === 200);
        await page.locator('#login-form button[type=submit]').click();
        await page.locator('#bk-resumed').waitFor();
        const newQuotePayload = await (await newQuote).json();
        assert.equal(newQuotePayload.success, true);
        assert.equal(await page.locator('#bk-checkin').inputValue(), day(offset));
        assert.equal(await page.locator('#bk-checkout').inputValue(), day(offset + 2));
        await page.waitForFunction(() => !document.getElementById('bk-submit').disabled);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('yang-booking-login-dates')), null);
        assert.equal(new URL(page.url()).searchParams.has('resume_stay'), false);
        assert.equal(createPosts, 0, 'restoring a quote must never submit a booking');
        const beforeBooking = await (await context.request.get(api + '?action=my-bookings')).json();
        assert.deepEqual(beforeBooking.data, []);
        await page.screenshot({ path: path.join(output, `quote-${engine}-${width}.png`), fullPage: true });
        let committed, firstKey, retryKey;
        await page.route('**/backend/customer-api.php?action=create-booking', async route => {
          firstKey = route.request().postDataJSON().idempotency_key;
          const response = await route.fetch();
          assert.equal(response.status(), 201);
          committed = (await response.json()).data;
          await route.abort('failed'); // Simulates a response lost after the actual DB commit.
        });
        await page.locator('#bk-submit').click();
        await page.locator('#bk-retry').waitFor();
        assert.ok(committed.id);
        assert.equal(createPosts, 1, 'first booking happens only on explicit post-login click');
        await page.screenshot({ path: path.join(output, `recovery-${engine}-${width}.png`), fullPage: true });
        if (width === 360) assert.equal((await post(context.request, 'cancel-booking', { id: committed.id })).status(), 200);
        await page.unroute('**/backend/customer-api.php?action=create-booking');
        await page.reload();
        await page.locator('#bk-retry').waitFor();
        // A failed retry does not prove the original request failed to commit.
        // CSRF rejection must preserve the receipt identity across another reload.
        let rejectedKey;
        await page.route('**/backend/customer-api.php?action=create-booking', async route => {
          rejectedKey = route.request().postDataJSON().idempotency_key;
          await route.fulfill({ status: 419, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'CSRF fixture expired' }) });
        });
        const rejected = page.waitForResponse(response => response.url().includes('action=create-booking') && response.status() === 419);
        await page.locator('#bk-retry').click();
        await rejected;
        await page.waitForFunction(() => !document.getElementById('bk-retry').disabled);
        assert.equal(rejectedKey, firstKey);
        await page.unroute('**/backend/customer-api.php?action=create-booking');
        await page.reload();
        await page.locator('#bk-retry').waitFor();
        let resolveReplay;
        const replay = new Promise(resolve => { resolveReplay = resolve; });
        await page.route('**/backend/customer-api.php?action=create-booking', async route => {
          retryKey = route.request().postDataJSON().idempotency_key;
          const response = await route.fetch();
          const body = await response.json();
          await route.fulfill({ response });
          resolveReplay(body);
        });
        await page.locator('#bk-retry').click();
        const replayed = await replay;
        assert.equal(replayed.data.id, committed.id);
        assert.equal(retryKey, firstKey);
        await page.waitForURL('**/booking-success.html?**');
        await page.waitForFunction(() => document.getElementById('s-dates').textContent !== '—');
        assert.equal(await page.locator('#success-title').textContent(), width === 360 ? 'Yêu cầu đặt chỗ đã hủy' : 'Yêu cầu đặt chỗ đã được tạo');
        await page.screenshot({ path: path.join(output, `booking-success-${engine}-${width}.png`) });
        const detail = await (await context.request.get(api + '?action=booking-detail&id=' + committed.id)).json();
        assert.equal(detail.data.nights.length, 2);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        assert.deepEqual(errors, []);
        if (width === 360) assert.equal(detail.data.status, 'cancelled');
        else assert.equal((await post(context.request, 'cancel-booking', { id: committed.id })).status(), 200);
        await checkRoomTakenWhileLoggingIn(browser, width, offset + 3);
        results.push({ roomTakenWhileLoggingIn: true, engine, width, galleryKeyboard: true, maxStay: true, guestLoginDatesAndNewQuote: true, explicitConfirmation: true, committedBookingId: committed.id, retrySameKeyAndBooking: true, reloadRecovery: true, csrfRetryRecovery: true });
        console.log(`PASS browser ${engine} ${width}: gallery, max-stay, room taken during login with no booking posted, guest dates restored with a fresh quote and explicit booking, lost-response recovery across reload, 419 retry, same receipt`);
      } catch (error) {
        await page.screenshot({ path: path.join(output, `failure-${engine}-${width}.png`), fullPage: true }).catch(() => {});
        throw error;
      } finally { await context.close(); }
    }
  } finally {
    await writeFile(path.join(output, `results-${engine}.json`), JSON.stringify(results, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
