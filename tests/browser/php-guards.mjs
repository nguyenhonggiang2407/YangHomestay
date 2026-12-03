import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const base = new URL(process.env.QA_PHP_URL || 'http://127.0.0.1:18780');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Local isolated Apache only.');
const checks = [];
async function request(route, expected, options = {}) {
  const response = await fetch(new URL(route, base), { redirect: 'manual', ...options });
  checks.push({ route, status: response.status, expected });
  assert.equal(response.status, expected, route);
  return response;
}
await request('/customer/', 200);
const canonical = await request('/customer/index.html', 301);
assert.equal(new URL(canonical.headers.get('location'), base).pathname, '/customer/');
for (const portal of ['admin', 'manager', 'staff']) {
  // The existing auth service initializes its database client before checkAuth.
  // With no credentials, a portal must fail closed rather than serve its HTML.
  const guarded = await request(`/${portal}/index.html`, 503);
  assert.equal((await guarded.json()).success, false);
  await request(`/${portal}/login.html`, 200);
}
for (const route of ['/java-backend/pom.xml', '/database/supabase/001_schema.sql', '/.git/config',
  '/backend/config.supabase.local.php', '/backend/tests/test-pricing.php', '/tools/start-local-preview.ps1',
  '/docs/TEST_REPORT.md', '/archive-test.zip']) {
  await request(route, 403);
}
const csrf = await request('/backend/customer-api.php?action=get-csrf', 200);
const cookie = csrf.headers.get('set-cookie')?.split(';')[0];
const token = (await csrf.json()).data.token;
assert.ok(cookie && token);
await request('/backend/customer-api.php?action=get-profile', 401, { headers: { Cookie: cookie } });
await request('/backend/customer-api.php?action=create-booking', 419, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}',
});
await request('/backend/customer-api.php?action=create-booking', 401, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': token }, body: '{}',
});
const unavailable = await request('/backend/customer-api.php?action=units', 503, { headers: { Cookie: cookie } });
const failure = await unavailable.json();
assert.equal(failure.success, false);
assert.doesNotMatch(failure.message, /C:\\|service_role|sb_secret|SUPABASE_SECRET_KEY/i);
const output = path.resolve(import.meta.dirname, '../../docs/test-results');
await fs.mkdir(output, { recursive: true });
await fs.writeFile(path.join(output, 'php-apache-guards.json'), JSON.stringify({
  testedAt: new Date().toISOString(), base: base.href,
  environment: 'Separate Apache/PHP configuration; no Supabase credential file or inherited Supabase connection settings. Authenticated database flows are not verified.',
  checks,
}, null, 2));
console.log(`PASS: ${checks.length} Apache/PHP routing, source protection, authentication, CSRF and missing-database checks; no database writes.`);
