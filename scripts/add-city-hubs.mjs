// Adds the city pages listed in data/new-city-hubs.json: <province>/<city>/index.html, and everything that has to know a new city page exists.
//   node scripts/add-city-hubs.mjs          creates the missing pages and brings the lists in the other pages up to date
//   node scripts/add-city-hubs.mjs --check  fails if a city page is missing or a list is out of date (npm run check runs this)
//
// A new city page is a copy of british-columbia/kamloops/index.html with the city, the province, the region and the nearby cities swapped in; the numbers, the firm lists and the
// answers that quote a count are then written by scripts/refresh-hub-counts.mjs, like for every other city (run it after this script). The page says nothing about the city that
// is not true of every city: no local court or market notes (data/city-guides.json is where sourced local facts go, apply-city-guides.mjs puts them in).
//
// What else it keeps in step, because each of these holds its own copy of the city list:
//   - the regions the Find page and every city page know (REGIONS_BY_PROVINCE and REGION_CENTERS, in /find-lawyers and in every city and province page),
//   - the list of cities that have a page of their own (CITY_PAGE_MAP in the same pages), so a click on the map goes to the city page,
//   - the "Browse by city" chips on the province page (refresh-hub-counts.mjs only counts and orders the chips that are already there),
//   - the sitemap (a city page and each of its practice-area pages).
// A city listed under "retired" in the file is taken out again from all of these (its folder, its entry in each list, its chip, its sitemap lines): a city page that no longer has the
// firms to stand on (December 2026: only firms with a logo and a cover photo stay) must not be left behind.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { loadSiteFirms } from './lib/site-firms.mjs';

const CHECK = process.argv.includes('--check');
const cfg = JSON.parse(readFileSync('data/new-city-hubs.json', 'utf8'));
const TEMPLATE = 'british-columbia/kamloops/index.html';
const PROVS = {
  alberta: { code: 'AB', name: 'Alberta', law: 'Law Society of Alberta', aid: 'Legal Aid Alberta' },
  'british-columbia': { code: 'BC', name: 'British Columbia', law: 'Law Society of British Columbia', aid: 'Legal Aid BC' },
  manitoba: { code: 'MB', name: 'Manitoba', law: 'Law Society of Manitoba', aid: 'Legal Aid Manitoba' },
};
const PRACTICE = ['business-lawyers', 'criminal-defence-lawyers', 'employment-lawyers', 'family-lawyers', 'immigration-lawyers', 'litigation-lawyers', 'personal-injury-lawyers', 'real-estate-lawyers', 'traffic-ticket-lawyers', 'wills-estate-lawyers'];
let stale = 0;
const save = (file, text) => {
  const old = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (old === text) return;
  if (CHECK) { stale++; console.error('out of date:', file); return; }
  if (file.includes('/')) mkdirSync(file.replace(/\/[^/]+$/, ''), { recursive: true });
  writeFileSync(file, text);
};

// JSON the way the pages already write it (Python's default: ", " and ": "), so a page changes only where a city was added
const py = (v) => (Array.isArray(v) ? '[' + v.map(py).join(', ') + ']' : v && typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + py(x)).join(', ') + '}' : JSON.stringify(v));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const firms = loadSiteFirms();
const centre = (province, city) => {
  const l = firms.filter((f) => f.province === province && f.city === city && Number.isFinite(f.lat));
  return l.length ? { lat: l.reduce((a, f) => a + f.lat, 0) / l.length, lng: l.reduce((a, f) => a + f.lng, 0) / l.length } : null;
};
const km = (a, b) => { const r = (d) => (d * Math.PI) / 180, dl = r(b.lat - a.lat), dg = r(b.lng - a.lng); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };

// ---------------------------------------------------------------- cities taken out again
const retired = (cfg.retired && cfg.retired.cities) || [], retiredRegions = new Set((cfg.retired && cfg.retired.regions) || []);
for (const c of retired) {
  const dir = `${c.province}/${c.slug}`;
  if (existsSync(dir)) { if (CHECK) { stale++; console.error('should be gone:', dir); } else rmSync(dir, { recursive: true, force: true }); }
}

