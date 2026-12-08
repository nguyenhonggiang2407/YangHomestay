/* Static identity contract. Browser rendering remains a separate acceptance check. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const normalizedLf = value => value.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const textHash = value => crypto.createHash('sha256').update(normalizedLf(value)).digest('hex');
const byteHash = value => crypto.createHash('sha256').update(value).digest('hex');
const visibleText = value => value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
const normalizedValue = value => value.replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ').trim().toLowerCase();
function stylesheetPaths(file, source) {
  const result = [];
  for (const tag of source.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel\s*=\s*['"]stylesheet['"]/i.test(tag[0])) continue;
    const href = tag[0].match(/\bhref\s*=\s*['"]([^'"]+)['"]/i)?.[1];
    if (!href) continue;
    result.push(/^(?:https?:|data:|\/\/)/i.test(href) ? href : path.posix.normalize(path.posix.join(path.posix.dirname(file), href.split(/[?#]/, 1)[0])));
  }
  return result;
}
function cssVariables(source) {
  const result = new Map();
  for (const declaration of source.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/gi)) {
    const values = result.get(declaration[1]) || [];
    values.push(normalizedValue(declaration[2]));
    result.set(declaration[1], values);
  }
  return result;
}

function checkOriginalDesign(root, reference) {
  root = path.resolve(root);
  const errors = [];
  const fail = message => errors.push(message);
  const read = name => {
    if (typeof name !== 'string' || path.posix.isAbsolute(name) || name.includes('\\') || name.includes(':') || name.includes('\0') || name.split('/').includes('..')) {
      fail(`Unsafe reference path: ${name}`); return '';
    }
    try { return fs.readFileSync(path.join(root, name), 'utf8'); }
    catch (error) { fail(`Missing design dependency ${name}: ${error.code}`); return ''; }
  };
  const contract = reference.contract;
  const original = read(contract.originalStylesheet.path);
  if (textHash(original) !== contract.originalStylesheet.normalizedLfSha256) fail('Original stylesheet changed from the selected archived design.');
  const variables = cssVariables(original);
  for (const [token, expected] of Object.entries(contract.palette)) {
    if (!variables.has(token) || variables.get(token).some(value => value !== normalizedValue(expected))) fail(`Original palette token changed: ${token}`);
  }
  for (const [token, expected] of Object.entries(contract.typography)) {
    if (!variables.has(token) || variables.get(token).some(value => value !== normalizedValue(expected))) fail(`Original typography token changed: ${token}`);
  }
  const enhancements = read(contract.functionalStylesheet);
  for (const [token, expected] of Object.entries({ ...contract.palette, ...contract.typography })) {
    if ((cssVariables(enhancements).get(token) || []).some(value => value !== normalizedValue(expected))) fail(`Functional stylesheet overrides original identity: ${token}`);
  }
  // Functional additions may style new gallery/booking widgets, not replace the hero.
  if (/(?:^|[{}])\s*[^{}]*(?:\.hero(?:[\s:.[#>+~,{]|$)|\.hero-(?:inner|copy|media|bg)\b)[^{}]*\{/m.test(enhancements)) fail('Functional stylesheet overrides the protected original hero.');

  const fonts = read(contract.fonts.stylesheet);
  if (textHash(fonts) !== contract.fonts.normalizedLfSha256) fail('Licensed local font stylesheet changed.');
  for (const family of contract.fonts.families) {
    if (!fonts.includes(family)) fail(`Original font family missing: ${family}`);
  }
  for (const item of contract.fonts.licenses) {
    const license = read(item.path);
    if (textHash(license) !== item.normalizedLfSha256 || !license.includes('SIL OPEN FONT LICENSE Version 1.1')) fail(`Local font license missing or changed: ${item.path}`);
  }
  for (const match of fonts.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/gi)) {
    if (/^(?:https?:|data:|\/\/)/i.test(match[1])) { fail('Font stylesheet must use local licensed files.'); continue; }
    const fontPath = path.posix.normalize(path.posix.join(path.posix.dirname(contract.fonts.stylesheet), match[1]));
    if (!fontPath.startsWith('assets/fonts/') || fontPath.includes('\\') || fontPath.includes(':')) { fail(`Unsafe local font path: ${fontPath}`); continue; }
    try {
      const bytes = fs.readFileSync(path.join(root, fontPath));
      if (bytes.toString('ascii', 0, 4) !== 'wOF2') fail(`Local font is not WOFF2: ${fontPath}`);
    } catch (error) { fail(`Local font cannot load: ${fontPath} (${error.code})`); }
  }

  try {
    const actualPages = fs.readdirSync(path.join(root, 'customer')).filter(name => name.endsWith('.html')).map(name => `customer/${name}`).sort();
    if (JSON.stringify(actualPages) !== JSON.stringify([...contract.customerPages].sort())) fail('Customer page inventory changed without an original-design review.');
  } catch (error) { fail(`Customer page directory cannot load: ${error.code}`); }
  for (const file of contract.customerPages) {
    const source = read(file);
    const styles = stylesheetPaths(file, source);
    for (const required of contract.requiredStylesheets) {
      if (!styles.includes(required)) fail(`Required original/functional stylesheet missing: ${file} -> ${required}`);
    }
    if (styles.indexOf(contract.functionalStylesheet) < styles.indexOf(contract.originalStylesheet.path)) fail(`Functional stylesheet must follow the original: ${file}`);
    for (const style of styles) {
      if (!contract.allowedStylesheets.includes(style)) fail(`Unreviewed or 2.0 stylesheet imported: ${file} -> ${style}`);
    }
    if (!/\bdata-preserve-design\s*=\s*['"]original-split['"]/i.test(source)) fail(`Selected design marker missing: ${file}`);
    for (const forbidden of contract.forbiddenProductCopy) {
      if (source.toLowerCase().includes(forbidden.toLowerCase())) fail(`Unsolicited product disclaimer returned: ${file} (${forbidden})`);
    }
  }
  const ui = read(contract.customerUi);
  for (const forbidden of contract.forbiddenProductCopy) {
    if (ui.toLowerCase().includes(forbidden.toLowerCase())) fail(`UI can reinsert an unsolicited disclaimer: ${forbidden}`);
  }
  if (!ui.includes('YangHomestay') || !/brand-mark[^<]*>Y<\/span>/.test(ui)) fail('Original brand wordmark/lettermark changed.');

  const home = read(contract.hero.file);
  const hero = home.match(/<section\b(?=[^>]*\bid\s*=\s*['"]hero['"])[^>]*>([\s\S]*?)<\/section>/i)?.[1] || '';
  const copy = hero.indexOf('class="hero-copy"');
  const media = hero.indexOf('class="hero-media"');
  if (copy < 0 || media < copy) fail('Original split hero structure changed.');
  const heading = hero.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
  if (visibleText(heading) !== contract.hero.heading) fail('Original hero heading changed.');
  const text = visibleText(hero);
  for (const fragment of contract.hero.textFragments) {
    if (!text.includes(fragment)) fail(`Original hero copy changed: ${fragment}`);
  }
  const image = [...hero.matchAll(/<img\b[^>]*>/gi)].find(tag => /\bclass\s*=\s*['"][^'"]*\bhero-bg\b/i.test(tag[0]));
  const imageSource = image?.[0].match(/\bsrc\s*=\s*['"]([^'"]+)['"]/i)?.[1];
  const resolvedImage = imageSource && path.posix.normalize(path.posix.join(path.posix.dirname(contract.hero.file), imageSource.split(/[?#]/, 1)[0]));
  if (resolvedImage !== contract.hero.originalPhoto.path || /<picture\b|\bsrcset\s*=/i.test(hero)) fail('Hero must use the selected raw original photograph.');
  try {
    const photo = fs.readFileSync(path.join(root, contract.hero.originalPhoto.path));
    if (byteHash(photo) !== contract.hero.originalPhoto.sha256 || photo[0] !== 0xff || photo[1] !== 0xd8) fail('Original hero photograph bytes changed.');
  } catch (error) { fail(`Original hero photograph missing: ${error.code}`); }
  return { passed: errors.length === 0, errors, customerPages: contract.customerPages.length, selectedReference: reference.selectedReference.id };
}

module.exports = { checkOriginalDesign, normalizedLf, textHash, stylesheetPaths, cssVariables, visibleText };
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const result = checkOriginalDesign(root, JSON.parse(fs.readFileSync(path.join(root, 'ORIGINAL_DESIGN_REFERENCE.json'), 'utf8')));
  for (const error of result.errors) console.error(`FAIL ${error}`);
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.selectedReference}: ${result.customerPages} customer pages preserve original CSS, palette, photograph, copy and licensed fonts.`);
  process.exitCode = result.passed ? 0 : 1;
}
