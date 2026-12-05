// The Concierge, layer 2 (src/lib/consult.js, src/lib/consult-text.js, the routes, your-consultation.html/js/css, the firm's Consultation times and the buttons next to an unlocked inquiry):
//   node --no-warnings scripts/test-consult.mjs
// Runs the real code on a real in-memory database built from the migrations (scripts/lib/intake-harness.mjs). Time is passed in, so a week of reminders runs in a moment.
import { readFileSync } from 'node:fs';
import * as B from '../src/lib/consult.js';
import * as T from '../src/lib/consult-text.js';
import * as mk from '../src/lib/marketplace.js';
import * as routes from '../src/routes/marketplace.js';
import { makeDb, fakeAI } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};
const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e.status || 500; } };
const HOUR = 3600e3, DAY = 24 * HOUR;

// ---------------------------------------------------------------- time zones
const TO = 'America/Toronto';
ok(new Date(B.zonedToUtc(2026, 12, 10, 10, 0, TO)).toISOString() === '2026-12-10T15:00:00.000Z' && new Date(B.zonedToUtc(2027, 7, 10, 10, 0, TO)).toISOString() === '2027-07-10T14:00:00.000Z', '10:00 in Toronto is 15:00 UTC in winter and 14:00 UTC in summer');
ok(Object.values(B.TZ).every((z) => { for (const [y, m, d] of [[2026, 12, 10], [2027, 7, 10]]) { const p = B.localParts(B.zonedToUtc(y, m, d, 9, 0, z), z); if (p.hh !== 9 || p.mm !== 0 || p.d !== d) return false; } return true; }) && new Date(B.zonedToUtc(2027, 7, 10, 9, 0, 'America/Regina')).toISOString() === '2027-07-10T15:00:00.000Z' && new Date(B.zonedToUtc(2026, 12, 10, 9, 0, 'America/Regina')).toISOString() === '2026-12-10T15:00:00.000Z', 'in every province 9:00 is 9:00 on that clock (whatever the clock rules say), and Saskatchewan has no clock change');
ok(B.zonedToUtc(2027, 3, 14, 2, 30, TO) === null && B.zonedToUtc(2026, 11, 1, 1, 30, TO) !== null, 'a time the clocks skip does not exist; one they repeat does');
ok(B.tzOf('BC') === 'America/Vancouver' && B.tzOf('QC') === 'America/Toronto' && B.tzOf('PE') === 'America/Halifax' && B.tzOf('??') === 'America/Toronto' && Object.keys(B.TZ).length === mk.PROVINCE_CODES.length, 'every province has its clock');

// ---------------------------------------------------------------- the firm's rules
const good = { windows: [1, 2, 3, 4, 5].map((day) => ({ day, from: '09:00', to: '17:00' })), minutes: 30, noticeHours: 2, daysAhead: 14, perDay: 6, kind: 'phone', place: '', replyTo: '', auto: false };
const times = B.cleanTimes(good);
ok(times.windows.length === 5 && times.minutes === 30 && times.kind === 'phone' && times.link === '' && times.auto === false, 'good hours are accepted');
const bads = {
  'a day that does not exist': { ...good, windows: [{ day: 8, from: '09:00', to: '17:00' }] },
  'a time that is not a time': { ...good, windows: [{ day: 1, from: '9am', to: '17:00' }] },
  'hours shorter than one consultation': { ...good, windows: [{ day: 1, from: '09:00', to: '09:20' }] },
  'two blocks that overlap': { ...good, windows: [{ day: 1, from: '09:00', to: '12:00' }, { day: 1, from: '11:00', to: '15:00' }] },
  'a length that is not offered': { ...good, minutes: 17 },
  'a notice that is not offered': { ...good, noticeHours: 1 },
  'a video call with no link': { ...good, kind: 'video', link: '' },
  'a video link that is not https': { ...good, kind: 'video', link: 'http://zoom.example/j/1' },
  'a video link with a password in it': { ...good, kind: 'video', link: 'https://user:pw@zoom.example/j/1' },
  'an office with no address': { ...good, kind: 'office', place: '' },
  'a reply address that is not one': { ...good, replyTo: 'not-an-email' },
  'too many a day': { ...good, perDay: 40 },
  'a way to meet that does not exist': { ...good, kind: 'carrier-pigeon' },
};
for (const [label, input] of Object.entries(bads)) ok(await fails(() => B.cleanTimes(input)) === 422, `rejected: ${label}`);
const video = B.cleanTimes({ ...good, kind: 'video', link: ' https://meet.example.com/room?x=1 ', replyTo: 'Desk@Firm.CA ', auto: true });
ok(video.link === 'https://meet.example.com/room?x=1' && video.replyTo === 'desk@firm.ca' && video.auto === true, 'a video link and a reply address are tidied, and "automatic" only when it is exactly true');
ok(B.cleanTimes({ ...good, auto: 'yes' }).auto === false && B.cleanTimes({ windows: [] }).windows.length === 0 && !B.timesReady(B.cleanTimes({})), 'nothing is on by accident, and no hours means not ready');

