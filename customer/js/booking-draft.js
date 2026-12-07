/* A request identity survives an uncertain response and a tab reload.
 * Only stay parameters are stored; no name, contact details or session token. */
(function (root) {
  'use strict';
  function createStore(storage, random) {
    var memory = {};
    var prefix = 'yang-booking-request:';
    function slot(customerId, unitId) { return prefix + customerId + ':' + unitId; }
    function uuid() {
      if (random.randomUUID) return random.randomUUID();
      var bytes = new Uint8Array(16);
      random.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      return Array.from(bytes, function (b, i) {
        return ([4, 6, 8, 10].indexOf(i) >= 0 ? '-' : '') + b.toString(16).padStart(2, '0');
      }).join('');
    }
    function payload(body) {
      return { unit_id: Number(body.unit_id), check_in: String(body.check_in), check_out: String(body.check_out),
        adults: Number(body.adults), children: Number(body.children || 0),
        promotion_code: String(body.promotion_code || '').trim().toUpperCase() };
    }
    function read(customerId, unitId) {
      var key = slot(customerId, unitId), value = memory[key];
      if (!value) {
        try { value = JSON.parse(storage.getItem(key)); } catch (_) { return null; }
      }
      if (!value || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.key) ||
          !value.body || Number(value.body.unit_id) !== Number(unitId) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value.body.check_in) || !/^\d{4}-\d{2}-\d{2}$/.test(value.body.check_out) ||
          !Number.isInteger(value.body.adults) || value.body.adults < 1) return null;
      memory[key] = value;
      return value;
    }
    return {
      read: read,
      prepare: function (customerId, body) {
        var normalized = payload(body), key = slot(customerId, body.unit_id), previous = read(customerId, body.unit_id);
        if (previous && JSON.stringify(payload(previous.body)) === JSON.stringify(normalized)) return previous;
        var draft = { key: uuid(), body: normalized };
        memory[key] = draft;
        try { storage.setItem(key, JSON.stringify(draft)); } catch (_) { /* Keep identity in memory if storage is blocked. */ }
        return draft;
      },
      clear: function (customerId, unitId) {
        delete memory[slot(customerId, unitId)];
        try { storage.removeItem(slot(customerId, unitId)); } catch (_) { /* Memory fallback. */ }
      }
    };
  }
  if (typeof module === 'object' && module.exports) module.exports = createStore;
  else {
    var storage;
    try { storage = root.sessionStorage; } catch (_) { storage = null; }
    root.YangBookingDraft = createStore(storage, root.crypto);
  }
})(typeof window === 'undefined' ? globalThis : window);
