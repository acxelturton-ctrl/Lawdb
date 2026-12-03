// Puts the Google AdSense lines (src/lib/adsense.js) in the <head> of every public page, just above the viewport line, and in the template the
// case pages are built from. Not in /admin or /account (their own security rules would block it, and no ad belongs there) and not in a page that
// asks search engines to stay away (noindex: a form, a thank-you page); the pages the Worker makes from the database are handled in src/render.
//   node scripts/apply-adsense.mjs          adds what is missing
//   node scripts/apply-adsense.mjs --check  fails if a page lacks it, or a page that must not have it carries it
// (After a change, node scripts/extract-firm-template.mjs rebuilds the saved parts the Worker uses.)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ADSENSE_HEAD } from '../src/lib/adsense.js';

const CHECK = process.argv.includes('--check');
const SPOT = '<meta name="viewport"';
const SKIP_DIRS = ['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'db', 'docs', 'migrations', 'email-previews', 'admin', 'account'];

function pagesIn(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) pagesIn(p, out);
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

const head = (html) => html.slice(0, html.indexOf('</head>'));
const wants = (file, html) => file === 'scripts/case-page.shell.html' || !/<meta name="robots" content="[^"]*noindex/.test(head(html));

const missing = [], wrong = [], odd = [];
let changed = 0;
for (const file of [...pagesIn('.'), 'scripts/case-page.shell.html']) {
  const before = readFileSync(file, 'utf8');
  const has = head(before).includes(ADSENSE_HEAD);
  if (!wants(file, before)) { if (before.includes('adsbygoogle') || before.includes('google-adsense-account')) wrong.push(file); continue; }
  if (has) continue;
  const at = before.indexOf(SPOT);
  if (at < 0 || at > before.indexOf('</head>')) { odd.push(file); continue; }
  missing.push(file);
  if (!CHECK) { writeFileSync(file, before.slice(0, at) + ADSENSE_HEAD + '\n' + before.slice(at)); changed++; }
}

if (odd.length) { console.error(`${odd.length} page(s) have no viewport line in the head to anchor on: ${odd.slice(0, 3).join(', ')}`); process.exit(1); }
if (wrong.length) { console.error(`${wrong.length} page(s) that must not carry the AdSense lines have them: ${wrong.slice(0, 3).join(', ')}`); process.exit(1); }
if (CHECK) {
  if (missing.length) { console.error(`${missing.length} page(s) lack the AdSense lines in the head, e.g. ${missing.slice(0, 3).join(', ')}\n  run: node scripts/apply-adsense.mjs`); process.exit(1); }
  console.log('AdSense lines: in the head of every public page');
} else {
  console.log(changed ? `added the AdSense lines to ${changed} file(s)` : 'AdSense lines already in every public page');
}