// ---------------------------------------------------------------- the open times
const MON = new Date('2026-12-07T12:00:00Z'); // Monday 7:00 in Toronto
const slots = B.generateSlots(times, TO, { now: MON });
ok(slots.length === 6 * 11 && slots[0].start === '2026-12-07T14:00:00.000Z' && slots[0].end === '2026-12-07T14:30:00.000Z' && slots.every((s) => !['6', '0'].includes(String(new Date(s.start).getUTCDay()))), 'eleven working days in the next two weeks and a day, six a day at most, from 9:00 Toronto time, none on a weekend');
ok(B.generateSlots(times, TO, { now: new Date('2026-12-07T13:40:00Z') })[0].start === '2026-12-07T16:00:00.000Z', 'two hours\' notice: at 8:40 the first time is 11:00, not 9:00 or 10:30');
const booked1 = [{ start: Date.parse('2026-12-07T14:00:00Z'), end: Date.parse('2026-12-07T14:30:00Z') }];
const s2 = B.generateSlots(times, TO, { now: MON, booked: booked1 });
ok(!s2.some((s) => s.start === '2026-12-07T14:00:00.000Z') && s2.filter((s) => s.day === '2026-12-07').length === 5, 'a booked time is gone, and it counts toward the day\'s limit');
ok(B.generateSlots({ ...times, minutes: 60 }, TO, { now: MON, booked: [{ start: Date.parse('2026-12-07T14:30:00Z'), end: Date.parse('2026-12-07T15:00:00Z') }] }).every((s) => !(s.start < '2026-12-07T15:00:00.000Z' && s.end > '2026-12-07T14:30:00.000Z')), 'a longer consultation cannot overlap a booked half hour');
const gap = B.generateSlots(B.cleanTimes({ windows: [{ day: 7, from: '02:00', to: '04:00' }], perDay: 12, noticeHours: 2, daysAhead: 7 }), TO, { now: new Date('2027-03-10T12:00:00Z') });
ok(gap.length === 2 && gap[0].start === '2027-03-14T07:00:00.000Z', 'on the night the clocks go forward the hour that does not exist is skipped (03:00 and 03:30 only)');
ok(B.generateSlots(B.cleanTimes({}), TO, { now: MON }).length === 0, 'no hours, no times');

// ---------------------------------------------------------------- the people and the firm
const { raw: sql, d1 } = makeDb();
sql.exec("INSERT INTO marketplace_config (key, value) VALUES ('open', 'true')");
sql.exec("INSERT INTO firms (slug, name, city, province, region, data, status) VALUES ('f1', 'Smith & Co, Barristers', 'Ottawa', 'ON', 'ottawa', '{}', 'live'), ('f2', 'Other Firm', 'Vancouver', 'BC', 'vancouver', '{}', 'live')");
sql.exec("INSERT INTO users (email) VALUES ('owner@smith.example'), ('second@smith.example')");
sql.exec("INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (1, 'f1', 'approved', 'Owner'), (2, 'f1', 'approved', 'Second')");
const env = { DB: d1, AI: fakeAI('good', []), SITE_ORIGIN: 'https://lawdb.ca' };
const ORIGIN = 'https://lawdb.ca';
const sent = [];
const mail = async (m) => { sent.push(m); };
const person = { name: 'Pat Lee', email: 'pat@example.com', phone: '613 555 0142', practiceArea: 'injury', province: 'ON', city: 'Ottawa', urgency: 'week', description: 'I was rear-ended last March on Bank Street and my neck still hurts. The insurer keeps calling me.' };
let ip = 0;
async function lead(over = {}, firm = 'f1') {
  const l = await mk.createInquiry(env, { ...person, ...over }, { source: 'general', ipHash: 'ip' + (++ip) });
  sql.exec(`UPDATE marketplace_leads SET status = 'unlocked', firm_slug = '${firm}', unlocked_at = datetime('now'), price_paid = 45 WHERE id = ${l.id}`);
  return l.id;
}
const row = (id) => sql.prepare('SELECT * FROM marketplace_consults WHERE lead_id = ?').get(id);
const last = () => sent[sent.length - 1];

ok(await fails(() => B.saveTimes(env, 'f1', { windows: [{ day: 9, from: '09:00', to: '10:00' }] })) === 422 && (await B.getTimes(env, 'f1')).windows.length === 0, 'bad hours are not saved, and a firm with none saved has none');
await B.saveTimes(env, 'f1', good);
const saved = await B.getTimes(env, 'f1');
ok(saved.windows.length === 5 && saved.minutes === 30 && await B.firmTz(env, 'f1') === TO && await B.firmTz(env, 'f2') === 'America/Vancouver', 'a firm\'s hours are saved, and its clock comes from its province');

// ---- offering
const a = await lead();
ok(await fails(() => B.offer(env, 'f2', a, { origin: ORIGIN, mail, now: MON })) === 404, 'only the firm that unlocked the inquiry can offer times');
const free = await mk.createInquiry(env, { ...person, email: 'free@example.com' }, { source: 'general', ipHash: 'ipx' });
ok(await fails(() => B.offer(env, 'f1', free.id, { origin: ORIGIN, mail, now: MON })) === 404 && sent.length === 0, 'nothing goes out for an inquiry nobody has unlocked');
await B.saveTimes(env, 'f2', { windows: [] });
const f2lead = await lead({}, 'f2');
ok(await fails(() => B.offer(env, 'f2', f2lead, { origin: ORIGIN, mail, now: MON })) === 422 && sent.length === 0, 'a firm with no hours set is told to set them first');
const consultA = await B.offer(env, 'f1', a, { origin: ORIGIN, mail, now: MON });
const ra = row(a);
ok(consultA.status === 'offered' && /^[0-9a-f]{48}$/.test(ra.token) && ra.offers === 1 && ra.lang === 'en' && ra.offered_by === 'firm', 'the offer makes one thread with a secret link');
ok(sent.length === 1 && sent[0].to === 'pat@example.com' && sent[0].replyTo === 'owner@smith.example' && sent[0].subject.includes('Smith & Co, Barristers') && sent[0].text.includes(`${ORIGIN}/your-consultation#${ra.token}`) && sent[0].text.includes(`${ORIGIN}/your-consultation#${ra.token}/stop`), 'the person gets an email in the firm\'s name, replies go to the firm, and it carries the link and a stop link');
ok(/automated/i.test(sent[0].text) && /not legal advice/i.test(sent[0].text) && /30-minute phone call/.test(sent[0].text) && !/undefined|\[object/.test(sent[0].text + sent[0].html), 'it says it is automated and not legal advice, and says what is offered');
ok(!sent[0].html.includes('<b>') && sent[0].html.includes('Smith &amp; Co, Barristers'), 'the firm\'s name is escaped in the HTML');
ok(await fails(() => B.offer(env, 'f1', a, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 30 * 60000) })) === 429, 'the firm cannot send the same person times twice within an hour');
await B.offer(env, 'f1', a, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 2 * HOUR) });
await B.offer(env, 'f1', a, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 4 * HOUR) });
ok(row(a).offers === 3 && await fails(() => B.offer(env, 'f1', a, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 8 * HOUR) })) === 409 && sent.length === 3, 'three offers at most per inquiry, and then the firm is told to contact the person itself');

