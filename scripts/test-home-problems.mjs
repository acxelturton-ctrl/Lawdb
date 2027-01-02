// "What's going on?" on the home page, and the case pages in the search box: the panels are built from the pages' own words, the numbers are counted once a day and never written into a file,
// and a search still shows its firms (scripts/build-home-problems.mjs, src/lib/topics.js, src/lib/search-index.js, suggest.js).
//   node --no-warnings scripts/test-home-problems.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { makeDb } from './lib/intake-harness.mjs';
import { TOPICS, topicCounts, topicStats, refreshTopicCounts } from '../src/lib/topics.js';
import { buildSearchIndex } from '../src/lib/search-index.js';
import { renderTopicPage } from '../src/render/topic-page.js';
import { PROBLEMS, inPage } from './build-home-problems.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const plain = (h) => h.replace(/<[^>]*>/g, '');

// ---- the home page
const home = read('index.html'), sec = home.slice(home.indexOf('<!--problems-->'), home.indexOf('<!--/problems-->'));
ok(sec.length > 1000 && inPage(home) === home, 'the home page is up to date with the case pages (node scripts/build-home-problems.mjs)');
const open = [...sec.matchAll(/<a href="([^"]+)" data-open="([^"]+)"/g)];
ok(PROBLEMS.length === 10 && open.length === 6 && open.every(([, href, id]) => TOPICS.some((t) => t.path === href && id === `wg-${t.id}`) && sec.includes(`class="wg-p" id="${id}" hidden`)), 'ten problems: six open a closed panel, and each is a link to its page without scripts');
for (const t of TOPICS) ok(t.home ? (t.home.steps.length === 3 && t.home.steps.every((s) => s.length <= 95) && t.home.h.length <= 42 && sec.includes(`href="${t.path}"`) && sec.includes(`href="${t.path}#firms"`)) : sec.includes(`href="${t.path}"`), `${t.path}: on the home page${t.home ? ', with three short steps' : ', as a link'}`);
ok(TOPICS.every((t) => !t.home || sec.includes(`data-live="topic:${t.id}"></span>`)) && !/\d{2,} firms/.test(plain(sec)), 'the file carries no number of firms that could go stale');
ok(!/[\u2013\u2014]/.test(sec) && home.includes("a.setAttribute('aria-expanded','false')") && /scrollIntoView\(\{block:'nearest'/.test(home), 'a screen reader hears what is open, and the panel comes into view');
ok(existsSync(new URL('../find-lawyers.html', import.meta.url)) && PROBLEMS.filter((p) => !p.topic).every((p) => sec.includes(`data-say="${p.fill}"`)), 'the other four still fill the search bar');

// ---- the numbers
const { raw, d1 } = makeDb(), env = { DB: d1 };
ok(JSON.stringify(await topicCounts(env)) === '{}', 'before the first count there is no number');
const T = TOPICS.find((t) => t.id === 'divorce');
for (const p of T.practice.slice(0, 3)) raw.prepare("INSERT INTO firms (slug, handle, name, city, province, region, featured, data, status) VALUES (?, ?, ?, 'Toronto', 'ON', 'gta', 0, ?, 'live')").run(p.slug, p.slug.replace(/-/g, ''), p.slug, JSON.stringify({ caseTypes: ['family'] }));
const now = Date.now();
ok(await refreshTopicCounts(env, now) === true && (await topicCounts(env)).divorce === 3, 'the firms are counted the way the page lists them');
raw.prepare("UPDATE firms SET status = 'hidden' WHERE slug = ?").run(T.practice[0].slug);
ok(await refreshTopicCounts(env, now + 3600e3) === false && await refreshTopicCounts(env, now + 21 * 3600e3) === true && (await topicCounts(env)).divorce === 2 && (await topicStats(env)).top.divorce.length === 2, 'once a day, not every hour; the first firms are kept too');
ok(JSON.stringify(await topicCounts({ DB: { prepare() { throw new Error('down'); } } })) === '{}', 'without the database the words leave the number out');
ok(/refreshTopicCounts\(env\)/.test(read('src/lib/hourly.js')) && /k\.startsWith\('topic:'\)/.test(read('src/routes/dynamic.js')) && /topics: await topicCounts\(env\)/.test(read('src/routes/dynamic.js')), 'the hourly run keeps them, and the home page shows them');

// ---- a question has an address
const page = renderTopicPage({ topic: T, firms: [], reads: [] });
ok(/\.tp section\[id\]\{scroll-margin-top:78px\}/.test(page), 'a link to the firms stops below the header, with the province buttons in sight');
ok(T.faqs.every((f, i) => page.includes(`id="q${i + 1}"><summary>`)) && /\^#q\\d\+\$/.test(page) && /hashchange/.test(page), 'a link to one question opens it');

// ---- the search box
const ix = buildSearchIndex([{ slug: 'pine-law', details: { areas: ['Family law'] } }], [{ slug: 'guide', title: 'Ontario separation: a guide' }], null, { n: { divorce: 211 }, top: { divorce: ['oak-law', 'pine-law', 'gone-law'] } });
ok(ix.cases.length === TOPICS.length && ix.cases.find((c) => c[1] === 'divorce-lawyers')[2] === 211 && TOPICS.every((t) => t.find.length >= 8 && t.find.every((w) => w === w.toLowerCase() && !/[^a-z0-9 ]/.test(w))), 'every case page is in the index, with the words people use');
const words = TOPICS.flatMap((t) => t.find); ok(new Set(words).size === words.length, 'and no phrase belongs to two pages');
const el = () => { const a = {}; return { value: '', innerHTML: '', id: 'box', classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); }, toggle() {} }, setAttribute(k, v) { a[k] = String(v); }, getAttribute: (k) => (k in a ? a[k] : null), removeAttribute(k) { delete a[k]; }, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, closest: () => null, contains: () => false, focus() {}, style: {} }; };
const win = { addEventListener() {}, location: { href: '' } };
const box = { window: win, document: { addEventListener() {}, createElement: () => el(), head: { appendChild() {} } }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: {}, Event: function () {}, fetch: async () => ({ ok: true, json: async () => JSON.parse(read('places.json')) }), setTimeout, clearTimeout, console, Promise };
vm.runInNewContext(read('lawdb-places.js'), box); vm.runInNewContext(read('suggest.js'), box);
const f = (slug, name, city, province, caseTypes, extra = {}) => ({ slug, handle: slug.replace(/-/g, ''), name, city, province, rating: 4.5, count: 10, tags: [], caseTypes, featured: false, ...extra });
const FIRMS = [f('pine-law', 'Pine Family Law', 'Ottawa', 'ON', ['family']), f('divorce-desk', 'Divorce Desk', 'Calgary', 'AB', ['family']), f('oak-law', 'Oak Law', 'Toronto', 'ON', ['injury', 'employment', 'criminal', 'immigration'], { featured: true }), f('fellows', 'Fellows Law', 'Toronto', 'ON', ['business'])];
const input = el(), out = el(), api = win.LawdbSuggest(input, out, { firms: FIRMS, root: '/', index: ix });
const show = async (q) => { input.value = q; api.render(); await new Promise((r) => setTimeout(r, 15)); return out.innerHTML.replace(/<\/?mark>/g, ''); };
const first = (h) => (h.match(/href="([^"]+)"/) || [])[1];
await api.answer('warm up');
const d = await show('divorce');
ok(first(d) === '/divorce-lawyers' && /Divorce in Canada/.test(d) && /What to do first, and 211 firms/.test(d), '"divorce": the page is first, with its number of firms');
ok(d.indexOf('/oaklaw') > 0 && d.indexOf('/oaklaw') < d.indexOf('/pinelaw') && d.indexOf('/pinelaw') < d.indexOf('Lawyers near me') && d.indexOf('Lawyers near me') < d.indexOf('Common questions') && /href="\/divorce-lawyers#q1"/.test(d) && !/undefined/.test(d), 'then the first firms of the page (Featured first), the cities as before, and two common questions');
ok(/and the firms that take these cases/.test(await show('wrongful dismissal')), 'a page that isn\'t counted yet shows no number');
for (const [q, to] of [['i got fired', 'wrongful-dismissal'], ['slipped on ice', 'slip-and-fall'], ['hit by a truck', 'truck-accident'], ['truck accid', 'truck-accident'], ['car accident', 'car-accident'], ['failed a breath test', 'impaired-driving'], ['my visa was refused', 'immigration-refusal'], ['divorc', 'divorce']]) ok(first(await show(q)) === `/${to}-lawyers`, `"${q}" finds /${to}-lawyers`);
ok(!/Ice Lake/.test(await show('slipped on ice')), 'the ice somebody slipped on is not a town');
const there = await show('divorce lawyer in ottawa');
ok(first(there) === '/pinelaw' && there.indexOf('/pinelaw') < there.indexOf('/divorce-lawyers'), 'with a city, the firms there come first');
ok(first(await show('divorce desk')) === '/divorcedesk' && first(await show('fellows law')) === '/fellows' && first(await show('oak law')) === '/oaklaw', 'a firm that is named comes before any page');
const asked = await show('can they fire me without a reason');
ok(first(asked) === '/wrongful-dismissal-lawyers' && /href="\/wrongful-dismissal-lawyers#q1"/.test(asked), 'a question finds the page and its answer');
ok(!/ls-case/.test(await show('ottawa')) && !/ls-case/.test(await show('family lawyer')) && !/ls-case/.test(await show('zzzqqq')), 'a city, a practice area or nonsense brings up no case page');
const go = async (q) => JSON.stringify(await api.answer(q));
ok(await go('divorce') === '{"q":"family lawyer"}' && await go('divorce lawyer in ottawa') === '{"q":"family lawyer in Ottawa"}' && await go('divorce desk') === '{"go":"divorcedesk"}', 'Enter does what it did before');
ok(await go('breath test') === '{"go":"impaired-driving-lawyers"}' && await go('slipped on ice') === '{"go":"slip-and-fall-lawyers"}', 'and opens the page for words no practice area has');

console.log(bad ? `\n${bad} check(s) failed` : '\nhome page problems and case searches: all checks passed');
process.exit(bad ? 1 : 0);
