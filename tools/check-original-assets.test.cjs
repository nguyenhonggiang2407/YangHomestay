'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkOriginalAssets, sha256, gitBlob } = require('./check-original-assets.cjs');

const repository = path.resolve(__dirname, '..');
const photograph = fs.readFileSync(path.join(repository, 'assets/images/homestays/hero-hanoi-boutique.jpg'));
const derivative = fs.readFileSync(path.join(repository, 'assets/images/optimized/5a6ddc22ffb6-640.webp'));
const hero = 'assets/images/homestays/fixture-hero.jpg';
const other = 'assets/images/homestays/fixture-other.jpg';
const webp = 'assets/images/optimized/fixture-hero.webp';

function fixture(t) {
  const temporaryParent = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temporaryParent, 'yang-photo-guard-'));
  t.after(() => {
    // Cleanup is limited to this test's resolved, explicitly named temp root.
    const resolved = path.resolve(root);
    assert.equal(path.dirname(resolved), temporaryParent);
    assert.ok(path.basename(resolved).startsWith('yang-photo-guard-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  function write(name, bytes) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), bytes);
  }
  for (const name of [hero, other]) write(name, photograph);
  write(webp, derivative);
  write('customer/index.html', `<section class="hero" id="hero"><picture><source srcset="../${webp} 640w"><img class="hero-bg" src="../${hero}"></picture></section>`);
  write('database/supabase/002_seed.sql', `INSERT INTO unit_images (id, unit_id, image_url) VALUES\n(1, 10, '${hero}');\n`);
  const record = name => ({ path: name, bytes: photograph.length, sha256: sha256(photograph), format: 'JPEG',
    gitBaselines: [{ commit: 'fixture-original', gitBlob: gitBlob(photograph) }], license: { status: 'unverified' } });
  const manifest = {
    originals: [record(hero), record(other)],
    derivatives: [{ path: webp, bytes: derivative.length, sha256: sha256(derivative), format: 'WebP', sourceOriginal: hero }],
    protectedImageSlots: [{ file: 'customer/index.html', name: 'homepage hero', allowedPaths: [hero, webp] }],
    databaseImageBindings: [{ file: 'database/supabase/002_seed.sql', rows: [{ table: 'unit_images', id: 1, paths: [hero] }] }],
  };
  return { root, manifest, write, check: () => checkOriginalAssets(root, manifest) };
}

test('unchanged real raster photographs and separate derivatives pass without claiming publishing rights', t => {
  const result = fixture(t).check();
  assert.equal(result.passed, true, result.errors.join('\n'));
  assert.equal(result.publicationAllowed, false);
  assert.equal(result.licenseHolds.length, 2);
});
test('deleting an original fails even when its derivative remains', t => {
  const current = fixture(t);
  fs.unlinkSync(path.join(current.root, hero));
  assert.ok(current.check().errors.some(error => error.includes('Missing/unreadable asset')));
});
test('SVG bytes renamed as the original JPEG are rejected', t => {
  const current = fixture(t);
  current.write(hero, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100"/></svg>');
  assert.ok(current.check().errors.some(error => error.includes('Photograph replaced or format changed')));
});
test('editing both raster bytes and their SHA still cannot erase the preserved Git blob identity', t => {
  const current = fixture(t);
  const modified = Buffer.concat([photograph, Buffer.from('changed')]);
  current.write(hero, modified);
  current.manifest.originals[0].sha256 = sha256(modified);
  current.manifest.originals[0].bytes = modified.length;
  assert.ok(current.check().errors.some(error => error.includes('Bytes differ from preserved Git baseline')));
});
test('a vector replacement added beside intact originals is rejected', t => {
  const current = fixture(t);
  current.write('assets/images/replacement.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  current.write('customer/index.html', '<section id="hero"><img class="hero-bg" src="../assets/images/replacement.svg"></section>');
  const errors = current.check().errors;
  assert.ok(errors.some(error => error.includes('Unreviewed content image file')));
  assert.ok(errors.some(error => error.includes('Original photo slot changed')));
});
test('swapping one room to another existing photograph fails its seed row binding', t => {
  const current = fixture(t);
  current.write('database/supabase/002_seed.sql', `INSERT INTO unit_images (id, unit_id, image_url) VALUES\n(1, 10, '${other}');\n`);
  assert.ok(current.check().errors.some(error => error.includes('Original database image mapping changed')));
});
test('a missing source reference and a changed hero photo fail independently', t => {
  const current = fixture(t);
  current.write('customer/index.html', `<section id="hero"><img class="hero-bg" src="../${other}"><img src="../assets/images/missing.jpg"></section>`);
  const errors = current.check().errors;
  assert.ok(errors.some(error => error.includes('Unapproved/missing image reference')));
  assert.ok(errors.some(error => error.includes('Original photo slot changed')));
});
test('a manifest path cannot escape the image directory', t => {
  const current = fixture(t);
  current.manifest.originals[0].path = 'assets/images/../../outside.jpg';
  assert.ok(current.check().errors.some(error => error.includes('Unsafe asset path')));
});
test('a license status label without a named license and evidence cannot clear publication', t => {
  const current = fixture(t);
  for (const original of current.manifest.originals) original.license = { status: 'verified_for_publication' };
  assert.equal(current.check().publicationAllowed, false);
});