// ---- the person's page
const tokenA = row(a).token;
const view = await B.personView(env, await B.loadByToken(env, tokenA), { now: MON });
ok(view.status === 'offered' && view.firm.name === 'Smith & Co, Barristers' && view.firstName === 'Pat' && view.slots.length === 66 && view.minutes === 30 && view.tz === TO && view.how.kind === 'phone' && /call you at the number you gave/.test(view.how.text), 'the page shows the firm, the first name, the open times and how it will happen');
ok(view.bring.length === 4 && /Photos of your injuries/.test(view.bring[0]) && view.booking === null && view.how.link === '', 'a list of what to have ready (not advice), and no booking yet');
ok(JSON.stringify(view).indexOf('pat@example.com') < 0 && JSON.stringify(view).indexOf('613') < 0 && !('slug' in view.firm), 'the page never shows the person\'s email or phone, or the firm\'s internal name');
ok(await B.loadByToken(env, 'a'.repeat(48)) === null && await B.loadByToken(env, 'nope') === null && await B.loadByToken(env, undefined) === null, 'a wrong link finds nothing');

// ---- picking
const pickA = view.slots.find((s) => s.start.startsWith('2026-12-10'));
const ok1 = await B.pick(env, await B.loadByToken(env, tokenA), pickA.start, { origin: ORIGIN, mail, now: MON });
const ra2 = row(a);
ok(ok1.status === 'booked' && ra2.slot_start === pickA.start.slice(0, 19).replace('T', ' ') && ra2.tz === TO && ra2.kind === 'phone' && ra2.booked_at && ra2.changes === 0, 'picking a time books it, with the firm\'s clock and how it will happen');
const confirmA = sent.find((m) => /booked:/.test(m.subject) && m.to === 'pat@example.com'), noticeA = sent.find((m) => Array.isArray(m.to));
ok(confirmA && confirmA.text.includes('Thursday, December 10') && /EST/.test(confirmA.text) && confirmA.text.includes(`/api/marketplace/consult/${tokenA}/calendar.ics`) && confirmA.text.includes('Photos of your injuries') && confirmA.text.includes('To change or cancel'), 'the person gets a confirmation with the time, a calendar link, what to have ready and a way to change it');
ok(noticeA && noticeA.to.join() === 'owner@smith.example,second@smith.example' && /Consultation booked: Pat/.test(noticeA.subject) && !/pat@example\.com|613/.test(noticeA.text), 'the firm\'s owners are told, without the person\'s contact details in the email');
const view2 = await B.personView(env, await B.loadByToken(env, tokenA), { now: MON });
ok(view2.status === 'booked' && view2.booking.when.startsWith('Thursday, December 10') && /call you at the number you gave/.test(view2.how.text), 'the page now shows the booking');
ok(view2.canMove === true && view2.slots.some((s) => s.start === pickA.start) && view2.slots.length > 0, 'and still lets the person move it (their own time stays pickable)');

// a second person cannot take the same time (or one that overlaps it)
const b = await lead({ email: 'sam@example.com', name: 'Sam Rivera' });
await B.offer(env, 'f1', b, { origin: ORIGIN, mail, now: MON });
const tokenB = row(b).token;
ok(await fails(async () => B.pick(env, await B.loadByToken(env, tokenB), pickA.start, { origin: ORIGIN, mail, now: MON })) === 409, 'the same time cannot be booked twice');
ok(!(await B.personView(env, await B.loadByToken(env, tokenB), { now: MON })).slots.some((s) => s.start === pickA.start), 'and it is no longer offered to anyone else');
ok(await fails(async () => B.pick(env, await B.loadByToken(env, tokenB), '2026-12-10T15:07:00.000Z', { origin: ORIGIN, mail, now: MON })) === 409
  && await fails(async () => B.pick(env, await B.loadByToken(env, tokenB), '2026-12-12T15:00:00.000Z', { origin: ORIGIN, mail, now: MON })) === 409
  && await fails(async () => B.pick(env, await B.loadByToken(env, tokenB), 'tomorrow', { origin: ORIGIN, mail, now: MON })) === 409
  && await fails(async () => B.pick(env, await B.loadByToken(env, tokenB), '2026-12-07T10:00:00.000Z', { origin: ORIGIN, mail, now: MON })) === 409, 'a time the firm never offered, a Saturday, nonsense and a time inside the notice are all refused');
// two people at the same moment: one statement checks and writes, so only one wins
const c = await lead({ email: 'c@example.com' }), d = await lead({ email: 'd@example.com' });
await B.offer(env, 'f1', c, { origin: ORIGIN, mail, now: MON }); await B.offer(env, 'f1', d, { origin: ORIGIN, mail, now: MON });
const target = view.slots.find((s) => s.start.startsWith('2026-12-11'));
const race = await Promise.allSettled([B.pick(env, await B.loadByToken(env, row(c).token), target.start, { origin: ORIGIN, mail, now: MON }), B.pick(env, await B.loadByToken(env, row(d).token), target.start, { origin: ORIGIN, mail, now: MON })]);
ok(race.filter((r) => r.status === 'fulfilled').length === 1 && race.filter((r) => r.status === 'rejected').length === 1 && sql.prepare("SELECT COUNT(*) AS n FROM marketplace_consults WHERE slot_start = ? AND status = 'booked'").get(target.start.slice(0, 19).replace('T', ' ')).n === 1, 'two people picking the same time at once: one gets it, the other is told it was just taken');
ok(/CREATE UNIQUE INDEX uq_mpc_slot ON marketplace_consults \(firm_slug, slot_start\) WHERE status = 'booked'/.test(read('migrations/0051_marketplace_consults.sql')), 'and the database itself refuses a double booking (a unique index)');

