// End-to-end smoke test against a running dev server (npm run dev) seeded with data.
// Needs .dev.vars containing:  ADMIN_EMAILS=smoke-admin@example.com  and  DEV_ECHO_LINK=1
//   BASE=http://localhost:8799 npm run smoke
import { DROPPED_FIELDS } from '../src/routes/dynamic.js';
import { officesForSearch } from '../src/lib/firm-groups.js';
import { readFileSync, existsSync } from 'node:fs';
import { createPublicKey, createVerify, createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { emailMatch } from '../src/routes/admin.js';
import { loadHandles } from './lib/firm-handles.mjs';
import { LAWDB_RATINGS } from '../src/lib/features.js';
import { checkOwnerText } from '../src/lib/content-rules.js';
import { postalOf } from '../src/lib/geocode.js';
import { provinceAt } from '../src/lib/map-land.js';
import { parseFeed, parseWpPosts, fillWpMedia, plain as feedPlain, checkFeedUrl, cleanImageUrl, wpPostsUrlWithImages } from '../src/lib/feeds.js';
import http from 'node:http';
import { createHmac } from 'node:crypto';

const BASE = process.env.BASE || 'http://localhost:8799';
const ADMIN = process.env.SMOKE_ADMIN || 'smoke-admin@example.com';
let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failed++;
};
let cookie = '';
// Every request comes from a made-up address per run, so rate limits never interfere between reruns.
// The site's own "pay by card" (src/routes/checkout.js) only runs when a Stripe key is set. CI and this computer set a made-up one in .dev.vars, pointed at a stand-in for
// api.stripe.com on 127.0.0.1:8796 that this script starts (STRIPE_SECRET_KEY, STRIPE_API_BASE). Without them the Upgrade button is a payment link, or absent.
const KEYED_CHECKOUT = existsSync('.dev.vars') && /^STRIPE_SECRET_KEY=/m.test(readFileSync('.dev.vars', 'utf8'));
const upgradeMode = (url, slug) => (url === `/api/account/firms/${slug}/upgrade` ? 'route' : /^https:\/\/buy\.stripe\.com\//.test(url || '') ? 'link' : url === null ? 'none' : 'bad');
const RUN_IP = `192.0.2.${1 + Math.floor(Math.random() * 250)}`;
// The sign-up limits count per address, so two tests that happen to draw the same made-up address would make a limit test fail by chance: every draw is new.
const usedIps = new Set();
const freshIp = () => { let a; do { a = `203.0.113.${1 + Math.floor(Math.random() * 250)}`; } while (usedIps.has(a)); usedIps.add(a); return a; };
const call = async (method, path, body, extraHeaders = {}) => {
  const res = await fetch(BASE + path, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(15000), // never hang forever on a dead server
    headers: { 'cf-connecting-ip': RUN_IP, ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
};

// --- tiny image builders for the picture tests (real PNG; JPEG/WebP carry valid headers with the stated size)
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngChunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
const makePng = (w, h, shade = 200) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, shade)]);
  const raw = Buffer.concat(Array.from({ length: Math.min(h, 400) }, () => row)); // enough rows to be a real file; header states the size
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
};
const makeJpeg = (w, h) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const makeWebp = (w, h) => { const b = Buffer.alloc(40); b.write('RIFF', 0); b.writeUInt32LE(32, 4); b.write('WEBP', 8); b.write('VP8X', 12); b.writeUInt32LE(10, 16); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };
const rawCall = async (method, path, bytes, type, extraHeaders = {}) => {
  const res = await fetch(BASE + path, { method, redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'cf-connecting-ip': RUN_IP, ...(type ? { 'content-type': type } : {}), ...(cookie ? { cookie } : {}), ...extraHeaders }, body: bytes });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
};
const tokenFrom = (link) => link.split('#token=')[1];
const staticFile = (f) => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const getRawWith = async (path, jar) => {
  const res = await fetch(BASE + path, { redirect: 'manual', headers: { cookie: jar, 'cf-connecting-ip': RUN_IP }, signal: AbortSignal.timeout(15000) });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
const getRaw = async (path) => {
  const res = await fetch(BASE + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
// A firm's page is lawdb.ca/<handle> (no dashes), and the old /firms/<slug> redirects there: the address of a firm's page, asked of the public API (a firm with no handle yet is at /<slug>)
const firmAt = async (slug) => { const r = await call('GET', '/api/firms/' + slug); return '/' + ((r.data && r.data.handle) || slug); };
const hdl = (slug) => '/' + slug.replace(/-/g, ''); // the address an admin's new slug gets: the slug without its dashes
const inlineFirms = (html) => {
  const m = html.match(/^const firms = (\[.*\]);$/m);
  return m ? JSON.parse(m[1]) : null;
};

// --- public API still works
const health = await call('GET', '/api/health');
ok(health.status === 200 && health.data.db === true, 'health check reads the database');
const firms = await call('GET', '/api/firms?limit=3');
ok(firms.status === 200 && firms.data.length === 3, 'public firms list');
ok((await call('GET', '/api/firms/does-not-exist')).status === 404, 'unknown firm is 404');
ok((await call('POST', '/api/health')).status === 405, 'wrong method is 405');
{ // the Book a call page's own calendar: without a Calendly key it says so, and the page shows Calendly's
  const t = await call('GET', '/api/book-call/times'), b = await call('POST', '/api/book-call', { start: new Date(Date.now() + 864e5).toISOString(), name: 'Smoke Test', email: 'smoke@example.com' });
  ok(t.status === 200 && t.data.ready === false && b.status === 503 && b.data.code === 'off', 'the booking calendar steps aside when there is no Calendly key');
}

// --- public pages and data files are served from the database, identical to the static files
// The firm list sent to browsers leaves out a few fields nobody reads (see DROPPED_FIELDS in src/routes/dynamic.js); everything else is identical.
const slim = (list) => list.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !DROPPED_FIELDS.includes(k))));
const oneFirm = officesForSearch(staticFile('firms_data.json')); // the whole list also says which listings are one firm (`of`, `om`: src/lib/firm-groups.js)
const withOffices = (list) => list.map((f) => ({ ...f, ...oneFirm.get(f.slug) }));
for (const f of ['firms_data.json', 'blog_data.json', 'firms_hours.json']) {
  const r = await getRaw('/' + f);
  ok(r.status === 200 && r.headers.get('x-lawdb-source') === 'database', `${f} comes from the database`);
  ok(isDeepStrictEqual(JSON.parse(r.text), f === 'firms_data.json' ? withOffices(slim(staticFile(f))) : staticFile(f)), `${f} is identical to the static file${f === 'firms_data.json' ? ' (less the unused fields)' : ''}`);
}
{
  const r = await getRaw('/api/search-index'), ix = JSON.parse(r.text);
  ok(r.status === 200 && r.headers.get('x-lawdb-source') === 'database' && ix.guides.length === staticFile('blog_data.json').length && Array.isArray(ix.people) && Array.isArray(ix.areas) && ix.people.every((p) => ix.firms[p[1]]), 'the search box\'s index is served, with every guide (the test firms name no lawyers; those are in test-search-brain.mjs)');
}
const staticOrder = staticFile('firms_data.json').map((f) => f.slug);
ok(isDeepStrictEqual((JSON.parse((await getRaw('/firms_data.json')).text)).map((f) => f.slug), staticOrder), 'firm order is preserved');
{
  // the towns the search box knows (a place with no firm of its own is answered with the nearest firms)
  const places = await getRaw('/places.json'), lib = await getRaw('/lawdb-places.js');
  let list = null; try { list = JSON.parse(places.text).places; } catch {}
  ok(places.status === 200 && Array.isArray(list) && list.length > 5000 && list.some((p) => p[0] === 'Keswick' && p[1] === 'ON'), 'places.json (towns the search box knows) is served');
  ok(lib.status === 200 && /LawdbPlaces/.test(lib.text), 'lawdb-places.js is served');
}
const PROV = { '/ontario/ottawa/': 'ON', '/manitoba/': 'MB', '/quebec/quebec-city/': 'QC' };
for (const path of ['/ontario/ottawa/', '/manitoba/', '/quebec/quebec-city/']) {
  const r = await getRaw(path);
  ok(r.status === 200 && r.headers.get('x-lawdb-source') === 'database', `${path} is rendered from the database`);
  ok(isDeepStrictEqual(inlineFirms(r.text), slim(staticFile('firms_data.json')).filter((f) => f.province === PROV[path])), `${path} carries only its own province's firms`);
  ok(r.text.includes('f.dirUrl = ') && r.text.includes(`var LAWDB_SCOPE = "${PROV[path]}";`), `${path} rebuilds Directions links and knows it is scoped to ${PROV[path]}`);
}
// /find-lawyers has no firm list inside the page any more: it is a light static page that fetches /firms_data.json (every firm, from the database) on demand
{
  const r = await getRaw('/find-lawyers');
  ok(r.status === 200 && inlineFirms(r.text) === null && !r.text.includes('var LAWDB_SCOPE'), '/find-lawyers has no firm list inside the page');
  ok(r.text.length < 150000, `/find-lawyers is a light page (${Math.round(r.text.length / 1000)} KB)`);
  ok(r.text.includes("fetch('/firms_data.json')") && r.text.includes('function loadFirms()') && r.text.includes('firms: loadFirms,'), '/find-lawyers fetches the firm list on demand, and the search box shares that download');
  const all = JSON.parse((await getRaw('/firms_data.json')).text);
  ok(isDeepStrictEqual(all, withOffices(slim(staticFile('firms_data.json')))) && !all.some((f) => 'social' in f), '/firms_data.json carries every firm, without the unused social links');
}
// the totals typed into the home page and For Law Firms (and the Browse-by-city counts) are today's numbers from the database, not the typed ones
{
  const live = JSON.parse((await getRaw('/firms_data.json')).text);
  const num = (v) => v.toLocaleString('en-CA');
  const cityCount = new Set(live.map((f) => f.province + '|' + f.city)).size;
  for (const path of ['/', '/for-firms', '/list-your-firm']) {
    const r = await getRaw(path);
    ok(r.status === 200 && r.headers.get('x-lawdb-source') === 'database', `${path} is rendered from the database`);
    ok(r.text.includes(`data-live="firms">${num(live.length)}<`) && r.text.includes(`data-live="cities">${num(cityCount)}<`), `${path} shows today's firm and city totals`);
  }
  // the new-firms page lists the most recently added live firms, each as a card that opens its profile
  const newest = await getRaw('/new-firms');
  // every card has its cover and its logo (the page lists only firms that have both)
  const nfCards = (newest.text.match(/class="nf-card" href="\/firms\//g) || []).length;
  ok(newest.status === 200 && newest.headers.get('x-lawdb-source') === 'database' && newest.text.includes('<h1>New listed firms</h1>') && nfCards === (newest.text.match(/class="nf-cover"/g) || []).length && nfCards === (newest.text.match(/class="nf-logo"/g) || []).length, '/new-firms answers from the database, and every card it lists has a cover and a logo');
  // (the home page's Browse-by-city counts were checked here until 13 December 2026, when that section was removed from the home page)
}
const plain = await getRaw('/ontario/toronto/business-lawyers');
ok(plain.status === 200 && !plain.headers.get('x-lawdb-source'), 'pages without a firm list pass through untouched');
{ const old = await getRaw('/find-lawyers.html'); ok(old.status === 301 && old.headers.get('location').endsWith('/find-lawyers'), 'an old .html address redirects to the clean address, permanently (301)'); }
{
  const check = async (from, to, label) => { const r = await getRaw(from); ok(r.status === 301 && r.headers.get('location').endsWith(to), label || `${from} moves permanently to ${to}`); };
  await check('/ontario/toronto/family-lawyers.html', '/ontario/toronto/family-lawyers');
  await check('/ontario/toronto/index.html', '/ontario/toronto/');
  await check('/index.html', '/');
  await check('/services/family', '/ontario/family-lawyers', 'the old Ontario practice-area page moved under /ontario/');
  await check('/services/bc-injury.html', '/british-columbia/personal-injury-lawyers');
  await check('/services/qc-traffic', '/quebec/traffic-ticket-lawyers');
  await check('/legal-news', '/news');
  await check('/legal-news.html?firm=x', '/news?firm=x', 'the old News address keeps its filter');
  ok((await getRaw('/british-columbia/family-lawyers')).status === 200 && (await getRaw('/news')).status === 200, 'the new addresses answer directly, with no redirect');
}
ok((await getRaw('/images/favicon-192.png')).status === 200, 'static images unaffected');

// --- admin is locked by default
for (const p of ['/api/admin/stats', '/api/admin/leads', '/api/admin/firms', '/api/admin/audit']) {
  ok((await call('GET', p)).status === 401, `anonymous blocked: ${p}`);
}
ok((await call('PATCH', '/api/admin/firms/x', { featured: true })).status === 401, 'anonymous cannot edit');
ok((await call('POST', '/api/admin/firms', { name: 'x', city: 'x', province: 'ON', lat: 43, lng: -79 })).status === 401, 'anonymous cannot create a firm');
ok((await call('GET', '/api/auth/me')).data.user === null, 'me is null when signed out');

// --- sign-in links
const stranger = await call('POST', '/api/auth/request-link', { email: 'stranger@example.com' });
ok(stranger.status === 200 && !stranger.data.dev_link, 'unknown email: same OK response, no link issued');
ok((await call('POST', '/api/auth/request-link', { email: 'not-an-email' })).status === 422, 'bad email rejected');
const req = await call('POST', '/api/auth/request-link', { email: ADMIN });
ok(req.status === 200 && req.data.dev_link, 'admin email gets a link');
const token = tokenFrom(req.data.dev_link);
ok((await call('POST', '/api/auth/verify', { token: 'f'.repeat(64) })).status === 400, 'made-up token rejected');
ok((await call('GET', '/api/admin/stats')).status === 401, 'still locked before verify');
const v = await call('POST', '/api/auth/verify', { token });
ok(v.status === 200 && v.data.user.role === 'admin', 'valid token signs in as admin');
const setCookie = v.headers.get('set-cookie') || '';
ok(/HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie), 'cookie is HttpOnly + SameSite=Lax');
const replay = await call('POST', '/api/auth/verify', { token }, { cookie: '' });
ok(replay.status === 400, 'token cannot be used twice');
ok((await call('GET', '/api/auth/me')).data.user?.email === ADMIN, 'me returns the admin');

// throttle: only 3 links per 15 minutes per email (1 used already above)
let issued = 1;
for (let i = 0; i < 4; i++) if ((await call('POST', '/api/auth/request-link', { email: ADMIN })).data.dev_link) issued++;
ok(issued === 3, `link throttle holds at 3 (issued ${issued})`);

// --- email and password (the real Worker: PBKDF2 has to run inside workerd, within its 100,000-iteration limit)
{
  const adminJar = cookie;
  const ip = { 'cf-connecting-ip': freshIp() };
  const email = `pw-${Date.now().toString(36)}@example.com`, pw = 'correct horse battery';
  cookie = '';
  ok((await call('POST', '/api/auth/register', { email, password: 'short' }, ip)).status === 422, 'a weak password is refused');
  const reg = await call('POST', '/api/auth/register', { email, password: pw, name: 'Pat Lee' }, ip);
  ok(reg.status === 200 && reg.data.dev_link, 'a sign-up with a password sends a confirmation link');
  ok((await call('POST', '/api/auth/login', { email, password: pw }, ip)).status === 401, 'there is no account, and no sign-in, until the link is used');
  const conf = await call('POST', '/api/auth/verify', { token: tokenFrom(reg.data.dev_link) });
  ok(conf.status === 200 && conf.data.user.role === 'member', 'the link creates the account as a plain member');
  cookie = '';
  const inn = await call('POST', '/api/auth/login', { email, password: pw }, ip);
  ok(inn.status === 200 && (await call('GET', '/api/auth/me')).data.user?.email === email, 'the email and password sign in');
  cookie = '';
  const bad = await call('POST', '/api/auth/login', { email, password: pw + 'x' }, ip), none = await call('POST', '/api/auth/login', { email: `nobody-${email}`, password: pw }, ip);
  ok(bad.status === 401 && none.status === 401 && bad.data.error === none.data.error && !bad.headers.get('set-cookie'), 'a wrong password and an unknown address get the same refusal');
  ok((await call('POST', '/api/auth/login', { email: ADMIN, password: pw }, ip)).status === 401, 'an admin address cannot sign in with a password');
  cookie = adminJar;
}

// --- admin API
const st = await call('GET', '/api/admin/stats');
ok(st.status === 200 && st.data.firms > 300, 'stats');

const lead = await call('POST', '/api/leads', { form: 'contact', name: 'Smoke <b>Test</b>', email: `smoke-${Date.now()}@example.com`, message: '<script>1</script>' });
ok(lead.status === 201, 'visitor can submit a lead');
const leads = await call('GET', '/api/admin/leads?status=new&limit=5');
const mine = leads.data.leads.find((l) => l.name === 'Smoke <b>Test</b>');
ok(!!mine && mine.message === '<script>1</script>', 'admin sees the lead, text stored verbatim (UI must escape)');
ok((await call('PATCH', `/api/admin/leads/${mine.id}`, { status: 'bogus' })).status === 422, 'invalid lead status rejected');
ok((await call('PATCH', `/api/admin/leads/${mine.id}`, { status: 'spam' })).status === 200, 'lead status updated');
ok((await call('PATCH', '/api/admin/leads/999999999', { status: 'closed' })).status === 404, 'missing lead is 404');

const found = await call('GET', '/api/admin/firms?q=stikeman');
ok(found.data.firms.length > 0, 'firm search');
const slug = found.data.firms[0].slug;
const before = (await call('GET', `/api/admin/firms/${slug}`)).data.firm;
const edit = await call('PATCH', `/api/admin/firms/${slug}`, { blurb: 'Smoke test blurb', featured: !before.featured });
ok(edit.status === 200 && edit.data.changed.length === 2, 'firm edit applies');
ok((await call('GET', `/api/firms/${slug}`)).data.blurb === 'Smoke test blurb', 'public API reflects the edit');

{
  // the blurb is no longer sent with the list, so the Featured flag (sent with it) shows the edit
  const find = (arr) => !!arr.find((f) => f.slug === slug)?.featured;
  ok(find(JSON.parse((await getRaw('/firms_data.json')).text)) === !before.featured, 'edit shows in /firms_data.json');
  const hub = { ON: '/ontario/ottawa/', QC: '/quebec/quebec-city/', BC: '/british-columbia/vancouver/', AB: '/alberta/', MB: '/manitoba/' }[before.province];
  ok(find(inlineFirms((await getRaw(hub)).text)) === !before.featured, `edit shows on a city hub page (${hub})`);
}ok((await call('PATCH', `/api/admin/firms/${slug}`, { rating: 1 })).status === 422, 'non-editable field refused');
ok((await call('PATCH', `/api/admin/firms/${slug}`, { website: 'javascript:alert(1)' })).status === 422, 'unsafe website refused');
ok((await call('PATCH', `/api/admin/firms/${slug}`, { blurb: 'x'.repeat(501) })).status === 422, 'overlong text refused');
await call('PATCH', `/api/admin/firms/${slug}`, { blurb: before.blurb, featured: !!before.featured });
ok((await call('GET', `/api/firms/${slug}`)).data.blurb === before.blurb, 'edit reverted');
ok(isDeepStrictEqual(JSON.parse((await getRaw('/firms_data.json')).text), withOffices(slim(staticFile('firms_data.json')))), 'the public firm list returns to the original after reverting');

const log = await call('GET', '/api/admin/audit?limit=20');
const actions = log.data.entries.map((e) => e.action);
ok(['login', 'lead.status', 'firm.update'].every((a) => actions.includes(a)), 'audit log recorded login, lead and firm changes');
ok(actions.includes('login.throttled'), 'throttled sign-in requests are logged');

// --- profile pages rendered from the database
{
  const hostile = `Smoke <script>alert(1)</script> & Associates ${Date.now()}`;
  const body = {
    name: hostile, city: 'Toronto', province: 'ON', address: '1 Smoke St, Toronto, ON M5V 1A1', phone: '+14165550100',
    website: 'https://example.com', lat: 43.65, lng: -79.38, tags: ['Corporate Law', 'Mergers'], caseTypes: ['business'],
    about: 'About <b>us</b>\n\nSecond paragraph', hours: { 1: [['08:30', '17:00']], 2: [['08:30', '12:00'], ['13:00', '17:00']] },
  };
  ok((await call('POST', '/api/admin/firms', { ...body, province: 'ZZ' })).status === 422, 'create: bad province refused');
  ok((await call('POST', '/api/admin/firms', { ...body, lat: undefined })).status === 422, 'create: half a pair of coordinates refused');
  const noPin = await call('POST', '/api/admin/firms', { ...body, name: `${body.name} nopin`, lat: undefined, lng: undefined });
  ok(noPin.status === 201, 'create: coordinates are optional');
  const noPinFirm = (await call('GET', '/api/firms/' + noPin.data.slug)).data;
  ok(noPinFirm.lat >= 43 && noPinFirm.lat <= 44 && noPinFirm.lng >= -80 && noPinFirm.lng <= -79 && noPinFirm.approxCoords === true, 'create: without coordinates the pin goes to the middle of the city and is marked approximate');
  ok(postalOf('103 Church St #400, Toronto, ON M5C 2G3')?.full === 'M5C 2G3' && postalOf('50 Main St, Ottawa ON k1p6l2')?.area === 'K1P' && postalOf('no code here') === null && postalOf('PO Box D1D 1D1') === null, 'a postal code written in an address is picked out, so it can place the pin');
  const noPinPage = await getRaw(await firmAt(noPin.data.slug));
  ok(noPinPage.status === 200 && !noPinPage.text.includes('maps?q='), 'an approximate pin hides the exact-location map on the firm page');
  ok((await call('POST', '/api/admin/firms', { ...body, caseTypes: ['nonsense'] })).status === 422, 'create: unknown category refused');
  ok((await call('POST', '/api/admin/firms', { ...body, hours: { 1: [['17:00', '08:00']] } })).status === 422, 'create: backwards hours refused');
  const made = await call('POST', '/api/admin/firms', body);
  ok(made.status === 201, 'create: firm created');
  const slug2 = made.data.slug;
  ok(/^[a-z0-9-]+$/.test(slug2), `create: safe address (${slug2.slice(0, 40)}...)`);

  const pg = await getRaw(await firmAt(slug2));
  ok(pg.status === 200 && pg.headers.get('x-lawdb-source') === 'database', 'new firm has a page rendered from the database');
  ok(!pg.text.includes('<script>alert(1)</script>') && pg.text.includes('Smoke &lt;script&gt;alert(1)&lt;/script&gt; &amp; Associates'), 'firm name is escaped in the page');
  ok(!pg.text.includes('About <b>us</b>') && pg.text.includes('About &lt;b&gt;us&lt;/b&gt;') && pg.text.includes('<br><br>Second paragraph'), 'about text is escaped and keeps paragraphs');
  const ld = pg.text.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
  let ldOk = false;
  try { const j = JSON.parse(ld[1]); ldOk = j['@type'] === 'LegalService' && j.name === hostile && !j.aggregateRating; } catch {}
  ok(ldOk, 'structured data is valid JSON and has no made-up rating');
  ok(pg.text.includes('8:30 am – 5 pm') && pg.text.includes('8:30 am – 12 pm, 1 pm – 5 pm') && /Saturday<\/span><span class="ht closed">Closed/.test(pg.text), 'opening hours card is rendered');
  ok(!JSON.stringify(JSON.parse((await getRaw('/firms_data.json')).text)).includes('Second paragraph'), 'about text stays out of the public firm list');
  ok(!pg.text.includes('Before you call about') && pg.text.includes('class="lw-car"') && pg.text.includes('id="leadForm-' + slug2 + '"'), 'a Basic firm has nearby firms and a contact form, and no "Before you call" guide');
  // Who is Featured in the real data: only Barbarian Law and Blottman Legal Services (they have a commission arrangement with LawDB)
  const dbPage = (await getRaw(await firmAt('daniel-brown-law-llp'))).text;
  ok(!dbPage.includes('class="guide"') && !dbPage.includes('Featured on LawDB') && !dbPage.includes('Verified LawDB Featured firm') && dbPage.includes('Basic listing'), 'a firm taken off Featured (Daniel Brown Law LLP) now reads and behaves as a Basic listing');
  {
    const feat = [(await getRaw(await firmAt('blottman-legal-services'))).text, (await getRaw(await firmAt('barbarian-law'))).text];
    ok(feat.every((h) => /<details class="li-badge"><summary title="Featured on LawDB"/.test(h) && /<div class="li-badge-pop" role="status"><p class="bp-line">Featured on LawDB<\/p>/.test(h) && !h.includes('pf-feat') && !/<span[^>]*>Featured on LawDB<\/span>/.test(h)), 'Blottman Legal Services and Barbarian Law are still Featured: the LawDB logo on the cover says Featured on LawDB when tapped, and there is no text tag');
  }
  // Many tests below need one Featured firm that is in Toronto (the News badge, Featured-only News, a firm Featured by hand before it paid,
  // the follow suggestions). Daniel Brown Law LLP is that fixture: it is switched on here, as an admin would, and the tests below rely on it.
  ok((await call('PATCH', '/api/admin/firms/daniel-brown-law-llp', { featured: true })).status === 200, 'test setup: Daniel Brown Law LLP is made Featured for the tests below');
  ok(!(await getRaw(await firmAt('achkar-law'))).text.includes('Before you call about') && !(await getRaw(await firmAt('daniel-brown-law-llp'))).text.includes('Before you call about'), 'no firm page, Basic or Featured, carries the general "Before you call" guide any more');
  await call('PATCH', '/api/admin/firms/' + slug2, { featured: true });
  ok(!(await getRaw(await firmAt(slug2))).text.includes('Before you call about'), 'and a firm that becomes Featured does not get it either');
  await call('PATCH', '/api/admin/firms/' + slug2, { featured: false });
  ok(!/from \d+ Google reviews/.test(pg.text), 'no review line for a firm without Google data');
  const redir = await getRaw(`/firms/${slug2}.html`);
  ok(redir.status === 301 && redir.headers.get('location').endsWith('/firms/' + slug2), '.html address redirects to the clean address');
  ok((await getRaw(await firmAt('no-such-firm-xyz'))).status === 404, 'unknown firm is a 404');

  const list = JSON.parse((await getRaw('/firms_data.json')).text);
  ok(list.some((f) => f.slug === slug2 && f.rating === 0), 'new firm appears in the directory data');
  ok((await getRaw('/')).text.includes(`data-live="firms">${list.length.toLocaleString('en-CA')}<`), 'a new listing moves the home page total at once');
  // a profile with no real description is a thin page: noindex and out of the sitemap until it has one
  const thin = await getRaw(await firmAt(slug2));
  ok(/x-robots-tag/i.test([...thin.headers.keys()].join(' ')) && thin.headers.get('x-robots-tag').startsWith('noindex') && /<meta name="robots" content="noindex,follow">/.test(thin.text), 'a firm with a two-line description is marked noindex');
  ok(!(await getRaw('/sitemap-firms.xml')).text.includes((await firmAt(slug2)) + '</loc>'), 'and it is left out of the firms sitemap');
  const longAbout = 'The firm acts for owners and managers of growing companies in Toronto and the surrounding region, from incorporation and shareholder agreements through to sales of the business. Its lawyers draft and negotiate commercial contracts, advise on financing and leases, and handle disputes between partners or with suppliers. ' +
    'The office is open on weekdays and meets clients in person, by phone or by video. Matters are staffed by one lawyer who stays with the file from the first meeting to the closing, and fees are agreed in writing before work starts.';
  ok((await call('PATCH', '/api/admin/firms/' + slug2, { about: longAbout })).status === 200, 'admin adds a full description');
  const full = await getRaw(await firmAt(slug2));
  ok(!full.headers.get('x-robots-tag') && !/name="robots"/.test(full.text), 'with a full description the page is open to Google');
  // Google AdSense: the lines are in the head of a page that is open to Google, not in one held back from it, and /ads.txt names the same publisher
  const { ADSENSE_HEAD, ADSENSE_CLIENT } = await import('../src/lib/adsense.js');
  ok(full.text.includes('<head>') && full.text.slice(0, full.text.indexOf('</head>')).includes(ADSENSE_HEAD), 'a page made from the database carries the AdSense lines in its head');
  ok(!pg.text.includes('adsbygoogle') && !pg.text.includes('google-adsense-account'), 'a page held back from search engines carries none');
  const adsTxt = await getRaw('/ads.txt');
  ok(adsTxt.status === 200 && /^text\/plain/.test(adsTxt.headers.get('content-type') || '') && adsTxt.text.trim() === `google.com, ${ADSENSE_CLIENT.replace('ca-pub-', 'pub-')}, DIRECT, f08c47fec0942fa0`, '/ads.txt is served as plain text and names the publisher');
  const fsm = await getRaw('/sitemap-firms.xml');
  ok(fsm.status === 200 && fsm.text.includes((await firmAt(slug2)) + '</loc>') && fsm.text.includes((await firmAt('achkar-law')) + '</loc>'), 'a new firm with a description is in the firms sitemap');
  const held = (await call('GET', '/api/admin/search')).data.heldBack;
  ok(held && held.minWords === 40 && typeof held.count === 'number', 'the admin Search tab knows how many profiles are held back');
  await call('PATCH', '/api/admin/firms/' + slug2, { about: body.about });
  ok(/Sitemap: https:\/\/lawdb.ca\/sitemap-firms.xml/.test(readFileSync(new URL('../robots.txt', import.meta.url), 'utf8')), 'robots.txt announces the firms sitemap');

  // every firm, new or old, has the same page: drawn from the database, whenever it was listed
  const sw = await getRaw(await firmAt('achkar-law'));
  ok(sw.headers.get('x-lawdb-source') === 'database' && sw.text.includes('Achkar Law') && sw.text.includes('North York employment law firm acting for employees and employers'), 'an existing firm renders from the database and keeps its written description');
  // the Google rating is shown (named as Google's) but never marked up as the page's own rating
  let swLd = null;
  try { swLd = JSON.parse(sw.text.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]); } catch {}
  ok(swLd && swLd['@type'] === 'LegalService' && !('aggregateRating' in swLd) && !('review' in swLd), 'a rated firm\'s structured data carries no rating (the Google rating is not LawDB\'s to mark up)');
  ok(/from \d+ Google reviews/.test(sw.text), 'the Google rating is still shown on the page, named as Google\'s');
  ok(/<a class="pa-card" href="\/ontario\/employment-lawyers">/.test(sw.text) && !/rank-panel|ranks in /.test(sw.text), 'the page links to the practice-area page, and has no "How this firm ranks" panel');
  const amlea = await getRaw(await firmAt('amlea-avocats'));
  ok(amlea.headers.get('x-lawdb-source') === 'database' && amlea.text.includes('Amlea Avocats') && !/rank-panel|rank-grid|ranks in Montreal/.test(amlea.text), 'a firm that used to carry the ranking panel does not any more, and its page is built the same way as every other');
  // the database page is laid out like MSPdatabase: breadcrumb, round-logo header with @handle and tagline, one Follow button (the Worker adds no second Follow line), the booking button in the pill row,
  // the map and address card right under the header, and a "Firms you may like" column
  const swc = (sw.text.match(/data-follow="achkar-law"/g) || []).length;
  ok(sw.text.includes('<body class="pg-firm pg-msp" data-firm="achkar-law">') && sw.text.includes('<nav class="pf-crumb"') && sw.text.includes('<a href="/ontario/">Ontario</a>') && sw.text.includes('class="pf-handle">@achkar-law</p>'), 'the firm page has the breadcrumb, and the name is followed by the @handle');
  ok(swc === 1 && !sw.text.includes('lw-fline') && !sw.text.includes('data-slot="book"') && sw.text.indexOf('li-book-row') > sw.text.indexOf('li-actions pf-actions') && sw.text.indexOf('li-book-row') < sw.text.indexOf('lw-claim'), 'the database page has one Follow button, the booking button inside the button row, and the claim line under the row');
  const at = (t, k) => t.indexOf(k);
  // the profile header card is laid out like lawdb.ai's: Request a consultation first (it replaced Message), then the phone number, Book a call and Follow, and a Call / Request a consultation bar for phones
  ok(sw.text.includes('class="pf-btn pf-primary" href="#contact" data-open-contact') && sw.text.includes('<span>Request a consultation</span>') && !sw.text.includes('<span>Message</span>') && at(sw.text, 'pf-primary') < at(sw.text, 'class="pf-btn" href="tel:') && at(sw.text, 'class="pf-btn" href="tel:') < at(sw.text, 'data-follow="achkar-law"'), 'the header card has a Request a consultation button first (not Message), then the phone number and Follow');
  ok(/<div class="pf-sticky" data-watch="\.pf-card \.pf-actions"><a class="sk-av[^"]*"[^>]*href="#top"[^>]*>[\s\S]*?<\/a>(<a class="sk-web"[^>]*>Website<\/a>)?<a class="sk-msg" href="#contact" data-open-contact>Contact<\/a>(<a class="sk-call" href="tel:[^"]+"[^>]*>[\s\S]*?<\/a>)?<\/div>/.test(sw.text) && at(sw.text, 'class="pf-sticky"') > at(sw.text, '</aside>') - 1, 'a phone bar at the bottom of the firm page has the firm\'s round picture, Website, Contact and the phone number (it comes up once the visitor has scrolled past the top)');
  ok(at(sw.text, 'class="pf-loc"') > at(sw.text, 'class="lead-slim') && (LAWDB_RATINGS ? at(sw.text, 'class="pf-loc"') < at(sw.text, 'class="lw-rate"') : !sw.text.includes('lw-rate')) && at(sw.text, 'class="article"') < at(sw.text, 'class="lead-slim') && sw.text.includes('class="pf-addr"') && !sw.text.includes('Shaded:'), 'the location card (map and address) sits right under the contact card, then the member ratings; the description is above the contact card');
  ok(!sw.text.includes('class="map-embed"') && !/Law firm serving [A-Za-z ]+, Canada\./.test(sw.text), 'the old map block and its caption line are gone from the database page');
  ok((sw.text.match(/<aside class="pf-aside"/g) || []).length <= 1 && /<h1 class="li-name">Achkar Law<\/h1>/.test(sw.text), 'the "Firms you may like" column is there at most once, and the page has one h1 with the firm name');
  ok(LAWDB_RATINGS ? (sw.text.includes('data-lawdb-rating="achkar-law"') && sw.text.includes('class="pf-mi pf-lrate"') && sw.text.indexOf('data-lawdb-rating') < sw.text.indexOf('class="li-actions pf-actions"') && sw.text.includes('class="lw-rate"')) : (!sw.text.includes('data-lawdb-rating') && !sw.text.includes('pf-lrate') && !sw.text.includes('Rate this firm') && !sw.text.includes('class="lw-rate"') && !sw.text.includes('data-rate=') && sw.text.includes('Google reviews')), LAWDB_RATINGS ? 'a database page carries a LawDB rating link in its header, beside the Google rating, and the member-ratings box' : 'a database page has no LawDB rating link and no member-ratings box (hidden for now), and keeps the Google rating');
  ok(at(sw.text, 'class="article"') < at(sw.text, 'class="pa-wrap"') && at(sw.text, 'class="pa-wrap"') < at(sw.text, 'class="lead-slim') && sw.text.includes('<h2>Practice areas</h2>') && !sw.text.includes('<h2>Services</h2>'), 'a database page shows its practice areas right under the description, above the contact card');
  ok((await call('PATCH', '/api/admin/firms/achkar-law', { pageMode: 'static' })).status === 422, 'there is no page style to choose any more: the setting is refused');

  // owner-style edits show on the rendered page
  const patch = await call('PATCH', `/api/admin/firms/${slug2}`, { about: 'Updated about text', tags: ['Tax'], hours: null });
  ok(patch.status === 200, 'edit about, practice areas and clear hours');
  const pg2 = await getRaw(await firmAt(slug2));
  ok(pg2.text.includes('Updated about text') && pg2.text.includes('<li>Tax</li>') && !pg2.text.includes('class="hours-card"'), 'edits and cleared hours show on the page');

  // ---- the admin's Edit Profile page: the firms table with filters, more editable fields, hiding a firm, importing many
  const tag = Math.random().toString(36).slice(2, 8);
  const tbl = await call('GET', '/api/admin/firms?limit=3&sort=id');
  ok(tbl.status === 200 && tbl.data.total > 300 && tbl.data.firms.length === 3 && tbl.data.firms.every((f) => Number.isInteger(f.id) && f.status), 'the firms table has a total, and an id and a status for every firm');
  ok((await call('GET', '/api/admin/firms?status=nope')).status === 422 && (await call('GET', '/api/admin/firms?sort=nope')).status === 422 && (await call('GET', '/api/admin/firms?plan=gold')).status === 422, 'an unknown status, plan or sort is refused');
  const onlyBc = await call('GET', '/api/admin/firms?province=BC&limit=100');
  ok(onlyBc.data.firms.length > 0 && onlyBc.data.firms.every((f) => f.province === 'BC') && onlyBc.data.total >= onlyBc.data.firms.length, 'the province filter only returns that province');
  const imp = await call('POST', '/api/admin/firms/import', { status: 'hidden', rows: [
    { name: `Import Alpha ${tag} Law`, city: 'Ottawa', province: 'ON', tags: ['Wills'], caseTypes: ['wills'], address: '1 Elgin St, Ottawa, ON' },
    { name: `Import Beta ${tag} Law`, city: 'Calgary', province: 'AB' },
    { name: 'No Province Law', city: 'Ottawa' }] });
  ok(imp.status === 200 && imp.data.created === 2 && imp.data.results[0].ok && imp.data.results[1].ok && !imp.data.results[2].ok && /province/i.test(imp.data.results[2].error), 'an import adds the good rows and reports the bad one, without stopping');
  const alpha = imp.data.results[0].slug;
  ok((await getRaw(await firmAt(alpha))).status === 404 && !(await getRaw('/sitemap-firms.xml')).text.includes((await firmAt(alpha)) + '<'), 'a hidden firm is shown nowhere: its page is a 404 and it is not in the sitemap');
  ok((await call('GET', '/api/admin/firms?status=hidden&limit=100')).data.firms.some((f) => f.slug === alpha), 'the table finds hidden firms');
  const again = await call('POST', '/api/admin/firms/import', { rows: [{ name: `Import Alpha ${tag} Law`, city: 'Ottawa', province: 'ON' }] });
  ok(again.data.created === 0 && again.data.results[0].skipped === true, 'importing a firm that is already listed skips it instead of doubling it');
  ok((await call('POST', '/api/admin/firms/import', { rows: Array.from({ length: 16 }, (_, i) => ({ name: `Too Many ${i}`, city: 'Ottawa', province: 'ON' })) })).status === 422 && (await call('POST', '/api/admin/firms/import', { rows: [] })).status === 422, 'an import takes 1 to 15 firms at a time');
  const ed = (body) => call('PATCH', `/api/admin/firms/${alpha}`, body);
  ok((await ed({ status: 'live' })).status === 200 && (await getRaw(await firmAt(alpha))).status === 200, 'switching a firm on shows its page');
  ok((await ed({ status: 'weird' })).status === 422, 'an unknown status is refused');
  ok((await ed({ city: 'Toronto', province: 'ON' })).status === 200 && (await call('GET', `/api/admin/firms/${alpha}`)).data.firm.city === 'Toronto', 'an admin can move a firm to another city');
  ok((await ed({ lat: 10, lng: 10 })).status === 422 && (await ed({ lat: 45.4215 })).status === 422, 'a map position needs both numbers, inside Canada');
  const pos = await ed({ lat: 45.4215, lng: -75.6972 });
  const got = (await call('GET', `/api/admin/firms/${alpha}`)).data.firm;
  ok(pos.status === 200 && got.lat === 45.4215 && got.lng === -75.6972, 'an admin can set the map position');
  ok((await ed({ social: { facebook: 'https://evil.example.com/x' } })).status === 422 && (await ed({ social: { myspace: 'https://myspace.com/x' } })).status === 422, 'a social profile must be a real profile address on that network');
  ok((await ed({ social: { facebook: 'https://www.facebook.com/alphalaw?utm_source=x', instagram: '' }, offices: [{ name: 'Branch', address: '5 Rideau St, Ottawa, ON' }, { address: '' }], appointmentOnly: true })).status === 200, 'social profiles, other offices and appointment-only can be saved');
  const alphaPg = (await getRaw(await firmAt(alpha))).text;
  ok(alphaPg.includes('data-profiles') && alphaPg.includes('https://www.facebook.com/alphalaw"') && !alphaPg.includes('utm_source') && alphaPg.includes('id="pfOffices"') && alphaPg.includes('5 Rideau St') && alphaPg.includes('by appointment only'), 'the page shows the profiles box and the other offices');
  ok((await ed({ offices: Array.from({ length: 9 }, (_, i) => ({ address: `${i} Main St` })) })).status === 422 && (await ed({ appointmentOnly: 'yes' })).status === 422, 'at most 8 other offices, and appointment-only is a yes or no');
  const audit1 = (await call('GET', '/api/admin/audit?limit=20')).data.entries.find((e) => e.action === 'firm.update' && e.entity_id === alpha && e.detail && e.detail.social);
  ok(audit1 && (await call('POST', `/api/admin/audit/${audit1.id}/revert`)).status === 200 && Object.keys((await call('GET', `/api/admin/firms/${alpha}`)).data.firm.social || {}).length === 0, 'undoing an edit of social profiles puts them back');
  const geo = await call('GET', '/api/admin/geocode?address=' + encodeURIComponent('1 Elgin St') + '&city=Ottawa&province=ON');
  ok(geo.status === 200 && geo.data.found === true && geo.data.lat > 41 && geo.data.lat < 84, 'the "Find on map" lookup returns a position');
  ok((await call('GET', '/api/admin/geocode')).status === 422, 'the lookup needs an address or a city');
}

// --- firm owners: sign-up, claims, approval, editing, enquiries
{
  const run = Math.random().toString(36).slice(2, 8);
  const ip = `198.51.100.${1 + Math.floor(Math.random() * 250)}`; // a made-up requester address, so reruns never trip the sign-up limit
  const adminJar = cookie;
  const origFirm = (await call('GET', '/api/admin/firms/achkar-law')).data.firm; // restored at the end, so reruns see the original
  const signUp = async (email, address = ip) => {
    cookie = '';
    const r = await call('POST', '/api/auth/request-link', { email, signup: true }, { 'cf-connecting-ip': address });
    if (!r.data?.dev_link) return null;
    const v = await call('POST', '/api/auth/verify', { token: tokenFrom(r.data.dev_link) });
    return v.status === 200 ? { jar: cookie, role: v.data.user.role } : null;
  };
  const as = (jar) => { cookie = jar; };

  // sign-up is only open to the owner form, and creates a plain member
  cookie = '';
  ok(!(await call('POST', '/api/auth/request-link', { email: `nobody-${run}@example.com` })).data.dev_link, 'a stranger signing in (no sign-up) still gets no link');
  const o1 = await signUp(`owner1-${run}@example.com`);
  ok(o1 && o1.role === 'member', 'a firm owner can create an account and is a plain member');
  as(o1.jar);
  ok((await call('GET', '/api/admin/stats')).status === 403, 'an owner cannot use admin APIs');
  ok((await call('GET', '/api/admin/members')).status === 403, 'an owner cannot see the approvals list');
  ok((await call('GET', '/api/account/me')).data.memberships.length === 0, 'a new owner manages no firms');

  // traffic counts: first-party, no cookie, nothing about the sender kept, robots ignored, only the owner's admin sees the report
  {
    const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    const tag = `smoke${run}`.toLowerCase().replace(/[^a-z]/g, 'x');
    const send = (body, ua = UA) => call('POST', '/api/a', body, { 'user-agent': ua });
    cookie = '';
    const first = await send({ t: 'pv', p: `/smoke-${tag}`, m: 0, s: 1, r: 'www.google.ca', u: 'smoketest' });
    ok(first.status === 204 && !first.headers.get('set-cookie'), 'a page-view message is accepted with no content and no cookie');
    const later = await send({ t: 'pv', p: '/firms/achkar-law', m: 1, s: 0 });
    const click = await send({ t: 'ev', e: 'call', p: '/firms/achkar-law' });
    const book = await send({ t: 'ev', e: 'book', p: '/firms/achkar-law' });
    const locked = await send({ t: 'ev', e: 'book-locked', p: '/firms/achkar-law' });
    const found = await send({ t: 'search', c: 'family', city: 'Ottawa|ON' });
    const town = await send({ t: 'search', c: 'criminal', w: `${tag}ville` });
    ok([later, click, book, locked, found, town].every((r) => r.status === 204), 'clicks (including Book a call) and searches are accepted too');
    const robot = await send({ t: 'pv', p: `/smoke-robot-${tag}`, s: 1 }, 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
    const junk = [await send({ t: 'pv', p: '<script>' }), await send({ t: 'ev', e: 'delete-everything', p: '/' }), await send({ t: 'nope' }), await send('not an object'), await call('POST', '/api/a', null, { 'user-agent': UA })];
    ok(robot.status === 204 && junk.every((r) => r.status === 204), 'robots and nonsense are answered the same way and simply not counted');
    ok((await getRaw('/api/a')).status === 405, 'the counting address only takes messages');

    cookie = '';
    ok((await call('GET', '/api/admin/traffic')).status === 401, 'the traffic report needs a sign-in');
    as(o1.jar);
    ok((await call('GET', '/api/admin/traffic')).status === 403, 'an owner cannot read the traffic report');
    as(adminJar);
    let rep = null;
    for (let i = 0; i < 12; i++) { // the counters are written just after the reply, so give them a moment
      const r = await call('GET', '/api/admin/traffic?days=7');
      rep = r.data;
      if (rep?.towns?.some((t) => t.label === `${tag}ville`) && rep.pages.some((p) => p.label === `/smoke-${tag}`)) break;
      await new Promise((r2) => setTimeout(r2, 400));
    }
    ok(rep && rep.days === 7 && rep.series.length === 7 && rep.totals.visits >= 1 && rep.totals.pageViews >= 2 && rep.totals.searches >= 2 && rep.totals.clicks >= 1, 'the report adds up visits, page views, searches and clicks over the chosen days');
    ok(rep.pages.some((p) => p.label === `/smoke-${tag}`) && rep.entries.some((p) => p.label === `/smoke-${tag}`) && rep.refs.some((p) => p.label === 'google') && rep.utm.some((p) => p.label === 'smoketest'), 'a visit records its page, landing page, referrer (grouped) and campaign');
    ok(!rep.pages.some((p) => p.label.includes('smoke-robot')) && !rep.pages.some((p) => p.label.includes('script')), 'robots and invalid addresses are not in the counts');
    ok(rep.firms.some((f) => f.path === '/firms/achkar-law' && f.label === 'Achkar Law') && rep.eventFirms.some((f) => f.path === '/firms/achkar-law' && f.kind === 'call'), 'firm pages and their call clicks come with the firm\'s name');
    ok(rep.searches.some((r) => r.kase === 'family' && r.place === 'Ottawa|ON') && rep.towns.some((t) => t.label === `${tag}ville` && t.kase === 'criminal'), 'searches and the towns nobody has a page for are listed');
    ok(rep.devices.some((d) => d.label === 'mobile') && rep.devices.some((d) => d.label === 'desktop') && rep.geo.length >= 1, 'phone and computer visits and a coarse region are counted');
    ok(!JSON.stringify(rep).includes(RUN_IP) && !JSON.stringify(rep).includes('Chrome/120') && !JSON.stringify(rep).includes('Googlebot'), 'the report holds no network address and no browser details');
    ok((await call('GET', '/api/admin/traffic?days=abc')).data.days === 30 && (await call('GET', '/api/admin/traffic?days=9999')).data.days === 90, 'the number of days is kept within 1 to 90 (30 by default)');
    as(o1.jar);
  }

  // admin extras: the Future projects list, the daily journal, and the traffic projection with its advice
  {
    cookie = '';
    ok((await call('GET', '/api/admin/projects')).status === 401 && (await call('GET', '/api/admin/journal')).status === 401, 'the projects list and the journal need a sign-in');
    as(o1.jar);
    ok((await call('GET', '/api/admin/projects')).status === 403 && (await call('POST', '/api/admin/projects', { title: 'x' })).status === 403 && (await call('PATCH', '/api/admin/journal/2026-10-20', { note: 'x' })).status === 403 && (await call('POST', '/api/admin/journal/rebuild')).status === 403, 'an owner can read and change neither');
    as(adminJar);
    const list = (await call('GET', '/api/admin/projects')).data.projects;
    ok(list.length >= 10 && list.filter((p) => p.source === 'you').length >= 6 && list.filter((p) => p.source === 'claude').length >= 4 && list.every((p) => ['idea', 'next', 'doing', 'done'].includes(p.status)), 'the starter Future projects list is there, yours and Claude\'s kept apart');
    const made = await call('POST', '/api/admin/projects', { title: `Smoke project ${run}`, detail: 'Because it matters', status: 'next' });
    ok(made.status === 201 && made.data.project.status === 'next' && made.data.project.source === 'you' && made.data.project.sort > Math.max(...list.map((p) => p.sort)), 'a new project goes to the end of the list');
    ok((await call('POST', '/api/admin/projects', { title: '   ' })).status === 422, 'a project needs a title');
    const id = made.data.project.id;
    const done = await call('PATCH', `/api/admin/projects/${id}`, { status: 'done' });
    const mine = done.data.projects.find((p) => p.id === id);
    ok(done.status === 200 && mine.status === 'done' && mine.doneAt, 'marking a project done stamps the date');
    const reopened = (await call('PATCH', `/api/admin/projects/${id}`, { status: 'doing', title: 'Renamed', detail: 'New detail' })).data.projects.find((p) => p.id === id);
    ok(reopened.status === 'doing' && reopened.doneAt === null && reopened.title === 'Renamed' && reopened.detail === 'New detail', 'a project can be reopened and edited');
    ok((await call('PATCH', `/api/admin/projects/${id}`, { status: 'bogus' })).status === 422 && (await call('PATCH', '/api/admin/projects/999999', { title: 'x' })).status === 404 && (await call('PATCH', `/api/admin/projects/${id}`, { title: '' })).status === 422, 'an unknown status, project or empty title is refused');
    ok((await call('DELETE', `/api/admin/projects/${id}`)).status === 200 && (await call('DELETE', `/api/admin/projects/${id}`)).status === 404, 'a project can be deleted, once');
    const order = (await call('GET', '/api/admin/projects')).data.projects.map((p) => p.id);
    const lastId = order[order.length - 1];
    const moved = (await call('PATCH', `/api/admin/projects/${lastId}`, { move: 'up' })).data.projects.map((p) => p.id);
    ok(moved.indexOf(lastId) === order.length - 2 && moved[order.length - 1] === order[order.length - 2], 'moving a project up swaps it with the one above');
    await call('PATCH', `/api/admin/projects/${lastId}`, { move: 'down' });

    // the Outreach desk: admin only; who was contacted, where it stands, when to follow up
    cookie = '';
    ok((await call('GET', '/api/admin/outreach')).status === 401 && (await call('POST', '/api/admin/outreach', { person: 'x' })).status === 401, 'the Outreach desk needs a sign-in');
    as(o1.jar);
    ok((await call('GET', '/api/admin/outreach')).status === 403 && (await call('POST', '/api/admin/outreach', { person: 'x' })).status === 403 && (await call('PATCH', '/api/admin/outreach/1', { stage: 'replied' })).status === 403 && (await call('DELETE', '/api/admin/outreach/1')).status === 403, 'an owner cannot read or change the Outreach desk');
    as(adminJar);
    const o0 = (await call('GET', '/api/admin/outreach')).data;
    ok(Array.isArray(o0.rows) && /^\d{4}-\d{2}-\d{2}$/.test(o0.today) && o0.due === 0 && ['connected', 'messaged', 'replied', 'call', 'agreed', 'not-now'].every((k) => k in o0.counts), 'the desk starts with the counts for every stage and nobody due');
    const yesterday = new Date(Date.now() - 36 * 3600 * 1000).toISOString().slice(0, 10);
    const o1made = await call('POST', '/api/admin/outreach', { person: `Smoke Person ${run}`, firmSlug: 'torys-llp', channel: 'linkedin', stage: 'messaged', link: 'https://www.linkedin.com/in/smoke-person?utm_source=share_via&utm_medium=member_ios', note: 'Asked about claiming', followUp: yesterday });
    const rowA = (o1made.data.rows || []).find((r) => r.id === o1made.data.id);
    ok(o1made.status === 201 && rowA && rowA.stage === 'messaged' && rowA.firmSlug === 'torys-llp' && rowA.firmName === 'Torys LLP' && rowA.firmState === 'listed' && rowA.link === 'https://www.linkedin.com/in/smoke-person' && rowA.lastContact === o1made.data.today, 'a contact is added, linked to the listed firm, with the LinkedIn address tidied and today as the last contact');
    ok(rowA.due === true && o1made.data.due >= 1 && o1made.data.rows[0].id === rowA.id, 'a follow-up date that has come makes the contact due, and due contacts come first');
    ok(rowA.post.startsWith('Welcome to LawDB, Torys LLP!') && rowA.post.includes('Toronto, Ontario') && /\/torys-?llp$/.test(rowA.post) && !rowA.post.includes('/firms/'), 'a listed firm comes with the LinkedIn welcome post, linking its handle address (not /firms/<slug>)');
    const o2made = await call('POST', '/api/admin/outreach', { person: `Smoke Other ${run}`, firmName: 'Not Listed Law', channel: 'phone' });
    const rowB = (o2made.data.rows || []).find((r) => r.id === o2made.data.id);
    ok(o2made.status === 201 && rowB.firmSlug === null && rowB.firmName === 'Not Listed Law' && rowB.firmState === '' && rowB.post === '' && rowB.stage === 'connected' && rowB.due === false, 'a firm that is not listed is kept as plain text, with no post');
    ok((await call('POST', '/api/admin/outreach', { person: '  ' })).status === 422 && (await call('POST', '/api/admin/outreach', { person: 'x', firmSlug: 'no-such-firm' })).status === 422 && (await call('POST', '/api/admin/outreach', { person: 'x', stage: 'bogus' })).status === 422 && (await call('POST', '/api/admin/outreach', { person: 'x', channel: 'carrier-pigeon' })).status === 422 && (await call('POST', '/api/admin/outreach', { person: 'x', link: 'http://insecure.example/a' })).status === 422 && (await call('POST', '/api/admin/outreach', { person: 'x', followUp: '2026-13-45' })).status === 422, 'a contact needs a name, a real firm, a known stage and channel, an https link and a real date');
    const upd = await call('PATCH', `/api/admin/outreach/${rowA.id}`, { stage: 'replied', followUp: '2099-01-01', note: 'They replied' });
    const rowA2 = upd.data.rows.find((r) => r.id === rowA.id);
    ok(upd.status === 200 && rowA2.stage === 'replied' && rowA2.followUp === '2099-01-01' && rowA2.note === 'They replied' && rowA2.due === false && upd.data.counts.replied >= 1, 'changing the stage and the follow-up date is saved, and the contact stops being due');
    const week = await call('PATCH', `/api/admin/outreach/${rowB.id}`, { touched: true, followUp: '2098-06-01' });
    ok(week.data.rows.find((r) => r.id === rowB.id).followUp === '2098-06-01' && week.data.rows.find((r) => r.id === rowB.id).lastContact === week.data.today, '"contacted today" stamps the last contact');
    ok((await call('PATCH', `/api/admin/outreach/${rowB.id}`, { followUp: null })).data.rows.find((r) => r.id === rowB.id).followUp === null && (await call('PATCH', `/api/admin/outreach/${rowB.id}`, { firmSlug: 'torys-llp' })).data.rows.find((r) => r.id === rowB.id).firmName === 'Torys LLP', 'a follow-up can be cleared, and a firm can be linked later');
    ok((await call('PATCH', '/api/admin/outreach/999999', { stage: 'replied' })).status === 404 && (await call('PATCH', `/api/admin/outreach/${rowA.id}`, { stage: 'bogus' })).status === 422 && (await call('PATCH', `/api/admin/outreach/${rowA.id}`, { person: '' })).status === 422, 'an unknown contact is a 404 and bad values are refused');
    ok((await call('DELETE', `/api/admin/outreach/${rowA.id}`)).status === 200 && (await call('DELETE', `/api/admin/outreach/${rowA.id}`)).status === 404 && (await call('DELETE', `/api/admin/outreach/${rowB.id}`)).status === 200, 'a contact can be deleted, once');
    ok((await call('GET', '/api/admin/audit?limit=40')).data.entries.some((e) => e.action === 'outreach.add') && (await call('GET', '/api/admin/audit?limit=40')).data.entries.some((e) => e.action === 'outreach.stage'), 'adding a contact and changing a stage are in the activity log');
    ok((await getRaw('/admin/admin.js')).text.includes("['outreach', 'Outreach']"), 'the admin area has an Outreach tab');

    const j0 = (await call('GET', '/api/admin/journal')).data;
    ok(/^\d{4}-\d{2}-\d{2}$/.test(j0.today.day) && j0.today.visits >= 1 && Array.isArray(j0.today.shipped) && Array.isArray(j0.entries), 'the journal shows today so far, live, from the real counts');
    ok((await call('PATCH', `/api/admin/journal/${j0.today.day}`, { note: 'Smoke note' })).status === 200 && (await call('GET', '/api/admin/journal')).data.today.note === 'Smoke note', 'a note on today is saved with the day and shown on today\'s card');
    ok((await call('PATCH', '/api/admin/journal/not-a-date', { note: 'x' })).status === 400, 'a note needs a real date');
    const reb = await call('POST', '/api/admin/journal/rebuild');
    const j2 = (await call('GET', '/api/admin/journal')).data;
    ok(reb.status === 200 && typeof reb.data.written === 'number' && j2.today.note === 'Smoke note' && !j2.entries.some((e) => e.day === j0.today.day), 'filling in missing days works and never loses a note (today shows once, on its own card)');

    const t = (await call('GET', '/api/admin/traffic?days=7')).data;
    ok(t.forecast && t.forecast.ready === false && t.forecast.needDays === 7 && Array.isArray(t.tips) && t.tips.length >= 1 && /Too early/.test(t.tips[0].title), 'a new database has no projection yet and the advice says it is too early');
    ok(Array.isArray(t.coverage) && t.coverage.some((c) => c.province === 'ON' && c.firms > 100), 'the report carries firms by province');
    as(o1.jar);
  }

  // claim a firm
  ok((await call('POST', '/api/account/claims', { slug: 'achkar-law', acceptTerms: true })).status === 422, 'a claim needs a contact name');
  ok((await call('POST', '/api/account/claims', { slug: 'achkar-law', contactName: 'Pat Owner' })).status === 422, 'a claim needs the firm terms accepted');
  ok((await call('POST', '/api/account/claims', { slug: 'no-such-firm', contactName: 'Pat Owner', acceptTerms: true })).status === 404, 'claiming an unknown firm is refused');
  const claim = await call('POST', '/api/account/claims', { slug: 'achkar-law', contactName: 'Pat Owner', jobTitle: 'Partner', message: 'I run this firm', acceptTerms: true });
  ok(claim.status === 201 && claim.data.status === 'pending', 'owner asks to manage a firm');
  { const mine = (await call('GET', '/api/account/me')).data; ok(mine.user.callAt === '' && mine.memberships.some((m) => m.slug === 'achkar-law' && m.contactName === 'Pat Owner'), 'the setup-call screen knows their name, and that no call is booked yet'); }
  ok((await call('POST', '/api/account/claims', { slug: 'achkar-law', contactName: 'Pat Owner', acceptTerms: true })).status === 409, 'the same request twice is refused');
  ok((await call('GET', '/api/account/firms/achkar-law')).status === 403, 'a pending owner cannot open the firm yet');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'sneaky' })).status === 403, 'a pending owner cannot edit yet');
  ok((await call('GET', '/api/account/firms/achkar-law/leads')).status === 403, 'a pending owner cannot see its enquiries');

  // the admin sees it, and was told by email
  as(adminJar);
  const pend = (await call('GET', '/api/admin/members')).data.members;
  const pc = pend.find((m) => m.email === `owner1-${run}@example.com`);
  ok(pc && pc.firmName === 'Achkar Law' && pc.contactName === 'Pat Owner' && !pc.isNewListing, 'admin sees the claim with the claimant\'s details');
  ok(['mismatch', 'nosite'].includes(pc.emailMatch), 'a claimant whose email is not on the firm\'s domain is flagged for the admin');
  ok((await call('GET', '/api/admin/stats')).data.pendingApprovals >= 1, 'the overview counts pending approvals');
  const audit1 = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
  ok(audit1.some((e) => e.action === 'mail.dev' && e.detail?.subject === 'Approval needed: Achkar Law'), 'the admin is emailed when a claim arrives');
  ok(audit1.some((e) => e.action === 'mail.dev' && e.entity_id === `owner1-${run}@example.com` && e.detail?.subject === 'We got your request for Achkar Law'), 'and the person who asked hears back right away');

  // approve (and show the owner's edits on the page)
  ok((await call('PATCH', `/api/admin/members/${pc.id}`, { status: 'maybe' })).status === 422, 'approval status is validated');
  ok((await call('PATCH', `/api/admin/members/${pc.id}`, { status: 'approved' })).status === 200, 'admin approves the owner');
  ok((await getRaw(await firmAt('achkar-law'))).headers.get('x-lawdb-source') === 'database', 'the firm\'s page is built from the database after approval, as it was before');
  const audit2 = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
  ok(audit2.some((e) => e.action === 'mail.dev' && e.detail?.subject === 'You can now manage Achkar Law on LawDB'), 'the owner is emailed when approved');

  // the owner edits their firm
  as(o1.jar);
  const mine = await call('GET', '/api/account/firms/achkar-law');
  ok(mine.status === 200 && mine.data.firm.name === 'Achkar Law', 'an approved owner can open their firm');

  // Jobs (src/lib/jobs.js, src/routes/jobs.js): an owner posts, the board, the job's page, the sitemap and the firm's Jobs tab show it, an admin can hide it, and the owner can close it
  {
    const JOBS = '/api/account/firms/achkar-law/jobs';
    const posting = { title: 'Associate lawyer, real estate', role: 'lawyer', employment: 'full_time', workplace: 'hybrid', practice: 'realestate', applyUrl: 'https://achkar.example/careers', applyEmail: '',
      description: 'We are looking for an associate with two to five years of real estate experience to join a busy residential and commercial practice. You will run your own files, with support from a clerk.' };
    ok((await call('POST', JOBS, { ...posting, title: 'x' })).status === 422 && (await call('POST', JOBS, { ...posting, description: posting.description + ' See www.example.com' })).status === 422 && (await call('POST', JOBS, { ...posting, applyUrl: '' })).status === 422, 'a job needs a real title, no links in the description, and a way to apply');
    const made = await call('POST', JOBS, posting);
    ok(made.status === 201 && /^\/jobs\/associate-lawyer-real-estate-\d+$/.test(made.data.path), 'an approved owner posts a job');
    const jobPath = made.data.path;
    const board = await getRaw('/jobs');
    ok(board.status === 200 && board.text.includes('Associate lawyer, real estate') && board.text.includes('Achkar Law'), 'it is on the Jobs board');
    const jp = await getRaw(jobPath);
    ok(jp.status === 200 && /"@type":"JobPosting"/.test(jp.text) && /Apply on Achkar Law/.test(jp.text) && !/noindex/.test(jp.text), 'its own page has the JobPosting markup and the firm\'s way to apply');
    const sheet = await getRaw(jobPath + '?partial=1');
    ok(sheet.status === 200 && /class="jb-sheet"/.test(sheet.text) && !/<html/i.test(sheet.text) && sheet.headers.get('x-robots-tag') === 'noindex' && /id="job-dlg"/.test(board.text) && /data-job href="\/jobs\//.test(board.text), 'tapping a job opens it over the board: the sheet is just the job, kept out of search, and the board has the sheet and links to open it');
    ok((await getRaw('/sitemap-jobs.xml')).text.includes(jobPath) && /Sitemap: https:\/\/lawdb\.ca\/sitemap-jobs\.xml/.test(readFileSync(new URL('../robots.txt', import.meta.url), 'utf8')), 'the jobs sitemap lists it and robots.txt announces the sitemap');
    const tab = await getRaw((await firmAt('achkar-law')) + '/jobs');
    ok(tab.status === 200 && /Jobs at Achkar Law/.test(tab.text) && tab.text.includes('Associate lawyer, real estate'), 'the firm\'s page has a Jobs tab with the job');
    const mineJobs = await call('GET', JOBS);
    ok(mineJobs.status === 200 && mineJobs.data.jobs.length === 1 && mineJobs.data.jobs[0].state === 'live' && mineJobs.data.plan.open === 3 && mineJobs.data.plan.featured === false, 'the owner sees the job and what a free listing allows');
    ok((await getRaw('/jobs?role=paralegal')).text.includes('No jobs match') && (await getRaw('/jobs?role=lawyer&province=ON')).text.includes('Associate lawyer, real estate'), 'the board filters by role and province');
    as(adminJar);
    ok((await call('POST', JOBS, posting)).status === 403 && (await call('GET', JOBS)).status === 403, 'someone who does not manage the firm cannot post or list its jobs, an admin included');
    const hid = await call('PATCH', `/api/admin/jobs/${made.data.id}`, { status: 'hidden' });
    ok(hid.status === 200 && (await getRaw(jobPath)).status === 404 && !(await getRaw('/jobs')).text.includes('Associate lawyer, real estate'), 'an admin can hide a job: its page is a 404 and it leaves the board');
    ok((await call('GET', '/api/admin/jobs')).data.jobs.some((j) => j.id === made.data.id && j.status === 'hidden'), 'the admin\'s Jobs list shows it as hidden');
    as(o1.jar);
    ok((await call('PATCH', `${JOBS}/${made.data.id}`, { status: 'live' })).status === 403 && (await call('DELETE', `${JOBS}/${made.data.id}`)).status === 403, 'the owner cannot bring a hidden job back or remove it');
    as(adminJar);
    ok((await call('PATCH', `/api/admin/jobs/${made.data.id}`, { status: 'live' })).status === 200 && (await getRaw(jobPath)).status === 200, 'an admin can restore it');
    as(o1.jar);
    const closed = await call('PATCH', `${JOBS}/${made.data.id}`, { status: 'closed' });
    const cp = await getRaw(jobPath);
    ok(closed.status === 200 && closed.data.job.state === 'closed' && cp.status === 200 && /no longer open/.test(cp.text) && /noindex/.test(cp.text) && !/JobPosting/.test(cp.text), 'closing a job leaves a page that says it is no longer open, kept out of search');
    ok(!(await getRaw('/jobs')).text.includes('Associate lawyer, real estate') && !(await getRaw('/sitemap-jobs.xml')).text.includes(jobPath), 'and it is off the board and out of the sitemap');
    ok((await call('DELETE', `${JOBS}/${made.data.id}`)).status === 200 && (await getRaw(jobPath)).status === 404, 'an owner can remove a job for good');
    ok((await getRaw('/jobs/not-a-job')).status === 404 && (await getRaw('/jobs')).headers.get('cache-control') !== null, 'an unknown job is a 404');
  }
  ok((await call('PATCH', '/api/account/firms/achkar-law', { featured: true })).status === 422, 'an owner cannot make themselves featured');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { pageMode: 'static' })).status === 422, 'an owner cannot change the page style');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { rating: 5 })).status === 422, 'an owner cannot change the rating');
  // a Basic owner writes their own description and tagline (the content rules still apply); a booking button, a second enquiry address and pictures need Featured
  const basicAbout = await call('PATCH', '/api/account/firms/achkar-law', { about: 'A description of my own' });
  ok(basicAbout.status === 200 && basicAbout.data.changed.includes('about'), 'a Basic owner can write their own description');
  const basicBlurb = await call('PATCH', '/api/account/firms/achkar-law', { blurb: 'A short one of my own' });
  ok(basicBlurb.status === 200 && basicBlurb.data.changed.includes('blurb'), 'a Basic owner can write their own tagline');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'Hello <script>alert(1)</script>' })).status === 422, 'a Basic owner cannot enter HTML');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'See www.spam-site.com for deals' })).status === 422, 'a Basic owner cannot put links in the description');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'We are the best lawyers in Ontario' })).status === 422, 'a Basic owner cannot make prohibited advertising claims');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { blurb: 'Guaranteed results' })).status === 422, 'the tagline is checked too');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { bookingUrl: 'https://calendly.com/achkar' })).status === 403, 'a Basic owner cannot add a booking button of their own');

  // Taking bookings ON LawDB is free for every claimed firm (src/lib/calls.js): the owner opens times, a client without an account books one, the owner confirms, the client sees it
  {
    const ownerJar = cookie, asOwner = () => { cookie = ownerJar; }, asNobody = () => { cookie = ''; };
    const week = [1, 2, 3, 4, 5].map((day) => ({ day, from: '09:00', to: '12:00' }));
    ok((await call('PUT', '/api/account/firms/achkar-law/calls', { on: true, windows: [] })).status === 422, 'booking needs at least one day');
    ok((await call('PUT', '/api/account/firms/achkar-law/calls', { on: true, windows: week, minutes: 15, pay: ['free'] })).status === 200, 'a Basic owner opens call times, free');
    asNobody();
    ok((await call('PUT', '/api/account/firms/achkar-law/calls', { on: false })).status === 401 && (await call('GET', '/api/account/firms/achkar-law/calls')).status === 401, 'nobody else can read or change them');
    const open = (await call('GET', '/api/calls/achkar-law')).data, slot = open.days?.[0]?.times?.[0];
    ok(open.open === true && !!slot && open.pay[0] === 'free', 'a visitor sees the open times and that the first call is free');
    ok((await getRaw(await firmAt('achkar-law'))).text.includes('data-call="achkar-law"'), 'the firm page shows its open days');
    const person = { start: slot, name: 'Taylor Example', phone: '416 555 0142', email: 'taylor@example.com', about: 'I was let go last week.', pay: 'free' };
    ok((await call('POST', '/api/calls/achkar-law', { ...person, phone: '12' })).status === 422, 'a call needs a real phone number');
    const booked = await call('POST', '/api/calls/achkar-law', person);
    ok(booked.status === 201 && /^[0-9a-f]{48}$/.test(booked.data.token), 'a client books a time without an account');
    ok((await call('POST', '/api/calls/achkar-law', { ...person, email: 'other@example.com' })).status === 409, 'the same time cannot be booked twice');
    ok((await call('GET', `/api/call/${booked.data.token}`)).data.status === 'waiting' && (await call('GET', `/api/firm-call/${booked.data.token}`)).status === 404, 'the client has a page of their own, and its link does not open the firm\'s side');
    asOwner();
    const mine = (await call('GET', '/api/account/firms/achkar-law/calls')).data.calls;
    ok(mine.length === 1 && mine[0].person.phone === '416 555 0142' && mine[0].status === 'waiting', 'a Basic owner reads who to call');
    ok((await call('POST', `/api/account/firms/achkar-law/calls/${mine[0].id}/confirm`, {})).status === 200, 'the owner confirms it');
    asNobody();
    ok((await call('GET', `/api/call/${booked.data.token}`)).data.status === 'confirmed', 'the client sees that it is confirmed');
    ok((await call('POST', `/api/call/${booked.data.token}/cancel`, {})).status === 200, 'the client can cancel');
    asOwner();
    ok((await call('PUT', '/api/account/firms/achkar-law/calls', { on: false })).status === 200, 'the owner switches booking off');
    ok((await call('GET', '/api/calls/achkar-law')).data.open === false, 'and the times are gone from the site');
  }
  // profile details are open to every plan: languages, the year started practising, availability and virtual consultations
  const det = await call('PATCH', '/api/account/firms/achkar-law', { languages: ['Somali', 'Amharic', 'English'], founded: 1987, availability: 'accepting', virtual: true });
  ok(det.status === 200 && ['languages', 'founded', 'availability', 'virtual'].every((k) => det.data.changed.includes(k)), 'a Basic owner sets languages, the year they started practising, availability and virtual consultations');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { languages: ['Klingon'] })).status === 422 && (await call('PATCH', '/api/account/firms/achkar-law', { founded: 1700 })).status === 422
    && (await call('PATCH', '/api/account/firms/achkar-law', { availability: 'constructor' })).status === 422 && (await call('PATCH', '/api/account/firms/achkar-law', { virtual: 'yes' })).status === 422, 'an unknown language, a year before 1850, a made-up availability and a non-boolean are refused');
  const detGet = (await call('GET', '/api/account/firms/achkar-law')).data;
  ok(detGet.firm.details.languages.join() === 'Somali,Amharic,English' && detGet.firm.details.founded === 1987 && detGet.firm.availability === 'accepting' && detGet.firm.virtual === true, 'the details are saved on the firm record');
  ok(detGet.strength && Number.isInteger(detGet.strength.score) && detGet.strength.items.length === 12 && detGet.strength.items.filter((i) => i.done).reduce((n, i) => n + i.points, 0) === detGet.strength.score
    && ['languages', 'founded', 'availability'].every((k) => detGet.strength.items.find((i) => i.key === k).done), 'the owner gets the profile strength: a score out of 100 and a checklist, with the new details counted');
  const mineList = (await call('GET', '/api/account/me')).data.memberships.find((m) => m.slug === 'achkar-law');
  ok(mineList && mineList.strength && mineList.strength.score === detGet.strength.score && Array.isArray(mineList.strength.todo) && mineList.strength.todo.length <= 3, "the dashboard's firm card has the strength and at most three things to do next");
  const detPage = await getRaw(await firmAt('achkar-law'));
  let detLd = null; try { detLd = JSON.parse(detPage.text.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]); } catch {}
  ok(detPage.text.includes('<dt>Availability</dt><dd>Accepting new clients</dd>') && detPage.text.includes('<dt>Virtual consultations</dt><dd>Available</dd>') && !detPage.text.includes('pf-chip') && /Languages<\/dt><dd>Somali, Amharic, English/.test(detPage.text) && detLd && detLd.knowsLanguage && detLd.knowsLanguage.includes('Somali') && detLd.foundingDate === '1987', 'the page shows whether the firm takes new clients and offers virtual consultations, its languages and founding year, in the page and its structured data');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { availability: '', virtual: false, languages: [], founded: null })).status === 200 && !(await getRaw(await firmAt('achkar-law'))).text.includes('Accepting new clients'), 'the details can be cleared again, and the rows go');

  // Verified by LawDB: a Basic owner asks (free), the admin checks, the public page shows it without the name or number
  const vNone = await call('GET', '/api/account/firms/achkar-law/verification');
  ok(vNone.status === 200 && vNone.data.status === 'none' && vNone.data.societies.length === 10 && vNone.data.lawSociety.code === 'ON' && vNone.data.requiresFeatured === false, 'an owner sees that the firm is not verified yet, with the law societies and their own province as the default');
  ok((await call('POST', '/api/account/firms/achkar-law/verification', { lawSociety: 'XX', registrant: 'Marie Achkar' })).status === 422 && (await call('POST', '/api/account/firms/achkar-law/verification', { registrant: '<b>Marie</b>' })).status === 422
    && (await call('POST', '/api/account/firms/achkar-law/verification', { registrant: 'Marie Achkar', registrationRef: 'a;b' })).status === 422 && (await call('POST', '/api/account/firms/achkar-law/verification', {})).status === 422, 'an unknown law society, a marked-up name, an odd number and an empty request are refused');
  const vAsk = await call('POST', '/api/account/firms/achkar-law/verification', { registrant: 'Marie Achkar', registrationRef: 'P12345' });
  ok(vAsk.status === 201 && vAsk.data.status === 'requested' && vAsk.data.lawSociety.code === 'ON' && vAsk.data.registrant === 'Marie Achkar' && vAsk.data.registrationRef === 'P12345', 'a Basic owner asks to be verified');
  ok((await call('POST', '/api/account/firms/achkar-law/verification', { registrant: 'Marie Achkar', registrationRef: 'P99999' })).data.registrationRef === 'P99999', 'the owner can change the request before it is checked');
  const vPageAsked = await getRaw(await firmAt('achkar-law'));
  ok(!vPageAsked.text.includes('is-verified') && !vPageAsked.text.includes('id="verified"'), 'asking shows nothing on the page until the admin has checked');
  const vAskAudit = (await call('GET', '/api/account/me')).status === 200;
  ok(vAskAudit && (await call('GET', '/api/account/firms/achkar-law')).data.strength.items.find((i) => i.key === 'verified').done === false, 'a firm that only asked does not have the points yet');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { enquiryEmail: 'intake@achkar.example' })).status === 403, 'a Basic owner cannot add a second enquiry address');
  const facts = await call('PATCH', '/api/account/firms/achkar-law', { phone: '613-555-0100' });
  ok(facts.status === 200 && facts.data.changed.includes('phone'), 'a Basic owner can still correct the facts');
  // the same editor for owners: social profiles and other offices are facts (any plan); where the firm is, its status, plan and pin are not theirs to change
  const own = await call('PATCH', '/api/account/firms/achkar-law', { social: { linkedin: 'https://www.linkedin.com/company/achkar-law' }, offices: [{ name: 'Second', address: '5 Rideau St, Ottawa, ON' }], appointmentOnly: true });
  ok(own.status === 200 && own.data.changed.includes('social') && own.data.changed.includes('offices'), 'a Basic owner can add social profiles and other offices');
  for (const body of [{ city: 'Ottawa' }, { province: 'QC' }, { status: 'hidden' }, { lat: 45, lng: -75 }, { featured: true }, { pageMode: 'dynamic' }]) {
    const r = await call('PATCH', '/api/account/firms/achkar-law', body);
    ok(r.status === 422, `an owner cannot change ${Object.keys(body)[0]}`);
  }
  const ownGet = (await call('GET', '/api/account/firms/achkar-law')).data;
  ok(Number.isInteger(ownGet.id) && ownGet.slug === 'achkar-law' && ownGet.status === 'live' && ownGet.updatedAt, 'the owner\'s firm comes with its id, username, status and last update');
  ok((await call('PATCH', '/api/account/firms/achkar-law', { social: {}, offices: [], appointmentOnly: false })).status === 200, 'an owner can clear them again');
  as(adminJar);
  {
    const on = await call('PATCH', '/api/admin/firms/achkar-law', { featured: true });
    ok(on.status === 200 && on.data.emailed === 1, 'the firm is made Featured, and the admin is told that one person there was emailed');
    await new Promise((r) => setTimeout(r, 400)); // the email goes out after the answer
    ok((await call('GET', `/api/admin/audit?limit=200&action=mail.dev&entity_id=${encodeURIComponent(`owner1-${run}@example.com`)}`)).data.entries.some((e) => e.detail?.subject === 'Achkar Law is now Featured on LawDB'), 'its owner is emailed when the admin switches Featured on by hand');
    const same = await call('PATCH', '/api/admin/firms/achkar-law', { featured: true });
    ok(same.status === 200 && same.data.emailed === undefined, 'saving it again when it is already Featured emails nobody');
  }
  const strList = (await call('GET', '/api/admin/firms?q=achkar')).data.firms;
  ok(strList.length > 0 && strList.every((f) => Number.isInteger(f.strength) && f.strength >= 0 && f.strength <= 100 && !('data' in f) && !('about' in f) && !('hours' in f)), "the admin firms list carries each firm's profile strength, not the firm record");


  // the admin sees the request, and the Overview counts it
  const vAdminGet = await call('GET', '/api/admin/firms/achkar-law/verification');
  ok(vAdminGet.status === 200 && vAdminGet.data.status === 'requested' && vAdminGet.data.registrant === 'Marie Achkar' && vAdminGet.data.lawSociety.directory.startsWith('https://lsodirectory.lso.ca/'), 'the admin sees who the firm named, with the law society directory link');
  const vStats = (await call('GET', '/api/admin/stats')).data.verifications;
  ok(vStats && vStats.count >= 1 && vStats.list.some((r) => r.slug === 'achkar-law'), 'the Overview counts the request and links the firm');
  const vAuditAsk = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
  ok(vAuditAsk.some((e) => e.action === 'firm.verification_request' && e.entity_id === 'achkar-law') && vAuditAsk.some((e) => e.action === 'mail.dev' && /^Verification requested: Achkar Law/.test(e.detail?.subject || '')), 'the request is in the activity log and the admin is emailed');
  ok((await call('PUT', '/api/admin/firms/achkar-law/verification', { registrant: 'Marie Achkar', checks: { identity: true } })).status === 422 && (await call('PUT', '/api/admin/firms/achkar-law/verification', { registrant: 'Marie Achkar', checks: { registration: 'yes' } })).status === 422
    && (await call('PUT', '/api/admin/firms/achkar-law/verification', { registrant: 'Marie Achkar', checks: { registration: true, bogus: true } })).status === 422, 'the admin cannot verify without ticking that the lawyer was found in the directory');
  const vDo = await call('PUT', '/api/admin/firms/achkar-law/verification', { registrant: 'Marie Achkar', checks: { identity: true, registration: true, office: false }, note: 'found in the directory' });
  ok(vDo.status === 200 && vDo.data.status === 'verified' && vDo.data.checked.registration === true && vDo.data.checked.office === false && vDo.data.verifiedAt, 'the admin records the checks and verifies the firm');
  const vPage = await getRaw(await firmAt('achkar-law'));
  ok(/<details class="li-badge">[^]*?<a href="#verified"[^>]*>Verified by LawDB<\/a>/.test(vPage.text) && !vPage.text.includes('pf-chip') && vPage.text.includes('id="verified"') && vPage.text.includes('Verified by LawDB') && vPage.text.includes('Law Society of Ontario') && vPage.text.includes('https://lsodirectory.lso.ca/en-US/')
    && vPage.text.includes('The person who manages this profile is who they say they are') && !vPage.text.includes('The office address and phone number match') && vPage.text.includes('It is not an endorsement'), 'the page shows the gold LawDB badge, what was checked, the law society link and that it is not an endorsement');
  ok(!vPage.text.includes('Marie Achkar') && !vPage.text.includes('P99999') && !vPage.text.includes('found in the directory') && !(await getRaw('/api/firms/achkar-law')).text.includes('P99999') && !(await getRaw('/firms_data.json')).text.includes('P99999'), 'the name, the number and the admin\'s note are nowhere on the public page or in the public data');
  const vAuditDo = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
  ok(vAuditDo.some((e) => e.action === 'firm.verify' && e.entity_id === 'achkar-law') && vAuditDo.some((e) => e.action === 'mail.dev' && e.detail?.subject === 'Achkar Law is now Verified by LawDB'), 'the check is in the activity log and the owner is emailed');
  ok((await call('GET', '/api/admin/firms?q=achkar')).data.firms.some((f) => f.slug === 'achkar-law' && f.verified === true && f.strength >= 10), 'the admin firms list marks the firm verified, and its strength counts it');
  as(o1.jar);
  const vOwnerNow = (await call('GET', '/api/account/firms/achkar-law/verification')).data;
  ok(vOwnerNow.status === 'verified' && vOwnerNow.registrant === 'Marie Achkar' && vOwnerNow.verifiedAt && vOwnerNow.checked.identity === true, 'the owner sees that the firm is verified, with what was checked');
  ok((await call('POST', '/api/account/firms/achkar-law/verification', { registrant: 'Marie Achkar' })).status === 409, 'a verified firm cannot ask again');
  ok((await call('GET', '/api/account/firms/achkar-law')).data.strength.items.find((i) => i.key === 'verified').done === true, 'being verified counts in the profile strength');
  as(adminJar);
  ok((await call('DELETE', '/api/admin/firms/achkar-law/verification?reason=test')).status === 200 && !(await getRaw(await firmAt('achkar-law'))).text.includes('is-verified'), 'the admin can remove the verification, and the badge goes');
  ok((await call('GET', '/api/admin/firms/achkar-law/verification')).data.status === 'none' && (await call('DELETE', '/api/admin/firms/achkar-law/verification')).status === 404, 'a removed verification is gone (removing it again says so)');
  ok((await call('GET', '/api/admin/audit?limit=200')).data.entries.some((e) => e.action === 'firm.unverify' && e.entity_id === 'achkar-law'), 'the removal is in the activity log');
  as(o1.jar);
  const edit = await call('PATCH', '/api/account/firms/achkar-law', { about: 'Owner wrote this & that "quoted" text', phone: '613-555-0100' });
  ok(edit.status === 200 && edit.data.changed.includes('about'), 'a Featured owner edits their own firm');
  const opage = await getRaw(await firmAt('achkar-law'));
  ok(opage.text.includes('Owner wrote this &amp; that &quot;quoted&quot; text') && opage.text.includes('613-555-0100'), 'the owner\'s text is on the page and escaped');
  as(adminJar);
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: false });
  const featuredBefore = (await call('GET', '/api/firms/achkar-law')).data.featured;
  ok(featuredBefore === false, 'the firm is still not featured');

  // a second, unrelated owner has no access to it
  const o2 = await signUp(`owner2-${run}@example.com`);
  as(o2.jar);
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'hijack' })).status === 403, 'another owner cannot edit someone else\'s firm');
  ok((await call('GET', '/api/account/firms/achkar-law/leads')).status === 403, 'another owner cannot read its enquiries');
  ok((await call('GET', '/api/account/firms/achkar-law/verification')).status === 403 && (await call('POST', '/api/account/firms/achkar-law/verification', { registrant: 'Pat Smith' })).status === 403, 'another owner cannot see or ask for its verification');

  // enquiries from the firm's page reach the owner right away
  cookie = '';
  const note1 = `Please call me about my case ${run}`;
  ok((await call('POST', '/api/leads', { name: 'Client One', email: `client-${run}@example.com`, phone: '613 555 0111', message: note1, form: 'firm-profile', firm: 'achkar-law', firmName: 'Achkar Law' })).status === 201, 'a visitor sends an enquiry from the firm\'s page');
  ok((await call('POST', '/api/leads', { name: 'Stray', email: `stray-${run}@example.com`, form: 'firm-profile', firm: 'no-such-firm' })).status === 201, 'an enquiry naming an unknown firm is still saved');
  // a firm nobody manages: the page is told the truth and the admin gets the message to pass on (24 December 2026)
  {
    const alone = 'miller-thomson-llp', passMail = `pass-${run}@example.com`;
    const sentTo = async (subject) => { as(adminJar); return (await call('GET', '/api/admin/audit?limit=300&action=mail.dev')).data.entries.filter((e) => e.detail?.subject === subject).map((e) => String(e.entity_id)); };
    const waiting = async () => { as(adminJar); return (await call('GET', '/api/admin/leads?passOn=1&limit=100')).data.leads; };
    const aloneName = (await call('GET', `/api/firms/${alone}`)).data.name || (await call('GET', `/api/firms/${alone}`)).data.firm?.name;
    cookie = '';
    const toNobody = await call('POST', '/api/leads', { name: 'Nobody Told', email: passMail, message: 'Is anyone there?', form: 'firm-profile', firm: alone }, { 'cf-connecting-ip': freshIp() });
    ok(toNobody.status === 201 && toNobody.data.notified === false, 'writing to a firm nobody manages: the answer says the firm was not told');
    ok((await sentTo(`Please pass on: a message for ${aloneName}`)).some((to) => to.includes(ADMIN)), 'the admin is emailed the message to pass on');
    const w = (await waiting()).find((l) => l.email === passMail);
    ok(!!w && w.passOn === true && w.firmName === aloneName && !!w.firmPhone, 'it is under "Needs passing on" in Leads, with the firm\'s phone number');
    await call('PATCH', `/api/admin/leads/${w.id}`, { status: 'contacted' });
    ok(!(await waiting()).some((l) => l.email === passMail), 'marked contacted, it leaves that list');
    cookie = '';
    const managedMail = `managed-${run}@example.com`;
    const toManaged = await call('POST', '/api/leads', { name: 'Firm Told', email: managedMail, message: 'Hello there', form: 'firm-profile', firm: 'achkar-law', firmName: 'Achkar Law' }, { 'cf-connecting-ip': freshIp() });
    ok(toManaged.status === 201 && toManaged.data.notified === true && !(await waiting()).some((l) => l.email === managedMail) && (await sentTo('Please pass on: a message for Achkar Law')).length === 0, 'writing to a firm with an owner: the firm is told, and the admin is not asked to pass it on');
    cookie = '';
    ok(!('notified' in (await call('POST', '/api/leads', { name: 'Plain', email: `plain-${run}@example.com`, message: 'Hi', form: 'contact' }, { 'cf-connecting-ip': freshIp() })).data), 'a message to LawDB itself says nothing about a firm');
    cookie = '';
  }
  as(o1.jar);
  // a Basic firm gets every enquiry by email but cannot read or manage them in the dashboard (that is a Featured benefit)
  const locked = await call('GET', '/api/account/firms/achkar-law/leads');
  ok(locked.status === 200 && locked.data.locked === true && locked.data.summary.total >= 1 && locked.data.leads.length === 0 && !JSON.stringify(locked.data).includes(note1), 'a Basic owner sees only the count, not the enquiries');
  ok(upgradeMode(locked.data.upgradeUrl, 'achkar-law') !== 'bad', 'a Basic owner is offered the upgrade (our own checkout, a payment link, or nothing when neither is set up)');
  ok((await call('GET', '/api/account/firms/achkar-law/leads.csv')).status === 403, 'a Basic owner cannot export enquiries');
  ok((await call('PATCH', '/api/account/leads/1', { status: 'contacted' })).status === 403 || (await call('PATCH', '/api/account/leads/1', { status: 'contacted' })).status === 404, 'a Basic owner cannot manage enquiries');
  const me0 = (await call('GET', '/api/account/me')).data.memberships.find((m) => m.slug === 'achkar-law');
  ok(me0.newLeads >= 1, 'the dashboard tab shows how many enquiries are new');
  as(adminJar);
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: true });
  as(o1.jar);
  const peek = await call('GET', '/api/account/firms/achkar-law/leads?peek=1');
  ok(peek.data.locked === false && peek.data.leads.length === 0 && peek.data.summary.unread >= 1, 'a Featured owner can look at the numbers without opening anything');
  const leads = await call('GET', '/api/account/firms/achkar-law/leads');
  const lead = leads.data.leads.find((l) => l.message === note1);
  ok(lead && lead.email === `client-${run}@example.com` && lead.phone === '613 555 0111' && lead.unread === true, 'a Featured owner sees the enquiry in their dashboard, marked as not yet opened');
  ok(!leads.data.leads.some((l) => l.email === `stray-${run}@example.com`), 'the owner sees only their own firm\'s enquiries');
  ok((await call('GET', '/api/account/firms/achkar-law/leads')).data.leads.find((l) => l.id === lead.id).unread === false, 'once opened it is no longer marked new');
  ok((await call('GET', '/api/account/me')).data.memberships.find((m) => m.slug === 'achkar-law').newLeads === 0, 'opening the enquiries clears the new count');
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, { status: 'contacted' })).status === 200, 'the owner marks an enquiry contacted');
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, { status: 'bogus' })).status === 422, 'bad enquiry status refused');
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, { note: 'Called, booked for Tuesday =HYPERLINK("x")' })).status === 200 && (await call('PATCH', `/api/account/leads/${lead.id}`, { note: 'x'.repeat(1001) })).status === 422, 'the owner can keep a private note (up to 1000 characters)');
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, {})).status === 422, 'an empty change is refused');
  const byStatus = (await call('GET', '/api/account/firms/achkar-law/leads?status=contacted')).data.leads;
  ok(byStatus.some((l) => l.id === lead.id && /Tuesday/.test(l.note)) && !(await call('GET', '/api/account/firms/achkar-law/leads?status=closed')).data.leads.some((l) => l.id === lead.id), 'enquiries can be filtered by status');
  ok((await call('GET', `/api/account/firms/achkar-law/leads?q=${encodeURIComponent('Tuesday')}`)).data.leads.some((l) => l.id === lead.id) && (await call('GET', `/api/account/firms/achkar-law/leads?q=${encodeURIComponent('zzz-no-such-text')}`)).data.leads.length === 0 && (await call('GET', `/api/account/firms/achkar-law/leads?q=${encodeURIComponent('%')}`)).data.leads.length === 0, 'enquiries can be searched (and % is not a wildcard)');
  cookie = '';
  await call('POST', '/api/leads', { name: '=SUM(1+1)', email: `formula-${run}@example.com`, message: 'hello', form: 'firm-profile', firm: 'achkar-law', firmName: 'Achkar Law' });
  as(o1.jar);
  const csv = await getRawWith('/api/account/firms/achkar-law/leads.csv', o1.jar);
  ok(csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type')) && /attachment/.test(csv.headers.get('content-disposition')) && csv.text.includes(`client-${run}@example.com`), 'the owner can export enquiries to a spreadsheet');
  ok(csv.text.includes(`"'=SUM(1+1)"`) && !csv.text.includes(`,"=SUM`) && !csv.text.startsWith('"=SUM'), 'exported cells cannot run as formulas');
  as(o2.jar);
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, { status: 'closed' })).status === 403, 'another owner cannot change this enquiry');
  ok((await call('PATCH', `/api/account/leads/${lead.id}`, { note: 'hi' })).status === 403 && (await call('GET', '/api/account/firms/achkar-law/leads.csv')).status === 403, 'another owner cannot add notes or export');
  // the nightly job sends each owner a weekly summary of the enquiries their firm got
  await fetch(BASE + '/__scheduled?cron=17+7+*+*+*', { signal: AbortSignal.timeout(30000) });
  as(adminJar);
  let digestSeen = false;
  for (let i = 0; i < 24 && !digestSeen; i++) {
    const es = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
    digestSeen = es.some((e) => e.action === 'mail.dev' && e.entity_id === `owner1-${run}@example.com` && /enquir(y|ies) on LawDB this week/.test(e.detail?.subject || ''));
    if (!digestSeen) await new Promise((r) => setTimeout(r, 500));
  }
  ok(digestSeen, 'the nightly job emails an owner a weekly summary of their firm\'s enquiries');
  as(adminJar);
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: !!origFirm.featured });
  const audit3 = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
  ok(audit3.some((e) => e.action === 'mail.dev' && e.entity_id === `owner1-${run}@example.com` && e.detail?.subject === 'New enquiry for Achkar Law'), 'the owner is emailed about the enquiry');

  // a firm that is not listed yet stays hidden until approved
  as(o2.jar);
  const hostile = `Birchwood & "Legal" ${run}`;
  const newBody = { name: hostile, city: 'Ottawa', province: 'ON', address: '1 Main St', phone: '613-555-0199', tags: ['Family Law'], caseTypes: ['family'], about: 'We help families.', hours: { 2: [['09:00', '17:00']] }, contactName: 'Sam Founder', acceptTerms: true, lat: 10, lng: 10 };
  ok((await call('POST', '/api/account/firms', { ...newBody, name: `Birchwood <b>Legal</b> ${run}` })).status === 422, 'HTML in a new firm\'s name is refused');
  ok((await call('POST', '/api/account/firms', { ...newBody, name: `Best Lawyers Ever ${run}` })).status === 422, 'a prohibited claim in a new firm\'s name is refused');
  ok((await call('POST', '/api/account/firms', { ...newBody, acceptTerms: false })).status === 422, 'a new firm needs the terms accepted');
  const made = await call('POST', '/api/account/firms', newBody);
  ok(made.status === 201 && made.data.status === 'pending', 'an owner submits a new firm for approval');
  const nslug = made.data.slug;
  ok((await call('GET', '/api/account/me')).data.memberships.some((m) => m.slug === nslug && m.status === 'pending' && m.firmStatus === 'pending'), 'the new firm shows as waiting');
  cookie = '';
  ok((await call('GET', '/api/firms/' + nslug)).status === 404, 'a pending firm is not in the public API');
  ok(!(await call('GET', '/api/firms?limit=500')).data.some((f) => f.slug === nslug), 'a pending firm is not in the public list');
  ok(!(await getRaw('/firms_data.json')).text.includes(nslug), 'a pending firm is not in the data file');
  ok((await getRaw(await firmAt(nslug))).status === 404, 'a pending firm\'s page is not public');
  ok((await call('POST', '/api/account/firms', newBody)).status === 401, 'creating a listing needs sign-in');
  as(o2.jar);
  ok((await call('POST', '/api/account/firms', { ...newBody, name: 'Other Firm ' + run })).status === 201, 'a second pending request is allowed');
  ok((await call('POST', '/api/account/firms', { ...newBody, name: 'Third Firm ' + run })).status === 201, 'a third pending request is allowed');
  ok((await call('POST', '/api/account/firms', { ...newBody, name: 'Fourth Firm ' + run })).status === 429, 'a fourth waiting request is refused');

  as(adminJar);
  const nm = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === nslug);
  ok(nm && nm.callAt === null && nm.firm.phone === '613-555-0199', 'Approvals says that no setup call is booked, with the number to call');
  { const pv = await getRawWith(`/api/admin/firms/${nslug}/preview`, adminJar), no = await getRawWith(`/api/admin/firms/${nslug}/preview`, o2.jar);
    ok(pv.status === 200 && pv.text.includes('Birchwood &amp; &quot;Legal&quot;') && !pv.text.includes('LW_EDIT') && /noindex/.test(pv.headers.get('x-robots-tag')), 'the admin can see a new listing\'s page before it goes live, with nothing to edit on it');
    ok(no.status === 403, 'and nobody else can'); }
  ok(nm && nm.isNewListing && nm.hasCoordinates === false, 'admin sees the new listing, flagged as new, without map coordinates');
  ok((await call('PATCH', `/api/admin/members/${nm.id}`, { status: 'approved', lat: 0, lng: 0 })).status === 422, 'coordinates outside Canada are refused');
  ok((await call('PATCH', `/api/admin/members/${nm.id}`, { status: 'approved' })).status === 200, 'admin approves and publishes the new listing without typing any coordinates');
  { const home = async () => (await call('GET', '/api/admin/home')).data, mine = async () => (await call('GET', '/api/admin/members?call=1')).data.members.find((x) => x.id === nm.id);
    const h1 = await home(), row = await mine();
    ok(row && row.contactName === 'Sam Founder' && h1.toCall.n >= 1 && h1.toCall.names.length <= 3, 'a firm approved without a setup call is on the list of firms to call');
    ok((await call('PUT', `/api/admin/members/${nm.id}/called`, { called: 'yes' })).status === 422 && (await call('PUT', `/api/admin/members/${nm.id}/called`, { called: true })).status === 200 && !(await mine()) && (await home()).toCall.n === h1.toCall.n - 1, 'ticking it as called takes it off the list and off the home screen');
    ok((await call('PUT', `/api/admin/members/${nm.id}/called`, { called: false })).status === 200 && !!(await mine()), 'and it can be undone');
    const st = (await call('GET', '/api/admin/stats')).data; ok(st.leadsToPassOn === h1.passOn.n && ['today', 'yesterday', 'week', 'calls', 'weeks'].every((k) => h1[k]), 'the number of messages to pass on is the same in the menu and on the home screen'); }
  const live = await getRaw(await firmAt(nslug));
  ok(live.status === 200 && live.headers.get('x-lawdb-source') === 'database' && live.text.includes('Birchwood &amp; &quot;Legal&quot;'), 'the approved firm has a public page, name escaped');
  const pubNew = (await call('GET', '/api/firms/' + nslug)).data;
  ok(pubNew.lat >= 41 && pubNew.lat <= 84 && pubNew.lng >= -142 && pubNew.lng <= -52 && pubNew.approxCoords === true, 'the approved firm is in the public API with a pin in the middle of its city');
  ok(JSON.parse((await getRaw('/firms_data.json')).text).some((f) => f.slug === nslug), 'the approved firm appears in the firm list the Find Lawyers page loads');
  cookie = '';
  ok((await call('POST', '/api/account/firms', newBody)).status === 401, 'still needs sign-in');
  as(o2.jar);
  ok((await call('POST', '/api/account/firms', { ...newBody, name: hostile })).status === 409, 'listing a firm that already exists is refused');
  ok((await call('PATCH', `/api/account/firms/${nslug}`, { phone: '613-555-0155', hours: { 1: [['08:00', '16:30']] } })).status === 200, 'the owner of a new listing can edit it once live');
  cookie = '';
  ok(isDeepStrictEqual((await call('GET', '/api/firms/' + nslug)).data.hours, { 1: [['08:00', '16:30']] }), 'owner hours reach the public data');

  // a new listing's logo and cover: given while adding the firm, or, when it gave none, found on its own website the moment an admin approves it
  {
    const padded = (png, n) => Buffer.concat([png.subarray(0, 33), pngChunk('tEXt', Buffer.concat([Buffer.from('Comment\0'), Buffer.alloc(n, 65)])), png.subarray(33)]); // a real PNG, made big enough to look like a photo
    const siteLogo = makePng(180, 180, 90), siteCover = padded(makePng(1800, 800, 140), 30000);
    const firmSite = http.createServer((req, res) => {
      const send = (type, body) => { res.writeHead(200, { 'content-type': type }); res.end(body); };
      if (req.url === '/robots.txt') return send('text/plain', 'User-agent: *\nDisallow: /private');
      if (req.url === '/') return send('text/html', '<html><head><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"></head><body><div class="hero"><img src="/office.png" width="1800" height="800"></div></body></html>');
      if (req.url === '/touch.png') return send('image/png', siteLogo);
      if (req.url === '/office.png') return send('image/png', siteCover);
      res.writeHead(404); res.end('nope');
    });
    await new Promise((r) => firmSite.listen(0, '127.0.0.1', r));
    const siteOrigin = `http://127.0.0.1:${firmSite.address().port}/`;
    const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 400)); } };
    const approve = async (slug) => { as(adminJar); const m = (await call('GET', '/api/admin/members')).data.members.find((x) => x.slug === slug); return (await call('PATCH', `/api/admin/members/${m.id}`, { status: 'approved' })).status; };

    // 1. a firm that gives no pictures: the website supplies both
    const fa = await signUp(`fillA-${run}@example.com`);
    as(fa.jar);
    const ma = await call('POST', '/api/account/firms', { ...newBody, name: `Lookup Legal ${run}`, website: siteOrigin });
    ok(ma.status === 201, 'a new listing with a website is submitted');
    const aSlug = ma.data.slug;
    // 2. a firm that gives its own logo and cover
    const fb = await signUp(`fillB-${run}@example.com`);
    as(fb.jar);
    const mb = await call('POST', '/api/account/firms', { ...newBody, name: `Own Pictures Legal ${run}`, website: siteOrigin });
    const bSlug = mb.data.slug;
    const bBase = `/api/account/firms/${bSlug}/images`;
    const myLogo = makePng(200, 200, 60), myCover = makeJpeg(1500, 500);
    const bLogo = await rawCall('POST', bBase + '?kind=logo', myLogo, 'image/png');
    const bCover = await rawCall('POST', bBase + '?kind=cover', myCover, 'image/jpeg');
    ok(bLogo.status === 201 && bCover.status === 201, 'the person adding a firm can give it a logo and a cover while it waits for approval');
    ok((await rawCall('POST', bBase + '?kind=photo', makePng(200, 150), 'image/png')).status === 403, 'photos wait until the listing is approved');
    ok((await rawCall('POST', bBase + '?kind=logo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml')).status === 415, 'a picture that is not a real JPEG, PNG or WebP is refused');
    ok((await fetch(BASE + bLogo.data.image.url)).status === 404, 'a waiting listing\'s pictures are not public');
    as(fa.jar);
    ok((await rawCall('POST', bBase + '?kind=logo', makePng(100, 100), 'image/png')).status === 403, 'another person cannot add pictures to somebody else\'s waiting listing');
    cookie = '';
    ok((await rawCall('POST', bBase + '?kind=logo', makePng(100, 100), 'image/png')).status === 401, 'adding pictures needs sign-in');

    // approving starts the look-up; the answer does not wait for the website
    ok(await approve(aSlug) === 200 && await approve(bSlug) === 200, 'admin approves both listings');
    cookie = '';
    const filled = await waitFor(async () => { const d = (await call('GET', '/api/firms/' + aSlug)).data; return d && /^img\//.test(d.src || '') && /^img\//.test(d.heroImage || '') ? d : null; });
    ok(!!filled && filled.type === 'logo', 'a firm that gave no pictures gets its logo and cover from its own website as soon as it is approved');
    const lg = await fetch(BASE + '/' + filled.src), cv = await fetch(BASE + '/' + filled.heroImage);
    ok(lg.status === 200 && Buffer.from(await lg.arrayBuffer()).equals(siteLogo) && cv.status === 200 && Buffer.from(await cv.arrayBuffer()).equals(siteCover), 'they are copies of the website\'s own pictures, kept on LawDB');
    ok((await getRaw(await firmAt(aSlug))).text.includes(filled.src), 'the new logo is on the firm\'s page');
    const own = (await call('GET', '/api/firms/' + bSlug)).data;
    ok(own.src === `img/${bLogo.data.image.id}` && own.heroImage === `img/${bCover.data.image.id}`, 'a firm that gave its own pictures keeps them');
    as(adminJar);
    await new Promise((r) => setTimeout(r, 1500)); // the look-up for the second firm has nothing to do; give it time to finish before reading the log
    const fills = (await call('GET', '/api/admin/audit?action=site.fill&limit=50')).data.entries;
    const fa1 = fills.find((e) => e.entity_id === aSlug);
    ok(fa1 && fa1.detail.logo === siteOrigin + 'touch.png' && fa1.detail.cover === siteOrigin + 'office.png', 'the look-up is written to the activity log, with where each picture came from');
    ok(!fills.some((e) => e.entity_id === bSlug && (e.detail.logo || e.detail.cover)), 'nothing was taken for the firm that already had its pictures');
    // the admin button
    ok((await call('POST', `/api/admin/firms/${aSlug}/fill-from-site`)).data.skipped === 'nothing is missing', 'the admin\'s "look now" button does nothing when nothing is missing');
    ok((await call('POST', '/api/admin/firms/no-such-firm/fill-from-site')).status === 404, 'and says so for an unknown firm');
    as(fa.jar);
    ok((await call('POST', `/api/admin/firms/${aSlug}/fill-from-site`)).status === 403, 'an owner cannot use the admin\'s button');
    firmSite.close();
    cookie = '';
  }

  // blog cards: a firm's public feed becomes small cards (headline, short excerpt, link to the firm's own site)
  const days = (n) => new Date(Date.now() - n * 86400000).toUTCString();
  const longText = 'The roadside stop is only the beginning of a long process that affects licences insurance and records. '.repeat(12);
  let origin = '';
  const rss = () => `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Blog</title><link>${origin}/</link>
<item><title>Charged With Impaired Driving: What Happens Next</title><link>${origin}/blog/impaired</link><guid>g1</guid><pubDate>${days(1)}</pubDate><description><![CDATA[<p>${longText}</p><p>The post Charged With Impaired Driving appeared first on Some Firm.</p>]]></description><media:content url="${origin}/img/a.jpg" medium="image" xmlns:media="http://search.yahoo.com/mrss/"/></item>
<item><title>Tom &amp; Jerry's Guide</title><link>${origin}/blog/guide</link><guid>g2</guid><pubDate>${days(2)}</pubDate><description><![CDATA[Short and sweet summary.<img src="${origin}/img/b.jpg" width="600" height="300">]]></description></item>
<item><title>Planning Ahead: Your Estate Checklist</title><link>${origin}/blog/estate</link><guid>g8</guid><pubDate>${days(6)}</pubDate><description><![CDATA[A short checklist for families.<img src="${origin}/img/c.jpg" width="600" height="300">]]></description></item>
<item><title>Elsewhere</title><link>https://evil.example/steal</link><guid>g3</guid><pubDate>${days(3)}</pubDate><description>Off-site link.</description></item>
<item><title><![CDATA[<script>alert(1)</script>Scripted headline]]></title><link>${origin}/blog/script</link><guid>g4</guid><pubDate>${days(4)}</pubDate><description><![CDATA[Hello <img src="javascript:alert(1)" onerror=alert(1)> <img src="data:image/png;base64,AAAA"> world]]></description></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><guid>g5</guid><pubDate>${days(5)}</pubDate><description>x</description></item>
<item><title>Older one</title><link>${origin}/blog/older</link><guid>g6</guid><pubDate>${days(20)}</pubDate><content:encoded><![CDATA[<p>${longText.repeat(6)}</p><img src="${origin}/img/same.jpg">]]></content:encoded></item>
<item><title>Oldest one</title><link>${origin}/blog/oldest</link><guid>g7</guid><pubDate>${days(40)}</pubDate><description><![CDATA[Oldest.<img src="${origin}/img/same.jpg">]]></description></item></channel></rss>`;
  let wpOn = false;
  let feedBroken = false;
  const wpJson = () => JSON.stringify([
    { id: 901, date: new Date(Date.now() - 3600000).toISOString().slice(0, 19), link: `${origin}/2026/news-one/`, title: { rendered: 'WordPress &#8211; Post One &amp; Co' }, _embedded: { 'wp:featuredmedia': [{ source_url: `${origin}/img/wp-full.jpg`, media_details: { width: 1600, sizes: { medium_large: { source_url: `${origin}/img/wp-768.jpg` } } } }] }, excerpt: { rendered: '<p>First WordPress excerpt about wills &hellip; and more text that goes on for a while so that it is long enough to expand into a longer preview on the card when somebody taps read more, which is what we want.</p>\n' } },
    { id: 902, date: new Date(Date.now() - 86400000).toISOString().slice(0, 19), link: `${origin}/2026/news-two/`, title: { rendered: 'Post Two' }, jetpack_featured_media_url: `${origin}/img/jp.jpg`, excerpt: { rendered: '' } },
    { id: 903, date: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 19), link: 'https://evil.example/x', title: { rendered: 'Off-site' }, excerpt: { rendered: 'no' } },
    { id: 904, date: new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 19), link: `${origin}/2026/news-media/`, title: { rendered: 'Media Only' }, featured_media: 555, excerpt: { rendered: 'x' } },
    { id: 905, date: new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 19), link: `${origin}/2026/news-yoast/`, title: { rendered: 'Yoast Picture' }, featured_media: 0, yoast_head_json: { og_image: [{ url: `${origin}/img/yoast.jpg`, width: 1600 }] }, excerpt: { rendered: 'y' } },
  ]);
  const fixtureServer = http.createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type }); res.end(body); };
    if (req.url.startsWith('/wp-json/wp/v2/media')) return wpOn ? send(200, 'application/json', JSON.stringify([{ id: 555, source_url: `${origin}/img/m555.jpg`, media_details: { width: 1200, sizes: { medium_large: { source_url: `${origin}/img/m555-768.jpg` } } } }])) : send(404, 'application/json', '{}');
    if (req.url.startsWith('/wp-json/wp/v2/posts')) return wpOn ? send(200, 'application/json', wpJson()) : send(404, 'application/json', '{"code":"rest_no_route"}');
    if (req.url === '/feed.xml') return feedBroken ? send(500, 'text/plain', 'broken') : send(200, 'application/rss+xml', rss());
    if (req.url === '/site') return send(200, 'text/html', `<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body>Firm</body></html>`);
    if (req.url === '/logosite') return send(200, 'text/html', `<html><head><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"><link rel="icon" href="/favicon.svg"><meta property="og:image" content="/tiny.png"></head><body><img class="site-logo" src="/logo.png" alt="Firm logo"><img src="/logo.svg" alt="logo svg"><img src="/partner-logo-badge.png" alt="Clio partner badge"></body></html>`);
    if (['/logo.png', '/touch.png', '/tiny.png', '/partner-logo-badge.png'].includes(req.url)) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(makePng(req.url === '/touch.png' ? 180 : req.url === '/tiny.png' ? 16 : 128, req.url === '/touch.png' ? 180 : req.url === '/tiny.png' ? 16 : 128, 90)); }
    if (req.url === '/logo.svg') return send(200, 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script></svg>');
    if (req.url === '/boom') return send(500, 'text/plain', 'broken');
    if (req.url === '/html') return send(200, 'text/html', '<html><body>not a feed</body></html>');
    send(404, 'text/plain', 'nope');
  });
  await new Promise((r) => fixtureServer.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${fixtureServer.address().port}`;

  // the reader itself (unit): safe, short, text only, own-site links only
  const parsed = parseFeed(rss(), { feedUrl: origin + '/feed.xml', siteUrl: origin, allowLocal: true });
  ok(parsed.length === 6 && !parsed.some((x) => /evil|javascript/.test(x.url)), 'the reader keeps only posts that link to the firm\'s own site');
  ok(parsed[0].title.startsWith('Charged With Impaired Driving') && parsed.every((x, i) => !i || (parsed[i - 1].publishedAt || '') >= (x.publishedAt || '')), 'posts come newest first');
  ok(parsed.every((x) => x.excerpt.length <= 600 && !/[<>]/.test(x.title + x.excerpt)), 'excerpts are short plain text');
  ok(!/appeared first on/.test(parsed[0].excerpt) && parsed[0].excerpt.endsWith('...'), 'WordPress boilerplate is removed and long text is cut');
  ok(parsed.find((x) => x.guid === 'g2').title === "Tom & Jerry's Guide", 'entities in headlines are decoded to text');
  ok(parsed.find((x) => x.guid === 'g4').title === 'Scripted headline' && !/alert/.test(parsed.find((x) => x.guid === 'g4').excerpt), 'scripts and tags in feeds are stripped');
  ok(parsed.find((x) => x.guid === 'g6').excerpt.length <= 600, 'a feed that only gives full text is cut to a short excerpt');
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom post</title><link rel="alternate" href="https://www.firm.ca/blog/a"/><id>urn:1</id><updated>2026-09-01T10:00:00Z</updated><summary>An atom summary</summary></entry></feed>`;
  const ap = parseFeed(atom, { feedUrl: 'https://firm.ca/atom.xml', siteUrl: 'https://firm.ca' });
  ok(ap.length === 1 && ap[0].url === 'https://www.firm.ca/blog/a' && ap[0].excerpt === 'An atom summary', 'Atom feeds work too');
  const wpParsed = parseWpPosts(JSON.parse(wpJson()), { feedUrl: origin + '/wp-json/wp/v2/posts', siteUrl: origin, allowLocal: true });
  ok(wpParsed.length === 4 && !wpParsed.some((x) => /evil/.test(x.url)), 'WordPress posts: only the firm\'s own links are kept');
  ok(wpParsed[0].image === origin + '/img/wp-768.jpg' && wpParsed[1].image === origin + '/img/jp.jpg', 'WordPress posts: the featured picture is found (a good size first)');
  ok(wpParsed.find((x) => x.mediaId === 555) && wpParsed.find((x) => x.mediaId === 555).image === null && wpParsed.find((x) => x.guid === 'wp:905').image === origin + '/img/yoast.jpg', 'WordPress posts: the SEO plugin\'s share picture is used; a post with only a media id is remembered');
  wpOn = true;
  const filled = await fillWpMedia({ DEV_ECHO_LINK: '1' }, wpParsed.map((x) => ({ ...x })), origin + '/wp-json/wp/v2/posts', { allowLocal: true });
  wpOn = false;
  ok(filled.find((x) => x.mediaId === 555).image === origin + '/img/m555-768.jpg', 'a hidden featured picture is found through the media list');
  ok(parsed.find((x) => x.guid === 'g1').image === origin + '/img/a.jpg' && parsed.find((x) => x.guid === 'g2').image === origin + '/img/b.jpg', 'feeds: pictures come from media tags or the post\'s own first picture');
  ok(parsed.find((x) => x.guid === 'g4').image === null && parsed.find((x) => x.guid === 'g6').image === null && parsed.find((x) => x.guid === 'g7').image === null, 'script/data addresses and a picture repeated on several posts (a stand-in) are left out');
  ok(cleanImageUrl('http://firm.ca/a.jpg', 'https://firm.ca/') === 'https://firm.ca/a.jpg' && cleanImageUrl('/wp-content/a.png?x=1', 'https://firm.ca/blog/') === 'https://firm.ca/wp-content/a.png?x=1' && cleanImageUrl('//cdn.firm.ca/a.webp', 'https://firm.ca/') === 'https://cdn.firm.ca/a.webp', 'picture addresses are tidied: https, relative and protocol-relative forms work');
  ok(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'https://127.0.0.1/a.jpg', 'https://10.0.0.1/a.jpg', 'https://user:pw@firm.ca/a.jpg', 'https://firm.ca/a.svg', 'https://firm.ca/pixel.png', 'https://firm.ca:8443/a.jpg', '', null].every((u) => cleanImageUrl(u, 'https://firm.ca/') === null), 'unsafe or useless picture addresses are refused');
  ok(wpPostsUrlWithImages('https://firm.ca/wp-json/wp/v2/posts?per_page=6&_fields=id,date,link,title,excerpt').includes('_embed=wp%3Afeaturedmedia'), 'WordPress is asked for featured pictures');
  ok(wpParsed[0].title === 'WordPress \u2013 Post One & Co' && !/[<>]/.test(wpParsed[0].excerpt) && /wills/.test(wpParsed[0].excerpt), 'WordPress posts: headlines and excerpts are clean text');
  ok(parseWpPosts([{ id: 1, date: '2022-01-05T16:07:11', link: 'https://weaversimmons.com/a/', title: { rendered: 'T' } }], { feedUrl: 'https://www.weaversimmons.com/wp-json/wp/v2/posts', siteUrl: 'http://www.weaversimmons.com/' }).length === 1, 'a site with and without www is the same site');
  ok(parseWpPosts({ not: 'an array' }, { feedUrl: 'https://a.ca/x', siteUrl: 'https://a.ca' }).length === 0, 'a reply that is not a post list yields nothing');
  ok(['Hi &amp; bye', 'Hi & bye'].includes(feedPlain('<![CDATA[<b>Hi</b> &amp; bye]]>')), 'text extraction is tidy');
  const bad = (u) => { try { checkFeedUrl(u); return false; } catch { return true; } };
  ok(bad('http://firm.ca/feed') && bad('https://127.0.0.1/feed') && bad('https://10.0.0.5/feed') && bad('https://localhost/feed') && bad('https://intranet/feed') && bad('https://printer.local/feed') && bad('https://a.ca:8443/feed') && bad('https://user:pw@a.ca/feed') && bad('ftp://a.ca/feed') && bad('not a url'), 'unsafe feed addresses are refused');
  ok(!bad('https://www.firm.ca/blog/feed/'), 'a normal feed address is accepted');

  // featured firm: blog cards on the page
  cookie = adminJar;
  const featSlug = 'daniel-brown-law-llp';
  const setFeed = await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { feedUrl: origin + '/feed.xml' });
  ok(setFeed.status === 200 && setFeed.data.feed.status === 'ok' && setFeed.data.posts.length === 6, 'the admin sets a firm\'s feed and it is read at once');
  // every firm's articles are on an Articles page of their own, never at the bottom of the Overview
  const featPage = (await getRaw(await firmAt(featSlug))).text; // the Overview
  const artRes = await getRaw((await firmAt(featSlug)) + '/articles');
  const artPage = artRes.text;
  const cardCount = (artPage.match(/<article class="fa-row">/g) || []).length;
  ok(!featPage.includes('class="fa"') && !featPage.includes('class="fa-row"') && !featPage.includes('Charged With Impaired Driving'), 'the Overview has no articles at the bottom: they are on their own page');
  ok(artRes.status === 200 && cardCount === 3 && /href="\/daniel-brown-law-llp\/articles" aria-current="page">Articles <span class="n">3<\/span>/.test(artPage) && /<a href="\/daniel-brown-law-llp">Overview<\/a>/.test(artPage) && /href="\/daniel-brown-law-llp\/articles">Articles <span class="n">3<\/span>/.test(featPage), 'the firm\'s articles are on an Articles page of their own, with an Articles tab next to Overview');
  ok(!artRes.headers.get('x-robots-tag') && /<link rel="canonical" href="https:\/\/lawdb.ca\/daniel-brown-law-llp\/articles">/.test(artPage), 'a Featured firm\'s Articles page is offered to search engines, with its own canonical');
  ok(artPage.includes('Charged With Impaired Driving') && artPage.includes('Tom &amp; Jerry&#x27;s Guide') && !artPage.includes('evil.example') && !artPage.includes('<script>alert') && !artPage.includes('onerror=alert'), 'card text is escaped and off-site links never appear');
  const storyHref = (/href="(\/news\/daniel-brown-law-llp\/charged-with-impaired-driving-what-happens-next-\d+)"/.exec(artPage) || [])[1];
  ok(!!storyHref && !artPage.includes(`href="${origin}/blog/impaired"`), 'each article opens the story\'s own LawDB page');
  const story = await getRaw(storyHref || '/news/none/x-1');
  ok(story.status === 200 && story.text.includes('<h1>Charged With Impaired Driving: What Happens Next</h1>') && story.text.includes(`href="${origin}/blog/impaired"`) && story.text.includes('Read the full article on 127.0.0.1') && story.text.includes(`rel="canonical" href="https://lawdb.ca${storyHref}"`) && story.text.includes('"@type":"BreadcrumbList"') && story.text.includes('href="/daniel-brown-law-llp"') && !story.text.includes('<script>alert') && !story.text.includes('onerror=alert'), 'the story page shows the headline, the firm, the preview, a link to the full article, and a canonical address');
  ok(story.text.includes('This is a short preview') && !story.text.includes(longText.repeat(2)), 'the page carries only the short preview, never the full article');
  const part = await getRaw(storyHref + '?partial=1');
  ok(part.status === 200 && !/<html|<head/i.test(part.text) && part.text.includes('class="st"') && part.headers.get('x-robots-tag') === 'noindex', 'the expanded view is just the story (and is not indexed on its own)');
  ok(!story.headers.get('x-robots-tag') && !/name="robots"/.test(story.text), 'a Featured firm\'s story page is offered to search engines');
  const sid = storyHref.match(/-(\d+)$/)[1];
  const wrong = await getRaw(`/news/daniel-brown-law-llp/some-old-wording-${sid}`);
  ok(wrong.status === 301 && wrong.headers.get('location').endsWith(storyHref), 'a story address with old wording redirects to the right one');
  ok((await getRaw(`/news/achkar-law/x-${sid}`)).status === 404 && (await getRaw('/news/daniel-brown-law-llp/x-99999999')).status === 404 && (await getRaw('/news/daniel-brown-law-llp/garbage')).status === 404, 'wrong firm, unknown id and nonsense addresses are 404');
  const smap = await getRaw('/sitemap-news.xml');
  ok(smap.status === 200 && /xml/.test(smap.headers.get('content-type')) && smap.text.includes(`<loc>https://lawdb.ca${storyHref}</loc>`) && (smap.text.match(/<loc>/g) || []).length >= 2 && !smap.text.includes('evil.example'), 'the story sitemap lists every story page that has a real preview');
  // a story with only a headline and a line of preview (under 200 characters) opens for visitors but is not offered to search engines
  const stubHref = (/href="(\/news\/daniel-brown-law-llp\/[a-z0-9-]*guide-\d+)"/.exec(artPage) || [])[1];
  const stub = stubHref ? await getRaw(stubHref) : null;
  ok(!!stub && stub.status === 200 && /noindex/.test(stub.headers.get('x-robots-tag') || '') && /<meta name="robots" content="noindex,follow">/.test(stub.text) && !smap.text.includes(stubHref), 'a story with only a short preview opens, is noindex, and stays out of the story sitemap');
  ok(/Sitemap: https:\/\/lawdb.ca\/sitemap-news.xml/.test(readFileSync(new URL('../robots.txt', import.meta.url), 'utf8')), 'robots.txt announces the story sitemap');
  ok(artPage.includes(`<img src="${origin}/img/a.jpg"`) && artPage.includes('class="fa-pic"') && /referrerpolicy="no-referrer"/.test(artPage) && /loading="lazy"/.test(artPage) && !artPage.includes('javascript:alert') && !artPage.includes('data:image'), 'articles show the picture (lazy, no referrer) and never an unsafe address');
  ok(!(await getRaw(await firmAt('torkin-manes-llp'))).text.includes('class="fa-row"') && (await getRaw((await firmAt('torkin-manes-llp')) + '/articles')).status === 404, 'other firms are not affected: a firm with no articles has no Articles page');
  ok((await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { enabled: false })).status === 200 && (await getRaw((await firmAt(featSlug)) + '/articles')).status === 404 && !/>Articles <span class="n">/.test((await getRaw(await firmAt(featSlug))).text), 'switching a firm\'s articles off removes them, the page and the tab');
  ok((await getRaw(storyHref)).status === 404 && !(await getRaw('/sitemap-news.xml')).text.includes(storyHref), 'a switched-off firm\'s story pages disappear too');
  ok((await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { enabled: true })).status === 200 && (await getRaw((await firmAt(featSlug)) + '/articles')).text.includes('class="fa-row"'), 'and back on');

  // bad feeds
  feedBroken = true; // the same feed starts failing, as a real site sometimes does
  const brokenFeed = await call('POST', `/api/admin/firms/${featSlug}/feed/refresh`);
  feedBroken = false;
  ok(brokenFeed.data.result.status === 'error' && brokenFeed.data.feed.status === 'error' && brokenFeed.data.posts.length === 6, 'a broken feed is reported and the earlier posts are kept');
  ok((await getRaw((await firmAt(featSlug)) + '/articles')).text.includes('class="fa-row"'), 'the Articles page keeps showing the earlier articles');
  ok((await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { feedUrl: origin + '/html' })).data.feed.status === 'error', 'a page that is not a feed is reported');
  ok((await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { feedUrl: 'https://10.0.0.1/feed' })).status === 422 && (await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { feedUrl: 'http://example.com/feed' })).status === 422, 'unsafe addresses are refused when saving');
  ok((await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { colour: 'red' })).status === 422, 'unknown settings are refused');
  await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { feedUrl: origin + '/feed.xml' });

  // finding the feed automatically from the firm's website
  await call('PATCH', '/api/admin/firms/achkar-law', { website: origin + '/site' });
  await call('PATCH', '/api/admin/firms/achkar-law/feed', { feedUrl: '' });
  let found = null;
  for (let i = 0; i < 20 && !found; i++) { const f = (await call('GET', '/api/admin/firms/achkar-law/feed')).data; if (f.feed && f.feed.status === 'ok') found = f; else await new Promise((r) => setTimeout(r, 500)); }
  ok(found && found.feed.feedUrl === origin + '/feed.xml' && found.feed.source === 'auto' && found.feed.kind === 'rss', 'an RSS feed is found automatically from the firm\'s website');
  wpOn = true;
  await call('PATCH', '/api/admin/firms/achkar-law/feed', { feedUrl: '' });
  let foundWp = null;
  for (let i = 0; i < 20 && !foundWp; i++) { const f = (await call('GET', '/api/admin/firms/achkar-law/feed')).data; if (f.feed && f.feed.status === 'ok' && f.feed.kind === 'wp') foundWp = f; else await new Promise((r) => setTimeout(r, 500)); }
  ok(foundWp && /\/wp-json\/wp\/v2\/posts/.test(foundWp.feed.feedUrl) && foundWp.posts.some((x) => x.title.includes('Post One')), 'a WordPress blog is found automatically and read');
  wpOn = false;
  await call('PATCH', '/api/admin/firms/achkar-law', { website: origFirm.website || '' });

  // owners control their own firm's cards, and only theirs
  as(o2.jar);
  ok((await call('GET', '/api/account/firms/achkar-law/feed')).status === 403 && (await call('PATCH', '/api/account/firms/achkar-law/feed', { enabled: false })).status === 403, 'another owner cannot touch this firm\'s cards');
  as(o1.jar);
  const achArt = await getRaw((await firmAt('achkar-law')) + '/articles');
  ok(achArt.status === 200 && achArt.text.includes('class="fa-row"') && !(await getRaw(await firmAt('achkar-law'))).text.includes('class="fa-row"'), 'every firm\'s articles are on its Articles page (a Basic firm\'s too), not on its Overview');
  ok(achArt.headers.get('x-robots-tag') === 'noindex, follow' && /<meta name="robots" content="noindex,follow">/.test(achArt.text), 'a Basic firm\'s Articles page is for visitors only: noindex, follow (its story pages are not offered to search engines either)');
  {
    const sm = (await getRaw('/sitemap-firms.xml')).text;
    ok(sm.includes('<loc>https://lawdb.ca' + (await firmAt('daniel-brown-law-llp')) + '/articles</loc>') && !sm.includes((await firmAt('achkar-law')) + '/articles'), 'the firm sitemap lists a Featured firm\'s Articles page and not a Basic firm\'s');
  }
  ok((await call('GET', '/api/account/firms/achkar-law/feed')).data.posts.length >= 2, 'the owner sees their feed status');
  ok((await call('PATCH', '/api/account/firms/achkar-law/feed', { enabled: false })).status === 200 && (await getRaw((await firmAt('achkar-law')) + '/articles')).status === 404, 'an owner switches their cards off');
  ok((await call('PATCH', '/api/account/firms/achkar-law/feed', { enabled: true })).status === 200, 'and on again');
  ok((await call('POST', '/api/account/firms/achkar-law/feed/refresh')).status === 429, 'an owner cannot re-check within minutes of the last check');
  as(adminJar);
  ok((await call('POST', '/api/admin/firms/achkar-law/feed/refresh')).status === 200, 'an admin can always check');
  cookie = '';
  ok((await call('GET', '/api/admin/firms/achkar-law/feed')).status === 401 && (await call('GET', '/api/account/firms/achkar-law/feed')).status === 401, 'feed settings need sign-in');
  // leave the shared test firms as they were
  as(adminJar);
  for (const slug of ['achkar-law', featSlug]) await call('PATCH', `/api/admin/firms/${slug}/feed`, { enabled: false });
  // LawDB News: the page of firms' blog cards
  as(adminJar);
  await call('PATCH', `/api/admin/firms/${featSlug}/feed`, { enabled: true, feedUrl: origin + '/feed.xml' });
  await call('PATCH', '/api/admin/firms/achkar-law/feed', { enabled: true, feedUrl: origin + '/feed.xml' });
  cookie = '';
  const news = await getRaw('/news');
  ok(news.status === 200 && news.headers.get('x-lawdb-source') === 'database' && /<h1><span class="u">LawDB News<\/span><\/h1>/.test(news.text), 'LawDB News is built from the database');
  const nCards = (news.text.match(/<article[^>]* class="lw-bc[ "]/g) || []).length;
  ok(nCards === 6 && news.text.includes('Daniel Brown Law LLP') && news.text.includes('Achkar Law'), 'it shows cards from every firm that has its blog switched on, only articles with their own picture, at most three per firm so one busy blog never fills the page');
  const noPic = news.text.split(/<article[^>]* class="lw-bc[ "]/).slice(1).filter((c) => !c.includes('class="lw-bc-img"')).length;
  ok(noPic === 0 && (news.text.match(/class="lw-bc-img"/g) || []).length === 6, 'every card has its article picture: posts without one are left out of LawDB News');
  ok(news.text.includes('class="lw-bc-grid lw-feed"') && news.text.includes('class="lw-bc-head"') && news.text.includes('/images/logos/daniel-brown-law-llp.jpg') && /class="lw-av">[A-Z]</.test(news.text), 'the News page is laid out as a feed with a post header: the firm logo, or its initial');
  ok(!/class="lw-bc lw-hero"/.test(news.text) && /<article[^>]* class="lw-bc"><div class="lw-bc-head">/.test(news.text), 'every story is the same card: a post header, then the picture beside the story (no lead card)');
  ok(/<header class="news-band"><p class="news-eyebrow">News &amp; insights<\/p>/.test(news.text) && /Real stories\. Practical advice\. <em>All in one place\.<\/em>/.test(news.text) && !news.text.includes('news-drift') && !news.text.includes('news-seal'), 'the masthead is a plain cream header: eyebrow, headline and the line "Real stories. Practical advice. All in one place."');
  ok(/<header class="news-band">/.test(news.text) && news.text.includes('class="news-steps"') && (news.text.match(/class="news-step"/g) || []).length === 3 && news.text.includes('Firms writing now') && /<b>2<\/b><span>FIRMS WRITING/.test(news.text) && /<b>6<\/b><span>RECENT ARTICLES/.test(news.text), 'the page opens with a masthead, how it works, who is writing, and real counts (firms and articles)');
  ok(!news.text.includes('Back to results'), 'the News page header has no stray "Back to results" link');
  ok(/Daniel Brown Law LLP<\/a><span class="lw-ft">Featured<\/span>/.test(news.text) && !/Achkar Law<\/a><span class="lw-ft">/.test(news.text), 'only Featured firms carry the Featured badge');
  ok(news.text.includes('data-story') && news.text.includes('<dialog id="story-dlg"') && news.text.includes('partial=1') && /href="\/news\/daniel-brown-law-llp\/[a-z0-9-]+-\d+"/.test(news.text) && !news.text.includes(`href="${origin}/blog/impaired"`) && !news.text.includes('evil.example') && !news.text.includes('<script>alert') && !news.text.includes('onerror=alert'), 'cards open the story over the page (its own address, Back closes it), and nothing unsafe gets in');
  ok(news.text.includes(`<img src="${origin}/img/a.jpg"`) && news.text.includes('aspect-ratio:16/9'), 'LawDB News cards carry the article pictures');
  ok(news.text.includes('<select id="news-firm" name="firm"') && news.text.includes('<option value="achkar-law"') && news.text.includes('<option value="">All 2 firms</option>') && news.text.includes('/news?firm=achkar-law'), 'there is a drop-down to filter by firm (it stays short however many firms write)');
  // the home page's map of Canada: firm logos scattered over images/ca-map.svg, where the "Why LawDB" band used to be
  {
    const home = (await getRaw('/')).text;
    ok(/<section class="hm" id="camap"/.test(home) && home.includes('src="/images/ca-map.svg"') && !home.includes('Browse firms by city') && home.includes('class="hm-badge"') && home.includes('Find your lawyer, faster.') && !home.includes('class="why-b"'), 'the home page has the map of Canada, with the LawDB badge and line, where the Why LawDB band was');
    const mp = await call('GET', '/api/map');
    ok(mp.status === 200 && mp.data.w === 1000 && mp.data.h === 620 && mp.data.logos.length >= 20 && mp.data.logos.length <= 200 && mp.data.logos.every((l) => l.length >= 4 && l[1] > 0 && l[1] < 1000 && l[2] > 0 && l[2] < 620 && /^\/(images\/logos\/[A-Za-z0-9._-]+|img\/[0-9a-f]{24})$/.test(l[3])), 'GET /api/map returns firm logos of our own, already projected onto the drawing');
    const mps = await call('GET', '/api/map?small=1');
    ok(mp.data.logos.every((l) => provinceAt(l[1], l[2]) === l[0].split('|')[0]) && mps.status === 200 && mps.data.logos.length >= 10 && mps.data.logos.length < mp.data.logos.length && mps.data.logos.every((l) => provinceAt(l[1], l[2]) === l[0].split('|')[0]), 'every logo sits on land inside its own province (none in the water); a phone (?small=1) gets a smaller set');
    ok(new Set(mp.data.logos.map((l) => l[0].split('|')[0])).size >= 3 && /max-age=3600/.test((await getRaw('/api/map')).headers.get('cache-control') || ''), 'from several provinces, cached for an hour');
    const [css, js, img] = [await getRaw('/home-map.css?v=2'), await getRaw('/home-map.js?v=1'), await getRaw('/images/ca-map.svg')];
    ok(css.status === 200 && /css/.test(css.headers.get('content-type')) && js.status === 200 && /javascript/.test(js.headers.get('content-type')) && img.status === 200 && /svg/.test(img.headers.get('content-type')) && (await getRaw('/data/canada-provinces.json')).status === 404, 'the map\'s files are served, and the outlines it is drawn from are not');
  }
  // the home page carries a LawDB News feed: strongest firms first, loaded in slices, filterable by practice area
  // the home page's Featured firms strip (owner's decision, 10 Dec): only Featured firms, each labelled Featured, a different order each time (the order is shuffled in the browser too)
  const homeRes = await getRaw('/');
  const stripOf = (html) => (html.match(/<!--featured-firms-->([\s\S]*)<!--\/featured-firms-->/) || [, ''])[1];
  const handleToSlug = Object.fromEntries(Object.entries(loadHandles()).map(([slug, h]) => [h, slug])); // the cards link to /<handle>
  const stripSlugs = [...stripOf(homeRes.text).matchAll(/<h3><a href="\/([^"]+)"/g)].map((m) => handleToSlug[m[1]] || m[1]);
  const featuredNow = JSON.parse((await getRaw('/firms_data.json')).text).filter((f) => f.featured).map((f) => f.slug);
  const missing = featuredNow.filter((x) => !stripSlugs.includes(x)), extra = stripSlugs.filter((x) => !featuredNow.includes(x));
  ok(featuredNow.length > 0 && missing.length === 0 && extra.length === 0 && new Set(stripSlugs).size === stripSlugs.length, `the home page strip holds exactly the Featured firms and nobody else (on the strip: ${stripSlugs.join(', ')}; Featured now: ${featuredNow.join(', ')}; missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`);
  ok(homeRes.headers.get('x-lawdb-home-strip') === 'featured' && !/<section class="top-c" id="firms" hidden/.test(homeRes.text) && /<h2 id="topH">Featured law firms<\/h2>/.test(homeRes.text), 'the section is shown, called Featured law firms');
  ok((stripOf(homeRes.text).match(/<span class="lc-feat">Featured<\/span>/g) || []).length === stripSlugs.length && stripOf(homeRes.text).includes('class="lc-call"'), 'every card is labelled Featured and carries the Call button');
  const home = await getRaw('/');
  ok(/<section class="hn" id="homeNews"(?! hidden)/.test(home.text) && /<div class="lw-bc-grid lw-feed hn-track" id="homeNewsGrid"[^>]*>\s*<article class="lw-bc/.test(home.text), 'the home page shows the news feed, as cards');
  ok(/<a class="hn-seeall" href="\/news">See all LawDB News/.test(home.text) && home.text.includes('id="homeNewsMore"') && home.text.includes('id="homeNewsEnd"') && /data-next="/.test(home.text) && (home.text.match(/<article[^>]* class="lw-bc[ "]/g) || []).length <= 15, 'the feed starts with up to 15 cards and has a Load more button, a scroll marker and the way to the News page');
  ok(home.text.indexOf('id="homeNews"') > home.text.indexOf('id="heroForm"') && home.text.indexOf('id="homeNews"') > home.text.indexOf('class="h4-banner"') && home.text.indexOf('id="homeNews"') < home.text.indexOf('class="how"') && !home.text.includes('id="cities"') && !home.text.includes('Straight from the firms'), 'it sits right under the "Get the right lawyer" banner with no heading block, and the city strip is gone');
  ok(!home.text.includes('Find a lawyer with real reviews') && !home.text.includes('lawdb-banner'), 'the old banner is gone');
  const slice = JSON.parse((await getRaw('/api/home-news?offset=0')).text);
  ok(typeof slice.html === 'string' && slice.html.includes('<article class="lw-bc') && 'next' in slice && typeof slice.total === 'number', 'the feed slices come from /api/home-news');
  ok(slice.html.indexOf('Daniel Brown Law LLP') > -1 && (slice.html.indexOf('Achkar Law') === -1 || slice.html.indexOf('Daniel Brown Law LLP') < slice.html.indexOf('Achkar Law')), 'the Featured, five-star firm\'s article comes before the Basic firm\'s');
  const none = JSON.parse((await getRaw('/api/home-news?offset=0&type=immigration')).text);
  const emp = JSON.parse((await getRaw('/api/home-news?offset=0&type=employment')).text);
  ok(none.html === '' && none.next === null && emp.html.includes('Achkar Law') && !emp.html.includes('Daniel Brown Law LLP') && JSON.parse((await getRaw('/api/home-news?offset=0&type=__proto__')).text).total === slice.total, 'the practice-area filter keeps only that area (empty when there is none), and an unknown area is ignored');
  const only = await getRaw('/news?firm=achkar-law');
  ok((only.text.match(/<article[^>]* class="lw-bc[ "]/g) || []).length === 3 &&!only.text.includes('Daniel Brown Law LLP</a><span'), 'a firm filter shows only that firm\'s cards');
  as(adminJar);
  const nAdmin = await call('GET', '/api/admin/news');
  ok(nAdmin.status === 200 && nAdmin.data.featuredOnly === false && nAdmin.data.firms.some((f) => f.slug === featSlug && f.featured && f.enabled && f.status === 'ok' && f.posts === 6), 'the admin sees which firms are on the page, and their status');
  ok((await call('PATCH', '/api/admin/news', { featuredOnly: true })).status === 200, 'the admin limits the page to Featured members');
  cookie = '';
  const fOnly = (await getRaw('/news')).text;
  ok(fOnly.includes('Daniel Brown Law LLP') && !fOnly.includes('>Achkar Law<'), 'then only Featured firms\' blogs appear');
  as(adminJar);
  ok((await call('PATCH', '/api/admin/news', { featuredOnly: 'yes' })).status === 422, 'the setting must be true or false');
  await call('PATCH', '/api/admin/news', { featuredOnly: false });
  as(o1.jar);
  ok((await call('PATCH', '/api/admin/news', { featuredOnly: true })).status === 403 && (await call('GET', '/api/admin/news')).status === 403, 'owners cannot change the News settings');
  cookie = '';
  ok((await call('GET', '/api/admin/news')).status === 401, 'News settings need sign-in');
  as(adminJar);
  // "page only" blogs: cards on the firm's own page that link to the firm's own articles, but not on News and no LawDB story pages
  const achHref = (/href="(\/news\/achkar-law\/[a-z0-9-]+-\d+)"/.exec(only.text) || [])[1];
  as(o1.jar);
  ok((await call('PATCH', '/api/admin/firms/achkar-law/feed', { pageOnly: true })).status === 403, 'owners cannot change where a blog is shown');
  as(adminJar);
  ok((await call('PATCH', '/api/admin/firms/achkar-law/feed', { pageOnly: 'x' })).status === 422, 'pageOnly must be true or false');
  ok((await call('PATCH', '/api/admin/firms/achkar-law/feed', { pageOnly: true })).status === 200, 'the admin can show a firm\'s blog on its own page only');
  cookie = '';
  const poNews = (await getRaw('/news')).text;
  ok(!poNews.includes('>Achkar Law<') && poNews.includes('Daniel Brown Law LLP'), 'a page-only firm is not on LawDB News');
  const poPage = (await getRaw((await firmAt('achkar-law')) + '/articles')).text;
  ok(poPage.includes('class="fa-row"') && !poPage.includes('data-story') && !poPage.includes('data-save=') && poPage.includes(`href="${origin}/blog/`), 'its Articles page still shows the cards, linking straight to the firm\'s articles');
  ok(!!achHref && (await getRaw(achHref)).status === 404 && !(await getRaw('/sitemap-news.xml')).text.includes('/news/achkar-law/'), 'a page-only firm has no LawDB story pages and none in the story sitemap');
  as(adminJar);
  ok((await call('GET', '/api/admin/news')).data.firms.every((f) => f.slug !== 'achkar-law'), 'page-only firms are not listed among the News firms');
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: true });
  let poFeat = false;
  for (let i = 0; i < 10 && !poFeat; i++) { poFeat = (await getRaw('/news')).text.includes('>Achkar Law<'); if (!poFeat) await new Promise((r) => setTimeout(r, 500)); }
  ok(poFeat, 'a page-only firm that becomes Featured is shown everywhere');
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: !!origFirm.featured });
  as(adminJar);
  // logo finder: reads a firm's own website for its logo; an admin picks one; nothing is saved by itself
  as(o1.jar);
  ok((await call('GET', '/api/admin/logo-queue')).status === 403 && (await call('GET', '/api/admin/firms/achkar-law/logo-candidates')).status === 403 && (await call('POST', '/api/admin/firms/achkar-law/logo-from-url', { url: origin + '/logo.png' })).status === 403, 'owners cannot use the logo finder');
  as(adminJar);
  const lq = await call('GET', '/api/admin/logo-queue?limit=3');
  ok(lq.status === 200 && lq.data.firms.length === 3 && lq.data.remaining > 3 && lq.data.firms.every((f) => f.website) , 'the logo finder lists firms that have a website but no logo');
  await call('PATCH', '/api/admin/firms/achkar-law', { website: origin + '/logosite' });
  const lc = await call('GET', '/api/admin/firms/achkar-law/logo-candidates');
  const urls = (lc.data.candidates || []).map((c) => c.url);
  ok(lc.status === 200 && urls.includes(origin + '/logo.png') && urls.includes(origin + '/touch.png') && !urls.some((u) => /svg|tiny|partner/.test(u)), 'it finds the logo on the page and the site icon, and skips SVG, tiny and partner-badge pictures');
  ok(lc.data.candidates[0].url === origin + '/logo.png' && lc.data.candidates[0].width === 128, 'the logo on the page comes first, with its real size');
  const lp = await fetch(BASE + '/api/admin/logo-preview?url=' + encodeURIComponent(origin + '/logo.png'), { headers: { cookie: adminJar } });
  ok(lp.status === 200 && lp.headers.get('content-type') === 'image/png' && lp.headers.get('x-content-type-options') === 'nosniff', 'a candidate can be previewed inside the admin');
  ok((await fetch(BASE + '/api/admin/logo-preview?url=' + encodeURIComponent(origin + '/logo.svg'), { headers: { cookie: adminJar } })).status === 415 && (await fetch(BASE + '/api/admin/logo-preview?url=' + encodeURIComponent('https://169.254.169.254/x.png'), { headers: { cookie: adminJar } })).status === 422 && (await fetch(BASE + '/api/admin/logo-preview?url=' + encodeURIComponent(origin + '/logosite'), { headers: { cookie: adminJar } })).status === 415, 'SVG, pages and internal addresses are refused');
  ok((await fetch(BASE + '/api/admin/logo-preview?url=' + encodeURIComponent(origin + '/logo.png'))).status === 401, 'previews need an admin session');
  const acc = await call('POST', '/api/admin/firms/achkar-law/logo-from-url', { url: origin + '/logo.png' });
  ok(acc.status === 201 && acc.data.image.kind === 'logo' && acc.data.image.width === 128, 'an admin can save a candidate as the firm\'s logo');
  const logoImgs = (await call('GET', '/api/admin/firms/achkar-law/images')).data.images;
  ok(logoImgs.some((i) => i.kind === 'logo' && i.id === acc.data.image.id), 'the logo is stored with the firm\'s pictures');
  ok((await call('POST', '/api/admin/firms/achkar-law/logo-from-url', { url: origin + '/logosite' })).status === 415 && (await call('POST', '/api/admin/firms/achkar-law/logo-from-url', { url: origin + '/logo.svg' })).status === 415, 'only real pictures can be saved as a logo');
  await call('DELETE', `/api/admin/firms/achkar-law/images/${acc.data.image.id}`);
  await call('PATCH', '/api/admin/firms/achkar-law', { website: origFirm.website || '' });
  for (const slug of ['achkar-law', featSlug]) await call('PATCH', `/api/admin/firms/${slug}/feed`, { enabled: false });
  cookie = '';
  const emptyNews = await getRaw('/news');
  ok(emptyNews.status === 200 && emptyNews.text.includes('LawDB News is filling up'), 'with no blogs connected the page says it is filling up');

  // the court-decision explainers were removed: their old addresses are gone, not redirected to a page that does not match
  ok((await getRaw('/court-decisions')).status === 404 && (await getRaw('/court-decisions/scc-berg-credibility-wd-2026')).status === 404 && !existsSync(new URL('../court-decisions.html', import.meta.url)), 'the Court Decisions Explained section is gone');

  // menus: three items, one hub for firms, no duplicates
  const pageFile = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const navOf = (h) => (h.match(/<nav class="desktop-nav"[^>]*>(.*?)<\/nav>/s) || [])[1] || '';
  const drawerOf = (h) => (h.match(/<nav class="menu-drawer"[^>]*>(.*?)<\/nav>/s) || [])[1] || '';
  const labels = (h) => [...h.matchAll(/<a[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  for (const f of ['index.html', 'firms/torkin-manes-llp.html', 'ontario/toronto/family-lawyers.html', 'ontario/immigration-lawyers.html', 'for-firms.html']) {
    const h = pageFile(f);
    // the hamburger menu is the same on every page: the links, Contact Us, then one gold Sign in button (the consultation button is in the desktop top bar and the footer, not here);
    // the home page top bar carries its own Sign in button instead of the nav's two buttons
    const home = f === 'index.html';
    // a city case-type page carries the sign-in page's top bar: the links, a divider, and one outlined Sign in button (no consultation button, no Join now)
    const cityPage = f === 'ontario/toronto/family-lawyers.html';
    const navWant = home ? ['Find Your Lawyer', 'List Your Firm', 'For Law Firms', 'LawDB News'] : cityPage ? ['Find Your Lawyer', 'List Your Firm', 'For Law Firms', 'LawDB News', 'Sign in'] : ['Find Your Lawyer', 'List Your Firm', 'For Law Firms', 'LawDB News', 'Sign in', 'Book a Call'];
    const drawerWant = ['Find Your Lawyer', 'List Your Firm', 'For Law Firms', 'LawDB News', 'Apply for Jobs', 'New listed firms', 'About Us', 'Contact Us', 'Sign in', 'Get Featured', 'List your firm free'];
    const topBar = home ? /<div class="hdr-auth"><a class="hdr-signin" href="\/account\/">Sign in<\/a><\/div>/.test(h) : true;
    ok(isDeepStrictEqual(labels(navOf(h)), navWant) && isDeepStrictEqual(labels(drawerOf(h)), drawerWant) && topBar, `${f}: the menu has its four links (site.js adds Lead Marketplace) and Sign in; the hamburger menu ends its links with About Us, Contact Us and one Sign in button, once${home ? '; the home page top bar has one Sign in button' : ''}`);
    ok(/<a class="menu-cta" href="\/account\/">Sign in<\/a>/.test(drawerOf(h)) && !/book-a-call/.test(drawerOf(h)) && (drawerOf(h).match(/>Sign in</g) || []).length === 1, `${f}: the drawer's gold button is Sign in (to the account page), and Sign in is there once`);
    const firmsCol = (h.match(/<h4>For Law Firms<\/h4>\s*<ul>(.*?)<\/ul>/s) || [])[1] || '';
    ok(isDeepStrictEqual(labels(firmsCol), ['For Law Firms', 'List Your Firm (Free)', 'Get Featured', 'Lead Marketplace', 'Manage Your Listing', 'Grow Your Practice']), `${f}: the footer's firms column has no repeats (the Lead Marketplace link included)`);
    const clientsCol = (h.match(/<h4>For Clients<\/h4>\s*<ul>(.*?)<\/ul>/s) || [])[1] || '';
    ok(isDeepStrictEqual(labels(clientsCol), ['Find Your Lawyer', 'Browse by Case Type', 'LawDB News', 'Apply for Jobs', 'Blog', 'How LawDB Works', 'Book a Call']), `${f}: the footer's clients column is complete`);
    ok(['https://x.com/lawdbca', 'https://www.facebook.com/profile.php?id=61595212632512', 'https://www.linkedin.com/in/lawdb'].every((u) => h.includes(`<a href="${u}" target="_blank" rel="noopener me"`)), `${f}: the footer links LawDB's own X, Facebook and LinkedIn pages`);
  }
  const hub = pageFile('for-firms.html');
  ok(['/list-your-firm"', '/list-your-firm?plan=featured"', '/account/"', '/grow-your-practice"'].every((l) => hub.slice(hub.indexOf('class="promo-links"'), hub.indexOf('class="promo-links"') + 900).includes(l)) && !hub.includes('featured-hero') && !hub.includes('hxStage') && hub.indexOf('class="hx"') > 0 && hub.indexOf('class="hx"') < hub.indexOf('<div class="wrap">') && (hub.match(/<h1[ >]/g) || []).length === 1 && !hub.includes('class="stats-strip"') && (hub.match(/class="hx-feat"/g) || []).length === 4, 'For Law Firms opens with the full-width Featured hero (one h1, four benefit cards, the buttons, no generated picture), with no old dark hero or stats strip');
  ok(!/Advertise With Us|>Add Your Firm<\/a><a class="nav-cta"/.test(pageFile('index.html')), 'the old menu wording is gone');
  fixtureServer.close();
  // pictures: owners add a logo, cover and photos; everything is checked; admins can do it for any firm
  const base = '/api/account/firms/achkar-law/images';
  cookie = '';
  ok((await rawCall('POST', base + '?kind=logo', makePng(100, 100), 'image/png')).status === 401, 'uploading a picture needs sign-in');
  as(o2.jar);
  ok((await rawCall('POST', base + '?kind=logo', makePng(100, 100), 'image/png')).status === 403, 'another owner cannot upload pictures for this firm');
  as(o1.jar);
  ok((await rawCall('POST', base + '?kind=logo', makePng(100, 100), 'image/png')).status === 403, 'a Basic owner cannot add pictures (a Featured benefit)');
  ok((await rawCall('POST', base + '?kind=cover', makeJpeg(1200, 400), 'image/jpeg')).status === 403 && (await rawCall('POST', base + '?kind=photo', makePng(200, 150), 'image/png')).status === 403, 'nor a cover or a photo');
  as(adminJar);
  ok((await call('PATCH', '/api/admin/firms/achkar-law', { featured: true })).status === 200, 'the firm is made Featured for the picture checks');
  as(o1.jar);
  const logo1 = await rawCall('POST', base + '?kind=logo', makePng(100, 100, 120), 'image/png');
  ok(logo1.status === 201 && /^\/img\/[0-9a-f]{24}$/.test(logo1.data.image.url), 'an owner uploads a logo');
  const got = await fetch(BASE + logo1.data.image.url);
  ok(got.status === 200 && got.headers.get('content-type') === 'image/png' && got.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(got.headers.get('content-security-policy') || ''), 'the picture is served with safe headers');
  ok(Buffer.from(await got.arrayBuffer()).equals(makePng(100, 100, 120)), 'the picture comes back byte for byte');
  const afterLogo = (await call('GET', '/api/firms/achkar-law')).data;
  ok(afterLogo.type === 'logo' && afterLogo.src === `img/${logo1.data.image.id}`, 'the logo is in the firm\'s public record');
  ok((await getRaw(await firmAt('achkar-law'))).text.includes(`img/${logo1.data.image.id}`), 'the logo is on the firm\'s page');
  const logo2 = await rawCall('POST', base + '?kind=logo', makePng(120, 120, 80), 'image/png');
  ok(logo2.status === 201 && (await fetch(BASE + logo1.data.image.url)).status === 404, 'a new logo replaces the old one');
  ok((await call('GET', '/api/firms/achkar-law')).data.src === `img/${logo2.data.image.id}`, 'the public record points at the new logo');
  ok((await call('DELETE', `${base}/${logo2.data.image.id}`)).status === 200, 'the owner removes the logo');
  const reverted = (await call('GET', '/api/firms/achkar-law')).data;
  ok((reverted.src ?? null) === (origFirm.src ?? null) && reverted.type === origFirm.type, 'removing the logo restores what the firm had before');
  ok((await fetch(BASE + logo2.data.image.url)).status === 404, 'a removed picture is no longer served');

  // checks on what is uploaded
  const badUpload = async (bytes, type, kind = 'photo') => (await rawCall('POST', `${base}?kind=${kind}`, bytes, type)).status;
  ok((await badUpload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'.padEnd(60)), 'image/svg+xml')) === 415, 'SVG pictures are refused');
  ok((await badUpload(Buffer.from('GIF89a'.padEnd(64)), 'image/gif')) === 415, 'GIF is refused');
  ok((await badUpload(Buffer.from('this is just text, not a picture at all'), 'image/png')) === 415, 'a file claiming to be a PNG is checked by its content');
  ok((await badUpload(makePng(20, 20), 'image/png')) === 422, 'tiny pictures are refused');
  ok((await badUpload(makePng(9000, 9000), 'image/png')) === 422, 'enormous dimensions are refused');
  ok((await badUpload(Buffer.concat([makePng(100, 100), Buffer.alloc(3.2 * 1024 * 1024)]), 'image/png')) === 413, 'files over 3 MB are refused');
  ok((await rawCall('POST', `${base}?kind=banner`, makePng(100, 100), 'image/png')).status === 422, 'an unknown picture kind is refused');
  ok((await rawCall('POST', `${base}?kind=photo&alt=${encodeURIComponent('Visit www.spam-site.com')}`, makePng(100, 100), 'image/png')).status === 422, 'a link in a picture description is refused for owners');
  ok((await rawCall('POST', base + '?kind=logo', makePng(100, 100), 'image/png', { origin: 'https://evil.example' })).status === 403, 'cross-origin uploads are refused');
  ok((await fetch(BASE + '/img/not-an-id')).status === 404 && (await fetch(BASE + '/img/' + '0'.repeat(24))).status === 404, 'unknown pictures are 404');

  // cover and photos
  const cover = await rawCall('POST', base + '?kind=cover', makeJpeg(1200, 400), 'image/jpeg');
  ok(cover.status === 201, 'an owner uploads a cover picture (JPEG)');
  const coverPage = (await getRaw(await firmAt('achkar-law'))).text;
  ok(coverPage.includes(`img/${cover.data.image.id}`) && coverPage.includes(`og:image" content="https://lawdb.ca/img/${cover.data.image.id}"`), 'the cover shows on the page and in its share preview');
  const photoIds = [];
  for (let i = 0; i < 6; i++) { const r = await rawCall('POST', `${base}?kind=photo&alt=${encodeURIComponent('Our office ' + i)}`, i % 2 ? makeWebp(800, 600) : makePng(200 + i, 150), i % 2 ? 'image/webp' : 'image/png'); if (r.status === 201) photoIds.push(r.data.image.id); }
  ok(photoIds.length === 6, 'an owner uploads six photos (PNG and WebP)');
  ok((await badUpload(makePng(100, 100), 'image/png')) === 409, 'a seventh photo is refused');
  const photoPage = (await getRaw(await firmAt('achkar-law'))).text;
  ok(photoIds.every((id) => photoPage.includes(`/img/${id}`)) && photoPage.includes('alt="Our office 3"') && photoPage.includes('class="photo-grid"'), 'the photos show on the page with their descriptions');
  ok((await call('GET', base)).data.images.length === 7, 'the owner sees all their pictures');
  as(o2.jar);
  ok((await call('DELETE', `${base}/${photoIds[0]}`)).status === 403, 'another owner cannot remove these pictures');
  as(o1.jar);
  ok((await call('DELETE', `${base}/${photoIds[0]}`)).status === 200, 'the owner removes a photo');
  ok((await call('DELETE', `${base}/${photoIds[0]}`)).status === 404, 'removing it again is a 404');

  // an admin can manage any firm's pictures
  as(adminJar);
  const adminLogo = await rawCall('POST', '/api/admin/firms/torkin-manes-llp/images?kind=logo', makePng(100, 100, 50), 'image/png');
  ok(adminLogo.status === 201, 'an admin uploads a logo for any firm');
  ok((await call('GET', '/api/admin/firms/torkin-manes-llp/images')).data.images.length === 1, 'the admin lists a firm\'s pictures');
  ok((await call('DELETE', `/api/admin/firms/torkin-manes-llp/images/${adminLogo.data.image.id}`)).status === 200, 'the admin removes it');
  ok((await call('GET', '/api/admin/audit?limit=100')).data.entries.some((e) => e.action === 'image.add') , 'pictures are recorded in the activity log');
  for (const img of (await call('GET', '/api/admin/firms/achkar-law/images')).data.images) await call('DELETE', `/api/admin/firms/achkar-law/images/${img.id}`);
  ok((await call('GET', '/api/admin/firms/achkar-law/images')).data.images.length === 0, 'the admin cleared the test pictures');
  ok((await call('GET', '/api/firms/achkar-law')).data.heroImage === origFirm.heroImage || (origFirm.heroImage === undefined && (await call('GET', '/api/firms/achkar-law')).data.heroImage === undefined), 'removing the cover restores the firm\'s original');
  await call('PATCH', '/api/admin/firms/achkar-law', { featured: false });
  as(o1.jar);

  // Stripe: a signed payment makes a verified owner's firm Featured; the end of the subscription reverses it
  const stripeSeen = []; let stripeMode = 'ok'; // what the stand-in for api.stripe.com was asked, and whether it is working (filled in by the checkout tests below)
  const WHSEC = process.env.SMOKE_STRIPE_SECRET || 'whsec_smoke_test_secret';
  const evId = () => 'evt_' + Math.random().toString(36).slice(2, 12);
  const mkEvent = (type, object, id = evId()) => ({ id, object: 'event', type, data: { object } });
  const stripePost = async (event, { secret = WHSEC, t = Math.floor(Date.now() / 1000), header, body = JSON.stringify(event) } = {}) => {
    const sig = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    const res = await fetch(BASE + '/api/stripe/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': RUN_IP, ...(header === null ? {} : { 'stripe-signature': header ?? `t=${t},v1=${sig}` }) }, body });
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data };
  };
  const checkout = (sub, { slug, email, mode = 'subscription', paid = 'paid', amount = 8900 } = {}) => mkEvent('checkout.session.completed', {
    id: 'cs_' + sub, mode, payment_status: paid, subscription: mode === 'subscription' ? sub : null, customer: 'cus_' + sub, amount_total: amount, currency: 'cad',
    client_reference_id: slug, customer_details: { email },
  });
  const subEvent = (type, sub, status, extra = {}) => mkEvent(type, { id: sub, customer: 'cus_' + sub, status, currency: 'cad', current_period_end: Math.floor(Date.now() / 1000) + 25 * 86400, cancel_at_period_end: false, items: { data: [{ price: { unit_amount: 19900 }, quantity: 1 }] }, ...extra });
  const firmFeatured = async (slug) => (await call('GET', '/api/firms/' + slug)).data.featured;
  const planOf = async (jar, slug) => { as(jar); return call('GET', `/api/account/firms/${slug}/plan`); };
  const ownerEmail1 = `owner1-${run}@example.com`;
  const auditSubjects = async () => { as(adminJar); return (await call('GET', '/api/admin/audit?limit=200')).data.entries.filter((e) => e.action === 'mail.dev').map((e) => e.detail?.subject); };

  // the door is locked: only Stripe's signature gets in
  cookie = '';
  const goodEv = checkout('sub_x_' + run, { slug: 'achkar-law', email: ownerEmail1 });
  ok((await stripePost(goodEv, { header: null })).status === 400, 'a payment notice without a signature is refused');
  ok((await stripePost(goodEv, { secret: 'whsec_wrong' })).status === 400, 'a payment notice signed with the wrong secret is refused');
  ok((await stripePost(goodEv, { t: Math.floor(Date.now() / 1000) - 1000 })).status === 400, 'an old signed notice (replay) is refused');
  ok((await stripePost(goodEv, { body: JSON.stringify(goodEv) + ' ' , header: `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` })).status === 400, 'a tampered notice is refused');
  ok((await stripePost(null, { body: 'not json' })).status === 400, 'a signed notice that is not JSON is refused');
  ok(!(await firmFeatured('achkar-law')), 'nothing became Featured from refused notices');

  // the owner's plan card
  as(o1.jar);
  const plan0 = (await call('GET', '/api/account/firms/achkar-law/plan')).data;
  const mode0 = upgradeMode(plan0.upgradeUrl, 'achkar-law');
  const upUrl = mode0 === 'link' ? new URL(plan0.upgradeUrl) : null;
  ok(plan0.featured === false && plan0.price === '$199 / month' && mode0 !== 'bad' && (mode0 !== 'link' || (upUrl.origin === 'https://buy.stripe.com' && upUrl.searchParams.get('client_reference_id') === 'achkar-law' && upUrl.searchParams.get('prefilled_email') === ownerEmail1)) && plan0.portalUrl === null, 'a Basic firm\'s owner gets an upgrade button (a payment link has the firm and email attached)');
  ok(KEYED_CHECKOUT ? mode0 === 'route' : mode0 !== 'route', KEYED_CHECKOUT ? 'with a Stripe key the button is the site\'s own checkout route' : 'without a Stripe key the button is not the checkout route');

  // Pay by card: the site's own checkout makes the Stripe page at the right price and fixes the firm and the owner's email to it
  if (KEYED_CHECKOUT) {
    const stripeApi = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        stripeSeen.push({ path: req.url, method: req.method, auth: req.headers.authorization || '', type: req.headers['content-type'] || '', form: Object.fromEntries(new URLSearchParams(raw)) });
        if (stripeMode === 'down') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { type: 'api_error', message: 'something broke' } })); }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'cs_test_' + stripeSeen.length, url: 'https://checkout.stripe.com/c/pay/cs_test_' + stripeSeen.length }));
      });
    });
    await new Promise((r, rej) => { stripeApi.once('error', rej); stripeApi.listen(8796, '127.0.0.1', r); });
    stripeApi.unref();
    const UP = '/api/account/firms/achkar-law/upgrade';
    const lastSent = () => stripeSeen[stripeSeen.length - 1] || {};
    as(o1.jar);
    const n0 = stripeSeen.length;
    const up = await call('GET', UP);
    const sent = lastSent(), f = sent.form || {};
    ok(up.status === 303 && /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/.test(up.headers.get('location') || '') && stripeSeen.length === n0 + 1, 'Upgrade to Featured opens a Stripe payment page that the site made');
    ok(sent.method === 'POST' && sent.path === '/v1/checkout/sessions' && /^Bearer sk_test_/.test(sent.auth) && sent.type.startsWith('application/x-www-form-urlencoded'), 'it asks Stripe for the page with the secret key, as a form');
    ok(f.mode === 'subscription' && f['line_items[0][price_data][unit_amount]'] === '19900' && f['line_items[0][price_data][currency]'] === 'cad' && f['line_items[0][price_data][recurring][interval]'] === 'month' && f['line_items[0][quantity]'] === '1', 'the page is a $199 CAD monthly subscription (the price comes from plans.js)');
    ok(f.client_reference_id === 'achkar-law' && f.customer_email === ownerEmail1.toLowerCase(), 'the firm and the signed-in owner\'s email are fixed to the payment, so it is matched to them');
    ok((f.success_url || '').endsWith('/thank-you?for=firm&firm=achkar-law') && (f.cancel_url || '').endsWith('/account/#edit/achkar-law') && !JSON.stringify(up.headers).includes('sk_test'), 'Stripe sends the owner to the thank-you page after paying, and back to their dashboard if they leave, and the key is nowhere in the answer');
    cookie = '';
    const out = await call('GET', UP);
    ok(out.status === 303 && out.headers.get('location') === '/account/' && stripeSeen.length === n0 + 1, 'signed out, the owner is sent to sign in and Stripe is not asked');
    as(o2.jar);
    const other = await call('GET', UP);
    ok(other.status === 303 && other.headers.get('location') === '/account/?pay=no#edit/achkar-law' && stripeSeen.length === n0 + 1, 'someone who does not manage the firm cannot open a payment page for it');
    as(o1.jar);
    const nope = await call('GET', '/api/account/firms/no-such-firm-zz/upgrade');
    ok(nope.status === 303 && nope.headers.get('location') === '/account/?pay=no#edit/no-such-firm-zz' && stripeSeen.length === n0 + 1, 'a firm that does not exist gets none either');
    stripeMode = 'down';
    const dn = await call('GET', UP);
    stripeMode = 'ok';
    ok(dn.status === 303 && dn.headers.get('location') === '/account/?pay=error#edit/achkar-law' && !(dn.headers.get('location') || '').includes('broke'), 'when Stripe is down the owner is sent back with a short code, never Stripe\'s own words');
    // each owner may open only so many payment pages an hour (each one is a real object at Stripe)
    let busy = null;
    for (let i = 0; i < 12 && !busy; i++) { const r = await call('GET', UP); if ((r.headers.get('location') || '').includes('pay=busy')) busy = r; }
    ok(!!busy && busy.headers.get('location') === '/account/?pay=busy#edit/achkar-law', 'opening payment pages over and over is stopped after a few');
  }

  // The individual lawyer plan ($49 a month): the admin makes a payment link, the lawyer opens it, Stripe's signed notice switches their page on, and the end of the subscription switches it off
  if (KEYED_CHECKOUT) {
    as(adminJar);
    const made = await call('POST', '/api/admin/firms', { name: `Lawyer Plan Smoke LLP ${run}`, city: 'Toronto', province: 'ON', address: '2 Smoke St, Toronto, ON M5V 1A1', phone: '+14165550111', website: 'https://example.com', lat: 43.65, lng: -79.38, tags: ['Corporate Law'], caseTypes: ['business'], about: 'We act for owners and managers of growing companies in Toronto, from incorporation and shareholder agreements through to sales of the business and the disputes that come with them.' });
    const LF = made.data.slug;
    ok(made.status === 201 && (await call('POST', `/api/admin/firms/${LF}/lawyers`, { name: 'Ann Quokka', title: 'Partner', callYear: 2005, languages: ['French'] })).status === 201 && (await call('POST', `/api/admin/firms/${LF}/lawyers`, { name: 'Bo Quokka', title: 'Associate', callYear: 2015 })).status === 201, 'a firm with two lawyers (the Lawyers page appears with two)');
    const handle = ((await call('GET', '/api/firms/' + LF)).data || {}).handle || LF;
    const lawyersPage = async () => (await getRaw(`/${handle}/lawyers`)).text;
    const before = await lawyersPage();
    ok(before.includes('Ann Quokka') && before.includes('Bo Quokka') && !before.includes('href="/annquokka"') && (await getRaw('/annquokka')).status === 404, 'before anything is paid both lawyers are Basic listings: no page of their own');
    cookie = '';
    ok((await call('POST', `/api/admin/firms/${LF}/lawyers/ann-quokka/pay-link`)).status === 401, 'only an admin can make a payment link');
    as(o1.jar);
    ok((await call('POST', `/api/admin/firms/${LF}/lawyers/ann-quokka/pay-link`)).status === 403, 'an owner cannot either');
    as(adminJar);
    ok((await call('POST', `/api/admin/firms/${LF}/lawyers/nobody/pay-link`)).status === 404, 'a lawyer who is not on the list gets none');
    const link = await call('POST', `/api/admin/firms/${LF}/lawyers/ann-quokka/pay-link`);
    ok(link.status === 201 && /\/api\/pay\/lawyer\/[0-9a-f]{48}$/.test(link.data.url) && link.data.price === 49 && link.data.days === 14, 'the admin gets a link for Ann: $49, good for 14 days');
    const path = new URL(link.data.url).pathname;
    cookie = '';
    const seen0 = stripeSeen.length;
    const opened = await call('GET', path);
    const asked = stripeSeen[stripeSeen.length - 1] || {}, lf = asked.form || {};
    ok(opened.status === 303 && /^https:\/\/checkout\.stripe\.com\//.test(opened.headers.get('location') || '') && stripeSeen.length === seen0 + 1, 'the lawyer opens it (no sign-in) and lands on a Stripe payment page');
    ok(lf.mode === 'subscription' && lf['line_items[0][price_data][unit_amount]'] === '4900' && lf['line_items[0][price_data][recurring][interval]'] === 'month' && lf.client_reference_id === `lawyer:${LF}:ann-quokka` && lf['subscription_data[metadata][kind]'] === 'lawyer', 'it is a $49 monthly subscription that names the firm and the lawyer');
    ok((await call('GET', '/api/pay/lawyer/' + '0'.repeat(48))).status === 410 && (await call('GET', '/api/pay/lawyer/nonsense')).status === 410, 'a link that is not ours is "no longer valid"');
    // Stripe's signed notice: paid
    const subId = `sub_lawyer_${run}`;
    const paid = mkEvent('checkout.session.completed', { id: `cs_lawyer_${run}`, mode: 'subscription', payment_status: 'paid', subscription: subId, customer: `cus_l_${run}`, amount_total: 4900, currency: 'cad', client_reference_id: `lawyer:${LF}:ann-quokka`, customer_details: { email: `ann-${run}@example.com` } });
    cookie = '';
    ok((await stripePost(paid)).status === 200 && (await stripePost(paid)).data.duplicate === true, 'the signed notice is applied once, however often Stripe sends it');
    as(adminJar);
    const ann = (await call('GET', `/api/admin/firms/${LF}/lawyers`)).data.lawyers.find((l) => l.slug === 'ann-quokka');
    ok(ann.solo === true && ann.featured === true && ann.hasPage === true, 'Ann is on her individual plan, with a page of her own, though her firm is not Featured');
    const after = await lawyersPage();
    ok(after.includes('href="/annquokka"') && !after.includes('href="/bo-quokka"') && !/href="\/boquokka"/.test(after), 'the firm\'s Lawyers page links to Ann\'s page and not to Bo\'s');
    const annPage = await getRaw('/annquokka');
    ok(annPage.status === 200 && annPage.text.includes('Ann Quokka') && (await getRaw('/boquokka')).status === 404, 'Ann\'s page is live at lawdb.ca/annquokka; Bo, who has not paid, has none');
    ok((await auditSubjects()).includes('Featured lawyer: Ann Quokka is on'), 'the admin is emailed that her page is on');
    as(adminJar);
    ok((await call('GET', '/api/admin/payments')).data.needsReview.every((p) => p.id !== subId), 'a lawyer\'s payment never lands among the firms\' payments waiting for review');
    // the firm cannot take away a page that is being paid for, or the lawyer from its list
    as(o1.jar);
    // the plan card of the firm is unchanged: still Basic, and the lawyer's plan did not make the firm Featured
    ok((await call('GET', '/api/firms/' + LF)).data.featured === false, 'the lawyer\'s plan does not make the firm Featured');
    // the end of the subscription switches the page off
    cookie = '';
    ok((await stripePost(mkEvent('customer.subscription.updated', { id: subId, customer: `cus_l_${run}`, status: 'past_due', currency: 'cad', metadata: { kind: 'lawyer', firm: LF, lawyer: 'ann-quokka' }, items: { data: [{ price: { unit_amount: 4900 }, quantity: 1 }] } }))).status === 200 && (await getRaw('/annquokka')).status === 200, 'a failed card keeps the page on while Stripe retries');
    ok((await stripePost(mkEvent('customer.subscription.deleted', { id: subId, customer: `cus_l_${run}`, status: 'canceled', currency: 'cad', metadata: { kind: 'lawyer', firm: LF, lawyer: 'ann-quokka' }, items: { data: [{ price: { unit_amount: 4900 }, quantity: 1 }] } }))).status === 200, 'Stripe says the subscription ended');
    as(adminJar);
    const annEnd = (await call('GET', `/api/admin/firms/${LF}/lawyers`)).data.lawyers.find((l) => l.slug === 'ann-quokka');
    ok(!annEnd.solo && !annEnd.featured && (await getRaw('/annquokka')).status === 404 && !(await lawyersPage()).includes('href="/annquokka"'), 'her page is off again, and her name is back to a Basic listing on the Lawyers page');
    ok((await auditSubjects()).includes("Featured lawyer: Ann Quokka's plan ended"), 'the admin is told it ended');
    cookie = '';
    ok((await call('GET', path)).status === 303, 'her link still works until it expires (she can come back), and opens a new payment page');
  }
  as(o2.jar);
  ok((await call('GET', '/api/account/firms/achkar-law/plan')).status === 403, 'another owner cannot see this plan');
  cookie = '';
  ok((await call('GET', '/api/account/firms/achkar-law/plan')).status === 401, 'the plan needs sign-in');

  // a verified owner pays: Featured at once
  cookie = '';
  const subA = 'sub_a_' + run;
  const payA = checkout(subA, { slug: 'achkar-law', email: ownerEmail1.toUpperCase() });
  ok((await stripePost(payA)).status === 200 && await firmFeatured('achkar-law') === true, 'a verified owner\'s payment makes the firm Featured (email match ignores capitals)');
  ok((await stripePost(payA)).data.duplicate === true, 'the same notice delivered twice is applied once');
  ok(JSON.parse((await getRaw('/firms_data.json')).text).find((f) => f.slug === 'achkar-law').featured === true, 'the directory shows it as Featured');
  const planA = (await planOf(o1.jar, 'achkar-law')).data;
  ok(planA.featured && planA.subscription.status === 'active' && planA.upgradeUrl === null && /^https:\/\/billing\.stripe\.com/.test(planA.portalUrl), 'the owner now sees Featured and a manage-billing link');
  if (KEYED_CHECKOUT) { const n = stripeSeen.length; as(o1.jar); const again = await call('GET', '/api/account/firms/achkar-law/upgrade'); ok(again.headers.get('location') === '/account/?pay=no#edit/achkar-law' && stripeSeen.length === n, 'a firm that is already Featured cannot be sold Featured twice'); }
  ok((await auditSubjects()).includes('Achkar Law is now Featured on LawDB'), 'the owner is emailed that they are Featured');
  cookie = '';
  ok((await stripePost(subEvent('customer.subscription.updated', subA, 'active', { cancel_at_period_end: true }))).status === 200, 'a renewal/cancel-at-period-end notice is accepted');
  const planB = (await planOf(o1.jar, 'achkar-law')).data;
  ok(planB.featured && planB.subscription.cancelAtPeriodEnd === true && !!planB.subscription.periodEnd, 'the plan card shows it will not renew, and until when');
  cookie = '';
  ok((await stripePost(subEvent('customer.subscription.updated', subA, 'past_due'))).status === 200 && await firmFeatured('achkar-law') === true, 'a failed card payment keeps the firm Featured while Stripe retries');
  ok((await planOf(o1.jar, 'achkar-law')).data.subscription.status === 'past_due', 'and the owner is told');
  ok((await auditSubjects()).includes('Payment problem for Achkar Law'), 'the owner and admin are emailed about the payment problem');
  cookie = '';
  ok((await stripePost(subEvent('customer.subscription.updated', subA, 'active'))).status === 200, 'the card works again');
  ok((await stripePost(subEvent('customer.subscription.deleted', subA, 'canceled'))).status === 200 && await firmFeatured('achkar-law') === false, 'when the subscription ends the firm goes back to Basic');
  ok((await planOf(o1.jar, 'achkar-law')).data.upgradeUrl !== null || !KEYED_CHECKOUT, 'and the owner can upgrade again (when upgrading is set up)');
  ok((await auditSubjects()).includes('Achkar Law: Featured listing ended'), 'the owner is emailed that it ended');

  // a payment we cannot match to an owner changes nothing and waits for the admin
  cookie = '';
  const subB = 'sub_b_' + run;
  ok((await stripePost(checkout(subB, { slug: 'achkar-law', email: `stranger-${run}@example.com` }))).status === 200 && await firmFeatured('achkar-law') === false, 'a payment from someone who is not the firm\'s owner changes nothing');
  as(adminJar);
  const pay1 = (await call('GET', '/api/admin/payments')).data;
  const waiting = pay1.needsReview.find((r) => r.id === subB);
  ok(waiting && waiting.slug === 'achkar-law' && waiting.payerEmail === `stranger-${run}@example.com` && waiting.owners.includes(ownerEmail1), 'the admin sees it with the payer and the firm\'s real owners');
  ok((await call('GET', '/api/admin/stats')).data.paymentsToReview >= 1, 'the overview counts payments to review');
  ok((await auditSubjects()).includes('A Featured payment needs your review'), 'the admin is emailed about it');
  ok((await call('POST', `/api/admin/payments/${subB}/assign`, { slug: 'no-such-firm' })).status === 422, 'assigning to an unknown firm is refused');
  ok((await call('POST', `/api/admin/payments/${subB}/assign`, { slug: 'achkar-law' })).status === 200 && await firmFeatured('achkar-law') === true, 'the admin approves it and the firm becomes Featured');
  ok((await call('POST', `/api/admin/payments/${subB}/assign`, { slug: 'achkar-law' })).status === 409, 'a payment cannot be assigned twice');
  const pay2 = (await call('GET', '/api/admin/payments')).data;
  ok(pay2.active.some((r) => r.id === subB) && pay2.totals.activeCount >= 1 && pay2.totals.monthlyCents >= 8900, 'the admin sees the subscription and the monthly total');
  cookie = '';
  await stripePost(subEvent('customer.subscription.deleted', subB, 'canceled'));
  ok(await firmFeatured('achkar-law') === false, 'cancelling it takes Featured away again');

  // a payment with no firm named, an out-of-order notice, and ones we ignore
  cookie = '';
  const subC = 'sub_c_' + run;
  await stripePost(checkout(subC, { slug: undefined, email: `nofirm-${run}@example.com` }));
  as(adminJar);
  ok((await call('GET', '/api/admin/payments')).data.needsReview.some((r) => r.id === subC && r.slug === null), 'a payment with no firm named waits for the admin');
  ok((await call('POST', `/api/admin/payments/${subC}/dismiss`)).status === 200 && (await call('POST', `/api/admin/payments/${subC}/dismiss`)).status === 409, 'the admin can dismiss it, once');
  cookie = '';
  const subD = 'sub_d_' + run;
  await stripePost(subEvent('customer.subscription.updated', subD, 'active')); // arrives before the checkout notice
  ok(await firmFeatured('achkar-law') === false, 'a subscription notice alone never makes anyone Featured');
  await stripePost(checkout(subD, { slug: 'achkar-law', email: ownerEmail1 }));
  ok(await firmFeatured('achkar-law') === true, 'notices arriving out of order still end up right');
  await stripePost(subEvent('customer.subscription.deleted', subD, 'canceled'));
  ok(await firmFeatured('achkar-law') === false, 'and cancelling works');
  const before = (await planOf(adminJar, 'achkar-law')).status; // admin is not an owner: 403 by design
  ok(before === 403, 'an admin who is not the firm\'s owner has no owner plan card');
  cookie = '';
  ok((await stripePost(checkout('sub_e_' + run, { slug: 'achkar-law', email: ownerEmail1, mode: 'payment' }))).status === 200 && await firmFeatured('achkar-law') === false, 'a one-off (non-subscription) payment is ignored');
  ok((await stripePost(checkout('sub_f_' + run, { slug: 'achkar-law', email: ownerEmail1, paid: 'unpaid' }))).status === 200 && await firmFeatured('achkar-law') === false, 'an unpaid checkout is ignored');
  ok((await stripePost(checkout('sub_g_' + run, { slug: '../../etc', email: ownerEmail1 }))).status === 200, 'a hostile firm name in a payment is harmless');
  ok((await stripePost(mkEvent('charge.refunded', { id: 'ch_1' }))).status === 200, 'events we do not use are acknowledged and ignored');

  // a firm that was already Featured by hand stays Featured when a subscription ends
  const manual = 'daniel-brown-law-llp';
  ok(await firmFeatured(manual) === true, 'the hand-featured firm starts Featured');
  const subH = 'sub_h_' + run;
  await stripePost(checkout(subH, { slug: undefined, email: `pays-${run}@example.com` }));
  as(adminJar);
  await call('POST', `/api/admin/payments/${subH}/assign`, { slug: manual });
  cookie = '';
  await stripePost(subEvent('customer.subscription.deleted', subH, 'canceled'));
  ok(await firmFeatured(manual) === true, 'a firm Featured by hand before it paid is never un-featured by a cancellation');
  as(adminJar);
  ok((await call('GET', '/api/admin/payments')).data.ended.some((r) => r.id === subH), 'the ended subscription is listed');
  as(o1.jar);
  ok((await call('GET', '/api/admin/payments')).status === 403, 'owners cannot see payments');
  cookie = '';
  ok((await call('GET', '/api/admin/payments')).status === 401, 'payments need sign-in');

  // ---- analytics and the free week
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const SLUG = 'achkar-law';
  const beacon = (body, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36') =>
    fetch(BASE + '/api/a', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua, 'cf-connecting-ip': freshIp() }, body: JSON.stringify(body) });
  const runCron = (spec) => fetch(BASE + '/__scheduled?cron=' + spec, { signal: AbortSignal.timeout(60000) });
  const HOURLY = '7+*+*+*+*';
  cookie = '';
  as(o1.jar);
  const before0 = (await call('GET', `/api/account/firms/${SLUG}/analytics`)).data;
  ok(before0.locked === true && before0.summary.days === 30 && before0.plan.trialAvailable === true && before0.plan.trialDays === 7 && before0.plan.featured === false, 'a Basic firm\'s Analytics tab is the locked view, and the free week is on offer');
  const viewsBefore = before0.summary.views, clicksBefore = before0.summary.clicks, visitorsBefore = before0.summary.visitors; // (an earlier check already sent one call, one book and one locked-book click for this firm)

  const sends = [
    { t: 'pv', p: `/firms/${SLUG}`, m: 1, s: 1, v: 1, r: 'www.google.com', u: 'Spring' },
    { t: 'pv', p: `/firms/${SLUG}`, m: 0, s: 1, v: 1, r: '' },
    { t: 'pv', p: `/firms/${SLUG}`, m: 1, s: 0, v: 1 },
    { t: 'pv', p: `/${SLUG}`, m: 1, s: 0, v: 0 }, // the page's own address, /<handle>: counted for the firm all the same
    { t: 'ev', e: 'call', p: `/firms/${SLUG}` }, { t: 'ev', e: 'call', p: `/${SLUG}` }, { t: 'ev', e: 'website', p: `/firms/${SLUG}` },
    { t: 'ev', e: 'message', p: `/firms/${SLUG}` }, { t: 'ev', e: 'social-linkedin', p: `/firms/${SLUG}` },
    { t: 'pv', p: '/firms/no-such-firm-xyz', v: 1 }, // not a firm: counted for nobody
  ];
  for (const b of sends) ok((await beacon(b)).status === 204, `a page message is accepted (${b.t} ${b.e || b.p})`);
  ok((await beacon(sends[0], 'Googlebot/2.1')).status === 204, 'a robot\'s message is accepted and ignored');
  await wait(600);
  const locked1 = (await call('GET', `/api/account/firms/${SLUG}/analytics`)).data;
  ok(locked1.locked && locked1.summary.views === viewsBefore + 4 && locked1.summary.visitors === visitorsBefore + 3 && locked1.summary.clicks === clicksBefore + 5, 'the Basic firm sees its own totals: 4 more views, 3 more visitors and 5 more clicks (the robot and the made-up firm are not counted)');
  ok(JSON.stringify(locked1).includes('"report"') === false && !('actions' in locked1.summary) && !('sources' in locked1.summary), 'and nothing of the detail');
  as(o2.jar);
  ok((await call('GET', `/api/account/firms/${SLUG}/analytics`)).status === 403, 'another firm\'s owner cannot read this firm\'s analytics');
  ok((await call('GET', `/api/account/firms/${SLUG}/analytics.csv`)).status === 403 && (await call('POST', `/api/account/firms/${SLUG}/trial`)).status === 403 && (await call('PATCH', `/api/account/firms/${SLUG}/reports`, { off: true })).status === 403, 'nor download them, start their free week, or change their emails');
  cookie = '';
  ok((await call('GET', `/api/account/firms/${SLUG}/analytics`)).status === 401 && (await call('POST', `/api/account/firms/${SLUG}/trial`)).status === 401, 'both need a sign-in');
  as(o1.jar);
  ok((await call('GET', `/api/account/firms/${SLUG}/analytics.csv`)).status === 403, 'a Basic firm cannot download the spreadsheet');

  // the free week: one click, no card
  const t1 = await call('POST', `/api/account/firms/${SLUG}/trial`);
  ok(t1.status === 201 && t1.data.plan.trial.status === 'active' && t1.data.plan.trial.daysLeft >= 6 && t1.data.plan.featured === true && t1.data.plan.trialAvailable === false, 'the owner starts the free week with one click: Featured for 7 days');
  ok(await firmFeatured(SLUG) === true && JSON.parse((await getRaw('/firms_data.json')).text).find((f) => f.slug === SLUG).featured === true, 'the firm is Featured straight away, in the directory too');
  ok((await call('POST', `/api/account/firms/${SLUG}/trial`)).status === 409, 'a second click is refused (already running)');
  ok((await auditSubjects()).some((x) => /Achkar Law: your free week of Featured has started/.test(x || '')), 'the owner is emailed that the free week started');
  as(o1.jar); // (auditSubjects looks at the activity log as the admin)
  ok((await call('GET', '/api/account/me')).data.memberships.find((m) => m.slug === SLUG).trialEnds, 'the dashboard knows the free week is running');
  const planT = (await call('GET', `/api/account/firms/${SLUG}/plan`)).data;
  const modeT = upgradeMode(planT.upgradeUrl, SLUG);
  ok(planT.trial.status === 'active' && modeT !== 'bad' && (modeT !== 'link' || new URL(planT.upgradeUrl).searchParams.get('client_reference_id') === SLUG) && (!KEYED_CHECKOUT || modeT === 'route') && planT.trialAvailable === false, 'the plan card shows the running free week, with the button to keep Featured');

  // a second address for enquiries: a Featured benefit, never public
  const INTAKE = `intake-${run}@achkar-intake.example`;
  const leadTo = async (label, subject = 'New enquiry for Achkar Law') => {
    const email = `visitor-${label}-${run}@example.com`;
    const r = await call('POST', '/api/leads', { name: 'Visitor ' + label, email, message: 'Hello ' + label, form: 'firm-profile', firm: SLUG, firmName: 'Achkar Law' }, { 'cf-connecting-ip': freshIp() });
    as(adminJar);
    const sent = (await call('GET', '/api/admin/audit?limit=200&action=mail.dev')).data.entries.find((e) => e.detail?.subject === subject); // newest first
    as(o1.jar);
    return { status: r.status, to: sent ? sent.entity_id : '' };
  };
  ok((await call('PATCH', `/api/account/firms/${SLUG}`, { enquiryEmail: 'not an email' })).status === 422 && (await call('PATCH', `/api/account/firms/${SLUG}`, { enquiryEmail: 'a@x.com, b@y.com' })).status === 422, 'the enquiry email must be exactly one address');
  const setIntake = await call('PATCH', `/api/account/firms/${SLUG}`, { enquiryEmail: INTAKE.toUpperCase() });
  ok(setIntake.status === 200 && setIntake.data.changed.includes('enquiryEmail') && (await call('GET', `/api/account/firms/${SLUG}`)).data.enquiryEmail === INTAKE, 'a Featured firm can add a second address for enquiries (kept in lower case)');
  const toBoth = await leadTo('both');
  ok(toBoth.status === 201 && toBoth.to.includes(INTAKE) && toBoth.to.includes(ownerEmail1.toLowerCase()), 'the next enquiry is emailed to the owner and to that address');
  const pub = [await getRaw('/api/firms/' + SLUG), await getRaw('/firms_data.json'), await getRaw(await firmAt(SLUG)), await getRaw('/api/firms?limit=500')];
  ok(pub.every((r) => !r.text.includes(INTAKE) && !r.text.includes('intake-')) && !JSON.stringify((await call('GET', `/api/account/firms/${SLUG}/plan`)).data).includes(INTAKE), 'the address is never in the public firm data, the page or the plan card');

  // the full dashboard
  const full = (await call('GET', `/api/account/firms/${SLUG}/analytics?days=7`)).data;
  const act = (k) => full.report.actions.find((a) => a.key === k)?.n;
  ok(full.locked === false && full.report.days === 7 && full.report.series.length === 7 && full.report.previousSeries.length === 7, 'a firm in its free week gets the full dashboard, with a comparison period');
  ok(full.report.totals.views >= 4 && full.report.totals.visitors >= 3 && full.report.totals.clicks >= 5, 'views, visitors and clicks are there');
  ok(act('call') === 3 && act('website') === 1 && act('message') === 1 && act('social-linkedin') === 1 && act('book') === 1 && full.report.actions[0].key === 'call', 'every button is counted on its own, most used first (3 calls: two now, one from the earlier check)');
  ok(full.report.sources.items.some((i) => i.key === 'google') && full.report.sources.items.some((i) => i.key === 'direct') && full.report.sources.items.some((i) => i.key === 'lawdb'), 'where visitors came from: Google, typed in, and browsing LawDB');
  ok(full.report.devices.items.some((i) => i.key === 'mobile') && full.report.devices.items.some((i) => i.key === 'desktop') && full.report.regions.items.length >= 1 && full.report.campaigns.items.some((i) => i.key === 'spring'), 'phone and computer, a region and the campaign link');
  ok(Array.isArray(full.report.insights) && full.report.insights.length >= 1 && full.plan.trial.status === 'active' && typeof full.reportsOff === 'boolean', 'plain-language findings, the trial and the email switch come with it');
  ok((await call('GET', `/api/account/firms/${SLUG}/analytics?days=90`)).data.report.days === 90 && (await call('GET', `/api/account/firms/${SLUG}/analytics?days=5`)).data.report.days === 30 && (await call('GET', `/api/account/firms/${SLUG}/analytics?days=abc`)).data.report.days === 30, 'the range is 7, 30 or 90 days; anything else is 30');
  const statsCsv = await fetch(BASE + `/api/account/firms/${SLUG}/analytics.csv?days=30`, { headers: { cookie, 'cf-connecting-ip': RUN_IP } });
  const csvText = await statsCsv.text();
  ok(statsCsv.status === 200 && /text\/csv/.test(statsCsv.headers.get('content-type')) && /attachment/.test(statsCsv.headers.get('content-disposition')) && csvText.includes('Page views') && csvText.includes('"Called"'), 'the spreadsheet downloads, with each day and each button');
  ok((await call('PATCH', `/api/account/firms/${SLUG}/reports`, { off: 'yes' })).status === 422 && (await call('PATCH', `/api/account/firms/${SLUG}/reports`, { off: true })).data.reportsOff === true && (await call('GET', `/api/account/firms/${SLUG}/analytics`)).data.reportsOff === true, 'the owner can switch the weekly email off');

  // the weekly email: not while it is off, then once when it is on
  const mailCount = async (re) => { as(adminJar); const n = (await call('GET', '/api/admin/audit?limit=200')).data.entries.filter((e) => e.action === 'mail.dev' && e.entity_id.includes(ownerEmail1) && re.test(e.detail?.subject || '')).length; as(o1.jar); return n; };
  const week0 = await mailCount(/views on LawDB this week/);
  await runCron(HOURLY);
  await wait(400);
  ok(await mailCount(/views on LawDB this week/) === week0, 'with the weekly email switched off, nothing is sent');
  await call('PATCH', `/api/account/firms/${SLUG}/reports`, { off: false });
  await runCron(HOURLY);
  await wait(400);
  ok(await mailCount(/views on LawDB this week/) === week0 + 1, 'switched on, the owner gets the weekly summary');
  await runCron(HOURLY);
  await wait(300);
  ok(await mailCount(/views on LawDB this week/) === week0 + 1, 'and only one a week, however often the hourly job runs');

  // the admin sees any firm's analytics and the free-month funnel
  as(adminJar);
  const adm = await call('GET', `/api/admin/firms/${SLUG}/analytics`);
  ok(adm.status === 200 && adm.data.admin === true && adm.data.report.totals.views >= 3 && adm.data.plan.trial.status === 'active', 'the admin opens the same dashboard for any firm, with its free-month record');
  ok((await call('GET', '/api/admin/firms/no-such-firm-xyz/analytics')).status === 404, 'an unknown firm has no analytics');
  const funnel0 = (await call('GET', '/api/admin/stats')).data.trials;
  ok(funnel0.active >= 1 && funnel0.total >= 1, 'the overview counts running free trials');
  as(o1.jar);
  ok((await call('GET', `/api/admin/firms/${SLUG}/analytics`)).status === 403 && (await call('POST', `/api/admin/firms/${SLUG}/trial`, { days: 30 })).status === 403 && (await call('GET', '/api/admin/trials')).status === 403, 'owners cannot use the admin\'s analytics or trial tools');

  // two days before the end: a warning with the firm's own numbers, once
  as(adminJar);
  ok((await call('POST', `/api/admin/firms/${SLUG}/trial`, { minutes: 2 * 1440 })).status === 201, 'the admin can restart a free week (here with 2 days left)');
  const warnCount = async () => (await call('GET', '/api/admin/audit?limit=200')).data.entries.filter((e) => e.action === 'mail.dev' && /Achkar Law: your free week ends in 2 days/.test(e.detail?.subject || '')).length;
  await runCron(HOURLY); await wait(400);
  await runCron(HOURLY); await wait(300);
  ok(await warnCount() === 1, 'the hourly job warns the owner once that the free week ends in 2 days');

  // it runs out: back to Basic, with a recap
  ok((await call('POST', `/api/admin/firms/${SLUG}/trial`, { minutes: -1 })).status === 201 && await firmFeatured(SLUG) === true, 'a free week that has run out is still Featured until the hourly job notices');
  await runCron(HOURLY); await wait(500);
  ok(await firmFeatured(SLUG) === false, 'the hourly job ends it: the firm is back to Basic');
  ok((await auditSubjects()).some((x) => /Achkar Law: your free week has ended/.test(x || '')), 'and the owner is emailed a recap');
  as(o1.jar);
  const ended = (await call('GET', `/api/account/firms/${SLUG}/analytics`)).data;
  ok(ended.locked === true && ended.plan.trial.status === 'ended' && ended.plan.trialAvailable === false && (ended.plan.upgradeUrl !== null || !KEYED_CHECKOUT) && ended.plan.trial.views >= 3, 'the owner sees the locked view with the numbers from the month, and an upgrade link instead of a second free week');
  ok((await call('POST', `/api/account/firms/${SLUG}/trial`)).status === 409, 'a firm gets one free week; a second is refused');
  const fullBefore = (await auditSubjects()).filter((x) => x === 'New enquiry for Achkar Law').length;
  const toOwnerOnly = await leadTo('after', 'You have a new enquiry on LawDB for Achkar Law');
  ok(toOwnerOnly.status === 201 && !toOwnerOnly.to.includes(INTAKE) && toOwnerOnly.to.includes(ownerEmail1.toLowerCase()), 'back on Basic, only the people who manage the listing are told an enquiry arrived (the second address is kept, not used)');
  ok((await auditSubjects()).filter((x) => x === 'New enquiry for Achkar Law').length === fullBefore, 'and a Basic firm is not sent the person\'s name, email, phone or message: no "New enquiry for" email went out, only the notice');
  as(o1.jar);
  ok((await call('GET', `/api/account/firms/${SLUG}/leads?peek=1`)).data.locked === true, 'the enquiry is saved and waits behind the lock until the firm is Featured');
  ok((await call('GET', `/api/account/firms/${SLUG}`)).data.enquiryEmail === INTAKE && (await call('PATCH', `/api/account/firms/${SLUG}`, { enquiryEmail: 'other@example.com' })).status === 403 && (await call('PATCH', `/api/account/firms/${SLUG}`, { enquiryEmail: '' })).status === 200 && (await call('GET', `/api/account/firms/${SLUG}`)).data.enquiryEmail === '', 'a Basic firm cannot set a new address, but can remove the one it has');

  // paying during the free week turns it into a subscription, and the end of the subscription ends Featured
  as(adminJar);
  await call('POST', `/api/admin/firms/${SLUG}/trial`, { days: 30 });
  ok(await firmFeatured(SLUG) === true, 'the admin can give another free week');
  cookie = '';
  const subT = 'sub_trial_' + run;
  await stripePost(checkout(subT, { slug: SLUG, email: ownerEmail1 }));
  as(adminJar);
  ok((await call('GET', '/api/admin/trials')).data.trials.find((t) => t.slug === SLUG).status === 'subscribed', 'a payment during the free week marks it as turned into a subscription');
  cookie = '';
  await stripePost(subEvent('customer.subscription.deleted', subT, 'canceled'));
  ok(await firmFeatured(SLUG) === false, 'and cancelling that subscription ends Featured as usual');

  // the admin's own tools on another firm
  as(adminJar);
  const basic = (await call('GET', '/api/admin/firms?plan=basic&status=live&limit=5')).data.firms.find((f) => f.slug !== SLUG);
  ok(!!basic, 'a second Basic firm is there for the admin tools');
  const B = basic.slug;
  const byHand = await call('POST', `/api/admin/firms/${B}/trial`, { days: 30 });
  ok(byHand.status === 201 && byHand.data.emailed === 0 && await firmFeatured(B) === true, 'the admin gives a firm a free week by hand (no owner needed)');
  ok((await call('DELETE', `/api/admin/firms/${B}/trial`)).status === 200 && await firmFeatured(B) === false, 'and ends it with one click');
  ok((await call('POST', `/api/admin/firms/${B}/trial`, { days: 30 })).status === 201, 'and can start it again');
  ok((await call('POST', `/api/admin/firms/${B}/trial`, { keep: true })).data.trial.status === 'kept' && await firmFeatured(B) === true, '"Keep Featured for good" turns a running free week into a plain hand-set plan');
  ok((await call('POST', `/api/admin/firms/${B}/trial`, { keep: true })).status === 409, 'there is nothing left to keep a second time');
  ok((await call('POST', `/api/admin/firms/${B}/trial`, { days: 30 })).status === 409, 'a firm that is already Featured cannot be given a free week');
  await call('PATCH', `/api/admin/firms/${B}`, { featured: false });
  ok(await firmFeatured(B) === false, 'the admin can switch it off like any hand-set plan');
  await call('POST', `/api/admin/firms/${B}/trial`, { days: 30 });
  await call('PATCH', `/api/admin/firms/${B}`, { featured: false });
  ok(await firmFeatured(B) === false && (await call('GET', '/api/admin/trials')).data.trials.find((t) => t.slug === B).status === 'ended', 'switching Featured off by hand during a free week ends the free week too');
  ok((await call('POST', '/api/admin/firms/no-such-firm-xyz/trial', { days: 30 })).status === 404, 'an unknown firm cannot be given one');
  const funnel1 = (await call('GET', '/api/admin/trials')).data.funnel;
  ok(funnel1.subscribed >= 1 && funnel1.ended >= 1 && funnel1.total >= 2 && funnel1.conversion !== null, 'the funnel counts ended, subscribed and the conversion rate');
  as(o1.jar);

  // removing access takes effect immediately
  as(adminJar);
  const owner1Row = (await call('GET', '/api/admin/members?decided=1')).data.members.find((m) => m.email === `owner1-${run}@example.com`);
  ok(owner1Row && owner1Row.status === 'approved', 'admin sees the approved owner in recent decisions');
  ok((await call('PATCH', `/api/admin/members/${owner1Row.id}`, { status: 'rejected' })).status === 200, 'admin removes an owner\'s access');
  as(o1.jar);
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'still here?' })).status === 403, 'a removed owner can no longer edit');
  ok((await call('GET', '/api/account/firms/achkar-law/leads')).status === 403, 'a removed owner no longer receives enquiries');
  cookie = '';
  ok((await call('PATCH', '/api/account/firms/achkar-law', { about: 'x' }, { origin: 'https://evil.example' })).status === 403, 'cross-origin owner write refused');

  // an admin can undo an owner's edit from the activity log
  as(adminJar);
  const edits = (await call('GET', '/api/admin/audit?limit=200&action=firm.update&entity_id=achkar-law')).data.entries.filter((e) => e.action === 'firm.update' && e.entity_id === 'achkar-law' && e.actor_email === `owner1-${run}@example.com` && e.detail?.about);
  ok(edits.length >= 1, 'the owner\'s edit is in the activity log');
  const target = edits[edits.length - 1];
  const undone = await call('POST', `/api/admin/audit/${target.id}/revert`);
  ok(undone.status === 200 && undone.data.changed.includes('about'), 'the admin undoes the owner\'s edit');
  ok((await call('GET', '/api/admin/firms/achkar-law')).data.firm.about === (target.detail.about.from || ''), 'the earlier text is back');
  ok((await call('POST', '/api/admin/audit/999999/revert')).status === 404, 'undoing an unknown entry is refused');

  // ownership signal for the admin
  ok(emailMatch('lawyer@torkinmanes.com', 'https://www.torkinmanes.com') === 'match', 'email on the firm\'s domain is a match');
  ok(emailMatch('lawyer@mail.torkinmanes.com', 'https://torkinmanes.com/x') === 'match', 'a subdomain of the firm\'s domain is a match');
  ok(emailMatch('someone@gmail.com', 'https://torkinmanes.com') === 'free', 'a free email address proves nothing');
  ok(emailMatch('rival@otherfirm.ca', 'https://torkinmanes.com') === 'mismatch', 'an email on another domain is flagged');
  ok(emailMatch('a@firm.ca', '') === 'nosite', 'no website on file cannot be checked');

  // content rules (unit): normal wording passes, risky wording does not
  const blocked = (t) => { try { checkOwnerText('Text', t); return false; } catch { return true; } };
  ok(!blocked('We practise family law and help Ottawa families.') && !blocked('The best of care for every client.'), 'ordinary wording is allowed');
  ok(blocked('#1 firm') && blocked('Top-rated lawyers') && blocked('Our specialist team') && blocked('visit smith.law today') && blocked('<a href="x">x</a>'), 'risky wording is blocked');

  // reporting a listing
  cookie = '';
  const rp = await getRaw('/report-listing?firm=achkar-law');
  ok(rp.status === 200 && rp.text.includes('Report: Achkar Law') && rp.text.includes('value="achkar-law"'), 'the report page names the firm');
  ok(rp.text.indexOf('id="rp-out"') > rp.text.indexOf('</form>'), 'the report page\'s thank-you message is outside the form it hides');
  ok((await getRaw('/report-listing?firm=nope')).text.includes('Report a listing'), 'the report page works for an unknown firm');
  const profileText = (await getRaw(await firmAt('achkar-law'))).text;
  ok(!profileText.includes('Report this listing') && !profileText.includes('Shaded:') && (profileText.includes('Law firm serving Ontario, Canada.') || /class="li-tag">[^<]*serving [^<]*, Ontario\./.test(profileText)), 'profile: no disclaimer or map caption; the page names the province (the line under a hand-built page\'s map, or the tagline under the name on a database page)');
  const rep = await call('POST', '/api/leads', { name: 'Reporter', email: `reporter-${run}@example.com`, form: 'report-listing', reportedFirm: 'achkar-law', reason: 'inaccurate', message: 'The phone number is wrong' });
  ok(rep.status === 201, 'a visitor reports a listing');
  as(adminJar);
  const repLeads = (await call('GET', '/api/admin/leads?limit=50')).data.leads;
  ok(repLeads.some((l) => l.form === 'report-listing' && l.payload.reportedFirm === 'achkar-law'), 'the report reaches the admin as a lead');
  ok((await call('GET', '/api/admin/audit?limit=200')).data.entries.some((e) => e.action === 'mail.dev' && /^Listing reported/.test(e.detail?.subject || '')), 'the admin is emailed about a report');
  ok((await call('GET', '/api/admin/stats')).data.openReports >= 1, 'the overview counts open reports');
  as(o1.jar);
  ok(!(await call('GET', '/api/account/firms/achkar-law/leads')).data?.leads?.some((l) => l.email === `reporter-${run}@example.com`), 'a report is never shown to the firm it is about');

  // The Lead Marketplace "coming soon" page (marketplace.html): served, says nothing is available yet, has no form (no waitlist), and is in the sitemap
  const mkPage = await getRaw('/marketplace');
  ok(mkPage.status === 200 && mkPage.text.includes('Nothing available right now') && mkPage.text.includes('Inquiries will come soon') && mkPage.text.includes('Example lead, not a real inquiry'), 'the Lead Marketplace page is served: nothing available right now, inquiries coming soon, and its example is labelled as not real');
  ok(!/<form\b|<input\b/.test(mkPage.text) && mkPage.text.includes('rel="canonical" href="https://lawdb.ca/marketplace"') && (await getRaw('/sitemap.xml')).text.includes('https://lawdb.ca/marketplace</loc>'), 'it has no form, and it is in the sitemap');
  ok(mkPage.text.includes('How a firm gets started and pays') && mkPage.text.includes('href="/account/#market"') && mkPage.text.includes('Sign in and get verified'), 'the marketplace page tells a firm how to get verified, add credits and unlock');
  // the page Stripe sends people to after paying
  const ty = await getRaw('/thank-you?for=firm&firm=achkar-law');
  ok(ty.status === 200 && ty.text.includes('id="tyRenews"') && ty.text.includes('content="noindex,nofollow"') && (await getRaw('/thank-you.js')).status === 200 && !(await getRaw('/sitemap.xml')).text.includes('thank-you'), 'the thank-you page is served, kept out of search results and the sitemap, and its script loads');

  // ============================================================ Lead Marketplace (dark until the admin opens it)
  {
    cookie = '';
    const MA = 'torkin-manes-llp', MB = 'daniel-brown-law-llp'; // A is Featured (a head start), B is Basic
    const A = `/api/account/firms/${MA}/marketplace`, B = `/api/account/firms/${MB}/marketplace`;
    const mkIp = () => ({ 'cf-connecting-ip': freshIp() });
    const person = { name: 'Zed Quokka', email: `mk-person-${run}@example.com`, phone: '613 555 0142', practiceArea: 'injury', province: 'ON', city: 'Ottawa', urgency: 'week', consent: 'yes',
      description: 'My name is Zed Quokka and a van rear-ended my car on Bank Street last Tuesday. I need advice about an insurance claim and my injuries.' };
    const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
    const tick = () => fetch(BASE + '/__scheduled?cron=*/5+*+*+*+*', { signal: AbortSignal.timeout(60000) });
    const mails = async (subjectStart, to) => { as(adminJar); return (await call('GET', '/api/admin/audit?limit=300')).data.entries.filter((e) => e.action === 'mail.dev' && (!to || e.entity_id === to) && (e.detail?.subject || '').startsWith(subjectStart)); };

    // closed: nothing reachable
    ok((await call('GET', '/api/marketplace/status')).data.open === false, 'the Lead Marketplace is closed until the admin opens it');
    ok((await call('POST', '/api/marketplace/inquiries', person, mkIp())).status === 503, 'while it is closed the request form is refused');
    // the Contact page's optional box while the marketplace is closed: the message is accepted as ever and nothing is listed (the box is hidden then, so this is only a stale page)
    const ctClosedEmail = `mk-ct-closed-${run}@example.com`;
    ok((await call('POST', '/api/leads', { form: 'contact', name: 'Closed Box', email: ctClosedEmail, message: 'I was in a car accident last week and need a lawyer to help with my injury claim.', shareWider: 'yes', practiceArea: 'injury', province: 'ON' }, mkIp())).status === 201, 'a Contact page message with the box ticked is accepted while the marketplace is closed');
    const o3 = await signUp(`owner3-${run}@example.com`), o4 = await signUp(`owner4-${run}@example.com`);
    for (const [o, slug, n] of [[o3, MA, 'Third Owner'], [o4, MB, 'Fourth Owner']]) {
      as(o.jar); await call('POST', '/api/account/claims', { slug, contactName: n, acceptTerms: true });
      as(adminJar);
      const pend = (await call('GET', '/api/admin/members')).data.members.find((m) => m.email === `owner${slug === MA ? 3 : 4}-${run}@example.com` && m.status === 'pending');
      await call('PATCH', `/api/admin/members/${pend.id}`, { status: 'approved' });
    }
    as(o3.jar);
    ok((await call('GET', A)).data.open === false && (await call('GET', `${A}/board`)).status === 404, 'while it is closed a firm sees no previews and no tab');

    // the admin opens it (settings are checked), with a head start short enough to test
    as(adminJar);
    ok((await call('PUT', '/api/admin/marketplace/config', { open: 'yes' })).status === 422 && (await call('PUT', '/api/admin/marketplace/config', { nope: 1 })).status === 422 && (await call('PUT', '/api/admin/marketplace/config', { prices: { family: 0 } })).status === 422, 'settings are checked: a bad switch, an unknown setting and a zero price are refused');
    const origA = (await call('GET', `/api/admin/firms/${MA}`)).data, origB = (await call('GET', `/api/admin/firms/${MB}`)).data;
    ok((await call('PUT', '/api/admin/marketplace/config', { open: true, headStartMinutes: 0.2 })).status === 200, 'the admin opens the Lead Marketplace');
    await call('PATCH', `/api/admin/firms/${MA}`, { featured: true }); await call('PATCH', `/api/admin/firms/${MB}`, { featured: false });
    cookie = '';
    { const st = (await call('GET', '/api/marketplace/status')).data; ok(st.open === true && typeof st.available === 'number' && Object.keys(st).sort().join() === 'available,featuredFree,open,prices,rules' && Object.values(st.prices).every((n) => Number.isInteger(n) && n > 0) && Object.values(st.rules).every((n) => typeof n === 'number'), 'anyone can see that it is open, how many inquiries are waiting (a number) and the prices and rules for the public page, and nothing about an inquiry'); }

    // unverified firms and visitors see nothing
    as(o3.jar);
    const g0 = await call('GET', A);
    ok(g0.data.open === true && g0.data.eligible === false && /verified/i.test(g0.data.reason) && (await call('GET', `${A}/board`)).status === 403 && (await call('POST', `${A}/leads/1/unlock`)).status === 403, 'a firm that is not verified is told so and cannot see or unlock anything');
    cookie = '';
    ok((await call('GET', `${A}/board`)).status === 401 && (await call('GET', '/api/admin/marketplace/leads')).status === 401, 'a logged-out visitor cannot see a preview or the admin queue');
    as(o4.jar);
    ok((await call('GET', `${A}/board`)).status === 403, 'another firm\'s owner cannot use this firm\'s marketplace');

    // the admin verifies both firms, the owners choose what they want, and credits are added
    as(adminJar);
    for (const [slug, who] of [[MA, 'Pat Torkin'], [MB, 'Dan Brown']]) ok((await call('PUT', `/api/admin/firms/${slug}/verification`, { registrant: who, lawSociety: 'ON', checks: { registration: true, identity: true } })).status === 200, `the admin verifies ${slug}`);
    for (const [o, base] of [[o3, A], [o4, B]]) {
      as(o.jar);
      ok((await call('GET', base)).data.eligible === true && (await call('PATCH', base, { practiceAreas: ['injury'], provinces: ['ON'], alerts: 'instant' })).status === 200, 'a verified firm opens the marketplace and sets what it wants to see');
      ok((await call('PATCH', base, { practiceAreas: ['nonsense'] })).status === 422 && (await call('PATCH', base, { alerts: 'sometimes' })).status === 422, 'preferences are checked');
    }
    as(adminJar);
    ok((await call('POST', `/api/admin/marketplace/firms/${MA}/credits`, { amount: 200, note: 'smoke' })).data.balance === 200 && (await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: 100, note: 'smoke' })).data.balance === 100, 'the admin adds credits');
    ok((await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: -500, type: 'adjust' })).status === 409 && (await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: -5, type: 'promo' })).status === 422, 'a balance can never go below zero, and only an adjustment takes credits away');

    // a Stripe top-up (a payment link opened with client_reference_id "mp:<slug>"): one ledger row per payment
    const topSess = 'cs_mk_' + run;
    const topEv = () => stripePost(mkEvent('checkout.session.completed', { id: topSess, mode: 'payment', payment_status: 'paid', amount_total: 5000, currency: 'cad', client_reference_id: `mp:${MB}` }));
    ok((await topEv()).status === 200 && (await topEv()).status === 200, 'a Stripe top-up is accepted, also when Stripe sends it twice');
    as(o4.jar);
    ok((await call('GET', B)).data.balance === 150 && (await call('GET', `${B}/ledger`)).data.ledger.filter((r) => r.type === 'topup').length === 1, 'the top-up added 50 credits, once');
    as(adminJar); await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: -50, type: 'adjust' }); // back to 100 for the tests below

    // buying credits by card: preset buttons and an "other amount", each a link to the site's own checkout, with the firm and the owner fixed to the payment
    if (KEYED_CHECKOUT) {
      as(o4.jar);
      const info = (await call('GET', B)).data;
      ok(info.topUps.map((t) => t.credits).join() === '100,250,500' && info.topUps[0].url === `${B}/topup?dollars=100` && info.topUpRange.min === 25 && info.topUpRange.max === 5000, 'the marketplace tab offers 100, 250 and 500 credits and an "other amount" range');
      const seen0 = stripeSeen.length;
      const tp = await call('GET', `${B}/topup?dollars=400`);
      const sent = stripeSeen[stripeSeen.length - 1] || {}, f = sent.form || {};
      ok(tp.status === 303 && /^https:\/\/checkout\.stripe\.com\//.test(tp.headers.get('location') || '') && stripeSeen.length === seen0 + 1, 'buying credits opens a Stripe payment page');
      ok(f.mode === 'payment' && f['line_items[0][price_data][unit_amount]'] === '40000' && f['line_items[0][price_data][currency]'] === 'cad' && f.client_reference_id === `mp:${MB}` && f.customer_email === `owner4-${run}@example.com`.toLowerCase() && (f.success_url || '').endsWith(`/thank-you?for=credits&firm=${MB}`), 'it is one payment of 400 CAD for 400 credits, with the firm and the owner\'s email attached');
      for (const bad of ['5', '24', '5001', '99999', 'abc', '12.5', '-100', '1e3', '']) {
        const r = await call('GET', `${B}/topup${bad === '' ? '' : `?dollars=${encodeURIComponent(bad)}`}`);
        ok(r.status === 303 && r.headers.get('location') === `/account/?pay=amount#market/${MB}`, `an amount of "${bad}" is refused before Stripe is asked`);
      }
      ok(stripeSeen.length === seen0 + 1, 'and none of those reached Stripe');
      as(o3.jar);
      ok((await call('GET', `${B}/topup?dollars=100`)).headers.get('location') === `/account/?pay=market#market/${MB}` && stripeSeen.length === seen0 + 1, 'another firm\'s owner cannot buy credits for this firm');
      cookie = '';
      ok((await call('GET', `${B}/topup?dollars=100`)).headers.get('location') === '/account/' && stripeSeen.length === seen0 + 1, 'signed out, the buyer is sent to sign in');
    }

    // intake: consent is required, junk is not listed, sensitive requests wait, a good one is listed once
    cookie = '';
    ok((await call('POST', '/api/marketplace/inquiries', { ...person, consent: '' }, mkIp())).status === 422, 'a request without the consent box ticked is refused');
    ok((await call('POST', '/api/marketplace/inquiries', { ...person, email: 'nope' }, mkIp())).status === 422 && (await call('POST', '/api/marketplace/inquiries', { ...person, practiceArea: 'x' }, mkIp())).status === 422 && (await call('POST', '/api/marketplace/inquiries', { ...person, description: 'help' }, mkIp())).status === 422, 'missing or unusable fields are refused with a reason');
    ok((await call('POST', '/api/marketplace/inquiries', { ...person, botcheck: '1' }, mkIp())).status === 201, 'a robot is told it worked');
    ok((await call('POST', '/api/marketplace/inquiries', { ...person, email: `mk-junk-${run}@example.com`, description: 'Buy cheap viagra and crypto casino now, click here for a loan offer please' }, mkIp())).status === 201, 'spam gets the same answer as a real request');
    ok((await call('POST', '/api/marketplace/inquiries', { ...person, email: `mk-held-${run}@example.com`, practiceArea: 'family', description: 'I am afraid for my safety and my husband hit me last night, I need a lawyer to help me leave the house.' }, mkIp())).status === 201, 'a sensitive request is accepted');
    // the optional box on a firm's own form: the enquiry still goes to that firm, and an inquiry is added for ONE OTHER firm
    const fpEmail = `mk-fp-${run}@example.com`;
    ok((await call('POST', '/api/leads', { name: 'Firm Page Person', email: fpEmail, message: 'A van hit me in a parking lot last week and I need advice about an insurance claim for my injuries.', form: 'firm-profile', firm: MA, firmName: 'Torkin Manes LLP', shareWider: 'yes' }, mkIp())).status === 201
      && (await call('POST', '/api/leads', { name: 'No Box Person', email: `mk-nobox-${run}@example.com`, message: 'A van hit me in a parking lot last week and I need advice about an insurance claim for my injuries.', form: 'firm-profile', firm: MA, firmName: 'Torkin Manes LLP' }, mkIp())).status === 201, 'enquiries are sent through a firm\'s form, with and without the optional box');
    // the Contact page's optional box: a message sent with it ticked becomes an inquiry one firm can unlock; without it, it stays a plain message to LawDB
    {
      const doors = async () => { as(adminJar); return (await call('GET', '/api/admin/marketplace')).data; };
      const inList = async (status, email) => { as(adminJar); return (await call('GET', `/api/admin/marketplace/leads?status=${status}`)).data.leads.filter((l) => l.details?.email === email); };
      const contactLeads = async () => { as(adminJar); const d = (await call('GET', '/api/admin/leads?limit=100')).data; return d.leads || d; };
      const total = (o) => Object.values(o || {}).reduce((n, v) => n + v, 0);
      const base = { form: 'contact', name: 'Wanda Winnipeg', message: 'I need help with a work permit extension and my employer has not filed the paperwork yet.', page: '/contact' };
      const boxed = { ...base, shareWider: 'yes', practiceArea: 'immigration', province: 'MB', city: 'Winnipeg', urgency: 'month', phone: '204 555 0187' };
      const ctEmail = `mk-ct-${run}@example.com`;
      cookie = '';
      const before = total((await doors()).bySource['contact-page']);
      ok(before === 0 && (await inList('approved', ctClosedEmail)).length === 0, 'nothing from the Contact page was listed while the marketplace was closed');
      cookie = '';
      ok((await call('POST', '/api/leads', { ...boxed, email: ctEmail }, mkIp())).status === 201, 'a Contact page message with the box ticked is accepted');
      const listed = await inList('approved', ctEmail);
      ok(listed.length === 1 && listed[0].source === 'contact-page' && listed[0].sourceLabel === 'Contact page' && listed[0].practice_area === 'immigration' && listed[0].province === 'MB', 'it is listed once, marked as having come through the Contact page');
      ok(listed[0].summary_public.startsWith('Immigration inquiry in Winnipeg, MB') && !/Wanda|Winnipeg Street|mk-ct|204 555|employer/.test(listed[0].summary_public), 'the public summary names the kind of lawyer and the place, never the person or her words');
      ok(listed[0].consent && listed[0].consent.form === 'contact-page' && listed[0].consent.page === '/contact' && listed[0].consent.version === 'mp-inquiry-2026-12-v2' && !('ipHash' in listed[0].consent) && !('userAgent' in listed[0].consent), 'the admin sees which wording was agreed to, when, and on which page (not the browser or the address)');
      ok((await contactLeads()).some((l) => l.email === ctEmail && l.form === 'contact'), 'the message itself is also kept with the other Contact page messages, as before');
      ok((await mails('We have your request', ctEmail)).length === 1, 'the person gets one confirmation email');
      cookie = '';
      ok((await call('POST', '/api/leads', { ...boxed, email: ctEmail }, mkIp())).status === 201 && (await inList('approved', ctEmail)).length === 1, 'the same message sent twice is one inquiry');
      const noBox = `mk-ct-nobox-${run}@example.com`;
      cookie = '';
      const t1 = total((await doors()).bySource['contact-page']);
      ok((await call('POST', '/api/leads', { ...base, email: noBox, practiceArea: 'immigration', province: 'MB' }, mkIp())).status === 201 && total((await doors()).bySource['contact-page']) === t1, 'a message without the box ticked is read by LawDB only: nothing is listed, even with the other fields filled in');
      // the box needs the details a firm needs, and says so before anything is saved
      const lack = async (extra, what) => { cookie = ''; const em = `mk-ct-lack-${what}-${run}@example.com`; const r = await call('POST', '/api/leads', { ...boxed, email: em, ...extra }, mkIp()); const saved = (await contactLeads()).some((l) => l.email === em); return r.status === 422 && !saved && typeof r.data.error === 'string'; };
      ok(await lack({ practiceArea: '' }, 'area') && await lack({ practiceArea: 'astrology' }, 'area2') && await lack({ province: '' }, 'prov') && await lack({ province: 'ZZ' }, 'prov2') && await lack({ message: 'help me' }, 'short') && await lack({ phone: '12345' }, 'phone'),
        'with the box ticked, a missing or unknown kind of lawyer or province, a too-short message or a phone number that cannot be one is refused with a reason, and nothing is saved');
      cookie = '';
      ok((await call('POST', '/api/leads', { ...boxed, email: `mk-ct-bot-${run}@example.com`, botcheck: '1' }, mkIp())).status === 200 && (await inList('approved', `mk-ct-bot-${run}@example.com`)).length === 0, 'a robot that fills the hidden field is told it worked and nothing is listed');
      ok((await call('POST', '/api/leads', { ...boxed, email: `mk-ct-spam-${run}@example.com`, message: 'Buy cheap viagra and crypto casino now, click here for a loan offer please' }, mkIp())).status === 201 && (await inList('approved', `mk-ct-spam-${run}@example.com`)).length === 0, 'spam through the Contact page gets the same answer and is not listed');
      // a firm's own page works as before: the inquiry says it came through a firm's page, and that firm is never offered it
      const fp = (await inList('approved', fpEmail))[0] || (await inList('held', fpEmail))[0];
      ok(fp && fp.source === 'firm-page' && fp.sourceLabel === "A firm's own page" && fp.source_firm === MA, 'an inquiry from a firm\'s page is still marked as such, with the firm it was sent to');
      // a whole door can be held for review, then released
      as(adminJar);
      ok((await call('PUT', '/api/admin/marketplace/config', { holdSources: ['nope'] })).status === 422 && (await call('PUT', '/api/admin/marketplace/config', { holdSources: 'contact-page' })).status === 422, 'only real doors can be held');
      ok((await call('PUT', '/api/admin/marketplace/config', { holdSources: ['contact-page'] })).status === 200, 'the admin can hold every inquiry from the Contact page for review');
      const heldEmail = `mk-ct-held-${run}@example.com`;
      const heldMails0 = (await mails('Inquiry waiting for review')).length;
      cookie = '';
      ok((await call('POST', '/api/leads', { ...boxed, email: heldEmail, practiceArea: 'wills', message: 'My mother passed away in March and I need help as the executor of her will and estate.' }, mkIp())).status === 201, 'a Contact page message is accepted while its door is held');
      const h1 = (await inList('held', heldEmail))[0];
      ok(h1 && h1.hold_reason === 'Contact page inquiries wait for review' && (await inList('approved', heldEmail)).length === 0 && (await mails('Inquiry waiting for review')).length === heldMails0 + 1, 'it waits for the admin, who is emailed, instead of being listed');
      as(adminJar);
      ok((await call('POST', `/api/admin/marketplace/leads/${h1.id}/decision`, { action: 'reject' })).status === 200 && (await call('PUT', '/api/admin/marketplace/config', { holdSources: [] })).status === 200, 'the admin rejects it and lets the door list by itself again');
      cookie = '';
      ok((await call('POST', '/api/leads', { ...boxed, email: `mk-ct-after-${run}@example.com`, practiceArea: 'wills', message: 'My father left a will and I am the executor, so I need a lawyer to guide me through probate.' }, mkIp())).status === 201 && (await inList('approved', `mk-ct-after-${run}@example.com`)).length === 1, 'once released, new Contact page inquiries are listed straight away again');
      // what a firm sees: a preview like any other, and the admin sees where inquiries come from
      as(o3.jar);
      const wide = await call('GET', `${A}/board?widen=1`);
      const ctCard = (wide.data.leads || []).find((l) => l.summary.startsWith('Immigration inquiry in Winnipeg, MB'));
      ok(ctCard && ctCard.price === 45 && !/Wanda|mk-ct|204 555|employer|paperwork/.test(JSON.stringify(ctCard)), 'a firm sees the Contact page inquiry as a preview at the immigration price, with nothing about the person');
      const d2 = await doors();
      ok(d2.sources['contact-page'] === 'Contact page' && d2.bySource['contact-page'].approved >= 2 && d2.bySource['contact-page'].rejected >= 1 && total(d2.bySource['contact-page']) >= 3 && d2.bySource['firm-page'] && d2.bySource.general, 'the admin overview counts what came in through each door');
    }
    const t0 = Date.now();
    ok((await call('POST', '/api/marketplace/inquiries', person, mkIp())).status === 201 && (await call('POST', '/api/marketplace/inquiries', person, mkIp())).status === 201, 'a good request is accepted (and the same request twice is one)');
    as(adminJar);
    const approved = (await call('GET', '/api/admin/marketplace/leads?status=approved')).data.leads.filter((l) => l.details?.email === person.email);
    ok(approved.length === 1 && approved[0].summary_public.startsWith('Personal Injury inquiry in Ottawa, ON:') && approved[0].summary_public.includes('a car accident'), 'it is listed once, with a summary made from topics only');
    ok(!/Quokka|Bank Street|mk-person|613|Tuesday/.test(approved[0].summary_public), 'the public summary has no name, street, email, phone or date');
    // the public page's "inquiries waiting right now" is the number of listed inquiries, and the status shows nothing about any of them
    { const adminSees = (await call('GET', '/api/admin/marketplace/leads?status=approved')).data.leads.length; cookie = ''; const st = (await call('GET', '/api/marketplace/status')).data; ok(st.available === adminSees && st.available >= 1 && !JSON.stringify(st).match(/Quokka|Ottawa|inquiry|summary|mk-person/i), `the public status counts the ${st.available} inquiries waiting and carries nothing about them`); as(adminJar); }
    ok((await call('GET', '/api/admin/marketplace/leads?status=rejected')).data.leads.some((l) => l.summary_public.startsWith('Personal Injury') && l.details === null), 'the spam is kept as rejected, with its details cleared');
    const held = (await call('GET', '/api/admin/marketplace/leads?status=held')).data.leads.find((l) => l.details?.email === `mk-held-${run}@example.com`);
    ok(held && /sensitive/.test(held.hold_reason) && (await mails('Inquiry waiting for review')).length >= 1, 'a sensitive request waits for the admin, who is emailed');
    ok((await mails('We have your request', person.email)).length === 1 && (await mails('We have your request', `mk-junk-${run}@example.com`)).length === 0, 'the person gets one confirmation email (not for junk)');
    const stored = JSON.parse(JSON.stringify(approved[0]));
    ok(stored.practice_area === 'injury' && stored.status === 'approved' && !!stored.expires_at, 'the inquiry has its practice area, province and expiry');

    // the board: a preview only (never the person's details), Featured first, Basic after the head start
    as(o3.jar);
    const bA = await call('GET', `${A}/board`);
    const leadA = bA.data.leads.find((l) => l.summary.includes('Ottawa'));
    ok(leadA && leadA.price === 49 && leadA.priceTier === 'full' && leadA.headStart === true && leadA.urgencyLabel === 'This week', 'a Featured firm sees the inquiry at once, at full price');
    ok(!/Quokka|Bank Street|mk-person|613 555|rear-ended|Tuesday/.test(JSON.stringify(bA.data)), 'the preview carries no name, email, phone or words of the description');
    as(o4.jar);
    ok((await call('GET', `${B}/board`)).data.leads.every((l) => l.id !== leadA.id) && (await call('POST', `${B}/leads/${leadA.id}/unlock`)).status === 409 && (await call('GET', B)).data.balance === 100, 'a Basic firm does not see it until the head start is over, cannot unlock it early, and is not charged');
    await tick();
    ok((await mails('New inquiry: Personal Injury in Ottawa', `owner3-${run}@example.com`)).length === 1 && (await mails('New inquiry: Personal Injury in Ottawa', `owner4-${run}@example.com`)).length === 0, 'the first wave of alerts goes to the matching Featured firm only');
    await sleepMs(Math.max(0, 13500 - (Date.now() - t0)));
    await tick();
    ok((await mails('New inquiry: Personal Injury in Ottawa', `owner4-${run}@example.com`)).length === 1 && (await mails('New inquiry: Personal Injury in Ottawa', `owner3-${run}@example.com`)).length === 1, 'when the head start is over the Basic firm is told, and nobody is told twice');
    ok((await mails('New inquiry', `owner1-${run}@example.com`)).length === 0 && (await mails('New inquiry: Family')).length === 0, 'a firm the inquiry does not match, and an inquiry still on hold, send no alerts');
    as(o4.jar);
    const bB = await call('GET', `${B}/board`);
    ok(bB.data.leads.some((l) => l.id === leadA.id && l.headStart === false), 'now the Basic firm sees it too');
    as(adminJar);
    const fpLeads = (await call('GET', '/api/admin/marketplace/leads?status=approved')).data.leads;
    const fp = fpLeads.find((l) => l.details?.email === fpEmail);
    ok(fp && fp.source === 'firm-page' && fp.source_firm === MA && !fpLeads.some((l) => l.details?.email === `mk-nobox-${run}@example.com`), 'the box adds the enquiry to the marketplace (and only when ticked), remembering which firm it was sent to');
    as(o3.jar);
    ok((await call('GET', `${A}/board?widen=1`)).data.leads.every((l) => l.id !== (fp || {}).id) && (await call('GET', `/api/account/firms/${MA}/leads`)).status === 200, 'the firm it was sent to is never offered it again (it has the enquiry already)');
    as(o4.jar);
    ok((await call('GET', `${B}/board?widen=1`)).data.leads.some((l) => l.id === (fp || {}).id), 'another firm is offered it');

    // one buyer, one charge
    as(adminJar); await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: -60, type: 'adjust' }); // the inquiry costs 49, so a balance of 40 is not enough
    as(o4.jar);
    ok((await call('POST', `${B}/leads/${leadA.id}/unlock`)).status === 402 && (await call('GET', B)).data.balance === 40, 'not enough credits (40 for a 49 inquiry): refused, nothing charged');
    as(adminJar); await call('POST', `/api/admin/marketplace/firms/${MB}/credits`, { amount: 160, note: 'top up for the race' });
    const race = await Promise.all([call('POST', `${A}/leads/${leadA.id}/unlock`, null, { cookie: o3.jar, 'cf-connecting-ip': RUN_IP }), call('POST', `${B}/leads/${leadA.id}/unlock`, null, { cookie: o4.jar, 'cf-connecting-ip': RUN_IP })]);
    const wins = race.filter((r) => r.status === 200), losses = race.filter((r) => r.status === 409);
    ok(wins.length === 1 && losses.length === 1, 'two firms unlock the same inquiry at the same moment: exactly one succeeds');
    const winnerIsA = race[0].status === 200, win = wins[0].data;
    ok(win.lead.name === 'Zed Quokka' && win.lead.email === person.email && win.lead.phone === '613 555 0142' && /rear-ended/.test(win.lead.description) && win.lead.pricePaid === 49, 'the winner gets the name, email, phone and description');
    as(o3.jar); const balA = (await call('GET', A)).data.balance; const ledA = (await call('GET', `${A}/ledger`)).data.ledger;
    as(o4.jar); const balB = (await call('GET', B)).data.balance; const ledB = (await call('GET', `${B}/ledger`)).data.ledger;
    ok((winnerIsA ? balA === 151 && balB === 200 : balA === 200 && balB === 151) && ledA.filter((r) => r.type === 'unlock').length + ledB.filter((r) => r.type === 'unlock').length === 1, 'one charge of 49 credits, one unlock row, and the other firm paid nothing');
    const winJar = winnerIsA ? o3.jar : o4.jar, loseJar = winnerIsA ? o4.jar : o3.jar, winBase = winnerIsA ? A : B, loseBase = winnerIsA ? B : A;
    as(winJar);
    ok((await call('POST', `${winBase}/leads/${leadA.id}/unlock`)).status === 409 && (await call('GET', winBase)).data.balance === 151, 'a second click by the winner does not charge again (200 credits, one charge of 49)');
    ok((await call('GET', `${winBase}/unlocked`)).data.leads.length === 1 && (await call('GET', `${winBase}/board`)).data.leads.every((l) => l.id !== leadA.id), 'the inquiry is in the winner\'s unlocked list and gone from its board');
    as(loseJar);
    ok((await call('GET', `${loseBase}/board`)).data.leads.every((l) => l.id !== leadA.id) && (await call('GET', `${loseBase}/unlocked`)).data.leads.length === 0, 'it disappears for the other firm, which never gets the details');

    // bad leads: reported within the window, decided by the admin, refunded as credit once
    as(winJar);
    ok((await call('POST', `${winBase}/unlocked/${leadA.id}/report`, { reason: 'because' })).status === 422, 'a report needs one of the listed reasons');
    ok((await call('POST', `${winBase}/unlocked/${leadA.id}/report`, { reason: 'disconnected', note: 'rings out' })).status === 200 && (await call('POST', `${winBase}/unlocked/${leadA.id}/report`, { reason: 'fake' })).status === 409, 'a firm reports a bad inquiry, once');
    as(loseJar);
    ok((await call('POST', `${loseBase}/unlocked/${leadA.id}/report`, { reason: 'fake' })).status === 404, 'a firm cannot report an inquiry it did not unlock');
    as(adminJar);
    const reps = (await call('GET', '/api/admin/marketplace/reports')).data.reports;
    const rep = reps.find((r) => r.leadId === leadA.id);
    ok(rep && rep.reason === 'disconnected' && rep.pricePaid === 49 && (await mails('Bad inquiry reported')).length >= 1, 'the admin sees the report and is emailed');
    ok((await call('POST', `/api/admin/marketplace/reports/${rep.id}/decision`, { action: 'maybe' })).status === 422, 'a decision is approve or deny');
    ok((await call('POST', `/api/admin/marketplace/reports/${rep.id}/decision`, { action: 'approve', note: 'Number is disconnected' })).status === 200 && (await call('POST', `/api/admin/marketplace/reports/${rep.id}/decision`, { action: 'approve' })).status === 404, 'the admin refunds it, and a second decision does nothing');
    as(winJar);
    ok((await call('GET', winBase)).data.balance === 200 && (await call('GET', `${winBase}/ledger`)).data.ledger.filter((r) => r.type === 'refund').length === 1 && (await mails('Credits returned for inquiry')).length === 1, 'the 49 credits came back as credit, once, and the firm was emailed');
    as(winJar);
    ok((await call('GET', `${winBase}/unlocked`)).data.leads[0].report.status === 'approved', 'the firm sees the report was approved');

    // held inquiries: approve lists it (and starts its alerts), reject clears the details
    as(adminJar);
    ok((await call('POST', `/api/admin/marketplace/leads/${held.id}/decision`, { action: 'approve' })).status === 200 && (await call('POST', `/api/admin/marketplace/leads/${held.id}/decision`, { action: 'reject' })).status === 409, 'the admin approves a held inquiry, and it is no longer on hold');
    ok((await call('GET', '/api/admin/marketplace/leads?status=approved')).data.leads.some((l) => l.id === held.id), 'it is listed from then on');
    cookie = '';
    await call('POST', '/api/marketplace/inquiries', { ...person, email: `mk-held2-${run}@example.com`, practiceArea: 'family', description: 'My ex threatened to kill me last week and I need a lawyer about a protection order.' }, mkIp());
    as(adminJar);
    const held2 = (await call('GET', '/api/admin/marketplace/leads?status=held')).data.leads.find((l) => l.details?.email === `mk-held2-${run}@example.com`);
    ok((await call('POST', `/api/admin/marketplace/leads/${held2.id}/decision`, { action: 'reject' })).status === 200 && (await call('GET', '/api/admin/marketplace/leads?status=rejected')).data.leads.find((l) => l.id === held2.id).details === null, 'the admin rejects one: its details are cleared');

    // price drops after the full-price hours, and an inquiry expires (fractions of a day make this testable)
    ok((await call('PUT', '/api/admin/marketplace/config', { fullHours: 0.0005, expiryDays: 0.00025, headStartMinutes: 0 })).status === 200, 'the admin sets a short price schedule for the test (and no head start, so the firm that happens to win the race above is not kept waiting)');
    cookie = '';
    await call('POST', '/api/marketplace/inquiries', { ...person, email: `mk-decay-${run}@example.com`, description: 'A dog bit my leg at the park yesterday and I would like advice about what I can claim.' }, mkIp());
    as(winJar);
    const early = (await call('GET', `${winBase}/board`)).data.leads.find((l) => l.summary.includes('a dog bite'));
    await sleepMs(3000);
    const later = (await call('GET', `${winBase}/board`)).data.leads.find((l) => l.summary.includes('a dog bite'));
    ok(early && later && later.priceTier === 'discount' && later.price === 29, 'after the full-price hours the price drops (49 becomes 29)');
    await sleepMs(20000);
    await tick();
    ok(!(await call('GET', `${winBase}/board`)).data.leads.some((l) => l.summary.includes('a dog bite')) && (await call('POST', `${winBase}/leads/${later.id}/unlock`)).status === 409, 'an expired inquiry is never shown and cannot be unlocked');
    as(adminJar);
    ok((await call('GET', '/api/admin/marketplace/leads?status=expired')).data.leads.some((l) => l.id === later.id && l.details === null), 'an expired inquiry is marked expired and its details are cleared');
    await call('PUT', '/api/admin/marketplace/config', { fullHours: 48, expiryDays: 7, headStartMinutes: 20 });

    // the admin's view: money adds up, the ledger is complete, and a firm can only see its own
    const ov = (await call('GET', '/api/admin/marketplace')).data;
    ok(ov.stats.unlocks === 1 && ov.stats.creditsSold === 49 && ov.stats.creditsRefunded === 49 && ov.stats.netRevenue === 0 && ov.stats.topUps === 50, 'the overview adds up: 49 sold, 49 refunded, 50 topped up');
    const led = (await call('GET', '/api/admin/marketplace/ledger')).data.ledger;
    const sum = (slug) => led.filter((r) => r.firmSlug === slug).reduce((n, r) => n + r.amount, 0);
    as(o3.jar); const finalA = (await call('GET', A)).data.balance; as(o4.jar); const finalB = (await call('GET', B)).data.balance;
    ok(sum(MA) === finalA && sum(MB) === finalB, 'each firm\'s balance is exactly the sum of its ledger rows');
    ok((await call('GET', `${A}/ledger`)).status === 403, 'a firm cannot read another firm\'s ledger');

    // put everything back
    as(adminJar);
    for (const slug of [MA, MB]) await call('DELETE', `/api/admin/firms/${slug}/verification?reason=smoke`);
    await call('PATCH', `/api/admin/firms/${MA}`, { featured: !!origA.featured }); await call('PATCH', `/api/admin/firms/${MB}`, { featured: !!origB.featured });
    await call('PUT', '/api/admin/marketplace/config', { open: false });
    cookie = '';
    ok((await call('GET', '/api/marketplace/status')).data.open === false, 'the admin closes it again');
  }

  // enquiry flood limit per requester address (the 16th within an hour is refused)
  cookie = '';
  const floodIp = { 'cf-connecting-ip': `198.18.0.${1 + Math.floor(Math.random() * 250)}` };
  const codes = [];
  for (let i = 0; i < 16; i++) codes.push((await call('POST', '/api/leads', { name: 'Bot', email: `bot${i}-${run}@example.com`, message: 'hello' }, floodIp)).status);
  ok(codes.slice(0, 15).every((c) => c === 201) && codes[15] === 429, 'a requester address is limited to 15 enquiries an hour');

  // sign out everywhere, and disabling a person
  const o3email = `owner3-${run}@example.com`;
  const s1 = await signUp(o3email), s2 = await signUp(o3email);
  ok(s1 && s2 && s1.jar !== s2.jar, 'the same person can be signed in on two devices');
  as(s1.jar);
  ok((await call('GET', '/api/account/me')).status === 200, 'the first device is signed in');
  ok((await call('POST', '/api/auth/logout-all')).status === 200, 'sign out everywhere');
  as(s1.jar);
  ok((await call('GET', '/api/account/me')).status === 401, 'the first device is signed out');
  as(s2.jar);
  ok((await call('GET', '/api/account/me')).status === 401, 'the second device is signed out too');
  const o4email = `owner4-${run}@example.com`;
  const d1 = await signUp(o4email);
  as(adminJar);
  const person = (await call('GET', `/api/admin/users?q=${encodeURIComponent(o4email)}`)).data.users[0];
  ok(person && person.email === o4email && person.disabled === false, 'the admin finds the person');
  ok((await call('PATCH', `/api/admin/users/${person.id}`, { disabled: true })).status === 200, 'the admin disables the person');
  as(d1.jar);
  ok((await call('GET', '/api/account/me')).status === 401, 'a disabled person is signed out at once');
  ok((await signUp(o4email)) === null, 'a disabled person cannot sign in again');
  as(adminJar);
  ok((await call('PATCH', `/api/admin/users/${person.id}`, { disabled: false })).status === 200, 'the admin can enable them again');
  ok((await call('PATCH', '/api/admin/users/1', { disabled: 'yes' })).status === 422, 'disable needs true or false');
  ok((await signUp(o4email)) !== null, 'an enabled person signs in again');
  as(o1.jar);
  ok((await call('GET', '/api/admin/users')).status === 403, 'owners cannot list people');
  ok((await call('POST', '/api/admin/backup')).status === 403, 'owners cannot run backups');

  // backups and nightly housekeeping
  as(adminJar);
  const bk = await call('POST', '/api/admin/backup');
  ok(bk.status === 200 && bk.data.rows.firms >= 370 && bk.data.rows.users >= 1 && 'firm_images' in bk.data.rows, 'the admin can back up now (picture records included)');
  ok(!!(await call('GET', '/api/admin/stats')).data.lastBackupAt, 'the overview shows when the last backup ran');
  cookie = '';
  const cron = await fetch(BASE + '/__scheduled?cron=17+7+*+*+*', { signal: AbortSignal.timeout(30000) });
  ok(cron.status === 200, 'the nightly job can be triggered');
  ok((await fetch(BASE + '/__scheduled?cron=*%2F15+*+*+*+*', { signal: AbortSignal.timeout(30000) })).status === 200, 'the every-15-minutes blog finder can be triggered');
  as(adminJar);
  let nightlyDone = false;
  for (let i = 0; i < 20 && !nightlyDone; i++) {
    const acts = (await call('GET', '/api/admin/audit?limit=30')).data.entries.map((e) => e.action);
    nightlyDone = acts.includes('housekeeping.ok') && acts.includes('backup.ok');
    if (!nightlyDone) await new Promise((r) => setTimeout(r, 500));
  }
  ok(nightlyDone, 'the nightly job ran housekeeping and a backup without errors');

  // Google Search Console: the site submits the sitemap and asks Google about pages (against a fake Google on this computer)
  const devVars = existsSync('.dev.vars') ? readFileSync('.dev.vars', 'utf8') : '';
  const pubB64 = /GSC_TEST_PUBLIC_KEY_B64=(\S+)/.exec(devVars)?.[1];
  if (!pubB64) console.log('SKIP  Search Console checks (run node scripts/gen-test-gsc.mjs first)');
  else {
    const pub = createPublicKey(Buffer.from(pubB64, 'base64').toString());
    const g = { tokens: 0, jwtOk: null, sitemapPuts: [], inspected: [], mode: 'ok', auth: [] };
    const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const google = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (req.url === '/token') {
          const jwt = new URLSearchParams(raw).get('assertion') || '';
          const [h64, c64, sig] = jwt.split('.');
          try {
            const head = JSON.parse(Buffer.from(h64, 'base64url')); const claims = JSON.parse(Buffer.from(c64, 'base64url'));
            const v = createVerify('RSA-SHA256'); v.update(`${h64}.${c64}`);
            g.jwtOk = head.alg === 'RS256' && claims.iss === 'lawdb-search@smoke-test.iam.gserviceaccount.com' && claims.scope === 'https://www.googleapis.com/auth/webmasters' && claims.aud === 'http://127.0.0.1:8798/token' && claims.exp - claims.iat === 3600 && v.verify(pub, Buffer.from(sig, 'base64url')) && new URLSearchParams(raw).get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer';
          } catch { g.jwtOk = false; }
          if (!g.jwtOk) return json(res, 400, { error: 'invalid_grant' });
          g.tokens++;
          return json(res, 200, { access_token: 'tok-123', expires_in: 3600 });
        }
        g.auth.push(req.headers.authorization);
        if (req.headers.authorization !== 'Bearer tok-123') return json(res, 401, { error: { message: 'no token' } });
        if (req.method === 'GET' && req.url === '/webmasters/v3/sites') return json(res, 200, { siteEntry: [{ siteUrl: 'https://other.example/', permissionLevel: 'siteOwner' }, { siteUrl: 'sc-domain:lawdb.ca', permissionLevel: 'siteOwner' }] });
        const sm = /^\/webmasters\/v3\/sites\/([^/]+)\/sitemaps\/([^/]+)$/.exec(req.url);
        if (sm && req.method === 'PUT') { g.sitemapPuts.push([decodeURIComponent(sm[1]), decodeURIComponent(sm[2])]); res.writeHead(204); return res.end(); }
        if (sm && req.method === 'GET') return json(res, 200, { lastSubmitted: '2026-10-14T07:37:00Z', lastDownloaded: '2026-10-14T07:38:00Z', isPending: false, errors: '0', warnings: '2', contents: [{ type: 'web', submitted: '610', indexed: '0' }] });
        if (req.method === 'POST' && req.url === '/v1/urlInspection/index:inspect') {
          const body = JSON.parse(raw);
          g.inspected.push(body);
          if (g.mode === 'forbidden') return json(res, 403, { error: { message: 'User does not have sufficient permission' } });
          const u = body.inspectionUrl;
          const result = /find-lawyers/.test(u) ? { verdict: 'PASS', coverageState: 'Submitted and indexed', indexingState: 'INDEXING_ALLOWED', lastCrawlTime: '2026-10-10T12:00:00Z', googleCanonical: u }
            : /achkar/.test(u) ? { verdict: 'NEUTRAL', coverageState: 'Crawled - currently not indexed' }
            : { verdict: 'NEUTRAL', coverageState: 'Discovered - currently not indexed' };
          return json(res, 200, { inspectionResult: { indexStatusResult: result } });
        }
        json(res, 404, { error: { message: 'nope' } });
      });
    });
    await new Promise((r, rej) => { google.once('error', rej); google.listen(8798, '127.0.0.1', r); });

    cookie = '';
    ok((await call('GET', '/api/admin/search')).status === 401 && (await call('POST', '/api/admin/search/run', {})).status === 401, 'Search Console tools need an admin sign-in');
    as(o1.jar);
    ok((await call('GET', '/api/admin/search')).status === 403 && (await call('POST', '/api/admin/search/run', {})).status === 403 && (await call('POST', '/api/admin/search/inspect', { url: '/' })).status === 403, 'owners cannot use the Search Console tools');
    as(adminJar);
    const before = (await call('GET', '/api/admin/search')).data;
    ok(before.connected === true && before.clientEmail === 'lawdb-search@smoke-test.iam.gserviceaccount.com' && before.pagesChecked === 0 && before.sitemapPages > 500, 'the admin sees that Google is connected and how many pages the sitemap lists');
    ok(!JSON.stringify(before).includes('PRIVATE KEY'), 'the key never appears in an API reply');

    const run1 = await call('POST', '/api/admin/search/run', { part: 'all' });
    ok(run1.status === 200 && run1.data.ok === true && run1.data.inspect.checked === 40 && run1.data.inspect.failed === 0, 'a run sends the sitemap and checks 40 pages');
    ok(g.jwtOk === true && g.tokens === 1, 'the sign-in request to Google is a correctly signed token request');
    ok(g.sitemapPuts.length === 4 && g.sitemapPuts[1][1] === 'https://lawdb.ca/sitemap-news.xml' && g.sitemapPuts[2][1] === 'https://lawdb.ca/sitemap-firms.xml' && g.sitemapPuts[3][1] === 'https://lawdb.ca/sitemap-jobs.xml' && g.sitemapPuts[0][0] === 'sc-domain:lawdb.ca' && g.sitemapPuts[0][1] === 'https://lawdb.ca/sitemap.xml', 'the sitemap is submitted for the right property (found automatically)');
    ok(g.auth.every((a) => a === 'Bearer tok-123') && g.inspected.every((b) => b.siteUrl === 'sc-domain:lawdb.ca' && /^https:\/\/lawdb\.ca\//.test(b.inspectionUrl)), 'every call carries the token and names lawdb.ca pages');
    const first = g.inspected.map((b) => b.inspectionUrl);
    ok(['/', '/find-lawyers', '/news', '/for-firms'].every((p) => first.includes('https://lawdb.ca' + p)) && new Set(first).size === 40, 'the key pages are always checked, with no repeats');
    const sum1 = run1.data.summary;
    ok(sum1.pagesChecked === 40 && sum1.onGoogle === 1 && sum1.states.some((s) => s.state === 'Submitted and indexed' && s.n === 1) && sum1.notOnGoogle === 39 && sum1.problems.length === 25 && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(sum1.sitemap.at) && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(sum1.sitemap.lastDownloaded) && sum1.sitemap.warnings === 2 && sum1.sitemap.submitted === 610, 'the answers are stored and summarised: what is on Google, what is not, and the sitemap status');
    g.inspected.length = 0;
    const run2 = await call('POST', '/api/admin/search/run', { part: 'inspect' });
    const second = g.inspected.map((b) => b.inspectionUrl).filter((u) => !['/', '/find-lawyers', '/news', '/for-firms'].includes(new URL(u).pathname));
    ok(run2.data.ok && second.length === 36 && !second.some((u) => first.includes(u)), 'the next run moves on to different pages');
    ok(run2.data.summary.pagesChecked === 76 && g.sitemapPuts.length === 4, 'pages build up over runs; an inspect-only run does not resend the sitemap');
    ok((await call('POST', '/api/admin/search/run', { part: 'nonsense' })).status === 422, 'an unknown part is refused');

    const one = await call('POST', '/api/admin/search/inspect', { url: '/find-lawyers' });
    ok(one.status === 200 && one.data.page.verdict === 'PASS' && one.data.page.url === 'https://lawdb.ca/find-lawyers' && one.data.page.lastCrawlAt === '2026-10-10 12:00:00', 'one page can be checked on its own');
    ok((await call('POST', '/api/admin/search/inspect', { url: 'https://evil.example/x' })).status === 422 && (await call('POST', '/api/admin/search/inspect', { url: 'javascript:alert(1)' })).status === 422, 'only lawdb.ca pages can be checked');

    // Google refuses (the service account was not added in Search Console): one clear message, and it stops at once
    g.mode = 'forbidden'; g.inspected.length = 0;
    const bad = await call('POST', '/api/admin/search/run', { part: 'inspect' });
    ok(bad.status === 200 && bad.data.ok === false && /403/.test(bad.data.error) && /added as a user/.test(bad.data.error) && g.inspected.length <= 5, 'a refusal is explained and the run stops within the first few pages');
    ok((await call('GET', '/api/admin/search')).data.lastRun.ok === false, 'the admin screen shows the last run failed');
    g.mode = 'ok';

    // the nightly Search Console cron
    cookie = '';
    const cron2 = await fetch(BASE + '/__scheduled?cron=37+7+*+*+*', { signal: AbortSignal.timeout(60000) });
    ok(cron2.status === 200, 'the Search Console cron can be triggered');
    as(adminJar);
    let searchDone = false;
    for (let i = 0; i < 40 && !searchDone; i++) {
      searchDone = (await call('GET', '/api/admin/audit?limit=10')).data.entries.some((e) => e.action === 'search.ok');
      if (!searchDone) await new Promise((r) => setTimeout(r, 500));
    }
    ok(searchDone && g.sitemapPuts.length === 8, 'the nightly run sent the sitemap and recorded success');
    google.close();
  }

  // following firms, saving stories, and the feed
  {
    const F = 'daniel-brown-law-llp';
    cookie = '';
    const anon = await call('GET', `/api/social/status?slugs=${F},torys-llp&posts=1`);
    ok(anon.status === 200 && anon.data.signedIn === false && anon.data.follows[F].following === false && !('followers' in anon.data.follows[F]), 'the status says nobody is signed in, and gives out no follower count');
    ok((await call('POST', '/api/account/follow', { slug: F })).status === 401 && (await call('GET', '/api/account/feed')).status === 401 && (await call('GET', '/api/account/following')).status === 401 && (await call('POST', '/api/account/saved', { postId: 1 })).status === 401, 'following, the feed and saving need sign-in');
    as(adminJar);
    await call('PATCH', `/api/admin/firms/${F}/feed`, { enabled: true });
    as(o1.jar);
    const f1 = await call('POST', '/api/account/follow', { slug: F });
    ok(f1.status === 200 && f1.data.following === true && !('followers' in f1.data), 'a signed-in person can follow a firm (and no follower count comes back)');
    ok((await call('POST', '/api/account/follow', { slug: F })).data.following === true && (await call('GET', '/api/account/following')).data.firms.filter((x) => x.slug === F).length === 1, 'following twice counts once');
    ok((await call('POST', '/api/account/follow', { slug: 'no-such-firm' })).status === 404 && (await call('POST', '/api/account/follow', { slug: '../x' })).status === 422 && (await call('POST', '/api/account/follow', {})).status === 422, 'unknown firms and odd names are refused');
    as(o2.jar);
    ok((await call('POST', '/api/account/follow', { slug: 'torys-llp' })).data.following === true && (await call('POST', '/api/account/follow', { slug: F })).data.following === true, 'a second person follows too');
    ok((await call('GET', '/api/account/following')).data.firms.map((f) => f.slug).sort().join() === `${F},torys-llp`.split(',').sort().join(), 'each person sees their own follows');
    as(o1.jar);
    ok(isDeepStrictEqual((await call('GET', '/api/account/following')).data.firms.map((f) => f.slug), [F]), 'and not other people\'s');
    const st = await call('GET', `/api/social/status?slugs=${F},torys-llp`);
    ok(st.data.signedIn && st.data.follows[F].following && st.data.follows['torys-llp'].following === false && !('followers' in st.data.follows[F]) && !('followers' in st.data.follows['torys-llp']), 'the buttons know who follows what, and no totals are given out');
    const net = await call('GET', '/api/account/network');
    ok(net.status === 200 && net.data.following.length === 1 && net.data.following[0].slug === F && !('followers' in net.data.following[0]) && net.data.suggestions.length > 0 && net.data.suggestions.length <= 12 && !net.data.suggestions.some((x) => x.slug === F), 'My network lists the firms you follow and suggests others');
    ok(net.data.suggestions[0].why === 'In Toronto' && net.data.suggestions.every((x) => x.slug && x.name && x.city && !('followers' in x)), 'suggestions start with firms in the same city as one you follow');
    const nt = await call('GET', '/api/account/notifications');
    ok(nt.status === 200 && Number.isInteger(nt.data.unseen) && nt.data.unseen >= 0 && nt.data.unseen <= 99, 'the feed dot reads how many new stories there are');
    ok((await call('POST', '/api/account/feed/seen', {})).status === 200 && (await call('GET', '/api/account/notifications')).data.unseen === 0, 'opening the feed clears the dot');
    cookie = '';
    ok((await call('GET', '/api/account/network')).status === 401 && (await call('GET', '/api/account/notifications')).status === 401 && (await call('POST', '/api/account/feed/seen', {})).status === 401, 'network and notifications need sign-in');
    as(o1.jar);
    const fd = await call('GET', '/api/account/feed');
    ok(fd.status === 200 && fd.data.stories.length >= 3 && fd.data.stories.every((x) => x.firm.slug === F && new RegExp(`^/news/${F}/[a-z0-9-]+-\\d+$`).test(x.href)), 'the feed holds the followed firm\'s stories, each with its own page address');
    const sid = fd.data.stories[0].id;
    ok((await call('POST', '/api/account/saved', { postId: sid })).data.saved === true && (await call('POST', '/api/account/saved', { postId: sid })).status === 200, 'a story can be saved (saving twice is fine)');
    ok((await call('GET', '/api/account/saved')).data.stories.some((x) => x.id === sid && x.saved) && (await call('GET', '/api/account/feed')).data.stories.find((x) => x.id === sid).saved === true && (await call('GET', `/api/social/status?posts=${sid}`)).data.saved[sid] === true, 'saved stories are listed and marked everywhere');
    as(o2.jar);
    ok((await call('GET', '/api/account/saved')).data.stories.length === 0, 'saved stories are private');
    as(o1.jar);
    ok((await call('POST', '/api/account/saved', { postId: 99999999 })).status === 404 && (await call('POST', '/api/account/saved', { postId: 'x' })).status === 422, 'unknown stories and odd input are refused');
    ok((await call('DELETE', `/api/account/saved/${sid}`)).data.saved === false && (await call('GET', '/api/account/saved')).data.stories.length === 0, 'a saved story can be removed');
    ok((await call('DELETE', `/api/account/follow/${F}`)).data.following === false && (await call('GET', '/api/account/feed')).data.stories.length === 0, 'unfollowing empties the feed');
    ok((await call('POST', '/api/account/follow', { slug: F }, { origin: 'https://evil.example' })).status === 403, 'follow actions from other sites are refused');
    cookie = '';
    const fp = await getRaw(await firmAt('torys-llp'));
    ok(fp.headers.get('x-lawdb-source') === 'database' && fp.text.includes('data-follow="torys-llp"') && fp.text.includes('<script src="/follow.js" defer></script>'), 'a firm page carries the Follow button');
    // Book a call: locked until a firm is Featured and has a booking link
    ok(fp.text.includes('class="li-btn li-book li-book-off"') && fp.text.includes('Book a call'), 'every firm page has a greyed-out Book a call button until the firm is Featured and has a booking link');
    as(adminJar);
    ok((await call('PATCH', '/api/admin/firms/torys-llp', { bookingUrl: 'http://calendly.com/torys' })).status === 422 && (await call('PATCH', '/api/admin/firms/torys-llp', { bookingUrl: 'javascript:alert(1)' })).status === 422, 'a booking link must be an https address');
    ok((await call('PATCH', '/api/admin/firms/torys-llp', { bookingUrl: 'https://calendly.com/torys/30min?month=2020-01&utm_source=x' })).status === 200, 'an admin can add a booking link');
    cookie = '';
    // Booking is a Featured benefit: the link is saved, but the button stays locked (and the link is not in the page) until the firm is Featured
    const bkLocked = (await getRaw(await firmAt('torys-llp'))).text;
    ok(bkLocked.includes('class="li-btn li-book li-book-off"') && !bkLocked.includes('li-book-tag') && bkLocked.includes('opened any call times yet') && !bkLocked.includes('calendly.com/torys'), 'with a booking link saved, the button stays greyed out (no padlock, no Featured tag) on a firm that is not Featured, and the link is not in the page');
    as(adminJar);
    await call('PATCH', '/api/admin/firms/torys-llp', { featured: true });
    cookie = '';
    const bk = (await getRaw(await firmAt('torys-llp'))).text;
    ok(bk.includes('class="li-btn li-book" href="https://calendly.com/torys/30min"') && !bk.includes('class="li-btn li-book li-book-off"') && bk.includes('rel="noopener nofollow"'), 'once the firm is Featured the saved link goes live: the button is active and opens it in a new tab, with the month and tracking parts dropped');
    as(adminJar);
    await call('PATCH', '/api/admin/firms/torys-llp', { featured: false });
    cookie = '';
    ok((await getRaw(await firmAt('torys-llp'))).text.includes('class="li-btn li-book li-book-off"'), 'and it locks again when the firm stops being Featured');
    as(adminJar);
    ok((await call('PATCH', '/api/admin/firms/torys-llp', { bookingUrl: '' })).status === 200, 'the booking link can be removed');
    cookie = '';
    ok((await getRaw(await firmAt('torys-llp'))).text.includes('class="li-btn li-book li-book-off"'), 'removing it leaves the button locked');
    const jsf = await getRaw('/follow.js');
    ok(jsf.status === 200 && /javascript/.test(jsf.headers.get('content-type') || '') && !/eval\(|document\.write|innerHTML/.test(jsf.text), 'the Follow script is plain and never builds markup from data');
    const nw = (await getRaw('/news')).text;
    ok(nw.includes(`data-follow="${F}"`) && /data-save="\d+"/.test(nw) && nw.includes('/follow.js'), 'LawDB News cards carry Follow and Save');
    const sp = (await getRaw(fd.data.stories[0].href)).text;
    ok(sp.includes(`data-follow="${F}"`) && sp.includes(`data-save="${sid}"`), 'story pages carry Follow and Save');
    // limits: a new person cannot follow endlessly
    const robot = await signUp(`social-${run}@example.com`, freshIp());
    as(adminJar);
    const many = (await call('GET', '/api/admin/firms?limit=100')).data.firms.map((x) => x.slug).filter((x) => x !== F).slice(0, 62);
    as(robot.jar);
    let okCount = 0; let limited = 0;
    for (const slug of many) { const r = await call('POST', '/api/account/follow', { slug }); if (r.status === 200) okCount++; else if (r.status === 429) limited++; }
    ok(okCount === 60 && limited === many.length - 60, 'following is limited to 60 new firms an hour per person');
  }

  // Continue with Google / LinkedIn, the welcome email, and the profile (a pretend provider plays Google and LinkedIn on this computer)
  if (/GOOGLE_CLIENT_ID=/.test(devVars)) {
    const codes = new Map();
    const provider = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
        if (req.url === '/pic.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(makePng(200, 200, 77)); }
        if (req.url === '/pic.bad') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end('this is only text, not a picture, long enough to look like a file'); }
        const m = /^\/(google|linkedin)\/(token|userinfo)$/.exec(req.url);
        if (!m) return send(404, {});
        if (m[2] === 'token') {
          const f = new URLSearchParams(raw); const rec = codes.get(f.get('code'));
          const sha = createHash('sha256').update(f.get('code_verifier') || '').digest('base64url');
          if (!rec || rec.used || f.get('client_secret') !== (m[1] === 'google' ? 'test-google-secret' : 'test-li-secret') || f.get('client_id') !== (m[1] === 'google' ? 'test-google-id' : 'test-li-id') || (rec.challenge ? sha !== rec.challenge : f.has('code_verifier')) || f.get('redirect_uri') !== `${BASE}/api/auth/${m[1]}/callback` || f.get('grant_type') !== 'authorization_code') return send(400, { error: 'invalid_grant' });
          rec.used = true; return send(200, { access_token: 'at-' + f.get('code') });
        }
        const rec = codes.get((req.headers.authorization || '').replace('Bearer at-', ''));
        return rec ? send(200, { sub: 'sub-' + rec.email, email: rec.email, email_verified: rec.verified, name: rec.name, picture: rec.picture }) : send(401, {});
      });
    });
    await new Promise((r, rej) => { provider.once('error', rej); provider.listen(8797, '127.0.0.1', r); });
    let seq = 0;
    // go through the whole dance: start -> (provider) -> callback; returns the callback response
    const dance = async (key, who, { state, code } = {}) => {
      const start = await fetch(`${BASE}/api/auth/${key}/start`, { redirect: 'manual' });
      const loc = new URL(start.headers.get('location'));
      const id = `c${++seq}`;
      codes.set(id, { email: who.email, verified: who.verified !== false, name: who.name || '', picture: who.picture, challenge: loc.searchParams.get('code_challenge') });
      const cb = await fetch(`${BASE}/api/auth/${key}/callback?code=${code ?? id}&state=${state ?? loc.searchParams.get('state')}`, { redirect: 'manual' });
      return { start, loc, cb, state: loc.searchParams.get('state'), code: id };
    };
    const sessionOf = (cb) => (cb.headers.get('set-cookie') || '').split(';')[0];

    cookie = '';
    ok(isDeepStrictEqual((await call('GET', '/api/auth/providers')).data, { google: true, linkedin: true }), 'the sign-in page can tell which providers are switched on');
    cookie = '';
    ok((await call('GET', '/api/admin/signin-check')).status === 401, 'the sign-in check is for admins only');
    as(adminJar);
    const sc = await call('GET', '/api/admin/signin-check');
    const scLi = sc.data.providers.find((x) => x.key === 'linkedin');
    ok(sc.status === 200 && scLi.configured && scLi.clientId === 'test-li-id' && scLi.redirectUri === `${BASE}/api/auth/linkedin/callback` && scLi.scope === 'openid profile email' && scLi.pkce === false && sc.data.providers.find((x) => x.key === 'google').pkce === true, 'the admin sign-in check shows what LawDB sends to each provider');
    ok(!JSON.stringify(sc.data).includes('test-li-secret') && !JSON.stringify(sc.data).includes('test-google-secret'), 'the sign-in check never shows a secret');
    cookie = '';
    const g1 = await dance('google', { email: `oauth-${run}@example.com`, name: 'Olivia Oauth' });
    ok(g1.start.status === 302 && g1.loc.origin === 'http://127.0.0.1:8797' && g1.loc.searchParams.get('response_type') === 'code' && g1.loc.searchParams.get('client_id') === 'test-google-id' && g1.loc.searchParams.get('redirect_uri') === `${BASE}/api/auth/google/callback` && /openid/.test(g1.loc.searchParams.get('scope')) && g1.loc.searchParams.get('code_challenge_method') === 'S256' && /^[0-9a-f]{64}$/.test(g1.state) && g1.loc.searchParams.get('prompt') === 'select_account', 'Continue with Google sends the person to Google with a one-time state and a PKCE challenge');
    ok(g1.cb.status === 302 && g1.cb.headers.get('location') === `${BASE}/account/` && /lawdb_session=[0-9a-f]{64}/.test(g1.cb.headers.get('set-cookie') || '') && /HttpOnly/.test(g1.cb.headers.get('set-cookie')), 'coming back from Google creates the account and signs the person in');
    cookie = sessionOf(g1.cb);
    const me1 = (await call('GET', '/api/account/me')).data;
    ok(me1.user.email === `oauth-${run}@example.com` && me1.user.name === 'Olivia Oauth' && me1.user.role === 'member', 'the account carries the e-mail and name Google verified, as a plain member');
    cookie = '';
    // the welcome email: once
    as(adminJar);
    const welcomes = async () => { as(adminJar); return (await call('GET', '/api/admin/audit?limit=200')).data.entries.filter((e) => e.action === 'mail.dev' && e.entity_id === `oauth-${run}@example.com` && e.detail?.subject === 'Welcome to LawDB: your member account is active').length; };
    ok((await welcomes()) === 1, 'a new member gets the welcome email');
    cookie = '';
    const g2 = await dance('google', { email: `oauth-${run}@example.com`, name: 'Olivia Oauth' });
    const w2 = await welcomes(); cookie = '';
    ok(g2.cb.status === 302 && g2.cb.headers.get('location') === `${BASE}/account/` && w2 === 1, 'signing in again does not send it again');
    // the same person through LinkedIn lands in the same account
    const l1 = await dance('linkedin', { email: `oauth-${run}@example.com`, name: 'Olivia Oauth' });
    cookie = sessionOf(l1.cb);
    ok(l1.cb.status === 302 && l1.loc.searchParams.get('client_id') === 'test-li-id' && !l1.loc.searchParams.has('code_challenge') && l1.loc.searchParams.get('redirect_uri') === `${BASE}/api/auth/linkedin/callback` && l1.loc.searchParams.get('scope') === 'openid profile email' && (await call('GET', '/api/account/me')).data.user.email === `oauth-${run}@example.com`, 'LinkedIn signs the same person into the same account (matched by verified e-mail)');
    // profile
    ok((await call('PATCH', '/api/account/profile', { name: 'Olivia O.', kind: 'lawyer' })).data.profile.kind === 'lawyer' && (await call('GET', '/api/account/me')).data.user.name === 'Olivia O.', 'a profile (name and who you are) can be saved');
    ok((await call('PATCH', '/api/account/profile', { kind: 'wizard' })).status === 422 && (await call('PATCH', '/api/account/profile', { name: '<b>x</b>' })).status === 422 && (await call('PATCH', '/api/account/profile', {})).status === 422, 'odd profile input is refused');
    // the welcome steps (name, location, most recent job, what brings you here)
    const cs = await call('GET', '/api/cities');
    ok(cs.status === 200 && cs.data.cities.length > 5 && cs.data.cities.every((c) => c.city && c.province && c.firms > 0), 'the welcome steps can suggest the cities LawDB lists (no sign-in needed)');
    ok((await call('GET', '/api/account/me')).data.user.onboarded === false, 'a brand-new member has not finished the welcome steps');
    const city0 = cs.data.cities[0];
    const done = await call('PATCH', '/api/account/profile', { name: 'Olivia Oauth', city: city0.city, province: city0.province, jobTitle: 'Associate Lawyer', employer: 'Test LLP', goal: 'clients', complete: true });
    const prof = (await call('GET', '/api/account/me')).data.user;
    ok(done.status === 200 && prof.onboarded === true && prof.city === city0.city && prof.province === city0.province && prof.jobTitle === 'Associate Lawyer' && prof.employer === 'Test LLP' && prof.goal === 'clients' && prof.kind === 'lawyer', 'finishing the welcome steps saves everything and marks the member as set up');
    ok((await call('PATCH', '/api/account/profile', { goal: 'rich' })).status === 422 && (await call('PATCH', '/api/account/profile', { province: 'ZZ' })).status === 422 && (await call('PATCH', '/api/account/profile', { jobTitle: '<script>' })).status === 422, 'odd answers in the welcome steps are refused');
    ok((await call('PATCH', '/api/account/profile', { jobTitle: '', employer: '' })).status === 200 && (await call('GET', '/api/account/me')).data.user.onboarded === true, 'optional answers can be cleared and the member stays set up');
    // the Jobs answers (migration 0058 lets the database hold them)
    const seeker = await call('PATCH', '/api/account/profile', { goal: 'jobs' });
    const hirer = await call('PATCH', '/api/account/profile', { goal: 'hiring' });
    ok(seeker.status === 200 && seeker.data.profile.goal === 'jobs' && seeker.data.profile.kind === 'other' && hirer.status === 200 && hirer.data.profile.goal === 'hiring' && hirer.data.profile.kind === 'lawyer', 'the welcome step accepts "looking for a job in law" and "my firm is hiring"');
    await call('PATCH', '/api/account/profile', { goal: 'clients' });
    // profile photo
    const face = makePng(120, 120, 90);
    ok((await call('GET', '/api/account/me')).data.user.avatar === '' && (await fetch(BASE + '/api/account/avatar', { headers: { cookie } })).status === 404, 'a new member has no profile photo');
    ok((await rawCall('PUT', '/api/account/avatar', Buffer.from('not a picture, just text, long enough to pass the size check'), 'image/png')).status === 415, 'a file that is not a picture is refused');
    ok((await rawCall('PUT', '/api/account/avatar', makePng(20, 20), 'image/png')).status === 422, 'a tiny picture is refused');
    const av1 = await rawCall('PUT', '/api/account/avatar', face, 'image/png');
    ok(av1.status === 200 && /^\/api\/account\/avatar\?v=\d+$/.test(av1.data.profile.avatar) && (await call('GET', '/api/account/me')).data.user.avatar === av1.data.profile.avatar, 'a member can add a profile photo');
    const avGet = await fetch(BASE + '/api/account/avatar', { headers: { cookie } });
    ok(avGet.status === 200 && avGet.headers.get('content-type') === 'image/png' && avGet.headers.get('x-content-type-options') === 'nosniff' && Buffer.from(await avGet.arrayBuffer()).equals(face), 'the photo comes back byte for byte, served safely');
    const av2 = await rawCall('PUT', '/api/account/avatar', makePng(200, 200, 40), 'image/png');
    ok(av2.status === 200 && av2.data.profile.avatar !== av1.data.profile.avatar, 'changing the photo replaces it');
    ok((await rawCall('PUT', '/api/account/avatar', Buffer.alloc(700 * 1024, 1), 'image/png')).status === 413, 'a photo over 600 KB is refused');
    // cover photo
    const wide = makePng(900, 300, 70);
    ok((await call('GET', '/api/account/me')).data.user.cover === '' && (await fetch(BASE + '/api/account/cover', { headers: { cookie } })).status === 404, 'a new member has no cover photo');
    ok((await rawCall('PUT', '/api/account/cover', makePng(300, 100), 'image/png')).status === 422 && (await rawCall('PUT', '/api/account/cover', Buffer.from('plain text, definitely not a picture at all, padded out'), 'image/png')).status === 415, 'a small cover or a non-picture is refused');
    const cv1 = await rawCall('PUT', '/api/account/cover', wide, 'image/png');
    ok(cv1.status === 200 && /^\/api\/account\/cover\?v=\d+$/.test(cv1.data.profile.cover) && (await call('GET', '/api/account/me')).data.user.cover === cv1.data.profile.cover, 'a member can add a cover photo');
    const cvGet = await fetch(BASE + '/api/account/cover', { headers: { cookie } });
    ok(cvGet.status === 200 && cvGet.headers.get('content-type') === 'image/png' && cvGet.headers.get('x-content-type-options') === 'nosniff' && Buffer.from(await cvGet.arrayBuffer()).equals(wide), 'the cover comes back byte for byte, served safely');
    ok((await rawCall('PUT', '/api/account/cover', Buffer.alloc(1000 * 1024, 1), 'image/png')).status === 413, 'a cover over 900 KB is refused');
    const photoStill = (await call('GET', '/api/account/me')).data.user;
    ok(photoStill.avatar && photoStill.cover, 'photo and cover are kept apart');
    const cvDel = await call('DELETE', '/api/account/cover');
    ok(cvDel.status === 200 && cvDel.data.profile.cover === '' && cvDel.data.profile.avatar !== '' && (await fetch(BASE + '/api/account/cover', { headers: { cookie } })).status === 404, 'the cover can be removed without touching the photo');
    const avDel = await call('DELETE', '/api/account/avatar');
    ok(avDel.status === 200 && avDel.data.profile.avatar === '' && (await fetch(BASE + '/api/account/avatar', { headers: { cookie } })).status === 404, 'the photo can be removed');
    cookie = '';
    ok((await rawCall('PUT', '/api/account/avatar', face, 'image/png')).status === 401 && (await call('DELETE', '/api/account/avatar')).status === 401 && (await fetch(BASE + '/api/account/avatar')).status === 401 && (await rawCall('PUT', '/api/account/cover', wide, 'image/png')).status === 401 && (await fetch(BASE + '/api/account/cover')).status === 401, 'photos and covers need sign-in and are private');
    ok((await call('PATCH', '/api/account/profile', { name: 'x' })).status === 401, 'the profile needs sign-in');
    // refusals
    const before = (await call('GET', '/api/admin/stats').catch(() => ({}))).status;
    const fail = (r) => r.cb.status === 302 && r.cb.headers.get('location') === `${BASE}/account/?signin=failed` && !r.cb.headers.get('set-cookie');
    ok(fail(await dance('google', { email: `unverified-${run}@example.com`, verified: false })), 'a provider e-mail that is not verified is refused');
    as(adminJar);
    ok(!(await call('GET', `/api/admin/users`)).data.users.some((u) => u.email === `unverified-${run}@example.com`), 'and no account is created for it');
    cookie = '';
    const reuse = await dance('google', { email: `oauth2-${run}@example.com` });
    const again = await fetch(`${BASE}/api/auth/google/callback?code=${reuse.code}&state=${reuse.state}`, { redirect: 'manual' });
    ok(again.headers.get('location') === `${BASE}/account/?signin=failed` && !again.headers.get('set-cookie'), 'a sign-in attempt can only be used once');
    ok(fail(await dance('google', { email: `x-${run}@example.com` }, { state: 'a'.repeat(64) })) && fail(await dance('google', { email: `x-${run}@example.com` }, { state: 'nonsense' })), 'a made-up or malformed state is refused');
    const cross = await dance('google', { email: `x2-${run}@example.com` });
    const wrong = await fetch(`${BASE}/api/auth/linkedin/callback?code=${cross.code}&state=${cross.state}`, { redirect: 'manual' });
    ok(wrong.headers.get('location') === `${BASE}/account/?signin=failed`, 'a state made for one provider does not work for the other');
    const bad = await fetch(`${BASE}/api/auth/google/callback?code=zzz&state=${(await dance('google', { email: `x3-${run}@example.com` })).state}`, { redirect: 'manual' });
    ok(bad.headers.get('location') === `${BASE}/account/?signin=failed`, 'a code the provider does not recognise is refused');
    const denied = await fetch(`${BASE}/api/auth/google/callback?error=access_denied`, { redirect: 'manual' });
    ok(denied.headers.get('location') === `${BASE}/account/?signin=cancelled`, 'cancelling at Google returns with a friendly message');
    // a disabled person cannot get back in
    as(adminJar);
    const users = (await call('GET', '/api/admin/users')).data.users;
    const olivia = users.find((u) => u.email === `oauth-${run}@example.com`);
    ok((await call('PATCH', `/api/admin/users/${olivia.id}`, { disabled: true })).status === 200, 'an admin can disable an account');
    cookie = '';
    ok(fail(await dance('google', { email: `oauth-${run}@example.com` })), 'a disabled account cannot sign in with Google either');
    as(adminJar);
    await call('PATCH', `/api/admin/users/${olivia.id}`, { disabled: false });
    // admins stay decided by ADMIN_EMAILS, whichever way they sign in
    cookie = '';
    const adm = await dance('google', { email: 'smoke-admin@example.com', name: 'Smoke Admin' });
    cookie = sessionOf(adm.cb);
    ok((await call('GET', '/api/admin/stats')).status === 200, 'an address on ADMIN_EMAILS is an admin when it signs in with Google');
    // the email-link sign-up gets the same welcome
    as(adminJar);
    ok((await call('GET', `/api/admin/audit?limit=200&action=mail.dev&entity_id=${encodeURIComponent(`owner1-${run}@example.com`)}`)).data.entries.some((e) => e.detail?.subject === 'Welcome to LawDB: your member account is active'), 'an owner who signs up with an e-mail link gets the welcome email too');
    // the sign-in page and the homepage
    cookie = '';
    const acct = await getRaw('/account/');
    ok(acct.status === 200 && acct.text.includes('/account/account.js'), 'the account page loads');
    const acctJs = readFileSync(new URL('../account/account.js', import.meta.url), 'utf8');
    ok(acctJs.includes('Continue with Google') && acctJs.includes('Continue with LinkedIn') && acctJs.includes('/api/auth/${k}/start') && acctJs.includes('/api/auth/register') && acctJs.includes('/api/auth/login') && !acctJs.includes('social.length ? null : form'), 'the sign-in card offers Google and LinkedIn, and always shows the email and password form beneath them');
    const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    ok(home.indexOf('class="top-c"') > 0 && home.indexOf('class="top-c"') < home.indexOf('id="homeNews"') && !/<h2>Featured Partners<\/h2>/.test(home) && home.includes('<h2 id="topH">Featured law firms</h2>') && !home.includes('Top-rated lawyers across Canada'), 'the homepage opens with the Featured firms strip (hidden until the Worker fills it, and never called top-rated), then the city strip');

    // "Use your LinkedIn photo?": the provider's profile picture is offered once, and only copied when the person says yes
    {
      const pic = 'http://127.0.0.1:8797/pic.png';
      cookie = '';
      const lp = await dance('linkedin', { email: `pic-${run}@example.com`, name: 'Pia Picture', picture: pic });
      cookie = sessionOf(lp.cb);
      const offer = (await call('GET', '/api/account/me')).data.user;
      ok(offer.avatar === '' && offer.photoOffer && offer.photoOffer.provider === 'linkedin' && offer.photoOffer.name === 'LinkedIn' && offer.photoOffer.url === pic, 'signing in with LinkedIn offers the LinkedIn profile photo');
      ok((await fetch(BASE + '/api/account/avatar', { headers: { cookie } })).status === 404, 'nothing is copied until the person says yes');
      const yes = await call('POST', '/api/account/photo-offer', { accept: true });
      ok(yes.status === 200 && /^\/api\/account\/avatar\?v=\d+$/.test(yes.data.profile.avatar) && yes.data.profile.photoOffer === null, 'saying yes copies the photo into the profile and clears the offer');
      const got = await fetch(BASE + '/api/account/avatar', { headers: { cookie } });
      ok(got.status === 200 && Buffer.from(await got.arrayBuffer()).equals(makePng(200, 200, 77)), 'LawDB keeps its own copy, byte for byte');
      ok((await call('POST', '/api/account/photo-offer', { accept: true })).status === 404, 'once answered there is nothing left to answer');
      cookie = '';
      const lp2 = await dance('linkedin', { email: `pic-${run}@example.com`, picture: pic });
      cookie = sessionOf(lp2.cb);
      ok((await call('GET', '/api/account/me')).data.user.photoOffer === null, 'someone who already has a photo is not offered another');
      cookie = '';
      const lp3 = await dance('google', { email: `pic2-${run}@example.com`, name: 'Nora No', picture: pic });
      cookie = sessionOf(lp3.cb);
      ok((await call('GET', '/api/account/me')).data.user.photoOffer?.name === 'Google', 'Google offers its photo the same way');
      const no = await call('POST', '/api/account/photo-offer', { accept: false });
      ok(no.status === 200 && no.data.profile.photoOffer === null && no.data.profile.avatar === '' && (await fetch(BASE + '/api/account/avatar', { headers: { cookie } })).status === 404, 'saying no keeps the account without a photo');
      cookie = '';
      const lp4 = await dance('google', { email: `pic2-${run}@example.com`, picture: pic });
      cookie = sessionOf(lp4.cb);
      ok((await call('GET', '/api/account/me')).data.user.photoOffer === null, 'after a no, the photo is never offered again');
      cookie = '';
      const lp5 = await dance('linkedin', { email: `pic3-${run}@example.com`, picture: 'https://evil.example.com/x.png' });
      cookie = sessionOf(lp5.cb);
      ok((await call('GET', '/api/account/me')).data.user.photoOffer === null, 'a picture address that is not the provider\'s own host is ignored');
      cookie = '';
      const lp6 = await dance('linkedin', { email: `pic4-${run}@example.com`, picture: 'http://127.0.0.1:8797/pic.bad' });
      cookie = sessionOf(lp6.cb);
      const bad = await call('POST', '/api/account/photo-offer', { accept: true });
      const after = (await call('GET', '/api/account/me')).data.user;
      ok(bad.status === 422 && /could not copy/i.test(bad.data.error) && after.photoOffer === null && after.avatar === '', 'a picture that is not a real picture is refused, the offer goes away and the person can upload one instead');
      cookie = '';
      ok((await call('POST', '/api/account/photo-offer', { accept: true })).status === 401, 'answering needs a signed-in account');
    }
    provider.close();
  }

  // member ratings
  {
    const R = 'torys-llp';
    const ip = () => freshIp();
    cookie = '';
    const r0 = await call('GET', `/api/firms/${R}/ratings`);
    ok(r0.status === 200 && r0.data.count === 0 && r0.data.average === null && r0.data.signedIn === false && r0.data.canRate === false && r0.data.comments.length === 0, 'anyone can read a firm\'s member ratings (none yet)');
    ok((await call('GET', '/api/firms/no-such-firm/ratings')).status === 404 && (await call('POST', '/api/account/ratings', { slug: R, stars: 5 })).status === 401, 'unknown firms are 404 and rating needs sign-in');
    as(o1.jar);
    ok((await call('GET', `/api/firms/${R}/ratings`)).data.canRate === true && (await call('GET', '/api/firms/achkar-law/ratings')).data.manages === true, 'the page knows who may rate, and that owners may not rate their own firm');
    ok((await call('POST', '/api/account/ratings', { slug: 'achkar-law', stars: 5 })).status === 403, 'an owner cannot rate their own firm');
    for (const bad of [0, 6, 'x', 2.5, null]) if ((await call('POST', '/api/account/ratings', { slug: R, stars: bad })).status !== 422) ok(false, `stars ${bad} should be refused`);
    ok((await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: 'too short' })).status === 422 && (await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: 'Great, see https://example.com for more' })).status === 422 && (await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: 'Email me at someone@example.com please' })).status === 422 && (await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: 'Call 416 555 1212 for a great deal' })).status === 422 && (await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: '<b>very</b> good lawyers indeed' })).status === 422, 'odd stars and comments with links, emails, phone numbers or markup are refused');
    const a1 = await call('POST', '/api/account/ratings', { slug: R, stars: 4, comment: 'Clear advice and quick replies from the team.' });
    ok(a1.status === 200 && a1.data.count === 1 && a1.data.mine.stars === 4 && a1.data.mine.commentStatus === 'pending' && a1.data.comments.length === 0, 'a rating counts at once; the comment waits for approval and is not public yet');
    ok((await call('POST', '/api/account/ratings', { slug: R, stars: 5 })).data.count === 1, 'rating again replaces the first rating');
    ok((await call('GET', `/api/firms/${R}/ratings`)).data.mine.commentStatus === 'pending', 'changing only the stars keeps the comment as it was');
    as(o2.jar);
    await call('POST', '/api/account/ratings', { slug: R, stars: 3, comment: 'Fine service but the wait was long.' });
    const third = await signUp(`rater3-${run}@example.com`, ip());
    as(third.jar);
    const a3 = await call('POST', '/api/account/ratings', { slug: R, stars: 5 });
    ok(a3.data.count === 3 && a3.data.average === 4.3 && a3.data.distribution[5] === 2 && a3.data.distribution[3] === 1, 'the average and the spread are worked out from every live rating');
    cookie = '';
    const pub = (await call('GET', `/api/firms/${R}/ratings`)).data;
    ok(pub.count === 3 && pub.comments.length === 0 && !JSON.stringify(pub).includes('@example.com'), 'the public sees totals only, with no comment and no names or emails');
    as(adminJar);
    const rv = (await call('GET', '/api/admin/reviews')).data;
    const c1 = rv.pending.find((x) => x.email === `owner1-${run}@example.com`); const c2 = rv.pending.find((x) => x.comment.startsWith('Fine service'));
    ok(rv.pending.length >= 2 && c1 && c2 && c1.firm && c1.stars === 5, 'the admin sees the comments waiting for review');
    // a comment that waits for approval must not wait unseen: the admins are emailed, and the admin screen counts them
    const audit = (await call('GET', '/api/admin/audit?limit=300')).data.entries;
    ok(audit.some((e) => e.action === 'mail.dev' && /^Rating comment to review/.test(e.detail?.subject || '')), 'the admins are emailed when a comment is waiting for approval');
    ok((await call('GET', '/api/admin/stats')).data.pendingComments >= 2, 'the admin overview counts the comments waiting for review');
    ok((await call('PATCH', `/api/admin/reviews/${c1.userId}/${R}`, { action: 'approve' })).status === 200 && (await call('PATCH', `/api/admin/reviews/${c2.userId}/${R}`, { action: 'reject' })).status === 200, 'the admin approves one comment and rejects another');
    ok((await call('PATCH', `/api/admin/reviews/${c1.userId}/${R}`, { action: 'explode' })).status === 422 && (await call('PATCH', `/api/admin/reviews/${c1.userId}/no-such`, { action: 'hide' })).status === 404, 'bad admin actions are refused');
    cookie = '';
    const pub2 = (await call('GET', `/api/firms/${R}/ratings`)).data;
    ok(pub2.comments.length === 1 && pub2.comments[0].comment.startsWith('Clear advice') && !('email' in pub2.comments[0]), 'only the approved comment is public, without a name');
    as(adminJar);
    await call('PATCH', `/api/admin/reviews/${c2.userId}/${R}`, { action: 'hide' });
    ok((await call('GET', `/api/firms/${R}/ratings`)).data.count === 2, 'a hidden rating stops counting');
    await call('PATCH', `/api/admin/reviews/${c2.userId}/${R}`, { action: 'show' });
    ok((await call('GET', `/api/firms/${R}/ratings`)).data.count === 3, 'and counts again when shown');
    ok((await call('PATCH', `/api/admin/reviews/${c1.userId}/${R}`, { action: 'approve' })).status === 200, 'approving again is harmless');
    as(o1.jar);
    ok((await call('POST', '/api/account/ratings', { slug: R, stars: 5, comment: 'Updated: still clear advice, and fast.' })).data.mine.commentStatus === 'pending' && (await call('GET', `/api/firms/${R}/ratings`)).data.comments.length === 0, 'editing a comment sends it for review again');
    ok((await call('GET', '/api/account/ratings')).data.ratings.map((x) => x.slug).join() === R, 'a person sees their own ratings');
    as(o2.jar);
    ok((await call('GET', '/api/account/ratings')).data.ratings.length === 1, 'and only their own');
    ok((await call('POST', '/api/account/ratings', { slug: R, stars: 1 }, { origin: 'https://evil.example' })).status === 403, 'ratings from other sites are refused');
    ok((await call('DELETE', `/api/account/ratings/${R}`)).status === 200 && (await call('GET', `/api/firms/${R}/ratings`)).data.count === 2 && (await call('DELETE', `/api/account/ratings/${R}`)).status === 200, 'a person can remove their rating');
    as(o1.jar);
    ok((await call('GET', '/api/admin/reviews')).status === 403, 'owners cannot open the reviews list');
    // a daily limit
    const rater = await signUp(`rater4-${run}@example.com`, ip());
    as(adminJar);
    const many = (await call('GET', '/api/admin/firms?limit=100')).data.firms.map((x) => x.slug).filter((x) => x !== 'achkar-law').slice(0, 12);
    as(rater.jar);
    let rated = 0; let limited = 0;
    for (const slug of many) { const r = await call('POST', '/api/account/ratings', { slug, stars: 4 }); if (r.status === 200) rated++; else if (r.status === 429) limited++; }
    ok(rated === 10 && limited === many.length - 10, 'a person can rate 10 new firms a day');
    cookie = '';
    for (const path of ['/', '/find-lawyers', '/ontario/toronto/']) ok((await getRaw(path)).text.includes('/follow.js'), `${path} loads the Follow buttons for firm cards`);
    const fj = (await getRaw('/follow.js')).text;
    ok(fj.includes("'.lc'") && fj.includes("'a.frow'") && fj.includes('fa-profile') && fj.includes('lawdb_in'), 'the Follow script adds buttons to home, city and search cards and remembers sign-in for the menu');
    ok((await getRaw('/account/')).text.includes('class="lw-light"'), 'the member account page always uses the light look');
    const acct = (await getRaw('/account/')).text;
    ok(acct.includes('class="site-header lw-light"') && acct.includes('/lw-app.js') && acct.includes('/account/shell.css'), 'the account page uses the same header as the rest of the site and loads the member shell');
    const lwa = (await getRaw('/lw-app.js')).text;
    ok(!lwa.includes('lw-tabbar') && !lwa.includes('lw-has-tabs') && !lwa.includes('lw-hf') && !lwa.includes('homeFeed') && lwa.includes('/lw-app.css') && (await getRaw('/lw-app.css')).text.includes('.lw-panel') && (await getRaw('/site.js')).text.includes('/lw-app.js'), 'signed-in visitors get the avatar and account panel on every page (no "Your feed" block on the home page, no bar along the bottom of a phone)');
    const rp = (await getRaw(await firmAt(R))).text;
    ok(LAWDB_RATINGS ? (rp.includes(`data-rate="${R}"`) && rp.includes('id="rate"') && rp.includes('/follow.js')) : (!rp.includes('data-rate=') && !rp.includes('id="rate"') && rp.includes('/follow.js')), LAWDB_RATINGS ? 'firm pages carry the member-ratings box' : 'firm pages do not carry the member-ratings box (hidden for now)');
    // the rating dialog must not share class names with the signed-in app (lw-app.css hides .lw-ov and makes it click-through, which made the dialog invisible for signed-in members)
    const fjs = (await getRaw('/follow.js')).text; const lwcss = (await getRaw('/lw-app.css')).text;
    const dialogClasses = ['lwr-ov', 'lwr-x'];
    ok(dialogClasses.every((c) => fjs.includes('.' + c) && !lwcss.includes('.' + c)) && !fjs.includes("'lw-ov'") && !/\.lw-ov\{/.test(fjs) && !/\.lw-x\{/.test(fjs), 'the rating dialog uses its own class names, so the signed-in app stylesheet cannot hide it');
  }

  // owner invites: an admin gives a firm to its owner by email; the link signs them straight in with that firm approved
  {
    as(o2.jar);
    ok((await call('POST', '/api/admin/firms/achkar-law/invite', { email: `inv-${run}@example.com` })).status === 403, 'an owner cannot send invites');
    cookie = '';
    ok((await call('POST', '/api/auth/invite-accept', { token: 'f'.repeat(64) })).status === 400, 'a made-up invite link is refused');
    as(adminJar);
    ok((await call('POST', '/api/admin/firms/achkar-law/invite', { email: 'not-an-email' })).status === 422, 'an invite needs a real email address');
    ok((await call('POST', '/api/admin/firms/no-such-firm-xyz/invite', { email: `inv-${run}@example.com` })).status === 404, 'an invite for an unknown firm is refused');
    const inv = await call('POST', '/api/admin/firms/achkar-law/invite', { email: `Inv-${run}@Example.com` });
    ok(inv.status === 201 && /\/account\/welcome#invite=[0-9a-f]{64}$/.test(inv.data.link), 'an admin can invite an owner and gets the link');
    ok((await call('GET', '/api/admin/firms/achkar-law/invites')).data.invites.some((i) => i.email === `inv-${run}@example.com` && !i.usedAt), 'the invite is listed as waiting');
    const tok = inv.data.link.split('#invite=')[1];
    cookie = '';
    const acc = await call('POST', '/api/auth/invite-accept', { token: tok });
    ok(acc.status === 200 && acc.data.slug === 'achkar-law' && /HttpOnly/i.test(acc.headers.get('set-cookie') || ''), 'the invite link signs the owner in');
    const me = await call('GET', '/api/account/me');
    ok(me.data.memberships.some((m) => m.slug === 'achkar-law' && m.status === 'approved') && me.data.user.email === `inv-${run}@example.com`, 'the invited owner manages the firm at once, with no approval wait');
    ok(me.data.user.onboarded === true, 'an invited owner goes straight to their firm, not the member welcome steps');
    ok((await call('PATCH', '/api/account/firms/achkar-law', { phone: '(416) 555-0199' })).status === 200, 'the invited owner can edit the firm');
    ok((await call('GET', '/api/admin/stats')).status === 403, 'an invited owner is still only a member');
    ok((await call('POST', '/api/auth/invite-accept', { token: tok }) ).status === 400, 'an invite link works only once');
    as(adminJar);
    ok((await call('GET', '/api/admin/firms/achkar-law/invites')).data.invites.some((i) => i.email === `inv-${run}@example.com` && i.usedAt), 'the used invite shows as signed in');
    ok((await call('GET', '/api/admin/audit?limit=100')).data.entries.some((e) => e.action === 'owner.invite_accept'), 'accepting an invite leaves a trace');
    // the "Claim this listing" button on firm pages
    cookie = o1.jar;
    const brief = await call('GET', '/api/account/search?slug=achkar-law');
    ok(brief.data.firms.length === 1 && brief.data.firms[0].slug === 'achkar-law', 'a claim button can open one exact firm');
    ok((await call('GET', '/api/account/search?slug=nope-xyz')).data.firms.length === 0, 'an unknown firm slug finds nothing');
    const page = (await getRaw(await firmAt('achkar-law'))).text;
    ok(page.includes('data-claim="achkar-law"') || page.includes('Managed by the firm'), 'firm pages show Claim this listing (or Managed by the firm)');
    const fjs = (await getRaw('/follow.js')).text;
    ok(fjs.includes("type: 'claim'") && fjs.includes('data-claim'), 'the claim button opens the sign-in popup when signed out');
    ok(!(await getRaw('/account/welcome.js')).text.includes('innerHTML') && (await getRaw("/account/welcome")).text.includes('/account/welcome.js'), 'the invite page is a plain button, with no inline script');
  }

  // put the shared test firm back as it was
  as(adminJar);
  await call('PATCH', '/api/admin/firms/achkar-law', { phone: origFirm.phone || '', about: origFirm.about || '' });

  // sign-up has its own brake, so strangers cannot use us to send mail
  const flood = freshIp();
  let linked = 0;
  for (let i = 0; i < 8; i++) if (await signUp(`flood${i}-${run}@example.com`, flood)) linked++;
  ok(linked === 6, 'sign-up links are limited per requester (6 an hour)');
  as(adminJar);
  ok((await call('GET', '/api/admin/audit?limit=100')).data.entries.some((e) => e.action === 'signup.throttled'), 'a throttled sign-up leaves a trace');

  // changing a firm's page address (admin only): everything moves with the firm and the old address redirects for good
  as(adminJar);
  const moveFirm = await call('POST', '/api/admin/firms', { name: `Address Test Firm ${run}`, city: 'Toronto', province: 'ON', address: '1 Test St, Toronto, ON M5V 1A1', phone: '+14165550123', website: 'https://example.com', tags: ['Family Law', 'Divorce'], caseTypes: ['family'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '), lat: 43.65, lng: -79.38 });
  const addrA = moveFirm.data.slug, addrB = `moved-${run}`, addrC = `moved-again-${run}`;
  ok(moveFirm.status === 201 && (await call('PUT', `/api/admin/firms/${addrA}/verification`, { registrant: 'Pat Smith', checks: { registration: true, identity: true } })).status === 200 && (await call('POST', `/api/admin/firms/${addrA}/trial`, { days: 30 })).status === 201, 'a firm to move, with a verification and a free week attached');
  const hopTo = async (path) => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, location: r.headers.get('location'), text: r.status === 200 ? await r.text() : '' }; };
  const movedOnce = await call('PUT', `/api/admin/firms/${addrA}/slug`, { slug: `  ${addrB.toUpperCase()} ` });
  ok(movedOnce.status === 200 && movedOnce.data.slug === addrB && movedOnce.data.oldSlug === addrA, 'the admin changes the page address (tidied to lowercase)');
  const nowAt = (await call('GET', `/api/admin/firms/${addrB}`)).data;
  ok(nowAt.slug === addrB && nowAt.firm.slug === addrB && nowAt.firm.name === `Address Test Firm ${run}` && (await call('GET', `/api/admin/firms/${addrA}`)).status === 404, 'the firm is found at the new address only, and its record carries the new address too');
  ok((await call('GET', `/api/admin/firms/${addrB}/verification`)).data.status === 'verified' && (await call('GET', `/api/admin/firms/${addrB}/analytics`)).data.plan?.trial?.status === 'active', 'its verification and free week came with it');
  const pgNew = await hopTo(hdl(addrB)), pgOld = await hopTo('/firms/' + addrA);
  ok(pgNew.status === 200 && pgNew.text.includes(hdl(addrB)) && !pgNew.text.includes(`${hdl(addrA)}"`), 'the new address shows the page, naming only the new address');
  ok(pgOld.status === 301 && pgOld.location === hdl(addrB), 'the old address redirects to it for good (301)');
  ok((await hopTo(`/firms/${addrA}?utm=x`)).location === `${hdl(addrB)}?utm=x`, 'a redirect keeps what follows the address');
  const addrMap = (await getRaw('/sitemap-firms.xml')).text;
  ok(addrMap.includes((await firmAt(addrB)) + '<') && !addrMap.includes((await firmAt(addrA)) + '<'), 'the firms sitemap lists the new address and not the old one');
  ok((await call('GET', '/api/admin/audit?limit=100')).data.entries.some((e) => e.action === 'firm.rename_slug' && e.entity_id === addrB), 'the change is in the activity log');
  // again: the first old address follows the firm, there are no chains
  ok((await call('PUT', `/api/admin/firms/${addrB}/slug`, { slug: addrC })).status === 200 && (await hopTo('/firms/' + addrA)).location === hdl(addrC) && (await hopTo('/firms/' + addrB)).location === hdl(addrC) && (await hopTo('/' + addrA)).location === hdl(addrC) && (await hopTo(hdl(addrC))).status === 200, 'a second change: both old addresses (/firms/<slug> and /<slug>) go straight to the newest one');
  // and back to an old address: it is live again, the others still redirect
  ok((await call('PUT', `/api/admin/firms/${addrC}/slug`, { slug: addrA })).status === 200 && (await hopTo(hdl(addrA))).status === 200 && (await hopTo('/firms/' + addrB)).location === hdl(addrA) && (await hopTo('/firms/' + addrC)).location === hdl(addrA), 'changing back to a former address makes it live again; the others redirect to it');
  // refusals
  const refuseAddr = async (path, body) => (await call('PUT', path, body)).status;
  ok(await refuseAddr(`/api/admin/firms/${addrA}/slug`, { slug: 'achkar-law' }) === 409 && await refuseAddr(`/api/admin/firms/${addrA}/slug`, { slug: addrA }) === 422 && await refuseAddr('/api/admin/firms/no-such-firm-xyz/slug', { slug: 'fine-address' }) === 404, 'an address another firm has, the same address, and an unknown firm are refused');
  const badSlugs = ['', 'ab', 'x'.repeat(81), 'Has Space', 'under_score', '-lead', 'trail-', 'double--dash', 'a/b', '../x', 'caf\u00e9-law'];
  const badResults = []; for (const s of badSlugs) badResults.push(await refuseAddr(`/api/admin/firms/${addrA}/slug`, { slug: s }));
  ok(badResults.every((s) => s === 422) && await refuseAddr(`/api/admin/firms/${addrA}/slug`, {}) === 422, 'an empty, too short, too long or oddly written address is refused');
  as(o1.jar);
  ok(await refuseAddr(`/api/admin/firms/${addrA}/slug`, { slug: 'owner-picked-address' }) === 403, 'a firm owner cannot change an address');
  as('');
  ok(await refuseAddr(`/api/admin/firms/${addrA}/slug`, { slug: 'anon-picked-address' }) === 401, 'nor can a visitor');
  as(adminJar);

  // merging a duplicate listing into the one to keep (admin only): the owner, enquiries and address move to the kept listing, the duplicate goes
  {
    const body = { city: 'Toronto', province: 'ON', address: '2 Test St, Toronto, ON M5V 1A1', phone: '+14165550124', website: 'https://example.com', tags: ['Injury', 'Accident'], caseTypes: ['injury'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '), lat: 43.65, lng: -79.38 };
    as(adminJar);
    const dup = (await call('POST', '/api/admin/firms', { ...body, name: `Merge Duplicate ${run}` })).data.slug;
    const keepSlug = (await call('POST', '/api/admin/firms', { ...body, name: `Merge Keeper ${run}` })).data.slug;
    ok(!!dup && !!keepSlug && dup !== keepSlug, 'two listings of the same firm to merge');
    const ownerM = await signUp(`merge-owner-${run}@example.com`, freshIp());
    as(ownerM.jar);
    ok((await call('POST', '/api/account/claims', { slug: dup, contactName: 'Jeff Owner', acceptTerms: true })).status === 201, 'the owner claims the duplicate');
    as(adminJar);
    const pendM = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === dup);
    ok(pendM && (await call('PATCH', `/api/admin/members/${pendM.id}`, { status: 'approved' })).status === 200, 'the admin approves the owner of the duplicate');
    cookie = '';
    ok((await call('POST', '/api/leads', { name: 'Client Two', email: `merge-client-${run}@example.com`, message: 'Please call me', form: 'firm-profile', firm: dup, firmName: 'Merge Duplicate' })).status === 201, 'a visitor sends an enquiry to the duplicate');

    // refusals change nothing
    const mergeStatus = async (from, into) => (await call('POST', `/api/admin/firms/${from}/merge`, { into })).status;
    as(adminJar);
    ok(await mergeStatus(dup, dup) === 422 && await mergeStatus(dup, 'no-such-listing-xyz') === 404 && await mergeStatus('no-such-listing-xyz', keepSlug) === 404 && await mergeStatus(dup, 'Bad Address!') === 422 && await mergeStatus(dup, '') === 422, 'merging into itself, into an unknown listing, from an unknown one, or into a badly written address is refused');
    ok((await call('GET', `/api/admin/firms/${dup}`)).status === 200, 'a refused merge leaves the duplicate where it was');
    as(ownerM.jar);
    ok(await mergeStatus(dup, keepSlug) === 403, 'a firm owner cannot merge listings');
    as('');
    ok(await mergeStatus(dup, keepSlug) === 401, 'nor can a visitor');

    // the merge
    as(adminJar);
    const merged = await call('POST', `/api/admin/firms/${dup}/merge`, { into: `  ${keepSlug.toUpperCase()} ` });
    ok(merged.status === 200 && merged.data.slug === keepSlug && merged.data.from === dup && merged.data.owners === 1, 'the admin merges the duplicate into the listing to keep (the address is tidied)');
    ok((await call('GET', `/api/admin/firms/${dup}`)).status === 404 && (await call('GET', `/api/admin/firms/${keepSlug}`)).status === 200, 'the duplicate is gone and the kept listing stays');
    as(ownerM.jar);
    const meM = (await call('GET', '/api/account/me')).data.memberships;
    ok(meM.length === 1 && meM[0].slug === keepSlug && meM[0].status === 'approved', 'the owner now manages the kept listing, approved, and nothing else');
    ok((await call('GET', `/api/account/firms/${keepSlug}`)).status === 200 && (await call('GET', `/api/account/firms/${dup}`)).status === 403, 'they can open the kept listing and no longer the duplicate');
    ok((await call('GET', `/api/account/firms/${keepSlug}/leads`)).data.summary.total >= 1, "the duplicate's enquiry is now on the kept listing");
    as(adminJar);
    const hopM = async (path) => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, location: r.headers.get('location') }; };
    ok((await hopM('/firms/' + dup)).status === 301 && (await hopM('/firms/' + dup)).location === await firmAt(keepSlug), "the duplicate's old address redirects to the kept page for good");
    ok((await hopM(await firmAt(keepSlug))).status === 200, 'the kept page is live');
    const mapM = await (await fetch(BASE + '/sitemap-firms.xml')).text();
    ok(mapM.includes((await firmAt(keepSlug)) + '<') && !mapM.includes((await firmAt(dup)) + '<'), 'the firms sitemap lists the kept listing and not the duplicate');
    const logM = (await call('GET', '/api/admin/audit?limit=200')).data.entries;
    ok(logM.some((e) => e.action === 'firm.merge' && e.entity_id === keepSlug && e.detail?.from === dup), 'the merge is in the activity log');
    ok(logM.some((e) => e.action === 'mail.dev' && e.detail?.subject === `You can now manage Merge Keeper ${run} on LawDB`), 'the owner is emailed that they now manage the kept listing');
    ok(await mergeStatus(dup, keepSlug) === 404, 'merging the same duplicate again finds nothing to merge');
    // a duplicate that was itself reached through an older address: that older address follows to the kept listing
    const dup2 = (await call('POST', '/api/admin/firms', { ...body, name: `Merge Second ${run}` })).data.slug;
    const dup2New = `merge-second-new-${run}`;
    ok((await call('PUT', `/api/admin/firms/${dup2}/slug`, { slug: dup2New })).status === 200 && await mergeStatus(dup2New, keepSlug) === 200 && (await hopM('/firms/' + dup2)).location === await firmAt(keepSlug) && (await hopM('/firms/' + dup2New)).location === await firmAt(keepSlug), "an older address of a merged listing also goes straight to the kept one");
  }

  // one company, one profile: a firm that made a listing for each city is merged into ONE profile, each other city becoming an office inside it
  {
    as(adminJar);
    const name = `Onecompany Injury Lawyers ${run}`;
    const mkc = async (city, province, extra = {}) => (await call('POST', '/api/admin/firms', { name, city, province, address: `1 ${city} St, ${city}`, phone: '+14165550130', website: 'https://example.com', tags: ['Personal Injury'], caseTypes: ['injury'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '), ...extra })).data.slug;
    const mainS = await mkc('Vancouver', 'BC');
    const calS = await mkc('Calgary', 'AB', { address: '1122 4 St SW, Calgary, AB T2R 1M1', phone: '+18888961352', website: 'https://calgary.example/' });
    const halS = await mkc('Halifax', 'NS', { address: '5670 Spring Garden Rd #701, Halifax, NS B3J 1H6', phone: '+18777148282' });
    const otherS = (await call('POST', '/api/admin/firms', { name: `Different Firm ${run}`, city: 'Calgary', province: 'AB', address: '9 Other St, Calgary', phone: '+14165550131', website: 'https://example.com', tags: ['Injury'], caseTypes: ['injury'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ') })).data.slug;
    const handleOf = async (slug) => (await call('GET', '/api/firms/' + slug)).data.handle || slug;
    const calHandle = await handleOf(calS), halHandle = await handleOf(halS);
    // an owner for the Calgary listing (the "claim" that started this), and a picture on it
    const ownerC = await signUp(`onecompany-owner-${run}@example.com`, freshIp());
    as(ownerC.jar);
    ok((await call('POST', '/api/account/claims', { slug: calS, contactName: 'Jeff Owner', acceptTerms: true })).status === 201, 'the Calgary office is claimed by its owner');
    as(adminJar);
    const claim = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === calS);
    ok(claim && claim.sameName.length === 2 && claim.sameName.map((x) => x.slug).sort().join() === [halS, mainS].sort().join(), 'Approvals flags a request for a firm that is listed in other cities, by name');
    ok((await call('PATCH', `/api/admin/members/${claim.id}`, { status: 'approved' })).status === 200, 'the admin approves the owner');
    const pic = await rawCall('POST', `/api/admin/firms/${calS}/images?kind=logo`, makePng(120, 120, 70), 'image/png');
    ok(pic.status === 201, 'the Calgary listing has a picture');
    const picUrl = pic.data.image.url;

    // who can see and use it
    const same = await call('GET', `/api/admin/firms/${mainS}/same-name`);
    ok(same.status === 200 && same.data.listings.map((l) => l.slug).sort().join() === [calS, halS].sort().join(), 'the profile lists the other listings with exactly its name (not a different firm)');
    ok((await call('POST', '/api/admin/firms/no-such-firm/merge-same-name')).status === 404, 'an unknown firm cannot be merged into');
    as(ownerC.jar);
    ok((await call('GET', `/api/admin/firms/${mainS}/same-name`)).status === 403 && (await call('POST', `/api/admin/firms/${mainS}/merge-same-name`)).status === 403, 'a firm owner cannot merge anything');
    cookie = '';
    ok((await call('POST', `/api/admin/firms/${mainS}/merge-same-name`)).status === 401, 'nor a visitor');

    // one click
    as(adminJar);
    const done = await call('POST', `/api/admin/firms/${mainS}/merge-same-name`);
    ok(done.status === 200 && done.data.merged.map((m) => m.city).sort().join() === 'Calgary,Halifax' && done.data.failed.length === 0 && done.data.owners === 1, 'one click merges the other listings into the profile, and the owner is told');
    const prof = (await call('GET', '/api/firms/' + mainS)).data;
    const offs = prof.offices || [];
    ok(offs.length === 2 && offs.some((o) => o.name === 'Calgary' && /1122 4 St SW/.test(o.address) && o.phone === '+18888961352' && o.website === 'https://calgary.example/') && offs.some((o) => o.name === 'Halifax' && o.phone === '+18777148282' && o.website === 'https://example.com'), 'each city is now an office inside the one profile, with its own address, phone and website');
    cookie = '';
    const page = await getRaw(await firmAt(mainS));
    ok(page.status === 200 && /<h2>\d offices/.test(page.text) && page.text.includes('1122 4 St SW') && page.text.includes('5670 Spring Garden Rd'), 'the profile page lists the offices');
    const calPage = await getRaw(`${await firmAt(mainS)}/offices/calgary`), noPage = await getRaw(`${await firmAt(mainS)}/offices/nowhere`);
    ok(page.text.includes(`href="${await firmAt(mainS)}/offices/calgary"`) && calPage.status === 200 && calPage.text.includes('Calgary office') && calPage.text.includes('(888) 896-1352') && calPage.text.includes('calgary.example') && /name="robots" content="noindex,follow"/.test(calPage.text) && noPage.status === 404, "each office has a page with its own phone and website; an office that does not exist has none");
    ok((await call('GET', '/api/firms/' + calS)).status === 404 && (await call('GET', '/api/firms/' + halS)).status === 404, 'the other listings are gone');
    ok(!(await call('GET', '/api/firms?limit=500')).data.some((f) => f.slug === calS || f.slug === halS) && (await call('GET', '/api/firms/' + otherS)).status === 200, 'they are not in the public list, and a firm with a different name is untouched');
    const hop = async (path) => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, location: new URL(r.headers.get('location') || '/x', BASE).pathname }; };
    const mainPath = await firmAt(mainS);
    const h1 = await hop('/firms/' + calS), h2 = await hop('/' + calHandle), h3 = await hop('/' + halHandle), h4 = await hop('/' + calS);
    ok([h1, h2, h3, h4].every((h) => h.status === 301 && h.location === mainPath), "each removed listing's old address, and its current /<handle> address, leads to the one profile in a single permanent step");
    ok((await fetch(BASE + picUrl)).status === 404, "the removed listing's picture is gone");
    as(ownerC.jar);
    ok((await call('GET', '/api/account/me')).data.memberships.some((m) => m.slug === mainS && m.status === 'approved') && (await call('GET', '/api/account/firms/' + mainS)).status === 200, 'its owner now manages the one profile');
    as(adminJar);
    const logF = (await call('GET', `/api/admin/audit?action=firm.merge&entity_id=${mainS}&limit=10`)).data.entries;
    ok(logF.length === 2 && logF.every((e) => e.detail.office) && logF.some((e) => e.detail.picturesDeleted === 1), 'each merge is in the activity log with the office it added');
    ok((await call('POST', `/api/admin/firms/${mainS}/merge-same-name`)).data.merged.length === 0, 'doing it again finds nothing more to merge');
    // the ordinary merge box can do the same for one listing, and a profile that is full refuses
    const mk2 = await mkc('Winnipeg', 'MB', { address: '7 Winnipeg St, Winnipeg, MB' });
    ok((await call('POST', `/api/admin/firms/${mk2}/merge`, { into: mainS, asOffice: true })).data.office?.name === 'Winnipeg', 'the ordinary merge box can keep a listing as an office too');
    const w2 = await mkc('Regina', 'SK', { address: '8 Regina St, Regina, SK' });
    ok((await call('POST', `/api/admin/firms/${w2}/merge`, { into: mainS })).data.office === null && (await call('GET', '/api/firms/' + mainS)).data.offices.length === 3, 'without the box ticked, a merge changes no offices');
  }

  // office pages: a page for every office, one Featured plan. The pages follow the main listing's plan; only a Featured firm can add one; the links survive a rename.
  {
    const mergeStatus = async (from, into) => (await call('POST', `/api/admin/firms/${from}/merge`, { into })).status;
    const base = { phone: '+14165550125', website: 'https://example.com', tags: ['Injury', 'Accident'], caseTypes: ['injury'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ') };
    const mk = async (name, city, province, lat, lng) => (await call('POST', '/api/admin/firms', { ...base, name, city, province, address: `3 Test St, ${city}`, lat, lng })).data.slug;
    as(adminJar);
    const mainS = await mk(`Office Main ${run}`, 'Toronto', 'ON', 43.65, -79.38);
    const offS = await mk(`Office Branch ${run}`, 'Calgary', 'AB', 51.05, -114.07);
    const basicS = await mk(`Office Basic ${run}`, 'Ottawa', 'ON', 45.42, -75.69);
    ok(!!mainS && !!offS && !!basicS, 'a firm with its main listing, a second office, and a Basic firm');
    const link = async (slug, main) => (await call('PUT', `/api/admin/firms/${slug}/location`, { main })).status;
    ok(await link(offS, offS) === 422 && await link(offS, 'no-such-firm-xyz') === 404 && await link('no-such-firm-xyz', mainS) === 404 && await link(offS, 'Bad Address!') === 422, 'an office cannot be its own main listing, nor point at an unknown one');
    const ownerO = await signUp(`office-owner-${run}@example.com`, freshIp());
    as(ownerO.jar);
    ok(await link(offS, mainS) === 403, 'a firm owner cannot link office pages');
    as('');
    ok(await link(offS, mainS) === 401, 'nor can a visitor');

    as(adminJar);
    ok(await link(offS, mainS) === 200, 'the admin makes the second listing an office page of the main one');
    ok((await call('GET', `/api/admin/firms/${offS}`)).data.location?.slug === mainS && (await call('GET', `/api/admin/firms/${mainS}`)).data.locations.length === 1, 'each page knows the other');
    ok(await link(mainS, offS) === 409 && await link(basicS, offS) === 409, 'one level only: an office cannot have offices, and cannot be a main listing');
    ok(await link(offS, basicS) === 409, 'an office belongs to one firm (unlink it first)');
    const feat = async (slug) => !!(await call('GET', `/api/admin/firms/${slug}`)).data.firm.featured;
    ok(!(await feat(mainS)) && !(await feat(offS)), 'neither is Featured yet');
    ok((await call('PATCH', `/api/admin/firms/${mainS}`, { featured: true })).status === 200 && await feat(mainS) && await feat(offS), 'Featured on the main listing makes the office page Featured too, with no second plan');
    ok((await call('PATCH', `/api/admin/firms/${offS}`, { featured: false })).status === 409 && await feat(offS), "an office page's Featured cannot be set by hand: it follows the main listing");
    ok((await call('PATCH', `/api/admin/firms/${mainS}`, { featured: false })).status === 200 && !(await feat(offS)), 'when the main listing goes back to Basic, so does the office page');
    await call('PATCH', `/api/admin/firms/${mainS}`, { featured: true });

    // the pages link to each other, and the links survive a change of address
    const pageOf = async (slug) => (await getRaw(await firmAt(slug))).text;
    const mainPage = await pageOf(mainS), offPage = await pageOf(offS);
    ok(mainPage.includes('id="pfOffices"') && mainPage.includes(`href="${await firmAt(offS)}"`) && offPage.includes(`href="${await firmAt(mainS)}"`), "each page links to the firm's other pages");
    const mainNew = `office-main-new-${run}`;
    ok((await call('PUT', `/api/admin/firms/${mainS}/slug`, { slug: mainNew })).status === 200 && (await call('GET', `/api/admin/firms/${offS}`)).data.location?.slug === mainNew && (await call('GET', `/api/admin/firms/${mainNew}`)).data.locations.length === 1, 'changing the main address keeps its office pages linked');
    ok((await pageOf(offS)).includes(`href="${await firmAt(mainNew)}"`), 'and the office page links to the new address');
    ok(await mergeStatus(mainNew, basicS) === 409, 'a firm with office pages cannot be merged away');

    // an owner adds an office page: Featured only, hidden until approved, Featured like the main listing
    as(ownerO.jar);
    ok((await call('POST', '/api/account/claims', { slug: mainNew, contactName: 'Pat Office', acceptTerms: true })).status === 201, 'the owner claims the main listing');
    ok((await call('POST', '/api/account/claims', { slug: basicS, contactName: 'Pat Office', acceptTerms: true })).status === 201, 'and a Basic firm');
    as(adminJar);
    for (const sl of [mainNew, basicS]) { const pm = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === sl && m.email === `office-owner-${run}@example.com`); await call('PATCH', `/api/admin/members/${pm.id}`, { status: 'approved' }); }
    as(ownerO.jar);
    const st = (await call('GET', `/api/account/firms/${mainNew}/locations`)).data;
    ok(st.canAdd === true && st.items.length === 1 && st.items[0].slug === offS, "the owner's Locations card lists the office page and offers to add another");
    const bst = await call('GET', `/api/account/firms/${basicS}/locations`);
    ok(bst.data.canAdd === false && /Featured/.test(bst.data.reason) && (await call('POST', `/api/account/firms/${basicS}/locations`, { city: 'Halifax', province: 'ON', address: '1 Main St, Ottawa' })).status === 409, 'a Basic firm is told an office page needs Featured, and cannot add one');
    ok((await call('POST', `/api/account/firms/${mainNew}/locations`, { city: 'Vancouver', province: 'BC' })).status === 422, 'an office page needs a street address');
    const added = await call('POST', `/api/account/firms/${mainNew}/locations`, { city: 'Vancouver', province: 'BC', address: '1 Granville St, Vancouver, BC V6C 1T2', phone: '604 555 0100' });
    const newOff = added.data.slug;
    ok(added.status === 201 && added.data.status === 'pending' && !!newOff, 'a Featured firm adds an office page; it waits for approval' + (added.status === 201 ? '' : ` (got ${added.status} ${JSON.stringify(added.data)})`));
    ok((await getRaw(await firmAt(newOff))).status !== 200 || !(await pageOf(newOff)).includes('Vancouver'), 'the new office page is not public yet');
    ok((await call('GET', '/api/account/me')).data.memberships.find((m) => m.slug === newOff)?.mainSlug === mainNew, 'the dashboard knows it is an office page');
    as(adminJar);
    const pend = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === newOff);
    ok(pend && pend.mainSlug === mainNew && pend.isNewListing, "the admin's Approvals shows which firm it is an office of");
    ok((await call('PATCH', `/api/admin/members/${pend.id}`, { status: 'approved', lat: 49.28, lng: -123.12 })).status === 200 && (await getRaw(await firmAt(newOff))).status === 200, 'approving publishes the office page');
    ok(await feat(newOff), 'the new office page is Featured like the main listing');
    as(ownerO.jar);
    const plan = (await call('GET', `/api/account/firms/${newOff}/plan`)).data;
    ok(plan.includedWith?.slug === mainNew && plan.upgradeUrl === null && plan.trialAvailable === false, "an office page's plan card says it is included with the main listing, with nothing to buy");
    ok((await call('POST', `/api/account/firms/${newOff}/trial`, {})).status === 409, 'an office page has no free week of its own');
    ok((await call('POST', `/api/account/firms/${newOff}/locations`, { city: 'Halifax', province: 'ON', address: '2 Main St' })).status === 409, 'an office page cannot add office pages');

    // the limit
    as(adminJar);
    for (let i = 0; i < 3; i++) { const x = await mk(`Office Extra ${i} ${run}`, 'Toronto', 'ON', 43.65, -79.38); await link(x, mainNew); }
    as(ownerO.jar);
    const full = (await call('GET', `/api/account/firms/${mainNew}/locations`)).data;
    ok(full.items.length === 5 && full.canAdd === false && /up to 5/.test(full.reason), 'a firm can have up to five office pages');
    as(adminJar);

    // taking an office page out of the family
    ok((await call('DELETE', `/api/admin/firms/${offS}/location`)).status === 200 && !(await feat(offS)) && (await call('GET', `/api/admin/firms/${offS}`)).data.location === null, 'unlinking makes it an ordinary Basic listing again');
    ok((await call('DELETE', `/api/admin/firms/${offS}/location`)).status === 404, 'unlinking twice finds nothing');
    ok(await feat(mainNew) && await feat(newOff), 'the rest of the family is untouched');
  }

  // --- one company, one profile: every company that has a listing per city is folded into one profile (admin only), end to end, ending with the whole real directory
  {
    as(adminJar);
    const site = `https://zeta-${run}.example`;
    const body = (name, city, province, website, extra = {}) => ({ name, city, province, address: `1 ${city} St, ${city}, ${province}`, phone: '+14165550140', website, tags: ['Business Law'], caseTypes: ['business'], about: Array.from({ length: 60 }, (_, i) => `word${i}`).join(' '), ...extra });
    const mk = async (b) => (await call('POST', '/api/admin/firms', b)).data.slug;
    const newListing = (name, city, province, website) => ({ name, city, province, address: `5 ${city} Ave, ${city}, ${province}`, phone: '+14165550150', website, tags: ['Business Law'], caseTypes: ['business'], about: 'We help businesses.' });
    // a company with a listing in Toronto (tagged with its city, and with an owner), Calgary and Montreal (tagged differently), all on one website (one with a path)
    const zT = await mk(body(`Zeta ${run} Partners (Toronto)`, 'Toronto', 'ON', site));
    const zC = await mk(body(`Zeta ${run} Partners (Calgary)`, 'Calgary', 'AB', site + '/offices/calgary'));
    const zM = await mk(body(`Zeta ${run} Partners LLP (Montreal)`, 'Montreal', 'QC', site + '/'));
    // two listings in ONE city on one website: a duplicate, not locations
    const dA = await mk(body(`Delta Law ${run}`, 'Halifax', 'NS', `https://delta-${run}.example`));
    const dB = await mk(body(`Delta Law Office ${run}`, 'Halifax', 'NS', `https://delta-${run}.example`));
    // the same name in two cities with different websites: to be checked by a person
    const kA = await mk(body(`Kappa Immigration ${run}`, 'Montreal', 'QC', `https://kappa-a-${run}.example`));
    const kB = await mk(body(`Kappa Immigration ${run}`, 'Ottawa', 'ON', `https://kappa-b-${run}.example`));
    const lA = await mk(body(`Lambda Immigration ${run}`, 'Winnipeg', 'MB', `https://lambda-a-${run}.example`));
    const lB = await mk(body(`Lambda Immigration ${run}`, 'Regina', 'SK', `https://lambda-b-${run}.example`));
  const ownerZ = await signUp(`zeta-owner-${run}@example.com`, freshIp());
    as(ownerZ.jar);
    ok((await call('POST', '/api/account/claims', { slug: zT, contactName: 'Zed Owner', acceptTerms: true })).status === 201, 'the Toronto office of a company is claimed by its owner');
    as(adminJar);
    const zClaim = (await call('GET', '/api/admin/members')).data.members.find((m) => m.slug === zT);
    ok(zClaim && (await call('PATCH', `/api/admin/members/${zClaim.id}`, { status: 'approved' })).status === 200, 'the admin approves the owner');
    const handleOf = async (slug) => (await call('GET', '/api/firms/' + slug)).data.handle || slug;
    const handleC = await handleOf(zC);

    const ml = await call('GET', '/api/admin/multi-location');
    const zGroup = ml.data.sure.find((x) => x.main.slug === zT);
    ok(ml.status === 200 && zGroup && zGroup.others.map((o) => o.slug).sort().join() === [zC, zM].sort().join() && zGroup.main.owners === 1, 'the list finds the company by its website and name, with the listing that has an owner as the one to keep');
    ok(!ml.data.sure.some((x) => [x.main, ...x.others].some((m) => m.slug === dA || m.slug === dB)), 'two listings in one city are not offered as locations');
    ok(ml.data.check.some((x) => [x.main, ...x.others].map((m) => m.slug).sort().join() === [kA, kB].sort().join()) && !ml.data.sure.some((x) => [x.main, ...x.others].some((m) => m.slug === kA)), 'the same name on different websites is a "check" group, not a sure one');
    ok(ml.data.sure.length >= 10, `the directory's own multi-office firms are listed too (${ml.data.sure.length} sure groups)`);
    as(ownerZ.jar);
    ok((await call('GET', '/api/admin/multi-location')).status === 403 && (await call('POST', '/api/admin/multi-location/merge', { main: zT })).status === 403, 'a firm owner cannot see or merge them');
    cookie = '';
    ok((await call('GET', '/api/admin/multi-location')).status === 401 && (await call('POST', '/api/admin/multi-location/merge', { all: true })).status === 401, 'nor a visitor');
    as(adminJar);
    ok((await call('POST', '/api/admin/multi-location/merge', { main: zC })).status === 409, 'asking to keep a listing that is not the one that would be kept is refused (a stale screen)');
    ok((await call('POST', '/api/admin/multi-location/merge', {})).status === 422, 'and so is a request that says nothing');
    ok((await call('GET', '/api/firms/' + zC)).status === 200, 'a refused merge changes nothing');

    // only a firm that pays for Featured may have several listings: anyone else gets ONE profile
    const pSite = `https://pi-${run}.example`;
    const pT = await mk(body(`Pi ${run} Partners LLP`, 'Toronto', 'ON', pSite));
    const pC = await mk(body(`Pi ${run} Partners LLP`, 'Calgary', 'AB', pSite));
    ok((await call('PATCH', `/api/admin/firms/${pT}`, { featured: true })).status === 200, 'one company pays for Featured');
    const ml2 = (await call('GET', '/api/admin/multi-location')).data;
    ok(ml2.paying.some((x) => [x.main, ...x.others].map((m) => m.slug).sort().join() === [pT, pC].sort().join()) && !ml2.sure.some((x) => [x.main, ...x.others].some((m) => m.slug === pT)), 'a company with a Featured listing is shown as paying, and is not offered for merging');
    ok((await call('POST', '/api/admin/multi-location/merge', { main: pT })).status === 409, 'merging it is refused, even when asked for by hand');
    as(ownerZ.jar);
    const sameAgain = await call('POST', '/api/account/firms', { ...newListing(`Zeta ${run} Partners LLP`, 'Ottawa', 'ON', site), contactName: 'Zed Owner', acceptTerms: true });
    ok(sameAgain.status === 409 && /already listed/.test(sameAgain.data.error) && /Featured benefit/.test(sameAgain.data.error), 'a new listing for another location of a company that does not pay is refused, with the way to do it (an office in its one profile)');
    const payNew = await call('POST', '/api/account/firms', { ...newListing(`Pi ${run} Partners LLP`, 'Ottawa', 'ON', pSite), contactName: 'Zed Owner', acceptTerms: true });
    ok(payNew.status === 201, 'the same for a company that pays for Featured is allowed: it may have a listing for each office');
    const stranger = await signUp(`zeta-stranger-${run}@example.com`, freshIp());
    as(stranger.jar);
    const second = await call('POST', '/api/account/claims', { slug: zC, contactName: 'Zeta Other', acceptTerms: true });
    ok(second.status === 409 && /already has a profile/.test(second.data.error) && /Offices/.test(second.data.error), 'claiming another location of a company that someone already manages, and that does not pay, is refused');
    ok((await call('POST', '/api/account/claims', { slug: pC, contactName: 'Pi Other', acceptTerms: true })).status === 201, 'a company that pays may have each of its listings claimed');
    as(adminJar);

    // one group
    const one = await call('POST', '/api/admin/multi-location/merge', { main: zT });
    ok(one.status === 200 && one.data.groups === 1 && one.data.merged === 2 && one.data.failed.length === 0, 'one click folds the other two listings into the profile');
    const zp = (await call('GET', '/api/firms/' + zT)).data;
    ok(zp.name === `Zeta ${run} Partners`, 'the kept name loses the city tag now that it covers several cities');
    ok((zp.offices || []).length === 2 && zp.offices.some((o) => o.name === 'Calgary') && zp.offices.some((o) => o.name === 'Montreal' && o.phone === '+14165550140' && o.website === site + '/'), "each other city is an office in the profile, with its own address, phone and website");
    ok((await call('GET', '/api/firms/' + zC)).status === 404 && (await call('GET', '/api/firms/' + zM)).status === 404, 'the other listings are gone');
    const hopZ = async (path) => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, location: new URL(r.headers.get('location') || '/x', BASE).pathname }; };
    const zPath = await firmAt(zT);
    const hz = [await hopZ('/firms/' + zC), await hopZ('/' + handleC)];
    ok(hz.every((h) => h.status === 301 && h.location === zPath), "each old address, the /<handle> one included, goes to the one profile in a single step");
    ok(!(await call('GET', '/api/admin/multi-location')).data.sure.some((x) => x.main.slug === zT), 'the company is no longer in the list');
    ok((await call('GET', '/api/admin/multi-location')).data.sure.some((x) => x.main.slug === 'torys-llp'), 'the real firms still are');
    const act = (await call('GET', `/api/admin/audit?action=firm.rename_tag&entity_id=${zT}`)).data.entries;
    ok(act.length === 1 && act[0].detail.to === `Zeta ${run} Partners`, 'dropping the tag from the name is in the activity log');

    // a "check" group is merged by a person, one at a time
    const kc = (await call('GET', '/api/admin/multi-location')).data.check.find((x) => [x.main, ...x.others].some((m) => m.slug === kA));
    const kMain = kc.main.slug;
    const kOne = await call('POST', '/api/admin/multi-location/merge', { main: kMain });
    ok(kOne.status === 200 && kOne.data.merged === 1 && (await call('GET', '/api/firms/' + kMain)).data.offices.length === 1, 'a "check" group is merged on its own, when a person says so');

    // every sure group, the real directory included
    const dupsBefore = (await call('GET', '/api/admin/multi-location')).data.sure;
    const nOthers = dupsBefore.reduce((n, x) => n + x.others.length, 0);
    const all = await call('POST', '/api/admin/multi-location/merge', { all: true });
    // a listing that has office pages of its own is refused (unlink them first); nothing else may be
    const refused = all.data.failed;
    ok(all.status === 200 && all.data.groups === dupsBefore.length && all.data.merged + refused.length === nOthers && refused.every((x) => /office pages of its own/.test(x.error)), `one click merges every sure group (${all.data.groups} companies, ${all.data.merged} of ${nOthers} listings folded in; refused, as it should be: ${JSON.stringify(refused.map((x) => x.slug))})`);
    const after = await call('GET', '/api/admin/multi-location');
    ok(after.data.sure.every((x) => x.others.every((o) => refused.some((r) => r.slug === o.slug))), 'and nothing is left to merge except what was refused');
    ok((await call('GET', '/api/firms/' + pT)).status === 200 && (await call('GET', '/api/firms/' + pC)).status === 200, 'merge all left the paying company\'s listings alone')
    const torys = (await call('GET', '/api/firms/torys-llp')).data;
    ok(torys && (torys.offices || []).some((o) => o.name === 'Calgary') && (await call('GET', '/api/admin/firms?q=torys')).data.firms.filter((x) => /^Torys/.test(x.name)).length === 1, 'Torys is one profile with Calgary inside it');
    const dupLeft = await call('GET', '/api/admin/multi-location');
    ok(dupLeft.data.check.some((x) => [x.main, ...x.others].map((m) => m.slug).sort().join() === [lA, lB].sort().join()) && (await call('GET', '/api/firms/' + lA)).status === 200 && (await call('GET', '/api/firms/' + lB)).status === 200, 'the "check" groups (the same name, a website each) are left for a person: "merge all" never touches them');
    ok((await call('GET', '/api/firms/' + dA)).status === 200 && (await call('GET', '/api/firms/' + dB)).status === 200, 'the two listings in one city were left alone');
  }
}

// --- cross-site requests are refused even with a valid session cookie
ok((await call('PATCH', `/api/admin/leads/${mine.id}`, { status: 'new' }, { origin: 'https://evil.example' })).status === 403, 'cross-origin write refused');
ok((await call('POST', '/api/leads', { name: 'x', email: 'a@b.co' }, { origin: 'https://evil.example' })).status === 403, 'cross-origin lead post refused');

// --- sign out really signs out
ok((await call('POST', '/api/auth/logout')).status === 200, 'logout');
ok((await call('GET', '/api/admin/stats')).status === 401, 'locked again after logout');

console.log(failed ? `\n${failed} FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
