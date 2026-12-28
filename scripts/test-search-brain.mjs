// The search box understands what people type (suggest.js: LawdbSearch, the brain, and LawdbSuggest, the box; the map's box uses the same brain), and shows a firm with several offices once,
// with its cities (src/lib/firm-groups.js). The lawyers, areas of law, languages and guides come from /api/search-index (src/lib/search-index.js).
//   node --no-warnings scripts/test-search-brain.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { coreName, groupFirms, officesForSearch } from '../src/lib/firm-groups.js';
import { buildSearchIndex } from '../src/lib/search-index.js';
import { searchIndexJson, slimRow } from '../src/routes/dynamic.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// ---- which listings are one firm (made-up firms, except the two sets checked by hand)
const f = (slug, name, city, province, website, extra = {}) => ({ slug, handle: slug.replace(/-/g, ''), name, city, province, website, address: `1 Main St, ${city}, ${province}`, featured: false, rating: 4.5, count: 10, tags: ['Law firm'], caseTypes: ['family'], ...extra });
const same = [f('maple-law-ottawa', 'Maple Law', 'Ottawa', 'ON', 'https://maplelaw.test/ottawa', { count: 90 }), f('maple-law-calgary', 'Maple Law Calgary', 'Calgary', 'AB', 'https://www.maplelaw.test/')];
const rivals = [f('birch-law', 'Birch Law', 'Surrey', 'BC', 'https://birchlaw.test'), f('birch-law-firm', 'Birch Law Firm', 'Brampton', 'ON', 'https://birchlawyer.test'), f('no-site-a', 'Cedar Law', 'Regina', 'SK', ''), f('no-site-b', 'Cedar Law', 'Moncton', 'NB', '')];
const shared = [f('one-chambers', 'Aspen Law', 'Toronto', 'ON', 'https://chambers.test'), f('two-chambers', 'Willow Legal', 'Toronto', 'ON', 'https://chambers.test')];
const groups = groupFirms([...same, ...rivals, ...shared], []);
ok(JSON.stringify([...(groups.get('maple-law-calgary') || [])]) === '["maple-law-ottawa","maple-law-calgary"]', 'one name and one website in two cities is one firm, the listing without a city in its name first');
ok(!groups.has('birch-law') && !groups.has('birch-law-firm'), 'the same name with a similar website is not enough: two firms can share a name');
ok(!groups.has('no-site-a') && !groups.has('no-site-b'), 'the same name with no website is not enough');
ok(!groups.has('one-chambers') && !groups.has('two-chambers'), 'two firms that share a website but not a name stay two firms');
ok((groupFirms(rivals, [{ main: 'birch-law', location: 'birch-law-firm' }]).get('birch-law-firm') || [])[0] === 'birch-law', 'listings the owner or an admin linked are one firm, the main one first');
ok(coreName('Maple Law Calgary', 'Calgary').join() === 'maple' && coreName('Maple Lawyers LLP', 'Ottawa').join() === 'maple', 'the city and words like Law, Lawyers and LLP are not part of what is compared');
const off = officesForSearch(same, []);
ok(off.get('maple-law-ottawa').of.map((o) => `${o.c}, ${o.p}`).join(' | ') === 'Ottawa, ON | Calgary, AB' && off.get('maple-law-calgary').om === 'maple-law-ottawa', 'the main listing carries every office, the other one points at it');
const listed = f('oak-legal', 'Oak Legal', 'Toronto', 'ON', 'https://oak.test', { offices: [{ city: 'Halifax', province: 'NS', address: '1 Pier Rd, Halifax, NS' }] });
ok((officesForSearch([listed], []).get('oak-legal') || { of: [] }).of.some((o) => o.c === 'Halifax' && /^oaklegal\/offices\/halifax$/.test(o.a)), 'an office a firm lists on its profile counts, and opens that office\'s page');
const slim = JSON.parse(slimRow(listed, null, { of: [{ c: 'Toronto', p: 'ON', a: 'oaklegal' }] }));
ok(slim.of && !('offices' in slim), 'the list sent to browsers carries the short form, not the addresses');

