// Puts the owner's first partners (src/lib/partners.js) first in the Featured list of every page that has the Find-style script (the Find page and the city and province pages).
// The firm list those pages use (/firms_data.json, or the list the Worker bakes into a city page) marks such a firm `first: true` (src/routes/dynamic.js); the one line added here
// sorts the Featured matches on it. Array.sort is stable, so every other Featured firm keeps the order it had.
//   node scripts/apply-first-partners.mjs          adds what is missing
//   node scripts/apply-first-partners.mjs --check  fails if a page lacks it
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHECK = process.argv.includes('--check');
const ANCHOR = 'currentFeatured = featuredMatches;';
const LINE = 'featuredMatches.sort(function(a,b){return (b.first?1:0)-(a.first?1:0);}); // partners first (src/lib/partners.js)\n  ';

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
let changed = 0;
for (const file of pagesIn('.')) {
  const html = readFileSync(file, 'utf8');
  if (!html.includes(ANCHOR)) continue;
  if (html.includes(LINE.trim())) continue;
  stale.push(file);
  if (!CHECK) { writeFileSync(file, html.replace(ANCHOR, () => LINE + ANCHOR)); changed++; }
}
if (CHECK) {
  if (stale.length) { console.error(`${stale.length} page(s) do not put the first partners first in their Featured list, e.g. ${stale.slice(0, 3).join(', ')}\n  run: node scripts/apply-first-partners.mjs`); process.exit(1); }
  console.log('Featured lists: the first partners lead on every page that has one');
} else console.log(changed ? `added the partners-first line to ${changed} page(s)` : 'already on every page');
