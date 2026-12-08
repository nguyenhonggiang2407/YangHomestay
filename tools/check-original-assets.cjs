/* Preserve original photography. This checks bytes/references, not publishing rights. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function gitBlob(data) { return crypto.createHash('sha1').update(Buffer.from(`blob ${data.length}\0`)).update(data).digest('hex'); }
function safeAssetPath(value) {
  return typeof value === 'string' && value.startsWith('assets/images/') &&
    !value.includes('\\') && !value.includes(':') && !value.includes('\0') &&
    value.split('/').every(part => part && part !== '.' && part !== '..') &&
    path.posix.normalize(value) === value;
}
function normalizeReference(value) {
  try { value = decodeURIComponent(value); } catch { return null; }
  return value.replace(/^(?:\.\.\/)+/, '').replace(/^\//, '').split(/[?#]/, 1)[0];
}
function photoFormat(data) {
  if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'JPEG';
  if (data.length > 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'WebP';
  if (data.length > 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'PNG';
  return 'unknown';
}
function imageReferences(source) {
  const refs = [];
  const pattern = /(?:\.\.\/|\/)?assets\/images\/[A-Za-z0-9_./%+~-]+\.(?:jpe?g|png|webp|avif|svg)(?:[?#][^\s'"<>)]*)?/gi;
  for (const match of source.matchAll(pattern)) {
    refs.push({ path: normalizeReference(match[0]), line: source.slice(0, match.index).split('\n').length });
  }
  return refs;
}
function databaseImageBindings(source) {
  let table = null;
  const bindings = [];
  for (const line of source.split(/\r?\n/)) {
    const insertion = line.match(/^\s*INSERT\s+INTO\s+(?:public\.)?[`"]?([A-Za-z_][A-Za-z0-9_]*)/i);
    if (insertion) table = insertion[1];
    const row = line.match(/^\s*\(\s*(\d+)\s*,/);
    const images = imageReferences(line).map(item => item.path);
    if (table && row && images.length) bindings.push({ table, id: Number(row[1]), paths: images });
  }
  return bindings;
}
function runtimeFiles(root) {
  const result = [];
  function visit(directory) {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (['tests', 'diagnostics', 'node_modules', 'logs', 'tmp', '__pycache__'].includes(entry.name)) continue;
      const file = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) visit(file);
      else if (/\.(?:html|js|css|php|sql)$/i.test(entry.name)) result.push(file);
    }
  }
  for (const directory of ['customer', 'admin', 'manager', 'staff', 'backend', 'assets/js', 'database']) visit(path.join(root, directory));
  return result.sort();
}

function checkOriginalAssets(root, manifest) {
  root = path.resolve(root);
  const errors = [];
  const assets = new Map();
  const originals = manifest.originals || [];
  const derivatives = manifest.derivatives || [];
  const fail = message => errors.push(message);
  if (!originals.length) fail('Original photograph inventory must not be empty.');
  for (const item of [...originals, ...derivatives]) {
    if (!safeAssetPath(item.path)) { fail(`Unsafe asset path: ${item.path}`); continue; }
    if (assets.has(item.path)) { fail(`Duplicate asset path: ${item.path}`); continue; }
    assets.set(item.path, item);
    const file = path.join(root, item.path);
    try {
      const resolved = fs.realpathSync(file);
      if (!resolved.startsWith(root + path.sep) || fs.lstatSync(file).isSymbolicLink()) {
        fail(`Asset must remain a regular repository file: ${item.path}`); continue;
      }
      const bytes = fs.readFileSync(file);
      if (bytes.length !== item.bytes) fail(`Original/derivative size changed: ${item.path}`);
      if (sha256(bytes) !== item.sha256) fail(`Original/derivative checksum changed: ${item.path}`);
      if (photoFormat(bytes) !== item.format) fail(`Photograph replaced or format changed: ${item.path}`);
      if (!['JPEG', 'PNG', 'WebP'].includes(item.format)) fail(`Unapproved photograph format: ${item.path}`);
      for (const baseline of item.gitBaselines || []) {
        if (baseline.gitBlob !== gitBlob(bytes)) fail(`Bytes differ from preserved Git baseline ${baseline.commit}: ${item.path}`);
      }
    } catch (error) { fail(`Missing/unreadable asset ${item.path}: ${error.code || error.message}`); }
  }
  for (const item of derivatives) {
    if (!originals.some(original => original.path === item.sourceOriginal)) fail(`Derivative has no preserved original: ${item.path}`);
    if (item.path === item.sourceOriginal || !item.path.startsWith('assets/images/optimized/')) fail(`Derivative must be stored separately: ${item.path}`);
  }
  function inspectImages(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) inspectImages(file);
      else if (/\.(?:jpe?g|png|webp|avif|svg)$/i.test(entry.name)) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        if (!assets.has(relative)) fail(`Unreviewed content image file: ${relative}`);
      }
    }
  }
  if (fs.existsSync(path.join(root, 'assets/images'))) inspectImages(path.join(root, 'assets/images'));
  const sources = new Map();
  for (const file of runtimeFiles(root)) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    const source = fs.readFileSync(file, 'utf8');
    sources.set(relative, source);
    for (const reference of imageReferences(source)) {
      if (!safeAssetPath(reference.path) || !assets.has(reference.path)) fail(`Unapproved/missing image reference: ${relative}:${reference.line} -> ${reference.path}`);
    }
  }
  for (const slot of manifest.protectedImageSlots || []) {
    const source = sources.get(slot.file) || '';
    const section = source.match(/<section\b(?=[^>]*\bid\s*=\s*['"]hero['"])[^>]*>([\s\S]*?)<\/section>/i);
    const image = section && [...section[1].matchAll(/<img\b[^>]*>/gi)].find(item => /\bclass\s*=\s*['"][^'"]*\bhero-bg\b/i.test(item[0]));
    const src = image && image[0].match(/\bsrc\s*=\s*['"]([^'"]+)['"]/i);
    if (!src || !slot.allowedPaths.includes(normalizeReference(src[1]))) fail(`Original photo slot changed: ${slot.file} (${slot.name})`);
    for (const sourceSet of (section ? section[1] : '').matchAll(/\bsrcset\s*=\s*['"]([^'"]+)['"]/gi)) {
      for (const candidate of sourceSet[1].split(',')) {
        const sourcePath = normalizeReference(candidate.trim().split(/\s+/, 1)[0]);
        if (!slot.allowedPaths.includes(sourcePath)) fail(`Unapproved photo-slot derivative: ${slot.file} -> ${sourcePath}`);
      }
    }
  }
  for (const file of manifest.databaseImageBindings || []) {
    const actual = new Map(databaseImageBindings(sources.get(file.file) || '').map(row => [`${row.table}:${row.id}`, row.paths]));
    for (const row of file.rows) {
      if (JSON.stringify(actual.get(`${row.table}:${row.id}`)) !== JSON.stringify(row.paths)) fail(`Original database image mapping changed: ${file.file} ${row.table}:${row.id}`);
    }
  }
  const licenseHolds = originals.filter(item => !item.license ||
    item.license.status !== 'verified_for_publication' || !item.license.name ||
    !Array.isArray(item.license.evidence) || item.license.evidence.length === 0).map(item => item.path);
  return { passed: errors.length === 0, errors, originals: originals.length, derivatives: derivatives.length,
    checkedRuntimeFiles: sources.size, licenseHolds, publicationAllowed: licenseHolds.length === 0 };
}

module.exports = { checkOriginalAssets, imageReferences, databaseImageBindings, photoFormat, safeAssetPath, sha256, gitBlob };
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const result = checkOriginalAssets(root, JSON.parse(fs.readFileSync(path.join(root, 'ORIGINAL_ASSETS_MANIFEST.json'), 'utf8')));
  if (!result.passed) for (const error of result.errors) console.error(`FAIL ${error}`);
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.originals} preserved original photographs, ${result.derivatives} separate derivatives, ${result.checkedRuntimeFiles} runtime/database source files checked.`);
  console.log(`Rights review: ${result.licenseHolds.length} original assets remain unverified; new publication is ${result.publicationAllowed ? 'cleared by recorded evidence' : 'on hold'}.`);
  process.exitCode = result.passed && (!process.argv.includes('--publication') || result.publicationAllowed) ? 0 : 1;
}