// ---- the index
const rec = (o) => ({ featured: false, ...o });
const RECORDS = [
  rec({ slug: 'pine-law', details: { lawyers: [{ name: 'Dana Whitlock', title: 'Lawyer' }], areas: ['Charity and non-profit law', 'Family law'], languages: ['English', 'Punjabi'] } }),
  rec({ slug: 'elm-law', details: { lawyers: [{ name: 'Robin Castellan', title: 'Lawyer' }], areas: ['Professional regulation'], languages: ['Punjabi', 'Persian'] } }),
  rec({ slug: 'hidden-law', lawyersOff: true, details: { lawyers: [{ name: 'Private Person', title: 'Lawyer' }], areas: ['Aviation law'] } }),
];
const ix = buildSearchIndex(RECORDS, [{ slug: 'ontario-small-claims', title: 'Ontario Small Claims Court: a guide' }]);
ok(ix.people.some((p) => p[0] === 'Dana Whitlock' && ix.firms[p[1]] === 'pine-law' && p.length === 2), 'a lawyer named on a profile is in the index, with no page of their own claimed');
ok(!JSON.stringify(ix.people).includes('Private Person'), 'a firm that turned its lawyers off names none');
{ // pictures: the ones the firm's own page shows, and no other
  const hex = 'ab12'.repeat(6), hex2 = 'cd34'.repeat(6), site = 'https://firm.test/dana.jpg';
  const pics = buildSearchIndex([rec({ slug: 'photo-law', name: 'Photo Law', lawyers: [
    { name: 'Dana Accepted', slug: 'dana-accepted', title: 'Partner', photo: site, photoConfirmed: false }, { name: 'Omar Undecided', slug: 'omar-undecided', title: 'Partner', photo: site, photoConfirmed: false },
    { name: 'Erin Erased', slug: 'erin-erased', title: 'Partner', photo: site, photoConfirmed: false }, { name: 'Uma Uploaded', slug: 'uma-uploaded', title: 'Partner', photo: `/img/${hex2}`, photoConfirmed: true }],
  lawyerPhotos: { 'dana-accepted': { status: 'ok', photo: `/img/lawyer/${hex}` }, 'erin-erased': { status: 'no' } } })]).people, of = (n) => pics.find((p) => p[0] === n);
  ok(of('Dana Accepted')[3] === `lawyer/${hex}` && of('Uma Uploaded')[3] === hex2, 'a picture that was accepted, or that the firm added, goes with the lawyer into the search box');
  ok(of('Omar Undecided').length === 2 && of('Erin Erased').length === 2 && !JSON.stringify(pics).includes('firm.test'), 'a picture nobody has accepted yet, or one that was erased, does not'); }
ok(ix.langs.Punjabi.length === 2 && ix.langs.Farsi.length === 1 && !ix.langs.English && !ix.langs.Persian, 'languages: Persian and Farsi are one, English is not listed');
ok(ix.guides[0][1] === 'blog/ontario-small-claims', 'the guides are in the index');

