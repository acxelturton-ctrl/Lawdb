// The city pages added in December 2026 (data/new-city-hubs.json, scripts/add-city-hubs.mjs) and the firms of batch 14 that they stand on. The owner's rule (5 December 2026):
// only firms with a logo AND a cover photo are listed; the firms of the batch that had neither, or only one, are held back (data/reserve/firms-batch-14-held-back.json) and taken
// out of the live directory by migration 0054, and a city with fewer than three firms left has no page.
//   node --no-warnings scripts/test-new-cities.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const cfg = JSON.parse(read('data/new-city-hubs.json'));
const batch = JSON.parse(read('data/firms-batch-14.json'));
const held = JSON.parse(read('data/reserve/firms-batch-14-held-back.json'));
const photos = JSON.parse(read('data/firm-photos.json'));
const CODE = { alberta: 'AB', 'british-columbia': 'BC', manitoba: 'MB' };
const released = JSON.parse(read('data/release.json')).released;

// ---- the firms
ok(released.includes(14) && batch.length >= 40, `batch 14 is released: ${batch.length} firms, every one with a logo and a cover photo`);
ok(batch.every((f) => f.type === 'logo' && /^images\/logos\/[a-z0-9-]+\.(png|jpg|webp)$/.test(f.src || '') && existsSync(f.src)), 'every firm has its own logo, and the picture file is there');
ok(batch.every((f) => /^images\/hero\/[a-z0-9-]+\.webp$/.test(f.heroImage || '') && existsSync(f.heroImage) && photos[f.slug] && photos[f.slug].kind === 'cover' && photos[f.slug].src === f.heroImage), 'every firm has a cover photo, and it is in data/firm-photos.json');
ok(batch.every((f) => !('initials' in f) && !('color' in f)), 'no firm is left showing initials');
ok(batch.every((f) => f.rating >= 4.4 && f.count >= 10), 'every firm is rated 4.4 or better from at least 10 Google reviews');
ok(batch.every((f) => /^\+1\d{10}$/.test(f.phone) && /^https?:\/\/[^\s/]+$/.test(f.website) && Number.isFinite(f.lat) && Number.isFinite(f.lng)), 'every firm has a phone number, a website and a map point');
ok(new Set(batch.map((f) => f.phone)).size === batch.length && new Set(batch.map((f) => f.slug)).size === batch.length, 'no two firms share a phone number or an address on LawDB');
ok(batch.every((f) => !/notar|immigration consult|paralegal|legal aid|insolvency|trustee|process serv/i.test(f.name) && !/\b(\w+) \1\b/i.test(f.name) && !/[|]/.test(f.name)), 'no notary, consultant, paralegal or legal-aid name, and no name that carries a repeated word or a "|" from the Google listing');
const all = [...JSON.parse(read('firms_data.json')), ...readdirSync('data').filter((f) => /^firms-batch-(\d+)\.json$/.test(f) && f !== 'firms-batch-14.json').flatMap((f) => JSON.parse(read(`data/${f}`)))];
const live = new Set(all.map((f) => f.phone));
ok(batch.every((f) => !live.has(f.phone)), 'none repeats a firm that was already listed (matched on phone number)');
ok(held.length >= 100 && held.every((f) => !batch.some((b) => b.slug === f.slug)) && held.length + batch.length === 163, `the other ${held.length} firms of the batch are held back, none of them listed`);
const handles = JSON.parse(read('data/firm-handles.json')), copy = JSON.parse(read('data/firm-copy.json'));
ok(held.every((f) => !(f.slug in handles) && !(f.slug in copy) && !existsSync(`images/logos/${f.slug}.png`)) && !read('db/extra-firms.sql').includes(held[0].slug), 'a held-back firm leaves nothing behind: no handle, no description, no picture, no row in the SQL');

