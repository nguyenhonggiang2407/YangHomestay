const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const window = { APP_CONFIG: {} };
vm.runInNewContext(fs.readFileSync(require.resolve('../js/ui.js'), 'utf8'), { window });
test('HTML escape is safe in both text and quoted attributes', () => {
  assert.equal(window.YangUI.esc('" onfocus="alert(1) <img> & \'test\''),
    '&quot; onfocus=&quot;alert(1) &lt;img&gt; &amp; &#39;test&#39;');
});
test('stay limit is exactly 90 calendar nights across leap years', () => {
  assert.equal(window.YangUI.validateDateRange('2096-01-01', '2096-03-31'), '');
  assert.equal(window.YangUI.validateDateRange('2096-01-01', '2096-04-01'), 'Mỗi lần đặt phòng tối đa 90 đêm.');
});
