// Puts the two menus in one order, most important first, on every page and in the template the case pages are built from (the owner's order, December 2026).
//   node scripts/apply-menu-order.mjs          rewrites what is out of order
//   node scripts/apply-menu-order.mjs --check  fails if a page's menus are not in this order (a new page copied from an old template)
//
//   Hamburger menu:  Find Your Lawyer, List Your Firm, Apply for Jobs, LawDB News, New listed firms, About Us, Contact Us, then the gold Sign in button.
//                    (site.js adds "Lead Marketplace" right after List Your Firm when the page loads.)
//   Desktop header:  Find Your Lawyer, For Law Firms, LawDB News, then whatever else the page carries (Sign in, Request a Consultation).
//                    (site.js adds "Lead Marketplace" right after For Law Firms and the LawDB AI button right after LawDB News.)
//   Footer:          the Jobs link is called "Apply for Jobs" there too, and "Browse by Case Type" goes to the case list on /find-lawyers (the home page no longer has one).
// The pages the Worker builds from the database take their header and footer from src/render/firm-chunks.generated.js, which scripts/extract-firm-template.mjs rebuilds from a
// hand-built firm page; run that after this. The city pages' top bar is also written by scripts/apply-city-page-ui.mjs, which has the same order.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHECK = process.argv.includes('--check');

export const DRAWER_LINKS = [
  ['/find-lawyers', 'Find Your Lawyer'],
  ['/list-your-firm', 'List Your Firm'],
  ['/jobs', 'Apply for Jobs'],
  ['/news', 'LawDB News'],
  ['/new-firms', 'New listed firms'],
  ['/about', 'About Us'],
  ['/contact', 'Contact Us'],
];
export const NAV_LINKS = [
  ['/find-lawyers', 'Find Your Lawyer'],
  ['/for-firms', 'For Law Firms'],
  ['/news', 'LawDB News'],
];

const link = ([href, text]) => `<a href="${href}">${text}</a>`;
const DRAWER_RE = /(<button class="menu-close"[^>]*>[^<]*<\/button>)([\s\S]*?)(\n[ \t]*<a class="menu-cta")/;
const NAV_RE = /(<nav class="desktop-nav"[^>]*>)((?:<a href="[^"]*">[^<]*<\/a>){3})/;
const FOOT_OLD = '<li><a href="/jobs">Jobs</a></li>';
const FOOT_NEW = '<li><a href="/jobs">Apply for Jobs</a></li>';
const CASES_OLD = '<a href="/#cases">Browse by Case Type</a>';
const CASES_NEW = '<a href="/find-lawyers#cases">Browse by Case Type</a>';

function pagesIn(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'db', 'docs', 'migrations'].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) pagesIn(p, out);
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

// what the menus should be on this page's html
export function inOrder(html) {
  let out = html;
  const d = DRAWER_RE.exec(out);
  if (d) {
    const indent = (/\n([ \t]*)<a /.exec(d[2]) || [, '  '])[1];
    const want = DRAWER_LINKS.map((l) => `\n${indent}${link(l)}`).join('');
    out = out.replace(DRAWER_RE, (m, a, b, c) => a + want + c);
  }
  const n = NAV_RE.exec(out);
  if (n) out = out.replace(NAV_RE, (m, a) => a + NAV_LINKS.map(link).join(''));
  if (out.includes(FOOT_OLD)) out = out.split(FOOT_OLD).join(FOOT_NEW);
  if (out.includes(CASES_OLD)) out = out.split(CASES_OLD).join(CASES_NEW);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const stale = [];
  let changed = 0, odd = 0;
  for (const file of [...pagesIn('.'), 'scripts/case-page.shell.html']) {
    const before = readFileSync(file, 'utf8');
    if (before.includes('class="menu-drawer"') && !DRAWER_RE.test(before)) { console.error(`${file}: the hamburger menu is not the standard one`); odd++; continue; }
    const after = inOrder(before);
    if (after === before) continue;
    stale.push(file);
    if (!CHECK) { writeFileSync(file, after); changed++; }
  }
  if (odd) process.exit(1);
  if (CHECK) {
    if (stale.length) { console.error(`${stale.length} page(s) have their menus out of order, e.g. ${stale.slice(0, 3).join(', ')}\n  run: node scripts/apply-menu-order.mjs`); process.exit(1); }
    console.log('Menus: the hamburger menu and the desktop header are in order on every page');
  } else {
    console.log(changed ? `put the menus in order on ${changed} file(s)` : 'menus already in order on every page');
  }
}