// ---- the cities
ok(cfg.cities.length === 13, '13 cities now have a page: 7 in Alberta and 6 in British Columbia');
for (const c of cfg.cities) {
  const code = CODE[c.province];
  const mine = batch.filter((f) => f.city === c.city && f.province === code);
  const dir = `${c.province}/${c.slug}`;
  ok(mine.length >= 3, `${c.city}: ${mine.length} firms (a city page needs three)`);
  ok(mine.every((f) => f.region === c.region), `${c.city}: its firms are in the region ${c.region}`);
  ok(existsSync(`${dir}/index.html`), `${c.city}: the page exists`);
  const html = read(`${dir}/index.html`);
  ok(html.includes(`<h2>Law firms in ${c.city.replace('&', '&amp;')}, ${code === 'BC' ? 'British Columbia' : code === 'AB' ? 'Alberta' : 'Manitoba'}</h2>`) && html.includes(`https://lawdb.ca/${dir}/`) && html.includes(`selectedRegion = "${c.region}"`) && html.includes(`selectedProvince = "${code}"`), `${c.city}: the heading, the address, the region and the province are its own`);
  const visible = [html.match(/<title>[^<]*<\/title>/)[0], html.match(/<h1[^>]*>[\s\S]*?<\/h1>/)[0].replace(/<\/?em>/g, ''), (html.match(/<!-- SEO-CITY-BLOCK -->[\s\S]*?<!-- \/SEO-CITY-BLOCK -->/) || [''])[0].replace(/<h3>Nearby cities<\/h3>[\s\S]*?<\/div>/, '')].join('\n');
  const stats = html.match(/<div class="seo-stats"><div><b>(\d+)<\/b>/);
  ok(stats && Number(stats[1]) === mine.length && !/Kamloops/.test(visible), `${c.city}: the numbers are its own firms' and the text does not name the page it was copied from`);
  ok(!/\b(North) \1\b/.test(html) && !/Law Society of British Columbia|Legal Aid BC/.test(code === 'BC' ? '' : html), `${c.city}: no repeated name, no other province's regulator`);
}
// the cities that were taken out again
ok(cfg.retired.cities.length === 4 && cfg.retired.cities.every((c) => !existsSync(`${c.province}/${c.slug}`)), 'the 4 cities that had a page for a day and lack firms with a logo and a cover (Fort McMurray, Maple Ridge, Winkler, Portage la Prairie) are gone: no folder, no practice pages');
const hubs = read('src/render/city-hubs.generated.js');
const findPage = read('find-lawyers.html');
const sitemap = read('sitemap.xml');
ok(cfg.retired.cities.every((c) => !hubs.includes(`"${c.province}/${c.slug}"`) && !findPage.includes(`"${c.city}|${CODE[c.province]}"`) && !sitemap.includes(`lawdb.ca/${c.province}/${c.slug}`)), 'and they are in no list: not the city pages, not the Find page and the map, not the sitemap');
ok(cfg.retired.regions.every((id) => !findPage.includes(`"${id}"`)), `their regions (${cfg.retired.regions.join(', ')}) are gone from the Find page`);
const provPages = { alberta: read('alberta/index.html'), 'british-columbia': read('british-columbia/index.html'), manitoba: read('manitoba/index.html') };
ok(cfg.retired.cities.every((c) => !provPages[c.province].includes(`href="${c.slug}/"`)), 'and from the province pages');

