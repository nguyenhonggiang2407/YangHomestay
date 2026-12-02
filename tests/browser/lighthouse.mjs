import fs from 'node:fs/promises';
import path from 'node:path';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';

const base = new URL(process.env.QA_BASE_URL || 'http://127.0.0.1:18778');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Local QA destinations only.');
const phase = process.argv[2] || 'before';
if (!['before', 'after'].includes(phase)) throw Error('Expected before or after');
const output = path.resolve(import.meta.dirname, '../../docs/performance/immersive', phase);
await fs.mkdir(output, { recursive: true });
const chrome = await chromeLauncher.launch({
  chromePath: process.env.QA_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  chromeFlags: ['--headless=new', '--disable-dev-shm-usage', '--no-sandbox'],
});
const results = [];
try {
  for (const [name, route] of [
    ['home', '/customer/'], ['search', '/customer/homestays.html'],
    ['detail', '/customer/unit-detail.html?id=1'], ['yangmatch', '/customer/yangmatch.html'],
  ]) {
    const run = await lighthouse(new URL(route, base).href, {
      port: chrome.port, output: ['html', 'json'], logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
    });
    await fs.writeFile(path.join(output, `${name}.html`), run.report[0]);
    await fs.writeFile(path.join(output, `${name}.json`), run.report[1]);
    const { lhr } = run;
    const item = {
      page: name, url: lhr.finalDisplayedUrl || lhr.finalUrl,
      lighthouseVersion: lhr.lighthouseVersion, fetchTime: lhr.fetchTime,
      categories: Object.fromEntries(Object.entries(lhr.categories).map(([key, value]) => [key, Math.round(value.score * 100)])),
      lcpMs: lhr.audits['largest-contentful-paint']?.numericValue,
      cls: lhr.audits['cumulative-layout-shift']?.numericValue,
      tbtMs: lhr.audits['total-blocking-time']?.numericValue,
      findings: Object.entries(lhr.audits).filter(([, audit]) => audit.score !== null && audit.score < 1)
        .map(([id, audit]) => ({ id, title: audit.title, score: audit.score, displayValue: audit.displayValue })),
    };
    results.push(item);
    console.log(JSON.stringify({ ...item, findings: item.findings.map(finding => finding.id) }));
  }
} finally { await chrome.kill(); }
await fs.writeFile(path.join(output, 'summary.json'), JSON.stringify({
  environment: 'One local mobile-emulated Lighthouse navigation per page, against a real isolated Java/PostgreSQL API. Not production field data or an INP measurement.',
  pages: results,
}, null, 2));
