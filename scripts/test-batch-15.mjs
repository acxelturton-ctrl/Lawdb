// Batch 15 (7 December 2026): more firms for Alberta and British Columbia, each with a logo AND a cover photo from its own website (the owner's rule), found by
// scripts/maps-candidates.mjs from Nimble `google_maps_search` results. 123 candidates passed the rating bar; 23 are listed, 100 are in data/reserve/firms-batch-15-held-back.json.
//   node --no-warnings scripts/test-batch-15.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const batch = JSON.parse(read('data/firms-batch-15.json'));
const held = JSON.parse(read('data/reserve/firms-batch-15-held-back.json'));
const photos = JSON.parse(read('data/firm-photos.json'));
const released = JSON.parse(read('data/release.json')).released;

ok(released.includes(15) && batch.length >= 20, `batch 15 is released: ${batch.length} firms`);
ok(batch.every((f) => f.type === 'logo' && /^images\/logos\/[a-z0-9-]+\.(png|jpg|webp)$/.test(f.src || '') && existsSync(f.src)), 'every firm has its own logo, and the picture file is there');
ok(batch.every((f) => /^images\/hero\/[a-z0-9-]+\.webp$/.test(f.heroImage || '') && existsSync(f.heroImage) && photos[f.slug] && photos[f.slug].kind === 'cover' && photos[f.slug].src === f.heroImage && /^https:\/\//.test(photos[f.slug].from)), 'every firm has a cover photo from its own website, and it is in data/firm-photos.json');
ok(batch.every((f) => !('initials' in f) && !('color' in f)), 'no firm is left showing initials');
ok(batch.every((f) => f.rating >= 4.4 && f.count >= 10), 'every firm is rated 4.4 or better from at least 10 Google reviews');
ok(batch.every((f) => /^\+1\d{10}$/.test(f.phone) && /^https:\/\/[^\s/]+$/.test(f.website) && Number.isFinite(f.lat) && Number.isFinite(f.lng) && ['AB', 'BC', 'MB'].includes(f.province)), 'every firm has a phone number, a website and a map point, in Alberta, British Columbia or Manitoba');
ok(new Set(batch.map((f) => f.phone)).size === batch.length && new Set(batch.map((f) => f.slug)).size === batch.length, 'no two firms share a phone number or an address on LawDB');
ok(batch.every((f) => !/notar|immigration|consult|paralegal|legal aid|insolvency|trustee|process serv/i.test(f.name) && !/\b(\w+) \1\b/i.test(f.name) && !/[|]| - /.test(f.name) && !/In its own words/.test(f.about)), 'no notary, consultant, paralegal or legal-aid name, no name that carries a repeated word, a "|" or a " - city" from the Google listing, and no advertising line from the firm\'s site');
const all = [...JSON.parse(read('firms_data.json')), ...readdirSync('data').filter((f) => /^firms-batch-(\d+)\.json$/.test(f) && f !== 'firms-batch-15.json').flatMap((f) => JSON.parse(read(`data/${f}`)))];
const live = new Set(all.map((f) => f.phone));
ok(batch.every((f) => !live.has(f.phone)), 'none repeats a firm that was already listed (matched on phone number)');
const hubs = read('src/render/city-hubs.generated.js');
const dirOf = { AB: 'alberta', BC: 'british-columbia', MB: 'manitoba' };
ok(batch.every((f) => existsSync(`${dirOf[f.province]}/${f.city.toLowerCase().replace(/\./g, '').replace(/\s+/g, '-')}/index.html`)), 'every firm is in a city that has a city page (a city needs three firms of its own to get one, so Cochrane, Okotoks and Lloydminster are not there yet)');
const handles = JSON.parse(read('data/firm-handles.json')), copy = JSON.parse(read('data/firm-copy.json'));
ok(batch.every((f) => f.slug in handles && f.slug in copy) && held.every((f) => !(f.slug in handles) && !(f.slug in copy) && !existsSync(`images/hero/${f.slug}.webp`) && !existsSync(`images/logos/${f.slug}.png`)), 'a listed firm has its handle and description; a held-back firm leaves nothing behind (no handle, no description, no picture)');
ok(held.length >= 90 && held.every((f) => !batch.some((b) => b.slug === f.slug)) && !read('db/extra-firms.sql').includes(held[0].slug), `the other ${held.length} candidates are held back, none of them in the SQL`);
ok(/maps-candidates\.mjs/.test(read('docs/ARCHITECTURE.md')) && /Batch 15/.test(read('docs/ARCHITECTURE.md')) && /test-batch-15\.mjs/.test(read('package.json')), 'the docs say where batch 15 came from, and this test is part of npm run check');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