// the page list and the regions every page carries
const regionIds = Object.values(cfg.regions).flat().map((r) => r.id);
ok(cfg.cities.every((c) => hubs.includes(`"${c.province}/${c.slug}"`)), 'every new city page is in the list of city pages (CITY_HUBS)');
ok(cfg.cities.every((c) => findPage.includes(`"${c.city}|${CODE[c.province]}": "${c.province}/${c.slug}/"`)), 'the Find page and the map send a click on each new city to its page (CITY_PAGE_MAP)');
ok(regionIds.every((id) => findPage.includes(`"id": "${id}"`)) && cfg.cities.every((c) => findPage.includes(`"id": "${c.region}"`)), 'the Find page offers every region the new cities use');
ok(Object.values(cfg.regions).flat().filter((r) => r.lat).every((r) => findPage.includes(`"${r.id}": {"lat": ${r.lat}, "lng": ${r.lng}}`)), 'and knows where each new region is (REGION_CENTERS)');
ok(cfg.cities.every((c) => provPages[c.province].includes(`href="${c.slug}/">`)), 'each province page links to its new cities');
const cityPagesIn = (dir) => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(`${dir}/${d.name}/index.html`)).length;
ok(cityPagesIn('alberta') === 9 && cityPagesIn('british-columbia') === 16 && cityPagesIn('manitoba') === 2, 'Alberta has 9 city pages (was 2), British Columbia 16 (was 10) and Manitoba 2 (no new one)');
ok(cfg.cities.every((c) => sitemap.includes(`<loc>https://lawdb.ca/${c.province}/${c.slug}/</loc>`)), 'every new city page is in the sitemap');
const practice = cfg.cities.flatMap((c) => readdirSync(`${c.province}/${c.slug}`).filter((f) => f !== 'index.html').map((f) => `${c.province}/${c.slug}/${f.replace(/\.html$/, '')}`));
ok(practice.every((p) => sitemap.includes(`<loc>https://lawdb.ca/${p}</loc>`) && !/North North/.test(read(`${p}.html`))), `each of their ${practice.length} practice-area pages is in the sitemap, and none repeats a city name`);
ok(/add-city-hubs\.mjs --check/.test(read('package.json')) && /test-new-cities\.mjs/.test(read('package.json')), 'the city pages and this test are part of npm run check');
ok(/Batch 14/.test(read('docs/ARCHITECTURE.md')) && /add-city-hubs\.mjs/.test(read('docs/ARCHITECTURE.md')) && /0054/.test(read('docs/ARCHITECTURE.md')), 'the docs say where batch 14 came from, what was held back and how to add a city');

// ---- migration 0054: the held-back firms leave the live directory, and only they do
const db = new DatabaseSync(':memory:');
for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql') && x < '0054').sort()) db.exec(read(join('migrations', f)));
const put = (slug, featured = 0) => db.prepare("INSERT INTO firms (slug, name, city, province, region, featured, data, status) VALUES (?, ?, 'Red Deer', 'AB', 'ab-central', ?, '{}', 'live')").run(slug, slug, featured);
const [a, b, c, d] = held.slice(0, 4).map((f) => f.slug);
put(a); put(b); put(c); put(d, 1); put('stays-live'); put(batch[0].slug);
db.prepare("INSERT INTO leads (form, payload, firm_slug) VALUES ('contact', '{}', ?)").run(b);   // a real inquiry came in for this one
db.prepare("INSERT INTO firm_stats_daily (firm_slug, day, metric, k, n) VALUES (?, '2026-12-05', 'pv', '', 3)").run(a);
const mig = read('migrations/0054_remove_batch14_without_pictures.sql');
db.exec(mig);
const left = new Set(db.prepare('SELECT slug FROM firms').all().map((r) => r.slug));
ok(!left.has(a) && !left.has(c) && left.has(b) && left.has(d) && left.has('stays-live') && left.has(batch[0].slug), 'the migration deletes a held-back firm, but not one that has an inquiry or a Featured plan, and not a firm that is listed');
ok(db.prepare('SELECT COUNT(*) AS n FROM firm_stats_daily WHERE firm_slug = ?').get(a).n === 0, 'and the page counts of a deleted firm go with it');
const slugs = [...mig.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
ok(new Set(slugs.slice(0, held.length)).size === held.length && held.every((f) => slugs.includes(f.slug)) && batch.every((f) => !slugs.includes(f.slug)), 'it names every held-back firm and no firm that stays');
db.exec(mig);
ok(db.prepare('SELECT COUNT(*) AS n FROM firms').get().n === left.size, 'running it again changes nothing');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
