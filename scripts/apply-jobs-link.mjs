// Puts an "Apply for Jobs" link on every page, in two places: the footer (the first column, right after LawDB News) and the hamburger menu (right after LawDB News). Every page, and the template
// the case pages are built from, carries its own copy of both, so a link added by hand to one is missing from the rest.
//   node scripts/apply-jobs-link.mjs          adds what is missing
//   node scripts/apply-jobs-link.mjs --check  fails if a page lacks it (a new page copied from an old template)
// (The pages the Worker builds from the database take their header and footer from src/render/firm-chunks.generated.js, which scripts/extract-firm-template.mjs rebuilds from a
// hand-built firm page; run that after this.)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHECK = process.argv.includes('--check');
const FOOT_NEWS = '<li><a href="/news">LawDB News</a></li>';
const FOOT_JOBS = '<li><a href="/jobs">Apply for Jobs</a></li>';
const MENU_NEWS = /(\n[ \t]*)<a href="\/news">LawDB News<\/a>/;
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
  if (after.includes('class="site-footer"') && !after.includes(FOOT_JOBS)) {
    if (!after.includes(FOOT_NEWS)) odd.push(`${file} (footer)`);
    else after = after.replace(FOOT_NEWS, () => FOOT_NEWS + FOOT_JOBS);
  }
  const drawer = (after.match(DRAWER) || [''])[0];
  if (drawer && !drawer.includes('href="/jobs"')) {
    if (!MENU_NEWS.test(after)) odd.push(`${file} (menu)`);
    else after = after.replace(MENU_NEWS, (m, ind) => `${m}${ind}<a href="/jobs">Apply for Jobs</a>`);
  }
  if (after === before) return;
  stale.push(file);
  if (!CHECK) { writeFileSync(file, after); changed++; }
};

for (const file of [...pagesIn('.'), 'scripts/case-page.shell.html']) edit(file);

if (odd.length) { console.error(`${odd.length} page(s) have a footer or menu that is not the standard one: ${odd.slice(0, 3).join(', ')}`); process.exit(1); }
if (CHECK) {
  if (stale.length) { console.error(`${stale.length} page(s) lack the Jobs link in the footer or the menu, e.g. ${stale.slice(0, 3).join(', ')}\n  run: node scripts/apply-jobs-link.mjs`); process.exit(1); }
  console.log('Jobs link: in the footer and the menu of every page');
} else {
  console.log(changed ? `added the Jobs link to ${changed} file(s)` : 'Jobs link already in the footer and the menu of every page');
}