// ---- moving, cancelling, stopping
const pickA2 = view2.slots.find((s) => s.start.startsWith('2026-12-14'));
const moved = await B.pick(env, await B.loadByToken(env, tokenA), pickA2.start, { origin: ORIGIN, mail, now: MON });
ok(moved.status === 'booked' && row(a).changes === 1 && row(a).slot_start.startsWith('2026-12-14') && /moved:/.test(sent.filter((m) => m.to === 'pat@example.com').at(-1).subject) && /Consultation moved/.test(sent.filter((m) => Array.isArray(m.to)).at(-1).subject), 'moving a booked time keeps one booking, tells both sides, and counts the move');
ok((await B.openSlots(env, 'f1', { now: MON })).slots.some((s) => s.start === pickA.start), 'the time that was given up is open again');
await B.pick(env, await B.loadByToken(env, tokenA), pickA.start, { origin: ORIGIN, mail, now: MON });
await B.pick(env, await B.loadByToken(env, tokenA), pickA2.start, { origin: ORIGIN, mail, now: MON });
ok(row(a).changes === 3 && await fails(async () => B.pick(env, await B.loadByToken(env, tokenA), pickA.start, { origin: ORIGIN, mail, now: MON })) === 409 && (await B.personView(env, await B.loadByToken(env, tokenA), { now: MON })).canMove === false, 'three moves at most, then the person is pointed to the firm');
const cancelled = await B.cancelByPerson(env, await B.loadByToken(env, tokenA), { origin: ORIGIN, mail });
ok(cancelled.status === 'cancelled' && /cancelled/.test(sent.at(-1).subject) && Array.isArray(sent.at(-1).to) && (await B.openSlots(env, 'f1', { now: MON })).slots.some((s) => s.start === pickA2.start), 'cancelling frees the time and tells the firm');
ok(await fails(async () => B.cancelByPerson(env, await B.loadByToken(env, tokenA), { origin: ORIGIN, mail })) === 409 && await fails(async () => B.pick(env, await B.loadByToken(env, tokenA), pickA.start, { origin: ORIGIN, mail, now: MON })) === 409, 'a cancelled thread takes no more bookings and cannot be cancelled twice');

// stopping
const e1 = await lead({ email: 'stop@example.com' });
await B.offer(env, 'f1', e1, { origin: ORIGIN, mail, now: MON });
const stoppedRow = await B.stopEmails(env, await B.loadByToken(env, row(e1).token));
ok(stoppedRow.stopped === 1 && await fails(() => B.offer(env, 'f1', e1, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 5 * HOUR) })) === 409, 'once the person says "stop these emails" the firm cannot send more either');
const before = sent.length;
const jobsStopped = await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 30 * HOUR) });
ok(!sent.slice(before).some((m) => m.to === 'stop@example.com'), 'and the scheduled job sends that person nothing');

// ---------------------------------------------------------------- the firm after the offer
const f = await lead({ email: 'after@example.com' });
await B.offer(env, 'f1', f, { origin: ORIGIN, mail, now: MON });
const tokenF = row(f).token;
const slotF = (await B.personView(env, await B.loadByToken(env, tokenF), { now: MON })).slots.find((s) => s.start.startsWith('2026-12-08'));
await B.pick(env, await B.loadByToken(env, tokenF), slotF.start, { origin: ORIGIN, mail, now: MON });
ok(await fails(() => B.markOutcome(env, 'f1', f, 'completed', { origin: ORIGIN, mail, now: MON })) === 409, 'a consultation cannot be marked before it has finished');
const mapped = (await B.forLeads(env, 'f1', [f], { now: MON }))[f];
const after = new Date(Date.parse(slotF.end) + 5 * 60000);
const mapped2 = (await B.forLeads(env, 'f1', [f], { now: after }))[f];
ok(mapped.status === 'booked' && mapped.canMark === false && mapped2.canMark === true && mapped.start === slotF.start && mapped.tz === TO && mapped.canOffer === true, 'the firm\'s list says what is booked, and offers "it happened" only once it has finished');
await B.markOutcome(env, 'f1', f, 'no_show', { origin: ORIGIN, mail, now: after });
const rf = row(f);
ok(rf.status === 'offered' && rf.missed === 1 && rf.slot_start === null && /missed each other/.test(sent.at(-1).subject) && sent.at(-1).to === 'after@example.com' && rf.nudges === 0, 'the first no-show invites the person once more, with the same link');
const slotF2 = (await B.personView(env, await B.loadByToken(env, tokenF), { now: after })).slots[0];
await B.pick(env, await B.loadByToken(env, tokenF), slotF2.start, { origin: ORIGIN, mail, now: after });
const after2 = new Date(Date.parse(slotF2.end) + 5 * 60000), n0 = sent.length;
await B.markOutcome(env, 'f1', f, 'no_show', { origin: ORIGIN, mail, now: after2 });
ok(row(f).status === 'no_show' && row(f).missed === 2 && sent.length === n0, 'the second no-show is final, and nothing more is sent');
ok(await fails(() => B.markOutcome(env, 'f1', f, 'completed', { origin: ORIGIN, mail, now: after2 })) === 409 && await fails(() => B.markOutcome(env, 'f1', f, 'sleeping', { origin: ORIGIN, mail, now: after2 })) === 422, 'an outcome needs a booked consultation, and must be one of the two');
const g = await lead({ email: 'done@example.com' });
await B.offer(env, 'f1', g, { origin: ORIGIN, mail, now: MON });
const slotG = (await B.personView(env, await B.loadByToken(env, row(g).token), { now: MON })).slots.find((s) => s.start.startsWith('2026-12-09'));
await B.pick(env, await B.loadByToken(env, row(g).token), slotG.start, { origin: ORIGIN, mail, now: MON });
await B.markOutcome(env, 'f1', g, 'completed', { origin: ORIGIN, mail, now: new Date(Date.parse(slotG.end) + 60000) });
ok(row(g).status === 'completed' && await fails(() => B.offer(env, 'f1', g, { origin: ORIGIN, mail, now: new Date(Date.parse(slotG.end) + 5 * HOUR) })) === 409, 'a completed consultation is final');
const h = await lead({ email: 'firmcancel@example.com' });
await B.offer(env, 'f1', h, { origin: ORIGIN, mail, now: MON });
const slotH = (await B.personView(env, await B.loadByToken(env, row(h).token), { now: MON })).slots.find((s) => s.start.startsWith('2026-12-09T15'));
await B.pick(env, await B.loadByToken(env, row(h).token), slotH.start, { origin: ORIGIN, mail, now: MON });
await B.cancelByFirm(env, 'f1', h, { origin: ORIGIN, mail });
ok(row(h).status === 'cancelled' && sent.at(-1).to === 'firmcancel@example.com' && /cancelled your consultation/.test(sent.at(-1).subject), 'when the firm cancels, the person is told');
await B.offer(env, 'f1', h, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 3 * HOUR) });
ok(row(h).status === 'offered' && row(h).offers === 2 && row(h).slot_start === null, 'and the firm can offer new times on the same thread');
const slotH2 = (await B.personView(env, await B.loadByToken(env, row(h).token), { now: MON })).slots[3];
await B.pick(env, await B.loadByToken(env, row(h).token), slotH2.start, { origin: ORIGIN, mail, now: MON });
await B.offer(env, 'f1', h, { origin: ORIGIN, mail, now: new Date(MON.getTime() + 5 * HOUR) });
ok(row(h).status === 'offered' && /needs to move/.test(sent.at(-1).subject), 'moving a booked consultation from the firm\'s side releases the time and asks the person to choose again');
await B.closeForLead(env, h);
ok(row(h).status === 'closed', 'a junk report that is approved closes the thread');