// every city page that exists (or is about to), as { province code, city, dir }
const hubs = [];
for (const [dir, p] of Object.entries(PROVS)) for (const d of readdirSync(dir, { withFileTypes: true })) if (d.isDirectory() && existsSync(`${dir}/${d.name}/index.html`)) {
  const m = readFileSync(`${dir}/${d.name}/index.html`, 'utf8').match(/<h2>Law firms in ([^<,]+), [^<]+<\/h2>/);
  if (m) hubs.push({ code: p.code, dir, slug: d.name, city: m[1].replace(/&#x27;/g, "'").replace(/&amp;/g, '&') });
}
for (const c of cfg.cities) if (!hubs.some((h) => h.dir === c.province && h.slug === c.slug)) hubs.push({ code: PROVS[c.province].code, dir: c.province, slug: c.slug, city: c.city });
for (const h of hubs) h.ours = cfg.cities.some((c) => c.province === h.dir && c.slug === h.slug); // a city this file adds (its page may already exist)

// ---------------------------------------------------------------- the city pages
const tpl = readFileSync(TEMPLATE, 'utf8');
const PROTECT = /^(const REGIONS_BY_PROVINCE|const REGION_CENTERS|var CITY_PAGE_MAP|const firms)\b/;
for (const c of cfg.cities) {
  const file = `${c.province}/${c.slug}/index.html`;
  if (existsSync(file)) continue;
  const p = PROVS[c.province];
  const here = centre(p.code, c.city);
  if (!here) { console.error(`no firms for ${c.city}: release the batch first`); process.exit(1); }
  const near = hubs.filter((h) => h.code === p.code && h.slug !== c.slug).map((h) => ({ h, d: centre(h.code, h.city) && km(here, centre(h.code, h.city)) })).filter((x) => x.d && x.d <= 120).sort((a, b) => a.d - b.d).slice(0, 6);
  const nearHtml = near.length ? `<h3>Nearby cities</h3><div class="seo-chips">${near.map((x) => `<a class="seo-chip" href="../../${x.h.dir}/${x.h.slug}/">${esc(x.h.city)} <span>~${Math.max(5, Math.round(x.d / 5) * 5)} km</span></a>`).join('')}</div>` : null;
  const out = tpl.split('\n').map((line) => {
    if (PROTECT.test(line) || line.length > 20000) return line;
    if (/<h3>Nearby cities<\/h3>/.test(line)) return nearHtml ? line.replace(/<h3>Nearby cities<\/h3>.*$/, nearHtml.replace(/\$/g, '$$$$')) : null;
    let s = line.split('Kamloops').join(esc(c.city)).split('kamloops').join(c.slug);
    s = s.replace(/selectedRegion = "[^"]*"/, `selectedRegion = "${c.region}"`);
    if (c.province !== 'british-columbia') {
      s = s.split('Law Society of British Columbia').join(p.law).split('Legal Aid BC').join(p.aid).split('british-columbia').join(c.province).split('British Columbia').join(p.name)
        .replace(/\bBC\b/g, p.code).replace(/selectedProvince = "[A-Z]+"/, `selectedProvince = "${p.code}"`);
    }
    return s;
  }).filter((l) => l !== null).join('\n');
  save(file, out);
}

// ---------------------------------------------------------------- the lists every page carries its own copy of
const REG_FIELD = /const REGIONS_BY_PROVINCE = (\{.*?\});/s, CEN_FIELD = /const REGION_CENTERS = (\{.*?\});/s, MAP_FIELD = /var CITY_PAGE_MAP = (\{.*?\});/s;
const pageFiles = ['find-lawyers.html'];
for (const d of ['alberta', 'british-columbia', 'manitoba', 'ontario', 'quebec']) {
  if (existsSync(`${d}/index.html`)) pageFiles.push(`${d}/index.html`);
  for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && existsSync(`${d}/${e.name}/index.html`)) pageFiles.push(`${d}/${e.name}/index.html`);
}
for (const file of pageFiles) {
  let html = readFileSync(file, 'utf8');
  const old = html;
  const reg = html.match(REG_FIELD), cen = html.match(CEN_FIELD), map = html.match(MAP_FIELD);
  if (reg) {
    const r = JSON.parse(reg[1]);
    for (const [prov, list] of Object.entries(cfg.regions)) {
      r[prov] = r[prov] || [];
      for (const x of list) { const have = r[prov].find((y) => y.id === x.id); if (have) have.label = x.label; else r[prov].push({ id: x.id, label: x.label }); }
    }
    for (const prov of Object.keys(r)) r[prov] = r[prov].filter((y) => !retiredRegions.has(y.id));
    html = html.replace(REG_FIELD, () => `const REGIONS_BY_PROVINCE = ${py(r)};`);
  }
  if (cen) {
    const c = JSON.parse(cen[1]);
    for (const list of Object.values(cfg.regions)) for (const x of list) if (x.lat) c[x.id] = { lat: x.lat, lng: x.lng };
    for (const id of retiredRegions) delete c[id];
    html = html.replace(CEN_FIELD, () => `const REGION_CENTERS = ${py(c)};`);
  }
  if (map) {
    const m = JSON.parse(map[1]);
    for (const h of hubs) if (h.ours) m[`${h.city}|${h.code}`] = `${h.dir}/${h.slug}/`;
    for (const c of retired) delete m[`${c.city}|${PROVS[c.province].code}`];
    html = html.replace(MAP_FIELD, () => `var CITY_PAGE_MAP = ${py(m)};`);
  }
  // the province page's city chips: a link for each new city (the count is written by refresh-hub-counts.mjs)
  const prov = Object.entries(PROVS).find(([d]) => file === `${d}/index.html`);
  if (prov) {
    for (const c of retired.filter((x) => x.province === prov[0])) html = html.replace(new RegExp(`<a class="seo-chip" href="${c.slug}/">[^<]*<span>[^<]*</span></a>`, 'g'), '');
    for (const h of hubs.filter((x) => x.ours && x.dir === prov[0])) {
      if (!html.includes(`href="${h.slug}/"`)) html = html.replace(/(<h3>Browse by city<\/h3>\s*<div class="seo-chips">[\s\S]*?)(<\/div>)/, (_, a, b) => `${a}<a class="seo-chip" href="${h.slug}/">${esc(h.city)} <span>0</span></a>${b}`);
    }
  }
  if (html !== old) save(file, html);
}

// ---------------------------------------------------------------- the sitemap
{
  let xml = readFileSync('sitemap.xml', 'utf8');
  const old = xml;
  const today = cfg.lastmod || '2026-12-05';
  const add = (loc, priority) => { if (!xml.includes(`<loc>https://lawdb.ca/${loc}</loc>`)) xml = xml.replace('</urlset>', `  <url>\n    <loc>https://lawdb.ca/${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>\n</urlset>`); };
  for (const c of retired) xml = xml.replace(new RegExp(`  <url>\\n    <loc>https://lawdb\\.ca/${c.province}/${c.slug}/?[^<]*</loc>[\\s\\S]*?</url>\\n`, 'g'), '');
  for (const h of hubs) {
    if (!h.ours) continue;
    add(`${h.dir}/${h.slug}/`, '0.8');
    for (const t of PRACTICE) {
      if (existsSync(`${h.dir}/${h.slug}/${t}.html`)) add(`${h.dir}/${h.slug}/${t}`, '0.7');
      else xml = xml.replace(new RegExp(`  <url>\\n    <loc>https://lawdb\\.ca/${h.dir}/${h.slug}/${t}</loc>[\\s\\S]*?</url>\\n`, 'g'), '');   // a practice page that was deleted (fewer than four firms left)
    }
  }
  if (xml !== old) save('sitemap.xml', xml);
}

if (CHECK) { if (stale) process.exit(1); console.log('city pages and the lists that name them are up to date'); } else console.log(`city pages: ${cfg.cities.length} listed, lists refreshed`);
