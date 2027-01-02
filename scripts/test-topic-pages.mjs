// The case topic pages (/truck-accident-lawyers, ...): their words and sources, who is listed, and that each page is connected to the rest of the site.
//   node scripts/test-topic-pages.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { TOPICS, topicAt, topicData, aboutTopic } from '../src/lib/topics.js';
import { renderTopicPage } from '../src/render/topic-page.js';
import { topicPage } from '../src/routes/topic-page.js';
import { RESERVED } from '../src/lib/firm-handle.js';
import { ART } from '../src/render/topic-art.js';

let bad = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const wrangler = read('wrangler.jsonc'), sitemap = read('sitemap.xml'), types = JSON.parse(read('data/case-types.json')).types;

for (const t of TOPICS) {
  const text = JSON.stringify({ ...t, practice: 0, study: 0, sources: 0 });
  ok(topicAt(t.path) === t && /^\/[a-z-]+$/.test(t.path) && RESERVED.has(t.path.slice(1)), `${t.path}: a firm can never take the address`);
  ok(wrangler.includes(`"${t.path}"`) && sitemap.split(`<loc>https://lawdb.ca${t.path}</loc>`).length === 2, `${t.path}: the Worker answers it and the sitemap lists it once`);
  ok(!!types[t.caseType] && `/${types[t.caseType].slug}` === t.parent.href && read(`.${t.parent.href}.html`).includes(`href="${t.path}"`), `${t.path}: its practice area's page links to it`);
  ok(!/[\u2013\u2014]/.test(text) && !/\b(navigat\w* the complex|rest assured|look no further|when it comes to|in today's|it's important to note|crucial|delve|comprehensive)\b/i.test(text), `${t.path}: plain words, no filler`);
  const body = [...t.parts.items, ...t.clock.items, ...t.faqs], local = body.flatMap((x) => x.local || []), kinds = t.kinds ? t.kinds.items : [];
  const cited = [...t.rules, ...body, ...local, ...kinds, ...[].concat(t.lookup || [])].flatMap((x) => x?.src || []);
  ok(cited.every((id) => t.sources[id]) && Object.keys(t.sources).every((id) => cited.includes(id)) && Object.values(t.sources).every(([n, u]) => n && /^https:\/\//.test(u)), `${t.path}: every source that is named exists, and every source in the list is used`);
  ok([...t.rules, ...local, ...kinds].every((r) => r.src.length) && t.clock.items.every((c) => !/\d/.test(c.t) || (c.src || []).length || (c.local || []).length), `${t.path}: every province's rule, every local note and every deadline has a source`);
  ok(![t.lede, t.h1, t.parts.intro, t.clock.intro, ...t.parts.items.map((x) => x.text)].some((x) => /^(?:These are|In) (?:Ontario|Alberta|British Columbia|Quebec)/.test(x)) && local.every((l) => t.rules.some((r) => r.p === l.p)), `${t.path}: reads the same anywhere in Canada; what one province says is in its own note`);
  ok(t.end?.title && t.end.text && t.every && t.sourcesIntro && t.checked && t.firmsNote && t.placeQuestion && (t.rules.length ? !!t.rulesMissing : !!t.kinds), `${t.path}: says when it was checked, how the firms are chosen and what is not confirmed`);
  if (t.calc) ok(Object.entries(t.calc.tables).every(([p, rows]) => t.rules.some((r) => r.p === p) && rows.every((r, i) => r.length === 2 && (!i || (r[0] > rows[i - 1][0] && r[1] > rows[i - 1][1])))) && t.calc.options.every((o, i) => !i || o[1] > t.calc.options[i - 1][1]), `${t.path}: the table only covers provinces whose rule is on the page, and goes up with the years`);
  const page = renderTopicPage({ topic: t, firms: ['ON', 'PE'].flatMap((p) => Array.from({ length: 14 }, (_, i) => ({ slug: `f-${p}-${i}`, handle: `f${p}${i}`.toLowerCase(), name: `Firm ${p} ${i}`, city: i % 2 ? 'One' : 'Two', province: p, featured: false, rating: 4, count: 9, phone: '' }))), reads: [] });
  ok(!/\$\{|undefined|\[object|\{n\}|NaN|\?\./.test(page.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>/g, ' ')) && page.length < 300000, `${t.path}: nothing unfinished in the text`);
  ok(TOPICS.filter((o) => o !== t && o.caseType === t.caseType).every((o) => page.includes(`href="${o.path}"`)) && page.includes(`href="${t.parent.href}"`), `${t.path}: links to its practice area and to the other pages in it`);
  ok((page.match(/class="tp-local" data-p="/g) || []).length === local.length && (!kinds.length || (page.match(/data-k="/g) || []).length >= kinds.length * 2), `${t.path}: every local note and every second question is on the page`);
  ok(!t.rules.length || t.rules.some((r) => r.p === 'PE') || /haven(?:&#x27;|&#39;|')t confirmed the rule for Prince Edward Island/.test(page), `${t.path}: says so when a province's rule is not confirmed`);
  const slugs = t.practice.map((p) => p.slug);
  ok(new Set(slugs).size === slugs.length && slugs.every((s) => /^[a-z0-9-]+$/.test(s) && !t.reviewedOut[s]) && t.practice.every((p) => /^https?:\/\/[^\s]+$/.test(p.url) && Object.keys(p).length === 2), `${t.path}: ${slugs.length} firms, each once, with only the address of its page`);
  ok((!t.parts.art || !!ART[t.parts.art]) && t.parts.items.every((p) => p.x > 0 && p.x < 100 && p.y > 0 && p.y < 100), `${t.path}: the drawing exists and every number is on it`);
}

const T = topicAt('/truck-accident-lawyers');
ok(['18-Wheeler Truck Accident', 'Truck Accident Liability', 'A tractor-trailer jackknifed', 'Trucking accidents caused by blind spots'].every((x) => aboutTopic(T, x)), 'an article about trucks is recognised');
ok(!['Man struck by vehicle', 'Be Wary of Some Tow Truck Companies.', 'News: crash with truck in Toronto', 'Truck driver DUI', 'Calgary Truck Accident Lawyers Offering Free Case Evaluations', 'Hiring a contractor', ''].some((x) => aboutTopic(T, x)), '"struck", tow trucks, news items, impaired driving and adverts are not');

const says = (path, yes, no) => { const t = topicAt(path); ok(yes.every((x) => aboutTopic(t, x)) && !no.some((x) => aboutTopic(t, x)), `${path}: knows which articles are about it`); };
says('/car-accident-lawyers', ['What to Write Down After an Edmonton Car Accident', 'BC motor vehicle accident claims'], ['Truck accident story', 'Motorcycle and car accident safety', 'Oscar accidentally wins']);
says('/slip-and-fall-lawyers', ['Slipped on Ice in Ontario?', 'Trip and fall on a broken step'], ['How to read your payslip', 'Parachute accidents']);
says('/impaired-driving-lawyers', ['First DUI: do I need a lawyer?', 'Refusing the breathalyzer'], ['Hearing impaired access', 'Individuals and tax']);
says('/divorce-lawyers', ['Who keeps the dog in a BC divorce?'], ['Separation of powers']);
says('/wrongful-dismissal-lawyers', ['Fired before your bonus vests?', 'Wrongfully dismissed after leave', 'Mass terminations in Ontario'], ['Applying for a Catastrophic Impairment Determination', 'New Rules for Rent Arrears Termination Notices (N4)', 'Termination of a lease']);
says('/immigration-refusal-lawyers', ['Canada Visitor Visa Refusal: Reasons', 'Spousal Sponsorship Refused?', 'Judicial Review: Am I able to Submit New Evidence?', 'Refugee Appeals in Canada'], ['Ontario Court of Appeal clarifies termination clauses', 'Can I Refuse A Breathalyzer?', 'Insurer refused my claim']);

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE firms (slug TEXT, handle TEXT, name TEXT, city TEXT, province TEXT, featured INT, rating REAL, review_count INT, status TEXT, data TEXT); CREATE TABLE firm_posts (id INT, firm_slug TEXT, title TEXT, url TEXT, published_at TEXT, image_url TEXT); CREATE TABLE firm_feeds (firm_slug TEXT, enabled INT, page_only INT); CREATE TABLE firm_redirects (old_slug TEXT, new_slug TEXT)");
const P = T.practice.map((p) => p.slug), out = Object.keys(T.reviewedOut)[0];
const firm = (slug, name, o = {}) => { db.prepare('INSERT INTO firms VALUES (?,?,?,?,?,?,?,?,?,?)').run(slug, slug.replace(/-/g, ''), name, 'Toronto', o.p || 'ON', o.ft ? 1 : 0, o.r ?? 4.5, o.n ?? 10, o.st || 'live', JSON.stringify({ caseTypes: o.ct || ['injury'], phone: '+14165550100', src: '', ...(o.d || {}) })); db.prepare('INSERT INTO firm_feeds VALUES (?,?,?)').run(slug, o.feed ?? 1, 0); };
const post = (id, slug, title, url) => db.prepare("INSERT INTO firm_posts VALUES (?,?,?,?,'2026-10-02',NULL)").run(id, slug, title, url);
firm(P[0], 'Small Firm', { n: 3 }); firm(P[1], 'Big Firm', { n: 900 }); firm(P[2], 'Paid Firm', { n: 1, ft: 1, p: 'AB' }); firm(P[3], 'Hidden Firm', { st: 'hidden' }); firm('renamed-firm', 'Renamed Firm', { n: 5, r: 0 });
db.prepare('INSERT INTO firm_redirects VALUES (?,?)').run(P[4], 'renamed-firm');
firm('writer-law', '<script>alert(1)</script> & Co', { n: 50 }); post(1, 'writer-law', 'Hit by a transport truck', 'https://writer.example/a');
firm('tax-law', 'Tax Law', { ct: ['business'] }); post(2, 'tax-law', 'Truck leasing and tax', 'https://tax.example/a');
firm(out, 'Left Out', {}); post(3, out, 'Truck accident story', 'https://out.example/a');
firm('bystander-law', 'Bystander', {}); post(4, 'bystander-law', 'Man struck by car', 'https://by.example/a');
post(5, 'writer-law', 'Our pick', T.reads.picks[0].url); post(9, P[1], 'Our pick', T.reads.picks[0].url);
firm('quiet-law', 'Quiet', { feed: 0 }); post(6, 'quiet-law', 'A truck crash', T.reads.picks[1].url);
const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({ all: async () => ({ results: db.prepare(sql).all(...a) }) }) }) }, PUBLIC_CACHE_TTL: '0', SITE_ORIGIN: 'https://lawdb.ca' };
for (let i = 0; i < 1600; i++) post(1000 + i, 'quiet-law', 'Truck talk ' + i, 'https://quiet.example/' + i);
const d = await topicData(env, T), names = d.firms.map((f) => f.name);
ok(JSON.stringify(names) === JSON.stringify(['Paid Firm', 'Big Firm', '<script>alert(1)</script> & Co', 'Renamed Firm', 'Small Firm']), `Featured first, then by reviews; a firm that wrote about it joins by itself, a renamed one is followed (${names.length})`);
ok(!names.some((n) => /Hidden|Tax|Left|Bystander|Quiet/.test(n)), 'a hidden firm, a firm in another field, a wrong match and a firm that wrote about something else are not listed');
ok(d.reads.length === 1 && d.reads[0].id === 5 && d.reads[0].note === T.reads.picks[0].note, 'an article shared by two offices is shown once, with our note; one whose blog is switched off is not shown');

