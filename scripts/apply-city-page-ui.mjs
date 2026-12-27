// Wires the city pages' upgrade (city-pages.css and city-pages.js: firm cards that can be searched and sorted, the side rail, the count-up and fade-in motion)
// into the pages that use it:
//   - every city case-type page (<province>/<city>/<practice>-lawyers.html): the stylesheet, the script, and on <body> the page's city, province and case
//     type (data-city, data-prov, data-type), which is how the script knows which live list to ask for;
//   - the Find page (find-lawyers.html): the stylesheet and the script, for the news under its results;
//   - every city hub (<province>/<city>/index.html) and province hub (<province>/index.html): the stylesheet and the script (numbers and fade-ins only).
// Every page also gets the compact top of a location page (scripts/lib/place-block.mjs). On the case-type pages it swaps the top bar's two buttons for the sign-in page's single
// outlined "Sign in" button.
// The two files are linked with a short hash of their contents (?v=...), so a change to either one reaches visitors at once; this script re-links every page.
//   node scripts/apply-city-page-ui.mjs          rewrites the pages
//   node scripts/apply-city-page-ui.mjs --check  fails if a page is out of date (npm run check runs this)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PROV, BY_SLUG, esc } from './practice-pages-core.mjs';
import { placeBlock, PLACE_RE } from './lib/place-block.mjs';

const CHECK = process.argv.includes('--check');
const hash = (f) => createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 8);
const CSS = `<link rel="stylesheet" href="../../city-pages.css?v=${hash('city-pages.css')}">`;
const JS = `<script src="../../city-pages.js?v=${hash('city-pages.js')}" defer></script>`;
const NAV = '<nav class="desktop-nav" aria-label="Primary"><a href="/find-lawyers">Find Your Lawyer</a><a href="/list-your-firm">List Your Firm</a><a href="/for-firms">For Law Firms</a><a href="/news">LawDB News</a><span class="nav-sep" aria-hidden="true"></span><a class="nav-signin" href="/account/">Sign in</a></nav>';
const CSS_P = CSS.replace('../../', '../'); // province hubs sit one folder up
const JS_P = JS.replace('../../', '../');

let stale = 0, pages = 0;
function apply(file, { css, js, body, top }) {
  const old = readFileSync(file, 'utf8');
  let html = old;
  const sheet = /<link rel="stylesheet" href="(?:\.\.\/)+site\.css[^"]*">/, script = /<script src="(?:\.\.\/)+site\.js[^"]*" defer><\/script>/;
  if (!sheet.test(html) || !script.test(html)) { console.error(`${file}: site.css or site.js link not found`); stale++; return; }
  html = html.replace(/\n?<link rel="stylesheet" href="(?:\.\.\/)+city-pages\.css[^"]*">/, '').replace(/\n?<script src="(?:\.\.\/)+city-pages\.js[^"]*" defer><\/script>/, '');
  html = html.replace(sheet, (m) => `${m}\n${css}`).replace(script, (m) => `${m}\n${js}`);
  if (body) {
    const m = html.match(/<body class="([^"]*)"[^>]*>/);
    if (!m) { console.error(`${file}: <body class> not found`); stale++; return; }
    const classes = m[1].split(/\s+/).filter((c) => c && c !== 'pg-city');
    html = html.replace(m[0], `<body class="${[...classes, 'pg-city'].join(' ')}" data-city="${esc(body.city)}" data-prov="${body.code}" data-type="${body.type}">`);
    html = html.replace(/<nav class="desktop-nav"[^>]*>[\s\S]*?<\/nav>/, () => NAV);
  }
  if (top) html = top(html, file);
  pages++;
  if (html === old) return;
  if (CHECK) { stale++; console.error('out of date:', file); } else writeFileSync(file, html);
}

