// The firm, city and province totals typed into a few pages (the home page, Find Your Lawyer, For Law Firms, List Your Firm) are marked data-live="firms" | "cities" | "provinces".
// The Worker (src/routes/dynamic.js) replaces them with today's numbers from the database whenever a visitor opens the page, so a firm that lists itself, or a batch that is released,
// moves them at once. The number written in the file is what shows when the database cannot answer (and in a copy of the page opened without the Worker), so it is kept at the
// repository's own totals, from the same loader every other baked page uses (scripts/lib/site-firms.mjs): a page and the number next to it can never disagree.
//   node scripts/apply-live-totals.mjs          rewrites the numbers
//   node scripts/apply-live-totals.mjs --check  fails if a page's number is out of date (run it, and commit, after releasing a batch)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadSiteFirms } from './lib/site-firms.mjs';

const CHECK = process.argv.includes('--check');
const firms = loadSiteFirms();
const total = {
  firms: firms.length,
  cities: new Set(firms.map((f) => `${f.province}|${f.city}`)).size,
  provinces: new Set(firms.map((f) => f.province)).size,
};
const fmt = (n) => n.toLocaleString('en-CA');

const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.wrangler', '.git'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (p.endsWith('.html')) files.push(p);
  }
})('.');

const RE = /(data-live="(firms|cities|provinces)">)([\d,]+)(<)/g;
let stale = 0, found = 0, written = 0;
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  if (!text.includes('data-live="')) continue;
  let changed = false;
  const next = text.replace(RE, (m, open, key, num, close) => {
    found++;
    const want = fmt(total[key]);
    if (num === want) return m;
    changed = true; stale++;
    return open + want + close;
  });
  if (changed && !CHECK) { writeFileSync(f, next); written++; }
}
const line = `${fmt(total.firms)} firms, ${fmt(total.cities)} cities, ${fmt(total.provinces)} provinces`;
if (CHECK) {
  if (stale) { console.error(`FAIL  ${stale} of ${found} totals typed into pages are out of date (the repository has ${line}); run: node scripts/apply-live-totals.mjs`); process.exit(1); }
  console.log(`the totals typed into pages are the repository's (${line}), ${found} of them`);
} else console.log(`${written} pages updated (${line}); ${found - stale} totals were already right`);
