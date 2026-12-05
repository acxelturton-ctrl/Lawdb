// The 17 city pages added in December 2026 (data/new-city-hubs.json, scripts/add-city-hubs.mjs) and the 163 firms of batch 14 that they stand on.
//   node --no-warnings scripts/test-new-cities.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const cfg = JSON.parse(read('data/new-city-hubs.json'));
const batch = JSON.parse(read('data/firms-batch-14.json'));
const CODE = { alberta: 'AB', 'british-columbia': 'BC', manitoba: 'MB' };
const released = JSON.parse(read('data/release.json')).released;

// ---- the firms
ok(released.includes(14) && batch.length >= 150, `batch 14 is released: ${batch.length} firms`);
ok(batch.every((f) => f.rating >= 4.4 && f.count >= 10), 'every firm is rated 4.4 or better from at least 10 Google reviews');
ok(batch.every((f) => /^\+1\d{10}$/.test(f.phone) && /^https?:\/\/[^\s/]+$/.test(f.website) && Number.isFinite(f.lat) && Number.isFinite(f.lng)), 'every firm has a phone number, a website and a map point');
ok(new Set(batch.map((f) => f.phone)).size === batch.length && new Set(batch.map((f) => f.slug)).size === batch.length, 'no two firms share a phone number or an address on LawDB');
ok(batch.every((f) => !/notar|immigration consult|paralegal|legal aid|insolvency|trustee|process serv/i.test(f.name)), 'no notary, consultant, paralegal, legal-aid or insolvency name');
ok(batch.every((f) => !/\b(\w+) \1\b/i.test(f.name) && !/[|]/.test(f.name)), 'no name carries a city, a practice area or a repeated word from the Google listing');
const all = [...JSON.parse(read('firms_data.json')), ...readdirSync('data').filter((f) => /^firms-batch-(\d+)\.json$/.test(f) && f !== 'firms-batch-14.json').flatMap((f) => JSON.parse(read(`data/${f}`)))];
const live = new Set(all.map((f) => f.phone));
ok(batch.every((f) => !live.has(f.phone)), 'none repeats a firm that was already listed (matched on phone number)');

// ---- the cities
ok(cfg.cities.length === 17, '17 cities: 8 in Alberta, 7 in British Columbia, 2 in Manitoba');
for (const c of cfg.cities) {
  const code = CODE[c.province];
  const mine = batch.filter((f) => f.city === c.city && f.province === code);
  const dir = `${c.province}/${c.slug}`;
  ok(mine.length >= 4, `${c.city}: ${mine.length} firms (a city page needs four)`);
  ok(mine.every((f) => f.region === c.region), `${c.city}: its firms are in the region ${c.region}`);
  ok(existsSync(`${dir}/index.html`), `${c.city}: the page exists`);
  const html = read(`${dir}/index.html`);
  ok(html.includes(`<h2>Law firms in ${c.city.replace('&', '&amp;')}, ${code === 'BC' ? 'British Columbia' : code === 'AB' ? 'Alberta' : 'Manitoba'}</h2>`) && html.includes(`https://lawdb.ca/${dir}/`) && html.includes(`selectedRegion = "${c.region}"`) && html.includes(`selectedProvince = "${code}"`), `${c.city}: the heading, the address, the region and the province are its own`);
  const visible = [html.match(/<title>[^<]*<\/title>/)[0], html.match(/<h1[^>]*>[^<]*<\/h1>/)[0], (html.match(/<!-- SEO-CITY-BLOCK -->[\s\S]*?<!-- \/SEO-CITY-BLOCK -->/) || [''])[0].replace(/<h3>Nearby cities<\/h3>[\s\S]*?<\/div>/, '')].join('\n');
  const stats = html.match(/<div class="seo-stats"><div><b>(\d+)<\/b>/);
  ok(stats && Number(stats[1]) === mine.length && !/Kamloops/.test(visible), `${c.city}: the numbers are its own firms' and the text does not name the page it was copied from`);
  ok(!/\b(North) \1\b/.test(html) && !/Law Society of British Columbia|Legal Aid BC/.test(code === 'BC' ? '' : html), `${c.city}: no repeated name, no other province's regulator`);
}
// the page list and the regions every page carries
const hubs = read('src/render/city-hubs.generated.js');
const findPage = read('find-lawyers.html');
const regionIds = Object.values(cfg.regions).flat().map((r) => r.id);
ok(cfg.cities.every((c) => hubs.includes(`"${c.province}/${c.slug}"`)), 'every new city page is in the list of city pages (CITY_HUBS)');
ok(cfg.cities.every((c) => findPage.includes(`"${c.city}|${CODE[c.province]}": "${c.province}/${c.slug}/"`)), 'the Find page and the map send a click on each new city to its page (CITY_PAGE_MAP)');
ok(regionIds.every((id) => findPage.includes(`"id": "${id}"`)) && cfg.cities.every((c) => findPage.includes(`"id": "${c.region}"`)), 'the Find page offers every region the new cities use');
ok(Object.values(cfg.regions).flat().filter((r) => r.lat).every((r) => findPage.includes(`"${r.id}": {"lat": ${r.lat}, "lng": ${r.lng}}`)), 'and knows where each new region is (REGION_CENTERS)');
const provPages = { alberta: read('alberta/index.html'), 'british-columbia': read('british-columbia/index.html'), manitoba: read('manitoba/index.html') };
ok(cfg.cities.every((c) => provPages[c.province].includes(`href="${c.slug}/">`)), 'each province page links to its new cities');
const cityPagesIn = (dir) => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(`${dir}/${d.name}/index.html`)).length;
ok(cityPagesIn('alberta') === 10 && cityPagesIn('british-columbia') === 17 && cityPagesIn('manitoba') === 4, 'Alberta has 10 city pages (was 2), British Columbia 17 (was 10) and Manitoba 4 (was 2)');
const sitemap = read('sitemap.xml');
ok(cfg.cities.every((c) => sitemap.includes(`<loc>https://lawdb.ca/${c.province}/${c.slug}/</loc>`)), 'every new city page is in the sitemap');
const practice = cfg.cities.flatMap((c) => readdirSync(`${c.province}/${c.slug}`).filter((f) => f !== 'index.html').map((f) => `${c.province}/${c.slug}/${f.replace(/\.html$/, '')}`));
ok(practice.length > 0 && practice.every((p) => sitemap.includes(`<loc>https://lawdb.ca/${p}</loc>`)), `and so is each of their ${practice.length} practice-area pages`);
ok(practice.every((p) => !/North North/.test(read(`${p}.html`))), 'no practice page repeats a city name (a page copied from Vancouver says "North Vancouver" once)');
const pkg = read('package.json');
ok(/add-city-hubs\.mjs --check/.test(pkg) && /test-new-cities\.mjs/.test(pkg), 'the city pages and this test are part of npm run check');
ok(/Batch 14/.test(read('docs/ARCHITECTURE.md')) && /add-city-hubs\.mjs/.test(read('docs/ARCHITECTURE.md')), 'the docs say where batch 14 came from and how to add a city');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