// ---- the box, run the way a browser runs it with a pretend page
const el = () => { const a = {}, h = {}; return { h, value: '', innerHTML: '', id: 'box', classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); }, toggle() {} }, setAttribute(k, v) { a[k] = String(v); }, getAttribute(k) { return k in a ? a[k] : null; }, removeAttribute(k) { delete a[k]; }, addEventListener(t, fn) { (h[t] = h[t] || []).push(fn); }, closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, contains() { return false; }, focus() {} }; };
const store = {}, win = { addEventListener() {}, location: { href: '' } }, places = { ok: true, json: async () => JSON.parse(read('places.json')) };
const box = { window: win, document: { addEventListener() {}, createElement: () => el(), head: { appendChild() {} } }, sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } }, navigator: {}, Event: function () {}, fetch: async () => places, Promise, setTimeout, JSON, Math, Date, String, Number, Object, Array, Error };
vm.runInNewContext(read('lawdb-places.js'), box); vm.runInNewContext(read('suggest.js'), box);
const FIRMS = [
  f('maple-injury', 'Maple Injury Lawyers', 'Vancouver', 'BC', '', { caseTypes: ['injury'], count: 200, of: [{ c: 'Vancouver', p: 'BC', a: 'mapleinjury', s: 'maple-injury' }, { c: 'Toronto', p: 'ON', a: 'mapleinjurytoronto', s: 'maple-injury-toronto' }, { c: 'Calgary', p: 'AB', a: 'mapleinjury/offices/calgary' }, { c: 'Gander', p: 'NL', a: 'mapleinjury/offices/gander' }] }),
  f('maple-injury-toronto', 'Maple Injury Lawyers Toronto', 'Toronto', 'ON', '', { caseTypes: ['injury'], om: 'maple-injury' }),
  f('pine-law', 'Pine & Partners Family Law', 'Surrey', 'BC', '', { rating: 4.9 }), f('elm-law', 'Elm Law', 'Toronto', 'ON', '', { caseTypes: ['employment'], featured: true }),
  f('hidden-law', 'KS Lawyers', 'Ottawa', 'ON', ''), f('clarity', 'Clarity Law', 'Saskatoon', 'SK', '', { caseTypes: ['realestate'] }), f('ottawa-family-lawyers', 'Ottawa Family Lawyers', 'Ottawa', 'ON', ''),
  f('big-ottawa', 'Rideau Counsel', 'Ottawa', 'ON', '', { rating: 5, count: 300 }), f('province-city', 'Highway Tickets', 'Ontario', 'ON', '', { caseTypes: ['traffic'] }), f('montreal', 'Lac Avocats', 'Montreal', 'QC', ''), f('bow', 'Bow Counsel', 'Calgary', 'AB', ''),
];
const input = el(), out = el(), api = win.LawdbSuggest(input, out, { firms: FIRMS, root: '/', index: ix });
const show = async (q) => { input.value = q; api.render(); await new Promise((r) => setTimeout(r, 15)); return out.innerHTML.replace(/<\/?mark>/g, ''); };
const hrefs = (h) => [...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
await api.answer('warm up');

const m = await show('maple');
ok((m.match(/Maple Injury Lawyers<\/span>/g) || []).length === 1 && /4 offices/.test(m), 'a firm with four offices is one row');
ok(/>Vancouver, BC<\/a>/.test(m) && /href="\/mapleinjurytoronto"[^>]*>Toronto, ON/.test(m) && /href="\/mapleinjury\/offices\/calgary"[^>]*>Calgary, AB/.test(m), 'with a button per city, each opening that office');
ok(!/ls-rate/.test(m), 'and no single rating: each office has its own');
ok(/<mark>Maple<\/mark>/.test((await show('maple'), out.innerHTML)), 'the letters that were typed are marked in the name');
const mt = await show('maple toronto');
ok(hrefs(mt)[0] === '/mapleinjurytoronto' && /Toronto, ON &middot; 1 of 4 offices/.test(mt), 'the name and a city: that office');
ok(/Maple Injury Lawyers/.test(await show('maple gander')), 'also when nobody else is listed in that town');
for (const q of ['maple injury lawyers', 'lawyers maple injury', 'mapleinjury', 'mapel injury', 'pine and partners family law', 'pine partners', 'clarity law', 'ks', 'rideau counsell']) ok(/ls-firm/.test(await show(q)) && /Law firms/.test(out.innerHTML), `"${q}" finds the firm`);
const fo = await show('family lawyer in ottawa');
ok(/Family Law in Ottawa/.test(fo) && hrefs(fo)[0] === '/bigottawa' && !/>Law firms</.test(fo.slice(0, fo.indexOf('/bigottawa'))), 'a normal search still lists the city\'s firms first, not a firm that happens to be called that');
ok(/Showing results for <b>personal injury toronto<\/b>/.test(await show('personl injury torotno')), 'a misspelled search is corrected, and the box says so');
ok(/Keswick, ON/.test(await show('criminal lawyer keswick')) && !/Showing results for/.test(out.innerHTML), 'a town with no firm is a town, not a spelling mistake');
ok(/Employment Law in Toronto/.test(await show('I got fired in Toronto')) && /Family Law in Montreal/.test(await show('avocat divorce montréal')), 'everyday words and French');
ok(/Wills &amp; Estates in Ontario|none listed/.test(await show('family lawyer in ontario')) === false && /Family Law in Ontario/.test(out.innerHTML), '"in Ontario" is the province, even though one firm gives Ontario as its city');
const p = await show('dana whitlock');
ok(/ls-lawyer/.test(p) && hrefs(p)[0] === '/pinelaw' && !/ls-lawyer/.test(await show('private person')), 'a lawyer a firm names is found and opens the firm; one the firm hides is not');
const ch = await show('charity law');
ok(/Firms that list &ldquo;charity&rdquo;/.test(ch) && hrefs(ch)[0] === '/pinelaw' && !/Clarity/.test(ch), 'an area of law a firm lists is found, and a firm with a similar name does not get in the way');
const pj = await show('punjabi lawyer surrey');
ok(/Punjabi-speaking lawyers in Surrey/.test(pj) && hrefs(pj)[0] === '/pinelaw' && !/elmlaw/.test(pj), 'a language and a city');
ok(/none in Surrey yet, elsewhere in Canada/.test(await show('farsi lawyer surrey')) && /\/elmlaw/.test(out.innerHTML), 'none there: the box says so and shows the others');
ok(/blog\/ontario-small-claims/.test(await show('small claims court guide')), 'a guide is suggested by its title');
ok(/ls-empty/.test(await show('zzzqqq')) && /data-open-ai/.test(out.innerHTML), 'nothing at all: the box says so and offers LawDB AI');

// ---- Enter and the Search button
const go = async (q) => JSON.stringify(await api.answer(q));
ok(await go('maple calgary') === '{"go":"mapleinjury/offices/calgary"}' && await go('rideau counsel') === '{"go":"bigottawa"}' && await go('dana whitlock') === '{"go":"pinelaw"}', 'a name goes straight to the office, the firm, or the lawyer\'s firm');
ok(await go('family lawyer in ottawa') === '{"q":"family lawyer in Ottawa"}' && await go('personl injury torotno') === '{"q":"personal injury lawyer in Toronto"}', 'a search runs in the words the results page knows');
ok(await go('charity law') === '{"stay":true}' && await go('criminal lawyer keswick') === 'null', 'a list in the box stays open; a small town is left to the results page');

// ---- what is kept, and where
const src = read('suggest.js');
ok(/sessionStorage\.setItem\(RECENT/.test(src) && !/localStorage|document\.cookie|sendBeacon/.test(src), 'recent searches stay in this browser tab');
store['lawdb.recent'] = JSON.stringify([{ t: '<img src=x>' }]);
ok(/Recent/.test(await show('')) && /&lt;img src=x&gt;/.test(out.innerHTML) && !/<img src=x>/.test(out.innerHTML), 'and are written out as text');
const map = read('lawdb-map.js'), pages = ['index.html', 'find-lawyers.html'].map(read);
ok(/return typeof loadFirms === 'function' \? loadFirms\(\)/.test(map) && /^function loadFirms\(\)/m.test(read('find-lawyers.html')), 'the map\'s box waits for the firm list on the Find page: tapped early, it used to be built from an empty list and never found a name');
ok(/has-pic/.test(map) && /pic: h\.l\.p/.test(map) && /\.gm-sug-ico img\{/.test(read('lawdb-map.css')) && /\.ls-pic img\{/.test(read('lawdb-search.css')) && /l\.p\?'<img src=/.test(read('suggest.js')), 'both boxes draw a lawyer\'s picture');
ok(/window\.LawdbSearch\(firms\)/.test(map) && map.includes(`suggest.js?v=${pages[0].match(/suggest\.js\?v=(\d+)/)[1]}`) && pages.every((h) => h.includes(`suggest.js?v=${pages[0].match(/suggest\.js\?v=(\d+)/)[1]}`)), 'the map\'s box uses the same brain, in the same version');
// the live site keeps a copy of the answer (the end-to-end test runs with that off): called the way src/worker.js calls an /api route
{
  const kept = new Map(), later = [], was = globalThis.caches;
  globalThis.caches = { default: { match: async (k) => { const r = kept.get(k.url); return r && r.clone(); }, put: async (k, r) => { kept.set(k.url, r); } } };
  let reads = 0;
  const env = { PUBLIC_CACHE_TTL: '60', ASSETS: { fetch: async () => new Response('', { status: 404 }) }, DB: { prepare: (q) => ({ all: async () => { reads++; return { results: /blog_posts/.test(q) ? [{ data: '{"slug":"a","title":"A guide"}' }] : RECORDS.map((r) => ({ slug: r.slug, handle: null, featured: 0, data: JSON.stringify(r) })) }; }, bind() { return this; } }) } };
  const call = () => searchIndexJson({ request: new Request('https://lawdb.test/api/search-index'), env, exec: (p) => later.push(p) });
  const first = await call(), body = await first.json(), n = reads; await Promise.all(later); const second = await call();
  ok(first.status === 200 && body.people.length === 2 && second.status === 200 && reads === n && later.length === 1, 'the index is served and a copy of it is kept, as on the live site');
  globalThis.caches = was;
}
ok(/route\('GET', '\/api\/search-index', dyn\.searchIndexJson\)/.test(read('src/worker.js')), 'the index has its address');

console.log(bad ? `\n${bad} check(s) failed` : '\nall search checks passed');
process.exit(bad ? 1 : 0);
