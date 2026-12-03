// Puts an "About Us" link on every page, in two places: the footer (the LawDB column, next to Contact Us) and the hamburger menu (just below
// Contact Us). Every page, and the template the case pages are built from, carries its own copy of both, so a link added by hand to one
// is missing from the rest.
//   node scripts/apply-about-link.mjs          adds what is missing
//   node scripts/apply-about-link.mjs --check  fails if a page lacks it (a new page copied from an old template)
// (The pages the Worker builds from the database take their header and footer from src/render/firm-chunks.generated.js, which
// scripts/extract-firm-template.mjs rebuilds from a hand-built firm page; run that after this.)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHECK = process.argv.includes('--check');

const HOME = '<li><a href="/">Home</a></li>';
const CONTACT = '<li><a href="/contact">Contact Us</a></li>';
const ABOUT = '<li><a href="/about">About Us</a></li>';
// The menu: plain links one under another, Contact Us then About Us, just above the Sign in button.
const MENU_SPOT = /(\n[ \t]*)<a href="\/contact">Contact Us<\/a>(\n[ \t]*<a class="menu-cta")/;
const DRAWER = /<nav class="menu-drawer"[\s\S]*?<\/nav>/;

function pagesIn(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'db', 'docs', 'migrations'].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) pagesIn(p, out);
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

const stale = [];
const odd = [];
let changed = 0;
const edit = (file) => {
  const before = readFileSync(file, 'utf8');
  let after = before;
  // footer (the sign-in and admin screens have none)
  if (after.includes('class="site-footer"') && !after.includes(ABOUT)) {
    const from = HOME + CONTACT;
    if (!after.includes(from)) odd.push(`${file} (footer)`);
    else after = after.replace(from, () => HOME + ABOUT + CONTACT);
  }
  // hamburger menu
  const drawer = (after.match(DRAWER) || [''])[0];
  if (drawer && !drawer.includes('href="/about"')) {
    if (!MENU_SPOT.test(after)) odd.push(`${file} (menu)`);
    else after = after.replace(MENU_SPOT, (m, ind, rest) => `${ind}<a href="/contact">Contact Us</a>${ind}<a href="/about">About Us</a>${rest}`);
  }
  if (after === before) return;
  stale.push(file);
  if (!CHECK) { writeFileSync(file, after); changed++; }
};

for (const file of [...pagesIn('.'), 'scripts/case-page.shell.html']) edit(file);

if (odd.length) { console.error(`${odd.length} page(s) have a footer or menu that is not the standard one: ${odd.slice(0, 3).join(', ')}`); process.exit(1); }
if (CHECK) {
  if (stale.length) { console.error(`${stale.length} page(s) lack the About Us link in the footer or the menu, e.g. ${stale.slice(0, 3).join(', ')}\n  run: node scripts/apply-about-link.mjs`); process.exit(1); }
  console.log('About Us link: in the footer and the menu of every page');
} else {
  console.log(changed ? `added the About Us link to ${changed} file(s)` : 'About Us link already in the footer and the menu of every page');
}
