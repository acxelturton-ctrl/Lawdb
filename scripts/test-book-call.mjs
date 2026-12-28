// Our own calendar on /book-a-call, server side (src/routes/book-call.js, src/lib/calendly.js), through the real Worker with a stand-in Calendly:  node scripts/test-book-call.mjs
import worker from '../src/worker.js';
import { readEvent, forget } from '../src/lib/calendly.js';
let bad = 0; const ok = (v, what) => { console.log((v ? 'ok   ' : 'FAIL ') + what); if (!v) bad++; };
const DAY = 86400000, soon = (days, h = 15) => new Date(Math.floor(Date.now() / DAY) * DAY + days * DAY + h * 3600000).toISOString();
const EVENT = { uri: 'https://api.calendly.com/event_types/E', active: true, duration: 30, scheduling_url: 'https://calendly.com/lawdb-info/30min', locations: [{ kind: 'google_conference' }], custom_questions: [{ name: 'Anything to share?', type: 'text', position: 0, enabled: true, required: false }] };
let open = [soon(2), soon(3), soon(40)], seen = [], posted = [], reply = null, event = EVENT;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), out = (c, d) => new Response(JSON.stringify(d), { status: c, headers: { 'content-type': 'application/json' } });
  seen.push({ path: u.pathname, auth: o.headers.authorization });
  if (reply) { const r = reply(u, o); if (r === 'hang') throw Object.assign(new Error('x'), { name: 'TimeoutError' }); if (r) return out(...r); }
  if (u.pathname === '/users/me') return out(200, { resource: { uri: 'U' } });
  if (u.pathname === '/event_types') return out(200, { collection: [{ ...EVENT, uri: 'other', scheduling_url: 'https://calendly.com/lawdb-info/other' }, event] });
  if (u.pathname === '/event_type_available_times') { const a = Date.parse(u.searchParams.get('start_time')), z = Date.parse(u.searchParams.get('end_time')); return z - a > 31 * DAY || a < Date.now() ? out(400, { title: 'Invalid Argument' }) : out(200, { collection: [...open.filter((t) => Date.parse(t) >= a && Date.parse(t) <= z).map((t) => ({ status: 'available', start_time: t.replace('.000Z', 'Z') })), { status: 'unavailable', start_time: soon(4) }] }); }
  posted.push(JSON.parse(o.body)); return out(201, { resource: { status: 'active' } });
};
const shelf = new Map(), counts = {}, waits = [];
globalThis.caches = { default: { match: async (k) => shelf.get(k.url)?.clone(), put: async (k, r) => { shelf.set(k.url, r); } } };
const kept = []; let dbDown = false;
const DB = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => { if (dbDown) throw new Error('down'); kept.push([sql, ...a]); }, first: async () => { const k = a.slice(1).join('|'); counts[k] = (counts[k] || 0) + 1; return { n: counts[k] }; } }) }) };
const ENV = { DB, ASSETS: {}, CALENDLY_TOKEN: 'secret-token', PUBLIC_CACHE_TTL: '0' }, ctx = { waitUntil: (p) => waits.push(p) };
const get = async (q = '', env = ENV) => { const r = await worker.fetch(new Request('https://lawdb.ca/api/book-call/times' + q), env, ctx); await Promise.all(waits); return { status: r.status, cache: r.headers.get('cache-control'), d: await r.json() }; };
const send = async (body, { env = ENV, ip = '1.1.1.1', origin = 'https://lawdb.ca' } = {}) => { const r = await worker.fetch(new Request('https://lawdb.ca/api/book-call', { method: 'POST', headers: { 'content-type': 'application/json', origin, 'cf-connecting-ip': ip }, body: JSON.stringify(body) }), env, ctx); return { status: r.status, text: await r.clone().text(), d: await r.json() }; };
const quiet = console.error; const logs = []; console.error = (...a) => logs.push(a.join(' '));
const good = () => ({ start: open[0], name: 'Test Person', email: 'person@example.com', about: 'example.com', zone: 'America/Vancouver', utm: { source: 'email', medium: 'brevo', campaign: 'seo-offer' } });

// the open times
let r = await get(); ok(r.d.ready && r.d.minutes === 30 && r.d.more === true && r.d.times.join() === open.slice(0, 2).join(), 'the first 31 days of open times come back, without the ones that are not open');
r = await get('?w=1'); ok(r.d.times.join() === open[2] && r.d.more === false, 'the next 31 days are a second question');
ok((await get('?w=99')).d.more === false && (await get('?w=abc')).d.more === true, 'nobody can ask further ahead than that');
ok(seen.every((s) => s.auth === 'Bearer secret-token') && !JSON.stringify(r).includes('secret-token'), 'the key goes to Calendly and never to the visitor');
ok(seen.filter((s) => s.path === '/users/me').length === 1, 'the event is looked up once and remembered');
{ const before = seen.length, live = { ...ENV, PUBLIC_CACHE_TTL: undefined }; const a = await get('', live), b = await get('?w=0&junk=1', live); ok(a.d.ready && b.d.ready && seen.length === before + 1 && /max-age=120/.test(a.cache), 'with the live site\'s caching on, a second look costs Calendly nothing, whatever is added to the address'); shelf.clear(); }
ok((await get('', { ...ENV, CALENDLY_TOKEN: '' })).d.ready === false, 'without a key the page is told to use Calendly\'s own calendar');
forget(); reply = () => [401, { title: 'Unauthenticated' }]; r = await get(); ok(r.status === 200 && r.d.ready === false, 'a key that stopped working does the same'); reply = null; forget();

