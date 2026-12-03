import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const failures = [];
let count = 0;
function check(source, filename) {
  count++;
  const result = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: source, encoding: 'utf8' });
  if (result.status !== 0) failures.push({ filename, error: result.stderr });
}
function visit(directory) {
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) visit(file);
    else if (item.name.endsWith('.js')) check(fs.readFileSync(file, 'utf8'), path.relative(root, file));
    else if (item.name.endsWith('.html')) {
      const source = fs.readFileSync(file, 'utf8');
      let index = 0;
      for (const script of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        index++;
        if (/\bsrc\s*=/i.test(script[1]) || /type\s*=\s*["']application\//i.test(script[1])) continue;
        check(script[2], `${path.relative(root, file)}#inline-${index}`);
      }
    }
  }
}
for (const directory of ['customer', 'admin', 'manager', 'staff', 'assets/js']) {
  const absolute = path.join(root, directory);
  if (fs.existsSync(absolute)) visit(absolute);
}
for (const failure of failures) console.error(failure.filename, failure.error);
console.log(`${count} browser scripts checked; ${failures.length} syntax failures.`);
process.exitCode = failures.length ? 1 : 0;
