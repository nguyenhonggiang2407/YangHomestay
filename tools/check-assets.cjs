const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/asset-integrity.json'), 'utf8'));
for (const file of manifest.files) {
  assert(file.path.startsWith('assets/') && !file.path.split('/').includes('..'));
  const data = fs.readFileSync(path.join(root, file.path));
  assert.equal(data.length, file.bytes, file.path);
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'), file.sha256, file.path);
  if (file.path.endsWith('.woff2')) assert.equal(data.toString('ascii', 0, 4), 'wOF2');
  if (file.path.endsWith('.webp')) { assert.equal(data.toString('ascii', 0, 4), 'RIFF'); assert.equal(data.toString('ascii', 8, 12), 'WEBP'); }
  if (file.path.endsWith('-OFL.txt')) assert(data.toString('utf8').includes('SIL OPEN FONT LICENSE Version 1.1'));
}
const css = fs.readFileSync(path.join(root, 'assets/css/fonts.css'), 'utf8');
for (const match of css.matchAll(/url\(\.\.\/fonts\/([^)]*)\)/g)) assert(fs.existsSync(path.join(root, 'assets/fonts', match[1])), match[1]);
for (const file of fs.readdirSync(path.join(root, 'customer')).filter(f => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(root, 'customer', file), 'utf8');
  assert(!html.includes('fonts.googleapis.com'), file);
  assert(html.includes('../assets/css/fonts.css'), file);
}
console.log('PASS existing immersive font/license and responsive WebP checksums; all customer pages use local fonts.');
