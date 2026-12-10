// Brings the repository's own copy of each firm's Google rating and review count up to date with the live directory (the database), so the pages that are baked at build time
// (city and province tables, hub pages, the real estate guide's featured firm) never show an older count than the firm's profile.
// The database is kept fresh by the weekly refresh (see docs/ARCHITECTURE.md, "Google ratings"); this copies what it holds into firms_data.json, data/firms-batch-N.json and
// data/owner-firms.json with targeted edits (the rating, the count, and the "Rated X from N Google reviews" sentence in the blurb), so the files are not reformatted.
//   node scripts/sync-ratings.mjs            edits the files, then lists what to rebuild
//   node scripts/sync-ratings.mjs --dry-run  only says what would change
//   node scripts/sync-ratings.mjs --from=<file>  reads the live list from a saved copy of /firms_data.json (for tests)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { loadHandles } from './lib/firm-handles.mjs';

const DRY = process.argv.includes('--dry-run');
const FROM = (process.argv.find((a) => a.startsWith('--from=')) || '').slice(7);
const SOURCES = ['firms_data.json', ...readdirSync('data').filter((f) => /^firms-batch-\d+\.json$/.test(f)).sort().map((f) => `data/${f}`), 'data/owner-firms.json'].filter(existsSync);
const BLURB = /Rated [\d.]+ from [\d,]+ Google reviews?\./;

// every top-level object of a JSON array as [start, end) offsets, found without reformatting anything
export function objectSpans(text) {
  const spans = []; let depth = 0, inStr = false, esc = false, start = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth === 1) start = i; depth++; }
    else if (c === '}') { depth--; if (depth === 1 && start >= 0) { spans.push([start, i + 1]); start = -1; } }
    else if (c === '[') depth++;
    else if (c === ']') depth--;
  }
  return spans;
}
// the number as the file writes it: firms_data.json keeps a whole rating as 5.0, the files the other scripts rewrite with JSON.stringify (the batches, owner-firms.json) write 5
const ratingText = (r, dotZero = false) => (Number.isInteger(r) && dotZero ? r.toFixed(1) : String(r));
const blurbRating = (r) => (Number.isInteger(r) ? r.toFixed(1) : String(r)); // the sentence in a blurb always says 5.0

// the new text of one record, or null when nothing changes
export function updatedRecord(objText, live, dotZero = false) {
  const rec = JSON.parse(objText);
  const r = Number(live.rating), n = Number(live.count);
  if (!(n > 0) || !(r > 0)) return null; // never wipe a rating because a lookup came back empty
  if (Number(rec.rating) === r && Number(rec.count) === n && (!BLURB.test(rec.blurb || '') || (rec.blurb || '').includes(`Rated ${blurbRating(r)} from ${n} Google review`))) return null;
  let out = objText.replace(/("rating"\s*:\s*)[\d.]+/, (m, a) => a + ratingText(r, dotZero)).replace(/("count"\s*:\s*)\d+/, (m, a) => a + n);
  out = out.replace(/Rated [\d.]+ from [\d,]+ Google reviews?\./, `Rated ${blurbRating(r)} from ${n} Google review${n === 1 ? '' : 's'}.`);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const live = JSON.parse(FROM ? readFileSync(FROM, 'utf8') : await (await fetch(`https://lawdb.ca/firms_data.json?c=${Date.now()}`, { headers: { 'user-agent': 'lawdb-sync-ratings' } })).text());
  const byHandle = new Map(live.filter((f) => f.handle).map((f) => [String(f.handle).toLowerCase(), f]));
  const handles = loadHandles(); // repository slug -> public address
  const changed = [];
  for (const file of SOURCES) {
    const text = readFileSync(file, 'utf8');
    let out = '', last = 0;
    for (const [s, e] of objectSpans(text)) {
      const objText = text.slice(s, e);
      let rec; try { rec = JSON.parse(objText); } catch { continue; }
      const handle = String(rec.handle || handles[rec.slug] || '').toLowerCase();
      const l = handle && byHandle.get(handle);
      if (!l) continue;
      const next = updatedRecord(objText, l, file === 'firms_data.json');
      if (!next || next === objText) continue;
      changed.push(`${rec.name}: ${rec.rating} from ${rec.count} -> ${l.rating} from ${l.count} (${file})`);
      out += text.slice(last, s) + next; last = e;
    }
    if (last && !DRY) writeFileSync(file, out + text.slice(last));
  }
  console.log(changed.length ? changed.join('\n') : 'every baked rating already matches the live directory');
  if (changed.length && !DRY) console.log('\nnow rebuild the baked pages: node scripts/build-extra-firms.mjs; node scripts/refresh-hub-counts.mjs; node scripts/refresh-practice-pages.mjs; node scripts/build-city-practice-pages.mjs; node scripts/build-practice-pages.mjs; node scripts/build-province-pages.mjs; node scripts/build-case-pages.mjs');
}
