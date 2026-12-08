'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkOriginalDesign, normalizedLf } = require('./check-original-design.cjs');
const repository = path.resolve(__dirname, '..');
const reference = JSON.parse(fs.readFileSync(path.join(repository, 'ORIGINAL_DESIGN_REFERENCE.json'), 'utf8'));

function fixture(t) {
  const temporaryParent = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temporaryParent, 'yang-design-guard-'));
  t.after(() => {
    const resolved = path.resolve(root);
    assert.equal(path.dirname(resolved), temporaryParent);
    assert.ok(path.basename(resolved).startsWith('yang-design-guard-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  function write(file, bytes) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), bytes);
  }
  const contract = reference.contract;
  const files = new Set([...contract.customerPages, ...contract.allowedStylesheets,
    contract.customerUi, contract.hero.originalPhoto.path, ...contract.fonts.licenses.map(item => item.path)]);
  const fonts = fs.readFileSync(path.join(repository, contract.fonts.stylesheet), 'utf8');
  for (const match of fonts.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/gi)) {
    files.add(path.posix.normalize(path.posix.join(path.posix.dirname(contract.fonts.stylesheet), match[1])));
  }
  for (const file of files) write(file, fs.readFileSync(path.join(repository, file)));
  return { root, write, read: file => fs.readFileSync(path.join(root, file), 'utf8'),
    check: () => checkOriginalDesign(root, reference) };
}

test('selected original split design passes across all fifteen real customer page sources', t => {
  const current = fixture(t);
  const result = current.check();
  assert.equal(result.passed, true, result.errors.join('\n'));
  assert.equal(result.customerPages, 15);
});
test('LF and CRLF copies preserve the same original CSS identity', t => {
  const current = fixture(t), css = reference.contract.originalStylesheet.path;
  const original = normalizedLf(current.read(css));
  current.write(css, original.replace(/\n/g, '\r\n'));
  assert.equal(current.check().passed, true);
});
test('changing the original brand palette is detected', t => {
  const current = fixture(t), css = reference.contract.originalStylesheet.path;
  current.write(css, current.read(css).replace('--primary:#315646', '--primary:#ff00aa'));
  assert.ok(current.check().errors.some(error => error.includes('Original palette token changed: --primary')));
});
test('functional CSS cannot override original brand colors', t => {
  const current = fixture(t), css = reference.contract.functionalStylesheet;
  current.write(css, current.read(css) + '\n:root{--primary:#ff00aa}\n');
  assert.ok(current.check().errors.some(error => error.includes('Functional stylesheet overrides original identity')));
});
test('a different photograph cannot silently replace the original hero', t => {
  const current = fixture(t);
  current.write('customer/index.html', current.read('customer/index.html').replace('src="../assets/images/homestays/hero-hanoi-boutique.jpg"', 'src="../assets/images/homestays/hero-hanoi.jpg"'));
  assert.ok(current.check().errors.some(error => error.includes('Hero must use the selected raw original photograph')));
});
test('changing the distinctive headline is detected', t => {
  const current = fixture(t);
  current.write('customer/index.html', current.read('customer/index.html').replace('Một góc Hà Nội,<br><em>rất riêng cho bạn.</em>', 'A generic hotel template'));
  assert.ok(current.check().errors.some(error => error.includes('Original hero heading changed')));
});
test('each booking page must retain original and functional stylesheets', t => {
  const current = fixture(t), file = 'customer/unit-detail.html';
  current.write(file, current.read(file).replace(/<link\b[^>]*href=['"][^'"]*original-customer\.css[^'"]*['"][^>]*>\s*/gi, ''));
  assert.ok(current.check().errors.some(error => error.includes(`stylesheet missing: ${file}`)));
});
test('a 2.0 token import cannot be added over the original design', t => {
  const current = fixture(t);
  current.write('customer/index.html', current.read('customer/index.html').replace('</head>', '<link rel="stylesheet" href="../assets/css/tokens.css"></head>'));
  assert.ok(current.check().errors.some(error => error.includes('Unreviewed or 2.0 stylesheet imported')));
});
test('static portfolio banners and JavaScript reinjection are rejected', t => {
  const current = fixture(t);
  current.write('customer/index.html', current.read('customer/index.html').replace('<main', '<aside id="portfolio-demo-notice">Bản trải nghiệm</aside><main'));
  current.write('customer/js/ui.js', current.read('customer/js/ui.js') + '\nfunction injectDemoNotice() {}\n');
  const errors = current.check().errors;
  assert.ok(errors.some(error => error.includes('Unsolicited product disclaimer returned')));
  assert.ok(errors.some(error => error.includes('UI can reinsert an unsolicited disclaimer')));
});
test('payment disclaimers are rejected without banning real payment status labels', t => {
  const current = fixture(t), file = 'customer/booking-success.html';
  current.write(file, current.read(file) + '\n<p>Đã thanh toán</p>\n');
  assert.equal(current.check().passed, true);
  current.write(file, current.read(file) + '\n<p>Trang này không xác nhận thanh toán trực tuyến.</p>\n');
  assert.ok(current.check().errors.some(error => error.includes('Unsolicited product disclaimer returned')));
});
test('removing a local font file is detected', t => {
  const current = fixture(t);
  const font = current.read(reference.contract.fonts.stylesheet).match(/url\(\.\.\/fonts\/([^)]*)\)/)[1];
  fs.unlinkSync(path.join(current.root, 'assets/fonts', font));
  assert.ok(current.check().errors.some(error => error.includes('Local font cannot load')));
});