// ---------------------------------------------------------------- safety, French, automatic
const sf = await lead({ email: 'afraid@example.com', practiceArea: 'family', description: 'My husband hit me last week and I am afraid for my safety. I want to separate.' });
sql.exec(`UPDATE marketplace_intake SET safety = 'danger' WHERE lead_id = ${sf}`);
await B.saveTimes(env, 'f1', { ...good, auto: true });
const n1 = sent.length;
ok(await B.autoOffer(env, 'f1', sf, { origin: ORIGIN, mail, now: MON }) === null && sent.length === n1 && !row(sf), 'an inquiry with a safety flag is never offered automatically (a person calls that one)');
const manual = await B.offer(env, 'f1', sf, { origin: ORIGIN, mail, now: MON });
ok(manual.status === 'offered' && sent.length === n1 + 1, 'the firm can still offer times to it by hand');
const auto1 = await lead({ email: 'auto@example.com' });
const au = await B.autoOffer(env, 'f1', auto1, { origin: ORIGIN, mail, now: MON });
ok(au && au.status === 'offered' && row(auto1).offered_by === 'auto' && sent.at(-1).to === 'auto@example.com', 'with "offer times automatically" on, an unlocked inquiry gets the offer at once');
await B.saveTimes(env, 'f1', { ...good, auto: false });
const auto2 = await lead({ email: 'auto2@example.com' });
const n2 = sent.length;
ok(await B.autoOffer(env, 'f1', auto2, { origin: ORIGIN, mail, now: MON }) === null && sent.length === n2 && !row(auto2), 'with it off, nothing is sent');
await B.saveTimes(env, 'f1', { ...good, auto: true, windows: [] });
ok(await B.autoOffer(env, 'f1', auto2, { origin: ORIGIN, mail, now: MON }) === null && !row(auto2), 'and with no hours set, it does nothing and does not fail the unlock');
await B.saveTimes(env, 'f1', good);
const fr = await lead({ email: 'fr@example.com', practiceArea: 'family', description: 'Je me suis séparé de ma conjointe et nous avons deux enfants. Je voudrais de l’aide pour la garde.' });
await B.offer(env, 'f1', fr, { origin: ORIGIN, mail, now: MON });
ok(row(fr).lang === 'fr' && /choisissez l’heure/.test(sent.at(-1).subject) && /automatique/.test(sent.at(-1).text) && /avis juridique/.test(sent.at(-1).text) && /appel téléphonique/.test(sent.at(-1).text), 'a person who wrote in French gets French');
const frView = await B.personView(env, await B.loadByToken(env, row(fr).token), { now: MON });
ok(frView.lang === 'fr' && /Les noms et dates de naissance/.test(frView.bring[0]) && /Appel téléphonique/.test(frView.how.text), 'and the page\'s lists and sentences are French');

// ---------------------------------------------------------------- the scheduled job
const T0 = new Date('2026-12-07T15:00:00Z');
const j = await lead({ email: 'job@example.com' });
await B.offer(env, 'f1', j, { origin: ORIGIN, mail, now: T0 });
const jobs = async (hours) => { const k = sent.length; const r = await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(T0.getTime() + hours * HOUR) }); return { ...r, mails: sent.slice(k).filter((m) => m.to === 'job@example.com') }; };
ok((await jobs(23)).mails.length === 0, 'no nudge in the first day');
const n24 = await jobs(25);
ok(n24.mails.length === 1 && /Still looking for a lawyer/.test(n24.mails[0].subject) && row(j).nudges === 1, 'a nudge a day after the offer');
ok((await jobs(25)).mails.length === 0 && (await jobs(26)).mails.length === 0, 'the same run again sends nothing (each message is claimed before it is sent)');
ok((await jobs(60)).mails.length === 0, 'no second nudge until three days have passed');
const n72 = await jobs(74);
ok(n72.mails.length === 1 && /Last reminder/.test(n72.mails[0].subject) && /won’t write again/.test(n72.mails[0].text) && row(j).nudges === 2, 'a last nudge at three days, which says it is the last');
ok((await jobs(100)).mails.length === 0 && (await jobs(150)).mails.length === 0 && row(j).nudges === 2, 'and never a third');
await jobs(24 * 7 + 1);
ok(row(j).status === 'closed', 'an offer nobody answers closes after a week');
const k = await lead({ email: 'quiet@example.com' });
await B.offer(env, 'f1', k, { origin: ORIGIN, mail, now: T0 });
await B.saveTimes(env, 'f1', { ...good, windows: [] });
const nq = sent.length;
await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(T0.getTime() + 25 * HOUR) });
ok(!sent.slice(nq).some((m) => m.to === 'quiet@example.com') && row(k).nudges === 0, 'no nudge when the firm has no time left to offer');
await B.saveTimes(env, 'f1', good);
const gone = await lead({ email: 'gone@example.com' });
await B.offer(env, 'f1', gone, { origin: ORIGIN, mail, now: T0 });
sql.exec(`UPDATE marketplace_leads SET details = NULL WHERE id = ${gone}`);
await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(T0.getTime() + HOUR) });
ok(row(gone).status === 'closed', 'a thread whose person\'s details have been cleared closes at once');

