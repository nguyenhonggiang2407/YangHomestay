const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function bytes(relative) {
  assert(relative.startsWith('assets/') && !relative.split('/').includes('..'));
  return fs.readFileSync(path.join(root, relative));
}
const fonts = json('assets/fonts/manifest.json');
for (const file of fonts.files) {
  const data = bytes(file.path);
  assert.equal(data.length, file.bytes, file.path);
  assert.equal(hash(data), file.sha256, file.path);
  if (file.path.endsWith('.woff2')) assert.equal(data.toString('ascii', 0, 4), 'wOF2');
  else assert(data.toString('utf8').includes('SIL OPEN FONT LICENSE Version 1.1'));
}
const hero = json('assets/images/homestays/hero-webp-manifest.json');
assert.equal(hash(bytes(hero.source)), hero.sourceSha256);
for (const file of hero.derivatives) {
  const data = bytes(file.path);
  assert.equal(data.length, file.bytes);
  assert.equal(hash(data), file.sha256);
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
}
for (const file of fs.readdirSync(path.join(root, 'customer')).filter(f => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(root, 'customer', file), 'utf8');
  assert(!html.includes('fonts.googleapis.com'), file);
  assert(html.includes('css/fonts.css'), file);
}
console.log('PASS local font/license and WebP checksums; original retained; all customer pages use local fonts.');
