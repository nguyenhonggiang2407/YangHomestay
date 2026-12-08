const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto').webcrypto;
const createStore = require('../js/booking-draft.js');
function storage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
}
const stay = { unit_id: 8, check_in: '2027-03-10', check_out: '2027-03-12', adults: 2, children: 0 };
test('same stay after lost response or reload retains the request identity', () => {
  const session = storage(), first = createStore(session, crypto).prepare(12, stay);
  assert.match(first.key, /^[a-f0-9-]{36}$/);
  assert.deepEqual(createStore(session, crypto).prepare(12, stay), first);
});
test('account and room identities do not share request keys', () => {
  const store = createStore(storage(), crypto), first = store.prepare(12, stay);
  assert.notEqual(store.prepare(13, stay).key, first.key);
  assert.notEqual(store.prepare(12, { ...stay, unit_id: 9 }).key, first.key);
});
test('changing dates, guests or voucher creates a different request', () => {
  for (const change of [{ check_out: '2027-03-13' }, { adults: 3 }, { promotion_code: 'YANG' }]) {
    const store = createStore(storage(), crypto), first = store.prepare(12, stay);
    assert.notEqual(store.prepare(12, { ...stay, ...change }).key, first.key);
  }
});
test('normalization trims vouchers and omits untrusted extra fields', () => {
  const session = storage(), store = createStore(session, crypto);
  const first = store.prepare(12, { ...stay, promotion_code: ' yang ', email: 'private@example.invalid', total: 1 });
  assert.equal(store.prepare(12, { ...stay, promotion_code: 'yang' }).key, first.key);
  assert.equal(first.body.promotion_code, 'yang');
  assert.equal(JSON.stringify(first).includes('private'), false);
  assert.equal('total' in first.body, false);
});

test('case-sensitive voucher changes preserve the exact server payload and use a new key', () => {
  const store = createStore(storage(), crypto);
  const first = store.prepare(12, { ...stay, promotion_code: 'MixedCase' });
  const changed = store.prepare(12, { ...stay, promotion_code: 'MIXEDCASE' });
  assert.equal(first.body.promotion_code, 'MixedCase');
  assert.equal(changed.body.promotion_code, 'MIXEDCASE');
  assert.notEqual(changed.key, first.key);
});
test('successful completion removes the identity from memory and storage', () => {
  const session = storage(), store = createStore(session, crypto), first = store.prepare(12, stay);
  store.clear(12, stay.unit_id);
  assert.equal(store.read(12, stay.unit_id), null);
  assert.equal(createStore(session, crypto).read(12, stay.unit_id), null);
  assert.notEqual(store.prepare(12, stay).key, first.key);
});
test('blocked browser storage still retains identity in the active page', () => {
  const blocked = new Proxy({}, { get() { throw new Error('Storage blocked'); } });
  const store = createStore(blocked, crypto), first = store.prepare(12, stay);
  assert.equal(store.prepare(12, stay).key, first.key);
});
test('corrupt persisted content is discarded safely', () => {
  const session = storage();
  session.setItem('yang-booking-request:12:8', '{broken');
  const store = createStore(session, crypto);
  assert.equal(store.read(12, 8), null);
  const first = store.prepare(12, stay);
  assert.equal(store.read(12, 8).key, first.key);
});
test('cryptographic UUID fallback works without randomUUID', () => {
  const store = createStore(storage(), { getRandomValues: (b) => crypto.getRandomValues(b) });
  assert.match(store.prepare(12, stay).key, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
});

test('guest login stores dates and unit only; each restore is consumed once', () => {
  const session = storage(), clock = () => 10_000, store = createStore(session, crypto, clock);
  assert.equal(store.saveGuestDates(stay.unit_id, stay.check_in, stay.check_out), true);
  assert.deepEqual(JSON.parse(session.getItem('yang-booking-login-dates')), {
    unit_id: stay.unit_id, check_in: stay.check_in, check_out: stay.check_out, expires_at: 610_000,
  });
  const restored = createStore(session, crypto, clock);
  assert.deepEqual(restored.takeGuestDates(stay.unit_id), { check_in: stay.check_in, check_out: stay.check_out });
  assert.equal(restored.takeGuestDates(stay.unit_id), null);
});
test('guest date resume rejects expired or different units and discards the expired record', () => {
  const session = storage();
  let currentTime = 10_000;
  const store = createStore(session, crypto, () => currentTime);
  store.saveGuestDates(stay.unit_id, stay.check_in, stay.check_out);
  assert.equal(store.takeGuestDates(9), null);
  store.saveGuestDates(stay.unit_id, stay.check_in, stay.check_out);
  currentTime += 10 * 60 * 1000;
  assert.equal(store.takeGuestDates(stay.unit_id), null);
  assert.equal(session.getItem('yang-booking-login-dates'), null);
});
test('guest date resume fails quietly on invalid dates or blocked session storage', () => {
  const session = storage(), store = createStore(session, crypto);
  assert.equal(store.saveGuestDates(8, '2027-02-31', '2027-03-12'), false);
  assert.equal(store.saveGuestDates(8, stay.check_out, stay.check_in), false);
  assert.equal(store.saveGuestDates(8, '2027-02-28', '2027-03-01'), true);
  session.setItem('yang-booking-login-dates', '{invalid');
  assert.equal(store.takeGuestDates(8), null);
  const blocked = createStore(null, crypto);
  assert.equal(blocked.saveGuestDates(8, stay.check_in, stay.check_out), false);
  assert.equal(blocked.takeGuestDates(8), null);
});
test('saving and consuming guest dates preserves an existing customer receipt across reload', () => {
  const session = storage(), store = createStore(session, crypto);
  const pending = store.prepare(12, stay);
  store.saveGuestDates(stay.unit_id, stay.check_in, stay.check_out);
  assert.deepEqual(store.takeGuestDates(stay.unit_id), { check_in: stay.check_in, check_out: stay.check_out });
  assert.equal(store.prepare(12, stay).key, pending.key);
  assert.equal(createStore(session, crypto).prepare(12, stay).key, pending.key);
});