// reminders
const r1 = await lead({ email: 'remind@example.com' });
await B.offer(env, 'f1', r1, { origin: ORIGIN, mail, now: T0 });
const slotR = (await B.personView(env, await B.loadByToken(env, row(r1).token), { now: T0 })).slots.find((s) => s.start.startsWith('2026-12-10T16'));
await B.pick(env, await B.loadByToken(env, row(r1).token), slotR.start, { origin: ORIGIN, mail, now: T0 });
const S = Date.parse(slotR.start);
const rem = async (msBefore) => { const kk = sent.length; await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(S - msBefore) }); return sent.slice(kk).filter((m) => m.to === 'remind@example.com'); };
ok((await rem(30 * HOUR)).length === 0, 'no reminder two days ahead');
const m24 = await rem(23 * HOUR);
ok(m24.length === 1 && /Reminder/.test(m24[0].subject) && /Photos of your injuries/.test(m24[0].text) && row(r1).reminded24 === 1, 'a reminder the day before, with what to have ready');
ok((await rem(22 * HOUR)).length === 0 && (await rem(5 * HOUR)).length === 0, 'once');
const m2 = await rem(HOUR);
ok(m2.length === 1 && /starts soon/.test(m2[0].subject) && row(r1).reminded2 === 1 && (await rem(HOUR / 2)).length === 0, 'another two hours before, once');
ok((await rem(-HOUR)).length === 0, 'and none after the time has passed');
const r2 = await lead({ email: 'late@example.com' });
await B.offer(env, 'f1', r2, { origin: ORIGIN, mail, now: T0 });
const slotL = (await B.personView(env, await B.loadByToken(env, row(r2).token), { now: T0 })).slots.find((s) => s.start.startsWith('2026-12-08T14'));
await B.pick(env, await B.loadByToken(env, row(r2).token), slotL.start, { origin: ORIGIN, mail, now: T0 });
const SL = Date.parse(slotL.start);
const kl = sent.length;
await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(SL - 12 * HOUR) });
ok(!sent.slice(kl).some((m) => m.to === 'late@example.com'), 'a booking made less than a day ahead gets no day-before reminder');
await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(SL - HOUR) });
ok(sent.slice(kl).filter((m) => m.to === 'late@example.com').length === 1, 'but does get the two-hour one');
const stopR = await lead({ email: 'stoprem@example.com' });
await B.offer(env, 'f1', stopR, { origin: ORIGIN, mail, now: T0 });
const slotS = (await B.personView(env, await B.loadByToken(env, row(stopR).token), { now: T0 })).slots.find((s) => s.start.startsWith('2026-12-11T16'));
await B.pick(env, await B.loadByToken(env, row(stopR).token), slotS.start, { origin: ORIGIN, mail, now: T0 });
await B.stopEmails(env, await B.loadByToken(env, row(stopR).token));
const ks = sent.length;
await B.runBookingJobs(env, { origin: ORIGIN, mail, now: new Date(Date.parse(slotS.start) - HOUR) });
ok(!sent.slice(ks).some((m) => m.to === 'stoprem@example.com') && (await B.personView(env, await B.loadByToken(env, row(stopR).token), { now: T0 })).stopped === true, 'a person who stopped the emails gets no reminders either, and the page says so');
const slotS2 = (await B.personView(env, await B.loadByToken(env, row(stopR).token), { now: T0 })).slots.find((s) => s.start.startsWith('2026-12-11T15'));
const ks3 = sent.length;
await B.pick(env, await B.loadByToken(env, row(stopR).token), slotS2.start, { origin: ORIGIN, mail, now: T0 });
ok(row(stopR).changes === 1 && !sent.slice(ks3).some((m) => m.to === 'stoprem@example.com') && sent.slice(ks3).some((m) => Array.isArray(m.to)), 'a person who stopped the emails can still move their time on the page, and gets no email about it (the firm is told)');
let boom = 0;
const failing = async (m) => { boom++; throw new Error('mail down'); };
const bad1 = await lead({ email: 'bad@example.com' });
await B.offer(env, 'f1', bad1, { origin: ORIGIN, mail, now: T0 });
const resBad = await B.runBookingJobs(env, { origin: ORIGIN, mail: failing, now: new Date(T0.getTime() + 25 * HOUR) });
ok(boom >= 1 && typeof resBad.nudges === 'number', 'a message that fails to send does not stop the job');

// ---------------------------------------------------------------- the calendar file
const ics = B.calendarFor(await B.loadByToken(env, row(r1).token), ORIGIN);
ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n') && ics.includes('DTSTART:20261210T160000Z') && ics.includes('DTEND:20261210T163000Z') && /UID:consult-\d+@lawdb\.ca/.test(ics), 'the calendar file has the right hour in UTC');
ok(ics.includes('SUMMARY:Consultation with Smith & Co\\, Barristers') && ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'commas are escaped and no line is longer than 75 bytes');
ok(B.calendarFor(await B.loadByToken(env, row(j).token), ORIGIN) === null, 'an unbooked thread has no calendar file');
ok(T.calendarFile({ id: 1, start: 0, end: 60000, summary: 'é'.repeat(80) }).split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'long lines are cut between characters, never inside one');