const PROV_NAME = { ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba' };
const chipsUnder = (html, re) => { const m = html.match(re); if (!m) return 0; const box = html.slice(m.index).match(/<div class="seo-chips">([\s\S]*?)<\/div>/); return box ? (box[1].match(/<a /g) || []).length : 0; };
const listed = (html, file) => { const m = html.match(/LawDB lists ([\d,]+) /); if (!m) console.error(`${file}: no firm count found`); return m ? Number(m[1].replace(/,/g, '')) : 0; };
const jump = (html, re) => html.replace(/<span id="areas" class="pl-jump"><\/span>/, '').replace(re, (h) => `<span id="areas" class="pl-jump"></span>${h}`);

// a city page: the breadcrumb and the title (shown on phones; on a computer the search map has its own heading), then the block after the search map
function cityTop({ code, city, dirName }) {
  return (html, file) => {
    const place = `${esc(city)}, ${PROV_NAME[code]}`, areas = /<h3>Browse by practice area/;
    html = jump(html, areas);
    html = html.replace(/<div class="crumb">[\s\S]*?<\/div>\s*(?=<h1[^>]*>Find a Lawyer in )/, '').replace(/<h1([^>]*)>Find a Lawyer in (?:<em>)?([^<]+?)(?:<\/em>)?<\/h1>/, (_, a, p) => `<div class="crumb"><a href="/">Home</a> &rsaquo; <a href="/${dirName}/">${PROV_NAME[code]}</a> &rsaquo; ${esc(city)}</div>\n  <h1${a}>Find a Lawyer in <em>${p}</em></h1>`);
    const n = chipsUnder(html, areas), block = placeBlock({ kind: 'city', app: true, code, city, n: listed(html, file), place, full: '#map', browse: n ? { href: '#areas', text: 'Browse by practice area', n, one: 'area', many: 'areas' } : null });
    html = html.replace(PLACE_RE, '\n');
    const at = html.search(/<section style="[^"]*">\s*<h2[^>]*>Related reading|<!-- SEO-CITY-BLOCK -->/);
    if (at < 0) { console.error(`${file}: no place for the location block`); stale++; return html; }
    return `${html.slice(0, at).trimEnd()}\n${block}\n\n${html.slice(at)}`;
  };
}
// a city's practice page: the block sits right under the title, before the text and the full list
function caseTop({ code, city, type }) {
  return (html, file) => {
    const place = `${esc(city)}, ${PROV_NAME[code]}`, other = /<h2 class="seo-h">Other practice areas in /;
    html = jump(html, other).replace(PLACE_RE, '\n');
    const what = (html.match(/LawDB lists [\d,]+ (.+?) law firms? /) || [])[1] || '', n = chipsUnder(html, other);
    const block = placeBlock({ kind: 'case', code, city, type, n: listed(html, file), what, place, full: `./?case=${type}#map`, browse: n ? { href: '#areas', text: 'Other practice areas', n, one: 'area', many: 'areas' } : null });
    if (!/<h1>/.test(html)) { console.error(`${file}: no title found`); stale++; return html; }
    return html.replace(/<h1>([\s\S]*?)<\/h1>\s*/, (_, t) => { const plain = t.replace(/<\/?em>/g, ''), i = plain.lastIndexOf(` in ${place}`); return `<h1>${i > 0 ? `${plain.slice(0, i)} in <em>${plain.slice(i + 4)}</em>` : plain}</h1>\n${block}\n  `; });
  };
}

for (const [dirName, code] of Object.entries(PROV)) {
  if (!existsSync(`${dirName}/index.html`)) continue;
  apply(`${dirName}/index.html`, { css: CSS_P, js: JS_P });
  for (const d of readdirSync(dirName, { withFileTypes: true })) {
    const dir = `${dirName}/${d.name}`;
    if (!d.isDirectory() || !existsSync(`${dir}/index.html`)) continue;
    const hub = readFileSync(`${dir}/index.html`, 'utf8');
    const hm = hub.match(/<h2>Law firms in ([^<,]+), ([^<]+)<\/h2>/);
    if (!hm) continue;
    const city = hm[1].replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    apply(`${dir}/index.html`, { css: CSS, js: JS, top: cityTop({ code, city, dirName }) });
    for (const f of readdirSync(dir)) {
      const type = BY_SLUG.get(f.replace(/\.html$/, ''));
      if (!type || !f.endsWith('.html')) continue;
      apply(`${dir}/${f}`, { css: CSS, js: JS, body: { city, code, type: type[0] }, top: caseTop({ code, city, type: type[0] }) });
    }
  }
}
// the Find page: the same two files, for the news under its results
{
  const old = readFileSync('find-lawyers.html', 'utf8'), html = old.replace(/city-pages\.css\?v=\w+/, `city-pages.css?v=${hash('city-pages.css')}`).replace(/city-pages\.js\?v=\w+/, `city-pages.js?v=${hash('city-pages.js')}`);
  if (!/city-pages\.css\?v=/.test(html) || !/city-pages\.js\?v=/.test(html)) { console.error('find-lawyers.html: city-pages files are not linked'); stale++; }
  if (html !== old) { if (CHECK) { stale++; console.error('out of date: find-lawyers.html'); } else writeFileSync('find-lawyers.html', html); }
}
if (CHECK) { if (stale) process.exit(1); console.log(`city page upgrade is wired in (${pages} pages)`); }
else console.log(`city page upgrade wired into ${pages} pages`);
