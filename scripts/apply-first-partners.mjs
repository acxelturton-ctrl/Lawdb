// Puts the owner's first partners (src/lib/partners.js) first in the Featured list of every page that has the Find-style script (the Find page and the city and province pages).
// The firm list those pages use (/firms_data.json, or the list the Worker bakes into a city page) marks such a firm `first: true` (src/routes/dynamic.js); the one line added here
// sorts the Featured matches on it. Array.sort is stable, so every other Featured firm keeps the order it had.
//   node scripts/apply-first-partners.mjs          adds what is missing
//   node scripts/apply-first-partners.mjs --check  fails if a page lacks it
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHECK = process.argv.includes('--check');
const ANCHOR = 'currentFeatured = featuredMatches;';
// the two older forms of the line, which a page may still have (the first partner only; then the case-and-city order without adding a firm from another region)
const OLD_LINES = ['featuredMatches.sort(function(a,b){return (b.first?1:0)-(a.first?1:0);}); // partners first (src/lib/partners.js)', "featuredMatches.sort(function(a,b){var r=function(f){return f.ff&&typeof selectedCase!=='undefined'&&selectedCase&&f.ff[selectedCase]&&typeof selectedCityName!=='undefined'&&selectedCityName&&f.ff[selectedCase].indexOf(selectedCityName)>=0?2:(f.first?1:0);};return r(b)-r(a);}); // partners first, and a partner first for one kind of case in some cities (src/lib/partners.js)"];
// 2: a firm that leads for the case and the city the page is showing (`ff`: { injury: ['Toronto', 'Aurora'] }; it is also added to the list when its region is not the city's, because the Featured
// list of a city page holds the Featured firms of that region), 1: a partner that leads everywhere (`first`), 0: the rest, kept in their order
const LINE = "(function(){var lead=function(f){return !!(f.ff&&typeof selectedCase!=='undefined'&&selectedCase&&f.ff[selectedCase]&&typeof selectedCityName!=='undefined'&&selectedCityName&&f.ff[selectedCase].indexOf(selectedCityName)>=0);};firms.forEach(function(f){if(f.featured&&lead(f)&&featuredMatches.indexOf(f)<0)featuredMatches.push(f);});featuredMatches.sort(function(a,b){return (lead(b)?2:(b.first?1:0))-(lead(a)?2:(a.first?1:0));});})(); // partners first, and a partner first (and listed) for one kind of case in some cities (src/lib/partners.js)\n  ";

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
  if (!CHECK) { writeFileSync(file, (() => { const old = OLD_LINES.find((o) => html.includes(o)); return old ? html.replace(old + '\n  ', () => LINE) : html.replace(ANCHOR, () => LINE + ANCHOR); })()); changed++; }
}
if (CHECK) {
  if (stale.length) { console.error(`${stale.length} page(s) do not put the first partners first in their Featured list, e.g. ${stale.slice(0, 3).join(', ')}\n  run: node scripts/apply-first-partners.mjs`); process.exit(1); }
  console.log('Featured lists: the first partners lead on every page that has one');
} else console.log(changed ? `added the partners-first line to ${changed} page(s)` : 'already on every page');