// booking
r = await send(good()); let p = posted[0];
ok(r.status === 201 && r.d.ok && r.d.start === open[0] && p.event_type === EVENT.uri && p.start_time === open[0] && p.invitee.email === 'person@example.com' && p.invitee.timezone === 'America/Vancouver', 'a booking reaches Calendly with the right time, person and time zone');
ok(p.location.kind === 'google_conference' && p.questions_and_answers[0].question === 'Anything to share?' && p.questions_and_answers[0].answer === 'example.com' && p.tracking.utm_source === 'email' && p.tracking.utm_campaign === 'seo-offer', 'with Google Meet, the firm\'s website, and the email campaign it came from');
await Promise.all(waits); ok(counts['ev|booked-call|/book-a-call'] === 1, 'and is counted, with no name');
ok(kept.length === 1 && /^UPDATE users SET call_at = \? WHERE email = \?$/.test(kept[0][0]) && kept[0][1] === open[0] && kept[0][2] === 'person@example.com', 'the time is kept on the account with that email, if there is one, and nothing else is');
await send({ ...good(), page: 'account' }, { ip: '8' }); await Promise.all(waits); ok(counts['ev|booked-call|/account'] === 1 && counts['ev|booked-call|/book-a-call'] === 1, 'a call booked from the account is counted apart from the Book a Call page');
dbDown = true; ok((await send(good(), { ip: '9' })).status === 201, 'a booking stands even when the time could not be kept'); dbDown = false;
const n = posted.length, k0 = kept.length;
ok((await send({ ...good(), start: soon(4) }, { ip: '2' })).d.code === 'taken' && posted.length === n, 'a time that has gone is refused before it uses up one of the day\'s bookings');
for (const [what, body] of [['no name', { name: ' ' }], ['a wrong email', { email: 'x@' }], ['a time in the past', { start: soon(-2) }], ['a time a year away', { start: soon(300) }], ['a time that is not one', { start: 'tomorrow' }]]) ok((await send({ ...good(), ...body }, { ip: '3' })).status === 422 && posted.length === n, `${what} is refused`);
ok((await send({ ...good(), botcheck: true }, { ip: '4' })).d.ok && posted.length === n, 'a robot that ticks the hidden box books nothing');
ok((await send(good(), { ip: '5', origin: 'https://evil.example' })).status === 403 && posted.length === n, 'another website cannot book through us');
await send({ ...good(), zone: 'Moon/Base', about: '' }, { ip: '6' }); p = posted.pop(); ok(p.invitee.timezone === 'America/Toronto' && !p.questions_and_answers, 'an unknown time zone becomes Toronto\'s, and an empty box is not sent');
{ const left = []; for (let i = 0; i < 6; i++) left.push((await send(good(), { ip: '7' })).status); ok(left.join() === '201,201,201,201,503,503', 'one visitor can try four times a day'); }

// when Calendly has a problem
const fail = async (code, data) => { reply = (u) => (u.pathname === '/invitees' ? (code === 'hang' ? 'hang' : [code, data || {}]) : null); const x = await send(good(), { ip: 'f' + Math.random() }); reply = null; return x; };
ok((await fail(429)).d.code === 'off' && (await fail(403, { title: 'Permission Denied' })).d.code === 'off', 'past the daily limit, or without permission, the visitor gets Calendly\'s own calendar');
ok((await fail('hang')).d.code === 'unsure' && (await fail(500)).d.code === 'unsure', 'when it is not known whether the booking went through, the visitor is told so');
ok((await fail(400, { title: 'Invalid Argument', details: [{ parameter: 'invitee.email', message: 'person@example.com is invalid' }] })).status === 422, 'an address Calendly refuses is asked for again');
ok(logs.length > 3 && !/person@example|Test Person|secret-token/.test(logs.join()), 'the logs never hold a name, an address or the key');

ok(kept.length === k0 + 5, 'a booking that did not go through keeps nothing');

// an event the short form cannot book is left to Calendly
ok(readEvent({ ...EVENT, custom_questions: [{ name: 'Phone', type: 'phone_number', enabled: true, required: true, position: 0 }] }) === null && readEvent({ ...EVENT, locations: [{ kind: 'outbound_call' }] }) === null && readEvent({ ...EVENT, locations: [{ kind: 'zoom_conference' }, { kind: 'google_conference' }] }) === null && readEvent({ ...EVENT, active: false }) === null, 'an event that needs a phone number or a choice, or is switched off, is not offered');
ok(readEvent({ ...EVENT, locations: null, custom_questions: [] }).question === null && readEvent({ ...EVENT, custom_questions: [{ name: 'Your website', type: 'string', enabled: true, required: true, position: 2 }] }).question.required === true, 'one with no question, or with one required line of text, is');
console.error = quiet;
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); } console.log('\nour own booking calendar checks passed');
