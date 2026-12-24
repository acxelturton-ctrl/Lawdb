// The compact top of every location page and what fills it (scripts/lib/place-block.mjs, src/routes/place.js, city-pages.js place(), place-map.js):
//   node --no-warnings scripts/test-location-pages.mjs
// Every province, city and practice page has one block in the right place; the news is newest first with no picture twice, no firm twice in a row and nothing old; a small town gets
// its province's news and the heading says so; the owner's partners and Featured firms (labelled) lead the cards; the big map waits for a tap on phones.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { placeApi, placePinsApi, firmNewsApi, plain, whatOf, NEWS, CARDS, ROWS } from '../src/routes/place.js';
import { PLACE_PER_FIRM } from '../src/lib/home-feed.js';
import { PROV, BY_SLUG } from './practice-pages-core.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

// ---- the pages
{
  const wrong = []; let provs = 0, cities = 0, cases = 0;
  const check = (file, kind, before, after) => {
    const h = readFileSync(file, 'utf8'), at = h.indexOf('<!--place-->'), say = (w) => wrong.push(`${file}: ${w}`);
    if ((h.match(/<!--place-->/g) || []).length !== 1 || (h.match(/id="place"/g) || []).length !== 1) return say('not one block');
    if (!h.includes(`class="pl pl-${kind}`)) say('kind');
    if (!(h.indexOf('<h1') < at && (before < 0 || h.indexOf(before) < at) && at < h.search(after))) say('place');
    if (!/<h1[^>]*>[^<]* in <em>[^<]+<\/em>[^<]*<\/h1>/.test(h)) say('the place in the title is not gold');
    if (!/<div class="crumb"><a href="\/">Home<\/a>/.test(h)) say('breadcrumb');
    const jump = (h.match(/class="pl-browse" href="#(\w+)"/) || [])[1]; if (jump && !h.includes(`id="${jump}"`)) say(`#${jump} leads nowhere`);
    const app = h.includes('id="results"'); if (app !== h.includes(' pl-app ')) say('pl-app'); if (app && !h.includes('class="pl-open" href="#map"')) say('full map link');
    if (!/Listing <b>[\d,]+ [a-z &]*law firms?<\/b> in <strong>/.test(h)) say('count');
  };
  for (const dirName of Object.keys(PROV)) {
    check(`${dirName}/index.html`, 'prov', -1, /<section class="ab-wrap">|<!-- SEO-CITY-BLOCK -->/); provs++;
    for (const d of readdirSync(dirName, { withFileTypes: true })) {
      const dir = `${dirName}/${d.name}`; if (!d.isDirectory() || !existsSync(`${dir}/index.html`)) continue;
      if (!/<h2>Law firms in [^<,]+, [^<]+<\/h2>/.test(readFileSync(`${dir}/index.html`, 'utf8'))) continue;
      check(`${dir}/index.html`, 'city', 'id="results"', /<!-- SEO-CITY-BLOCK -->/); cities++;
      for (const f of readdirSync(dir)) if (f.endsWith('.html') && BY_SLUG.get(f.replace(/\.html$/, ''))) { check(`${dir}/${f}`, 'case', -1, /<div class="seo-text">/); cases++; }
    }
  }
  ok(provs === 5 && cities > 60 && cases > 100 && !wrong.length, `${provs} province, ${cities} city and ${cases} practice pages have the compact top${wrong.length ? ': ' + wrong.slice(0, 4).join('; ') : ''}`);
}