// ---------------------------------------------------------------- the texts
const kinds = ['offer', 'reoffer', 'confirm', 'changed', 'remind24', 'remind2', 'nudge1', 'nudge2', 'rebook', 'cancelledByFirm'];
for (const lang of ['en', 'fr']) {
  const outs = kinds.map((kind) => T.personEmail(kind, { lang, origin: ORIGIN, token: 'f'.repeat(48), firm: '<b>Smith & Co</b>', first: 'Zoë', minutes: 45, when: 'Thursday 10:00', how: { kind: 'office', place: '1 Main St', link: '', phone: true }, area: 'family' }));
  ok(outs.every((o) => o.subject && o.text && o.html && !/undefined|\[object|NaN/.test(o.subject + o.text + o.html)), `${lang}: every message is complete`);
  ok(outs.every((o) => o.html.includes('&lt;b&gt;Smith &amp; Co&lt;/b&gt;') && !o.html.includes('<b>Smith') && o.text.includes(`/your-consultation#${'f'.repeat(48)}/stop`) && o.html.includes('/stop')), `${lang}: the firm's name is escaped and every message carries the stop link`);
  ok(outs.every((o) => (lang === 'en' ? /automated/ : /automatique/).test(o.text) && (lang === 'en' ? /not legal advice/ : /avis juridique/).test(o.text)), `${lang}: every message says it is automated and not legal advice`);
}
ok(T.howText('en', { kind: 'video', link: 'https://m.example/x', place: '' }, { booked: true }).includes('https://m.example/x') && !T.howText('en', { kind: 'video', link: 'https://m.example/x', place: '' }).includes('https://m.example/x'), 'the video link appears only once a time is booked');
ok(T.howText('en', { kind: 'phone', phone: false, place: '' }).includes('email you') && T.howText('en', { kind: 'phone', phone: true, place: '' }).includes('number you gave'), 'a phone consultation does not promise a call to a number nobody gave');
ok(mk.AREAS.every((x) => T.BRING[x] && T.BRING[x].en.length === 4 && T.BRING[x].fr.length === 4 && T.BRING[x].fr.every((t, i) => t !== T.BRING[x].en[i])) && T.bringList('???', 'en').length === 4, 'every kind of lawyer has four things to have ready, in both languages');
const fe = T.firmEmail('booked', { origin: ORIGIN, slug: 'f1', name: 'Pat', when: 'Thursday 10:00', area: 'injury' });
ok(/Pat/.test(fe.subject) && fe.text.includes('/account/#market/f1') && ['booked', 'changed', 'declined', 'cancelled'].every((x) => T.firmEmail(x, { origin: ORIGIN, slug: 'f1', name: 'Pat', when: 'x' }).subject), 'the firm\'s notices are complete');

// ---------------------------------------------------------------- the routes and the wiring
const call = async (fn, token, body, extra = {}) => {
  try { const res = await fn({ request: new Request('https://lawdb.ca/x', { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, params: { token }, url: new URL('https://lawdb.ca/x'), exec: (p) => p, ...extra });
    const type = res.headers.get('content-type') || ''; return { status: res.status, type, data: /json/.test(type) ? await res.json() : await res.text() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message } }; }
};
ok((await call(routes.consultGet, 'a'.repeat(48))).status === 404 && (await call(routes.consultGet, 'bad')).status === 404, 'a link that does not exist is a 404');
const rl = await lead({ email: 'route@example.com', practiceArea: 'family', description: 'Je me suis séparé de ma conjointe et nous avons deux enfants. Je voudrais de l’aide pour la garde.' });
await B.offer(env, 'f1', rl, { origin: ORIGIN, mail, now: new Date() });
const viaRoute = await call(routes.consultGet, row(rl).token);
ok(viaRoute.status === 200 && viaRoute.data.firm.name === 'Smith & Co, Barristers' && viaRoute.data.slots.length > 0 && JSON.stringify(viaRoute.data).indexOf('@') < 0, 'the page\'s route returns the view');
const pickRoute = await call(routes.consultPick, row(rl).token, { start: viaRoute.data.slots[5].start });
ok(pickRoute.status === 200 && pickRoute.data.status === 'booked' && pickRoute.data.booking.when && (await call(routes.consultPick, row(rl).token, {})).status === 422, 'picking through the route books it, and a pick with no time is refused');
const icsRoute = await call(routes.consultCalendar, row(rl).token);
ok(icsRoute.status === 200 && /text\/calendar/.test(icsRoute.type) && /BEGIN:VCALENDAR/.test(icsRoute.data) && /Consultation avec/.test(icsRoute.data) && (await call(routes.consultCalendar, row(j).token)).status === 404, 'the calendar route serves a file for a booked consultation (and not for another)');
ok((await call(routes.consultStop, row(rl).token, {})).data.stopped === true && (await call(routes.consultCancel, row(rl).token, {})).data.status === 'cancelled', 'stop and cancel work through their routes');
sql.exec("UPDATE marketplace_config SET value = 'false' WHERE key = 'open'");
ok((await call(routes.consultGet, row(auto1).token)).status === 200, 'a consultation keeps working if the admin closes the marketplace');
const worker = read('src/worker.js'), rsrc = read('src/routes/marketplace.js');
ok(['GET /api/marketplace/consult/:token', 'POST /api/marketplace/consult/:token/pick', 'POST /api/marketplace/consult/:token/cancel', 'POST /api/marketplace/consult/:token/stop', 'GET /api/marketplace/consult/:token/calendar.ics',
  'GET /api/account/firms/:slug/marketplace/consult-times', 'PUT /api/account/firms/:slug/marketplace/consult-times', 'POST /api/account/firms/:slug/marketplace/unlocked/:id/consult', 'POST /api/account/firms/:slug/marketplace/unlocked/:id/consult/cancel', 'POST /api/account/firms/:slug/marketplace/unlocked/:id/consult/outcome']
  .every((r) => { const [m, p] = r.split(' '); return worker.includes(`route('${m}', '${p}',`); }), 'all the routes are registered');
ok(/runBookingJobs\(env, \{ origin: env\.SITE_ORIGIN \|\| 'https:\/\/lawdb\.ca', mail: \(m\) => mailNow\(env, m\) \}\)/.test(worker), 'the five-minute job runs the reminders and nudges');
ok(/await requireUser|ownerOf\(env, request, params\.slug\)/.test(rsrc) && (rsrc.match(/export async function firmConsult\w+/g) || []).length === 5 && (rsrc.match(/export async function firmConsult[\s\S]*?\n}\n/g) || []).every((b) => /ownerOf\(env, request, params\.slug\)/.test(b) && /openAndEligible\(env, params\.slug\)/.test(b)), 'every firm route checks the signed-in owner and the firm\'s eligibility');
ok(/booking\.autoOffer\(env, params\.slug, id/.test(rsrc) && /booking\.closeForLead\(env, out\.leadId\)/.test(rsrc) && /marketplace_consults GROUP BY status/.test(rsrc), 'unlocking offers times for a firm that asked for it, an approved report closes the thread, and the admin sees the counts');
ok(/marketplace_consults:/.test(read('src/lib/backup.js')) && /marketplace_consult_times:/.test(read('src/lib/backup.js')) && /your-consultation/.test(read('src/lib/firm-handle.js')), 'the tables are backed up and your-consultation is a reserved word');
ok(/replyTo/.test(read('src/lib/email.js')) && /reply_to/.test(read('src/lib/email.js')), 'mail can carry a reply address');

// ---------------------------------------------------------------- the pages
const page = read('your-consultation.html'), js = read('your-consultation.js'), css = read('your-consultation.css');
ok(/<meta name="robots" content="noindex,nofollow">/.test(page) && /<link rel="canonical" href="https:\/\/lawdb\.ca\/your-consultation">/.test(page) && page.includes('your-consultation.css') && page.includes('your-consultation.js?v=1') && !/your-request/.test(page), 'the person\'s page is kept out of search and has its own address, style and script');
ok(page.includes('automated') && page.includes('not legal advice') && page.includes('role="alert"') && page.includes('role="status"') && !/style=/.test(page.slice(page.indexOf('id="ycApp"'), page.indexOf('<footer'))), 'it says it is automated and not legal advice, announces errors and results, and has no inline style');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js) && /location\.hash/.test(js) && /\[0-9a-f\]\{40,64\}/.test(js) && /textContent/.test(js) && /\/stop/.test(js) && /\/calendar\.ics/.test(js) && /window\.confirm/.test(js), 'its script puts everything in as text, reads the secret from the # part, offers stop and calendar, and asks before cancelling');
ok(/SHOW_DAYS = 5/.test(js) && /L\.more/.test(js) && /Voir plus de jours/.test(js), 'the page shows five days of times and a button for more, so it is not a very long list');
ok(/Choisissez une heure/.test(js) && /Ne plus recevoir ces courriels/.test(js) && /Annuler cette consultation/.test(js) && /Si possible, ayez ces documents/.test(js), 'the page is written in French as well');
ok(/url\(|@import/.test(css) === false && !/#[0-9a-fA-F]{3,6}\b/.test(css.replace(/#(2a2a2a|3a3a3a|c9a050|e2bd6a|e6d4a4|f4ecd8|fffdf8|f7f1e0|ece6d3|fff|ffffff|5f5f5f|8c8c8c|bdbdbd)\b/gi, '')), 'its style uses palette colours only');
const cjs = read('account/consult.js'), mjs = read('account/marketplace.js'), dash = read('account/dash.css');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(cjs) && /consult-times/.test(cjs) && /consult\/outcome/.test(cjs) && /consult\/cancel/.test(cjs) && /safety flag/.test(cjs) && /textContent/.test(cjs), 'the firm\'s screens put everything in as text, warn about a safety flag, and use the five routes');
ok(/import \{ consultBlock, consultSettings \} from '\/account\/consult\.js'/.test(mjs) && /consultBlock\(l, \{ base, ready: data\.consult/.test(mjs) && /consultSettings\(base\)/.test(mjs), 'the Lead Marketplace page shows the block under each unlocked inquiry and the times card in Settings');
ok(/\.mkc\{/.test(dash) && /\.mkc-day\b/.test(dash) && !/#[0-9a-fA-F]{3,6}\b/.test(dash.slice(dash.indexOf('Concierge, layer 2')).replace(/#(2a2a2a|3a3a3a|c9a050|e2bd6a|e6d4a4|f4ecd8|fffdf8|f7f1e0|ece6d3|fff|ffffff|5f5f5f|8c8c8c|bdbdbd)\b/gi, '')), 'the new styles use palette colours only');
ok(/Concierge consultations:/.test(read('admin/marketplace-panel.js')), 'the admin sees the counts');
const priv = read('privacy-policy.html'), docs = read('docs/ARCHITECTURE.md');
ok(/Booking a consultation \(LawDB&rsquo;s assistant, for the firm\)/.test(priv) && /stops all of them at once/.test(priv) && /at most two reminders/.test(priv), 'the privacy policy describes the booking emails, the two nudges and the stop link');
ok(/LawDB Concierge \(layer 2: booking and follow-up in the firm's name/.test(docs) && /uq_mpc_slot/.test(docs) && /claimed with an UPDATE before it is sent/.test(docs) && /CASL/.test(docs), 'the docs describe layer 2, its limits, and what the reviewing lawyer should check');
ok(/test-consult\.mjs/.test(read('package.json')), 'the test is part of npm run check');

console.error = quiet;
console.log(bad ? `\n${bad} check(s) failed` : '\nConsultation booking checks passed');
process.exit(bad ? 1 : 0);