const html = renderTopicPage({ topic: T, ...d });
ok(!html.includes('<script>alert(1)') && html.includes('&lt;script&gt;alert(1)'), 'a firm name is never treated as code');
ok(/<title>Truck Accident Lawyers in Canada \| 5 Firms by Province \| LawDB<\/title>/.test(html) && !html.includes('{n}'), 'the title counts the firms that are really there');
ok(!/0\.0<\/b>/.test(html) && (html.match(/<li class="tp-firm/g) || []).length === 5 && (html.match(/class="tp-rule"/g) || []).length === T.rules.length, 'no empty rating; every firm and every province rule is in the page, with or without scripts');
ok([...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1])['@type']).join() === 'BreadcrumbList,FAQPage,ItemList', 'the structured data reads');
const empty = renderTopicPage({ topic: T, firms: [], reads: [] });
ok(/<title>Truck Accident Lawyers in Canada \| LawDB<\/title>/.test(empty) && /content="Canadian law firms/.test(empty) && empty.includes('/find-lawyers?case=injury') && empty.includes('Who could be responsible?'), 'if the database cannot answer, the guide is still there and points to the Find page');
const ctx = { waitUntil() {} };
const r = await topicPage({ request: new Request('https://lawdb.ca/truck-accident-lawyers'), env, ctx }), s = await topicPage({ request: new Request('https://lawdb.ca/truck-accident-lawyers/'), env, ctx });
ok(r.status === 200 && /text\/html/.test(r.headers.get('content-type')) && s.status === 301 && s.headers.get('location') === 'https://lawdb.ca/truck-accident-lawyers', 'one address: a slash at the end goes to the clean one');
const log = console.error; console.error = () => {};
const down = await topicPage({ request: new Request('https://lawdb.ca/truck-accident-lawyers'), env: { ...env, DB: { prepare() { throw new Error('down'); } } }, ctx }); console.error = log;
ok(down.status === 200 && down.headers.get('cache-control') === 'no-cache', 'and that fallback page is not kept in the cache');

console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
process.exit(bad ? 1 : 0);