// ---- the answers, on a real database
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, handle TEXT, name TEXT, city TEXT, province TEXT, featured INTEGER DEFAULT 0, rating REAL, review_count INTEGER, lat REAL, lng REAL, about TEXT, hours TEXT, status TEXT DEFAULT 'live', data TEXT)");
db.exec("CREATE TABLE firm_feeds (firm_slug TEXT PRIMARY KEY, enabled INTEGER DEFAULT 1, page_only INTEGER DEFAULT 0, source TEXT DEFAULT 'auto')");
db.exec('CREATE TABLE firm_posts (id INTEGER PRIMARY KEY, firm_slug TEXT, title TEXT, url TEXT, published_at TEXT, excerpt TEXT, image_url TEXT)');
const d1 = { prepare(sql) { const st = db.prepare(sql); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; } }; return o; } };
const env = { DB: d1, PUBLIC_CACHE_TTL: '0' };
let id = 0; const day = 86400000, stamp = (d) => new Date(Date.now() - d * day).toISOString().slice(0, 19).replace('T', ' ');
const firm = (slug, city, o = {}) => db.prepare('INSERT INTO firms (slug, handle, name, city, province, featured, rating, review_count, lat, lng, about, status, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(slug, o.handle || slug.replace(/-/g, ''), o.name || slug, city, o.province || 'ON', o.featured ? 1 : 0, o.rating ?? 4.5, o.count ?? 10, o.lat ?? 43.6, o.lng ?? -79.4, o.about || null, o.status || 'live', JSON.stringify({ name: o.name || slug, caseTypes: o.types || ['family'], tags: ['Family Law'], type: o.logo ? 'logo' : 'mono', src: o.logo || '', heroImage: o.cover || '', website: 'https://www.' + slug + '.example/' }));
const post = (slug, age, image, title) => { id++; db.prepare('INSERT INTO firm_posts VALUES (?,?,?,?,?,?,?)').run(id, slug, title || `Story number ${id} about the law`, `https://${slug}.example/blog/${id}`, stamp(age), 'x', image || `https://${slug}.example/p/${id}.jpg`); };
const feed = (slug) => db.prepare('INSERT INTO firm_feeds (firm_slug) VALUES (?)').run(slug);
firm('alpha-law', 'Toronto', { rating: 5, count: 900, about: 'Alpha acts for families. Rated 5.0 from 900 Google reviews. Ask for @ann-lee.' }); firm('beta-law', 'Toronto', { featured: true, rating: 4, types: ['injury'], logo: 'images/logos/b.png', cover: 'img/b' });
firm('amer-ali-law-ottawa', 'Ottawa', { handle: 'ameralilaw', featured: true, rating: 4.9, count: 418 }); firm('gamma-law', 'St. Catharines', { rating: 4.8 }); firm('hidden-law', 'Toronto', { status: 'draft' }); firm('delta-law', 'Montreal', { province: 'QC' });
['alpha-law', 'beta-law', 'gamma-law', 'hidden-law', 'delta-law'].forEach(feed);
for (let i = 0; i < 9; i++) post('alpha-law', 1 + i); post('alpha-law', 0.5, 'https://alpha-law.example/p/same.jpg'); post('beta-law', 0.6, 'https://alpha-law.example/p/same.jpg');
for (let i = 0; i < 4; i++) post('beta-law', 3 + i); post('beta-law', 800); post('beta-law', -20); post('gamma-law', 2); post('hidden-law', 1); post('delta-law', 1);
const get = async (api, q) => (await api({ request: new Request('https://lawdb.ca/api/place?' + q), env, exec() {} })).json();
const fails = async (q) => { try { await get(placeApi, q); return 0; } catch (e) { return e.status; } };
{
  const d = await get(placeApi, 'province=ON'), n = d.news.items;
  ok(d.name === 'Ontario' && d.stats.firms === 4 && d.cards.length <= CARDS && d.rows.length <= ROWS && !JSON.stringify(d).includes('hidden-law') && !JSON.stringify(d).includes('delta-law'), 'a province: its live firms only, and no other province');
  ok(d.rows[0].slug === 'amer-ali-law-ottawa' && d.rows[1].slug === 'beta-law' && d.rows[2].slug === 'alpha-law' && d.rows[1].featured === true, 'the owner\'s partner, then Featured (marked as such), then by rating');
  ok(d.cards[0].slug === 'amer-ali-law-ottawa' && !('text' in d.cards[0]) && d.cards.find((c) => c.slug === 'beta-law').cover === '/img/b', 'the same firms lead the cards, with their cover and logo');
  ok(n.length <= NEWS && new Set(n.map((x) => x.image)).size === n.length, 'no picture twice');
  ok(n.length === 10 && new Set(n.map((x) => x.firm)).size === 3 && n.every((x, i) => !i || n[i - 1].firm !== x.firm), 'no firm twice in a row');
  ok(n.filter((x) => x.firm === 'alpha-law').length <= PLACE_PER_FIRM && n.every((x) => { const a = Date.now() - Date.parse(x.at); return a > 0 && a < 731 * day; }), `at most ${PLACE_PER_FIRM} a firm, nothing older than two years or dated in the future`);
  ok(n.every((x) => /^\/news\/[a-z-]+\/[a-z0-9-]+-\d+$/.test(x.href) && x.firmHref.startsWith('/')), 'a story opens on LawDB');
  ok(d.rows.find((r) => r.slug === 'alpha-law').text === 'Alpha acts for families. Ask for Ann Lee.', 'a row\'s text has no lawyer tags and does not repeat the rating');
}
{
  const t = await get(placeApi, 'province=ON&city=toronto&type=injury'); ok(t.what === 'personal injury' && t.stats.firms === 1 && t.news.lead === 'News from personal injury firms in ' && t.news.where === 'Toronto', 'a city and a kind of case: only those firms, and their news');
  const s = await get(placeApi, 'province=ON&city=St.%20Catharines'), s2 = await get(placeApi, 'province=ON&city=st-catharines'); ok(s.name === 'St. Catharines' && s2.name === s.name && s.news.lead === 'Law firm news in ' && s.news.where === 'Ontario', 'a small town (by name or by address) gets its province\'s news, and the heading says Ontario');
  ok((await fails('province=ON&city=nowhere')) === 404 && (await fails('province=XX')) === 404 && (await fails('')) === 404, 'an unknown place is a 404');
  const pins = await get(placePinsApi, 'province=ON&city=toronto&type=family'); ok(pins.length === 1 && pins[0][3] === '/alphalaw' && (await get(placePinsApi, 'province=ON')).length === 4, 'the small map has the pins of the page\'s own firms');
}
// ---- the Find page: news from the firms a search listed
{
  const words = (d) => d.news.lead + d.news.where, a = await get(firmNewsApi, 'firms=alpha-law,beta-law&province=ON'), all = await get(firmNewsApi, '');
  ok(words(a) === 'News from the firms listed' && a.news.items.length > 3 && a.news.items.every((x) => ['alpha-law', 'beta-law'].includes(x.firm)), 'a search: the news is from the firms in its list, and only from them');
  const few = await get(firmNewsApi, 'firms=gamma-law,hidden-law&province=ON'), typed = await get(firmNewsApi, 'firms=gamma-law&province=ON&type=injury');
  ok(words(few) === 'Law firm news in Ontario' && words(typed) === 'News from personal injury firms in Ontario', 'firms with little news: the province\'s, and the heading says so');
  ok(words(all) === 'Law firm news in Canada' && all.news.items.some((x) => x.firm === 'delta-law' && x.place === 'Montreal, Quebec') && !JSON.stringify(all).includes('hidden-law'), 'before a search: all of Canada, each story with its own province');
  ok(words(await get(firmNewsApi, "firms=x'%20OR%201=1--,&province=ZZ&type=nope")) === words(all), 'anything odd in the address is ignored');
  const p2 = await get(firmNewsApi, 'firms=&news=10'); ok(!p2.news.items.some((x) => all.news.items.some((y) => y.id === x.id)), '"Show more news" brings other stories');
}
{
  const page = readFileSync('find-lawyers.html', 'utf8'), js = readFileSync('lawdb-map.js', 'utf8'), css = readFileSync('lawdb-map.css', 'utf8');
  const at = (s) => page.indexOf(s); ok(at('id="results"') < at('id="findNews"') && at('id="findNews"') < at('id="resGuides"') && at('id="resGuides"') < at('id="browse"'), 'the Find page: results, then the news, then the guides, then the long lists');
  ok(/<section class="browse"[^>]*><details><summary><h2 id="browseH">/.test(page) && (page.slice(at('id="browse"'), at('<!--/browse-links-->')).match(/<a href="\//g) || []).length > 100, 'the lists of cities and case types are folded, with every link still in the page');
  ok(/html body\.gm-flow \.gm-panel\{ position:static;[^}]*touch-action:auto;/.test(css) && /html body\.gm-flow \.gm-scroll\{ overflow:visible; \}/.test(css) && js.includes('if(!isMobile() || flow() || e.touches.length !== 1) return;'), 'on a phone the list does not scroll inside its own box');
  ok(/\.gm-scroll\{ flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; \}/.test(css), 'on a computer the wheel goes on to the page at the end of the list');
  ok(js.includes("setProperty('--gm-top', $('gmTop').offsetHeight + 6 + 'px')"), 'the filters do not cover the heading of the pulled-up list');
}
ok(plain('See @tim-boland and a@b.ca') === 'See Tim Boland and a@b.ca' && whatOf('family') === 'family' && whatOf('business') === 'business' && whatOf('wills') === 'wills & estates', 'words: a lawyer tag becomes a name, an email address is left alone');

// ---- the scripts
{
  const js = readFileSync('city-pages.js', 'utf8'), map = readFileSync('place-map.js', 'utf8'), big = readFileSync('lawdb-map.js', 'utf8'), css = readFileSync('city-pages.css', 'utf8');
  ok(map.includes('cooperativeGestures: true'), 'one finger scrolls the page: the small map does not trap it');
  ok(/if\(isMobile\(\) && \$\('place'\)\)\{\s*document\.addEventListener\('lawdb:fullmap'/.test(big) && big.includes('if(!app) return;') && js.includes("new CustomEvent('lawdb:fullmap')"), 'on a phone the whole search map is built only when it is opened');
  ok(css.includes('body:has(.pl-app):not(.pl-full) #results { display:none !important; }') && js.includes("history.pushState({ plMap: 1 }, '', '#map')") && js.includes("addEventListener('popstate', sync)") && css.includes('overflow:hidden; overflow:clip; }') && js.includes('res.scrollTop = 0'), 'it opens over the page, and the Back button closes it');
  ok(!/#2a2a2a[^;}]*;[^}]*\}/.test((css.match(/\.pl-cover \{[^}]*\}/) || [''])[0]) && !css.includes('.cp-bg') && !js.includes('skyline'), 'no black band and no drawn map are left');
  ok(readFileSync('lawdb-map.css', 'utf8').includes('.gm-panel{ opacity:.999; }'), 'no blank strip over the map when a firm opens from a link');
}
console.log(bad ? `${bad} location page check(s) failed` : 'location page checks passed');
process.exit(bad ? 1 : 0);
