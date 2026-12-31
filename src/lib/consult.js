// LawDB Concierge, layer 2: booking and follow-up, in the firm's name.
//
// After a firm unlocks an inquiry, the assistant offers the person real consultation times (the firm's own, set in the Lead Marketplace), books the one they pick, reminds them, nudges
// them (at most twice) and offers one more time after a no-show. Everything the person reads is a fixed text in English or French (src/lib/consult-text.js): no model writes it, the
// same rule as the quick questions. The assistant never gives legal advice and says in every message that it is automated.
//
// The rules that keep it safe (the owner's, and the ones that make it easy to trust):
//  - Only the firm that unlocked the inquiry can offer times, and only to the email the person gave. Nothing goes out for an inquiry a firm has not unlocked.
//  - An inquiry with a safety flag (danger, self-harm, removal, custody, abuse) is never offered automatically: a person calls that one.
//  - The person can stop every message with one tap ("stop these emails"); after that the firm cannot send more either, and nothing else is sent.
//  - Limits: the firm can send times 3 times per inquiry (one an hour at most); the assistant nudges twice, 24 and 72 hours after the offer; reminders go out 24 and 2 hours before;
//    an offer nobody answers closes after 7 days. A junk report that is approved closes the thread.
//  - A time can never be booked twice (one statement checks and writes; a unique index backs it up), a person can move a booked time three times, and no time is offered that is closer
//    than the firm's own notice or beyond its own horizon.
//  - Every message is sent from LawDB with the firm's name in it and the firm as the reply address.
import { HttpError, isEmail } from './http.js';
import { randomToken } from './crypto.js';
import { audit } from './audit.js';
import { sqlTime, parseSql } from './marketplace.js';
import { personEmail, firmEmail, bringList, whenText, calendarFile, howText } from './consult-text.js';

export const KINDS = ['phone', 'video', 'office'];
export const LENGTHS = [15, 20, 30, 45, 60];
export const NOTICE_HOURS = [2, 4, 12, 24, 48, 72];
export const DAYS_AHEAD = [7, 14, 21, 30];
export const MAX_OFFERS = 3, MAX_CHANGES = 3, MAX_NUDGES = 2, OFFER_GAP_MINUTES = 60, OFFER_LIFE_DAYS = 7;
export const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEFAULT_TIMES = { windows: [], minutes: 30, noticeHours: 12, daysAhead: 14, perDay: 6, kind: 'phone', place: '', link: '', replyTo: '', auto: false };

// The firm's own clock: from its province (a firm's time zone is where it practises).
export const TZ = { ON: 'America/Toronto', QC: 'America/Toronto', BC: 'America/Vancouver', AB: 'America/Edmonton', MB: 'America/Winnipeg', SK: 'America/Regina', NS: 'America/Halifax', NB: 'America/Moncton', NL: 'America/St_Johns', PE: 'America/Halifax', NT: 'America/Yellowknife', NU: 'America/Iqaluit', YT: 'America/Whitehorse' };
export const tzOf = (province) => TZ[String(province || '').toUpperCase()] || 'America/Toronto';

const parse = (s, fallback) => { try { const v = JSON.parse(s); return v === null || v === undefined ? fallback : v; } catch { return fallback; } };
const pad = (n) => String(n).padStart(2, '0');
const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;

// ---------------------------------------------------------------- time zones (no library: the platform's Intl)
// The wall-clock parts of an instant in a zone: { y, m, d, hh, mm, iso } with iso = 1 (Monday) to 7 (Sunday).
const CLOCKS = new Map(); // one formatter for each zone: making one is slow, and the Find page asks for the open times of every firm at once
const clock = (tz) => { if (!CLOCKS.has(tz)) CLOCKS.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return CLOCKS.get(tz); };
export function localParts(ms, tz) {
  const parts = clock(tz).formatToParts(new Date(ms));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const y = g('year'), m = g('month'), d = g('day');
  return { y, m, d, hh: g('hour') % 24, mm: g('minute'), ss: g('second'), iso: ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1 };
}
const offsetMin = (ms, tz) => { const p = localParts(ms, tz); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(ms / 1000) * 1000) / 60000); };
// The instant that shows this wall-clock time in the zone (null when the clock skips it, on the night the clocks go forward).
export function zonedToUtc(y, m, d, hh, mm, tz) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMin(guess, tz) * 60000;
  t = guess - offsetMin(t, tz) * 60000;
  const p = localParts(t, tz);
  return p.y === y && p.m === m && p.d === d && p.hh === hh && p.mm === mm ? t : null;
}
const dayKey = (ms, tz) => { const p = localParts(ms, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };

// ---------------------------------------------------------------- the firm's consultation times
// Checked on every save (the browser is never trusted). `windows` are the hours of each weekday the firm takes consultations ({ day: 1..7, from: '09:00', to: '17:00' }, two a day at most).
export function cleanTimes(input) {
  const o = input && typeof input === 'object' ? input : {};
  const pick = (v, allowed, what) => { const n = Number(v); if (!allowed.includes(n)) throw new HttpError(422, `${what} is not one of the choices.`); return n; };
  const minutes = pick(o.minutes ?? DEFAULT_TIMES.minutes, LENGTHS, 'The length of a consultation');
  const windows = [];
  for (const w of Array.isArray(o.windows) ? o.windows : []) {
    const day = Number(w && w.day), from = String((w && w.from) ?? ''), to = String((w && w.to) ?? '');
    if (!Number.isInteger(day) || day < 1 || day > 7) throw new HttpError(422, 'Each time needs a day of the week.');
    if (!HM.test(from) || !HM.test(to)) throw new HttpError(422, 'Use times like 09:00 and 17:00.');
    if (toMin(to) - toMin(from) < minutes) throw new HttpError(422, `${DAY_NAMES[day]}: the hours must be at least ${minutes} minutes long.`);
    windows.push({ day, from, to });
  }
  if (windows.length > 14) throw new HttpError(422, 'That is too many time blocks (two a day at most).');
  windows.sort((a, b) => a.day - b.day || toMin(a.from) - toMin(b.from));
  for (let i = 1; i < windows.length; i++) if (windows[i].day === windows[i - 1].day && toMin(windows[i].from) < toMin(windows[i - 1].to)) throw new HttpError(422, `${DAY_NAMES[windows[i].day]}: the two time blocks overlap.`);
  const kind = String(o.kind ?? DEFAULT_TIMES.kind);
  if (!KINDS.includes(kind)) throw new HttpError(422, 'Choose phone, video or in person.');
  const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const place = text(o.place, 200);
  let link = '';
  if (kind === 'office' && place.length < 3) throw new HttpError(422, 'Say where your office is (the address people should come to).');
  if (kind === 'video') {
    link = text(o.link, 300);
    let u = null; try { u = new URL(link); } catch { /* checked below */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password) throw new HttpError(422, 'Paste the video call link (it must start with https://).');
    link = u.toString();
  }
  const replyTo = text(o.replyTo, 254).toLowerCase();
  if (replyTo && !isEmail(replyTo)) throw new HttpError(422, 'Replies need a valid email address (or leave it empty).');
  return {
    windows, minutes, kind, place, link, replyTo, auto: o.auto === true,
    noticeHours: pick(o.noticeHours ?? DEFAULT_TIMES.noticeHours, NOTICE_HOURS, 'The notice'),
    daysAhead: pick(o.daysAhead ?? DEFAULT_TIMES.daysAhead, DAYS_AHEAD, 'How far ahead'),
    perDay: (() => { const n = Number(o.perDay ?? DEFAULT_TIMES.perDay); if (!Number.isInteger(n) || n < 1 || n > 12) throw new HttpError(422, 'Consultations a day must be 1 to 12.'); return n; })(),
  };
}
export const timesReady = (t) => !!(t && t.windows && t.windows.length);

export async function getTimes(env, slug) {
  const row = await env.DB.prepare('SELECT settings FROM marketplace_consult_times WHERE firm_slug = ?').bind(slug).first();
  return { ...DEFAULT_TIMES, ...(row ? parse(row.settings, {}) : {}) };
}
export async function saveTimes(env, slug, input) {
  const t = cleanTimes(input);
  await env.DB.prepare("INSERT INTO marketplace_consult_times (firm_slug, settings, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT (firm_slug) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at").bind(slug, JSON.stringify(t)).run();
  return t;
}
export async function firmTz(env, slug) {
  const f = await env.DB.prepare('SELECT province FROM firms WHERE slug = ?').bind(slug).first();
  return tzOf(f && f.province);
}

// ---------------------------------------------------------------- open times
// The firm's open times from now: its hours, cut into slots of its length, minus what is booked, minus what is too soon, at most `perDay` consultations a day in all.
// Booking on a firm's page (src/lib/calls.js) uses three more settings: `every` offers every time of a day that still has room (the day's limit counts calls, not choices),
// `closed(day)` leaves out holidays, and `days` stops after that many days with something open.
export function generateSlots(times, tz, { now = new Date(), booked = [], every = false, closed = null, days = 0 } = {}) {
  const out = [];
  if (!timesReady(times)) return out;
  let found = 0;
  const { minutes } = times, earliest = now.getTime() + times.noticeHours * 3600e3, today = localParts(now.getTime(), tz);
  for (let off = 0; off <= times.daysAhead; off++) {
    const dt = new Date(Date.UTC(today.y, today.m - 1, today.d + off));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate(), iso = ((dt.getUTCDay() + 6) % 7) + 1, key = `${y}-${pad(m)}-${pad(d)}`;
    if (closed && closed(key)) continue;
    const room = times.perDay - booked.filter((b) => dayKey(b.start, tz) === key).length;
    const day = [];
    for (const w of times.windows.filter((x) => x.day === iso)) {
      for (let t = toMin(w.from); t + minutes <= toMin(w.to); t += minutes) {
        const start = zonedToUtc(y, m, d, Math.floor(t / 60), t % 60, tz);
        if (start === null || start < earliest) continue;
        const end = start + minutes * 60000;
        if (booked.some((b) => b.start < end && b.end > start)) continue;
        day.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), day: key });
      }
    }
    const open = room <= 0 ? [] : every ? day : day.slice(0, room);
    out.push(...open);
    if (open.length && ++found === days) break;
  }
  return out;
}
// Everything a firm has booked from now on: marketplace consultations and calls booked on its page share its hours, so neither is ever offered a time the other has.
export async function bookedTimes(env, slug, now, { exceptConsult = 0, exceptCall = 0 } = {}) {
  const { results } = await env.DB.prepare(`SELECT slot_start, slot_end FROM marketplace_consults WHERE firm_slug = ?1 AND status = 'booked' AND slot_end > ?2 AND id != ?3
    UNION ALL SELECT slot_start, slot_end FROM calls WHERE firm_slug = ?1 AND status IN ('waiting', 'confirmed') AND slot_end > ?2 AND id != ?4`).bind(slug, sqlTime(now), exceptConsult, exceptCall).all();
  return results.map((r) => ({ start: parseSql(r.slot_start).getTime(), end: parseSql(r.slot_end).getTime() }));
}
export async function openSlots(env, slug, { now = new Date(), exceptConsult = 0, times = null } = {}) {
  const t = times || await getTimes(env, slug), tz = await firmTz(env, slug);
  const booked = await bookedTimes(env, slug, now, { exceptConsult });
  return { times: t, tz, slots: generateSlots(t, tz, { now, booked }) };
}

// ---------------------------------------------------------------- the thread of one inquiry
const SELECT_ONE = `SELECT c.*, l.practice_area, l.details, l.firm_slug AS lead_firm, f.name AS firm_name, i.safety, f.province AS firm_province
  FROM marketplace_consults c JOIN marketplace_leads l ON l.id = c.lead_id JOIN firms f ON f.slug = c.firm_slug LEFT JOIN marketplace_intake i ON i.lead_id = c.lead_id`;
const contactOf = (row) => { const d = parse(row.details, null); return d ? { email: String(d.email || ''), first: d.name ? String(d.name).split(/\s+/)[0] : '', phone: !!(d.phone && String(d.phone).trim()) } : null; };

export async function loadByToken(env, token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{40,64}$/.test(token)) return null;
  return (await env.DB.prepare(`${SELECT_ONE} WHERE c.token = ?`).bind(token).first()) || null;
}
export async function loadForLead(env, slug, leadId) {
  return (await env.DB.prepare(`${SELECT_ONE} WHERE c.lead_id = ? AND c.firm_slug = ?`).bind(leadId, slug).first()) || null;
}

// What the firm's page shows next to each unlocked inquiry.
export async function forLeads(env, slug, ids, { now = new Date() } = {}) {
  const out = {};
  if (!ids.length) return out;
  const { results } = await env.DB.prepare(`SELECT lead_id, status, offered_by, offered_at, slot_start, slot_end, tz, kind, nudges, stopped, missed, changes, offers FROM marketplace_consults WHERE firm_slug = ? AND lead_id IN (${ids.map(() => '?').join(',')})`).bind(slug, ...ids).all();
  for (const r of results) {
    out[r.lead_id] = { status: r.status, by: r.offered_by, offeredAt: r.offered_at, start: r.slot_start ? parseSql(r.slot_start).toISOString() : null, end: r.slot_end ? parseSql(r.slot_end).toISOString() : null, tz: r.tz, kind: r.kind,
      nudges: r.nudges, stopped: !!r.stopped, missed: r.missed, changes: r.changes, offers: r.offers,
      canMark: r.status === 'booked' && !!r.slot_end && parseSql(r.slot_end) <= now,
      canOffer: !r.stopped && r.status !== 'completed' && r.offers < MAX_OFFERS && !(r.status === 'offered' && (now - parseSql(r.offered_at)) < OFFER_GAP_MINUTES * 60000) };
  }
  return out;
}

async function ownerEmails(env, slug) {
  const { results } = await env.DB.prepare("SELECT u.email FROM firm_members m JOIN users u ON u.id = m.user_id WHERE m.firm_slug = ? AND m.status = 'approved' AND u.disabled = 0 ORDER BY u.id").bind(slug).all();
  return results.map((r) => r.email);
}
async function replyAddress(env, slug, times) { return times.replyTo || (await ownerEmails(env, slug))[0] || ''; }

// The fixed texts for one person, from the row.
function personCtx(row, origin, extra = {}) {
  const c = contactOf(row) || { email: '', first: '', phone: false };
  const times = extra.times || {};
  const how = row.status === 'booked' || extra.booked ? { kind: row.kind, place: row.place || '', link: row.link || '', phone: c.phone } : { kind: times.kind || row.kind || 'phone', place: times.place || '', link: '', phone: c.phone };
  const start = row.slot_start ? parseSql(row.slot_start) : null, end = row.slot_end ? parseSql(row.slot_end) : null;
  return { lang: row.lang, origin, token: row.token, firm: row.firm_name, first: c.first, area: row.practice_area, how,
    minutes: start && end ? Math.round((end - start) / 60000) : (times.minutes || 30), when: start ? whenText(start, row.tz || tzOf(row.firm_province), row.lang) : '' };
}
async function mailPerson(env, kind, row, origin, mail, extra = {}) {
  const c = contactOf(row);
  if (!c || !isEmail(c.email) || row.stopped) return false; // "stop these emails" means none, not even the confirmation of something the person did on the page
  const times = extra.times || await getTimes(env, row.firm_slug);
  await mail({ to: c.email, replyTo: await replyAddress(env, row.firm_slug, times) || undefined, ...personEmail(kind, personCtx(row, origin, { ...extra, times })) });
  return true;
}
async function mailFirm(env, kind, row, origin, mail) {
  const to = await ownerEmails(env, row.firm_slug);
  if (!to.length) return;
  const c = contactOf(row);
  const tz = row.tz || tzOf(row.firm_province);
  await mail({ to, ...firmEmail(kind, { origin, slug: row.firm_slug, name: (c && c.first) || 'The person', when: row.slot_start ? whenText(parseSql(row.slot_start), tz, 'en') : '', area: row.practice_area }) });
}

// ---------------------------------------------------------------- the firm offers times (or the assistant does, for a firm that asked it to)
// Returns the consult, or null when an automatic offer was held back (a safety flag, no times set, nothing open).
export async function offer(env, slug, leadId, { by = 'firm', origin, mail, now = new Date() } = {}) {
  const lead = await env.DB.prepare("SELECT l.id, l.details, i.lang, i.safety FROM marketplace_leads l LEFT JOIN marketplace_intake i ON i.lead_id = l.id WHERE l.id = ? AND l.firm_slug = ? AND l.status = 'unlocked'").bind(leadId, slug).first();
  if (!lead) throw new HttpError(404, 'Inquiry not found');
  const c = contactOf(lead);
  const times = await getTimes(env, slug);
  const soft = (status, msg) => { if (by === 'auto') return null; throw new HttpError(status, msg); };
  if (!c || !isEmail(c.email)) return soft(409, 'This inquiry has no email address left to write to.');
  if (!timesReady(times)) return soft(422, 'Set your consultation times first (Settings, Consultation times).');
  if (by === 'auto' && lead.safety && lead.safety !== 'none') return null; // a person calls this one
  const existing = await env.DB.prepare('SELECT id, status, offers, offered_at, stopped FROM marketplace_consults WHERE lead_id = ? AND firm_slug = ?').bind(leadId, slug).first();
  if (existing) {
    if (existing.stopped) throw new HttpError(409, 'This person asked not to get more emails from us. Please contact them yourself.');
    if (existing.status === 'completed') throw new HttpError(409, 'This consultation already took place.');
    if (existing.offers >= MAX_OFFERS) throw new HttpError(409, `You have already sent this person times ${MAX_OFFERS} times. Please contact them yourself.`);
    if (existing.status === 'offered' && now - parseSql(existing.offered_at) < OFFER_GAP_MINUTES * 60000) throw new HttpError(429, 'You sent times to this person less than an hour ago.');
  }
  const open = await openSlots(env, slug, { now, times, exceptConsult: existing ? existing.id : 0 });
  if (!open.slots.length) return soft(409, `None of your consultation times are open in the next ${times.daysAhead} days. Add more hours or days in Settings.`);
  const wasBooked = !!existing && existing.status === 'booked';
  if (!existing) {
    await env.DB.prepare('INSERT INTO marketplace_consults (lead_id, firm_slug, token, lang, offered_by, offered_at) VALUES (?, ?, ?, ?, ?, ?)').bind(leadId, slug, randomToken(24), lead.lang === 'fr' ? 'fr' : 'en', by, sqlTime(now)).run();
  } else {
    await env.DB.prepare("UPDATE marketplace_consults SET status = 'offered', offered_by = ?, offered_at = ?, offers = offers + 1, nudges = 0, last_nudge_at = NULL, reminded24 = 0, reminded2 = 0, slot_start = NULL, slot_end = NULL, booked_at = NULL WHERE id = ?").bind(by, sqlTime(now), existing.id).run();
  }
  const row = await loadForLead(env, slug, leadId);
  await mailPerson(env, wasBooked ? 'reoffer' : 'offer', row, origin, mail, { times });
  await audit(env, null, 'marketplace.consult_offer', 'firm', slug, { lead: leadId, by, again: !!existing });
  return row;
}
// For the firm's "offer times automatically" setting: never throws (the unlock matters more).
export async function autoOffer(env, slug, leadId, opts) {
  try {
    const t = await getTimes(env, slug);
    if (!t.auto || !timesReady(t)) return null;
    return await offer(env, slug, leadId, { ...opts, by: 'auto' });
  } catch (err) { console.error('automatic offer failed', err); return null; }
}

// ---------------------------------------------------------------- the person
// What the person's page shows. The firm's video link and the like appear only once a time is booked.
export async function personView(env, row, { now = new Date() } = {}) {
  const open = row.status === 'offered' || (row.status === 'booked' && row.changes < MAX_CHANGES);
  const c = contactOf(row);
  const times = await getTimes(env, row.firm_slug);
  const slots = open && c ? (await openSlots(env, row.firm_slug, { now, times, exceptConsult: row.id })).slots.slice(0, 80) : [];
  const tz = row.tz || tzOf(row.firm_province);
  const booked = row.status === 'booked';
  const how = booked ? { kind: row.kind, place: row.place || '', link: row.link || '', phone: c ? c.phone : false } : { kind: times.kind, place: times.kind === 'office' ? times.place : '', link: '', phone: c ? c.phone : false };
  return {
    lang: row.lang, status: row.status, stopped: !!row.stopped, firm: { name: row.firm_name }, firstName: c ? c.first : '', minutes: times.minutes, tz: booked ? tz : tzOf(row.firm_province),
    how: { kind: how.kind, text: howText(row.lang, how, { booked }), link: booked ? how.link : '' },
    slots: slots.map((s) => ({ start: s.start, end: s.end })), moves: row.changes, canMove: booked && row.changes < MAX_CHANGES,
    booking: booked ? { start: parseSql(row.slot_start).toISOString(), end: parseSql(row.slot_end).toISOString(), when: whenText(parseSql(row.slot_start), tz, row.lang) } : null,
    bring: bringList(row.practice_area, row.lang), alive: !!c,
  };
}

// Picks (or moves to) a time. The time must be one the firm still has open; one statement checks that nothing overlaps and writes it.
export async function pick(env, row, startIso, { origin, mail, now = new Date() } = {}) {
  if (row.status !== 'offered' && row.status !== 'booked') throw new HttpError(409, 'This link is no longer taking bookings.');
  if (!contactOf(row)) throw new HttpError(410, 'This link is no longer active.');
  if (row.status === 'booked' && row.changes >= MAX_CHANGES) throw new HttpError(409, 'This consultation has been moved as often as we allow. Please reply to the email to reach the firm.');
  const times = await getTimes(env, row.firm_slug);
  const { slots, tz } = await openSlots(env, row.firm_slug, { now, times, exceptConsult: row.id });
  const slot = slots.find((s) => s.start === startIso);
  if (!slot) throw new HttpError(409, 'That time is no longer open. Please choose another.');
  const res = await env.DB.prepare(
    `UPDATE marketplace_consults SET status = 'booked', slot_start = ?, slot_end = ?, tz = ?, kind = ?, place = ?, link = ?, booked_at = ?, reminded24 = 0, reminded2 = 0, changes = changes + ?
     WHERE id = ? AND status IN ('offered', 'booked')
       AND NOT EXISTS (SELECT 1 FROM marketplace_consults b WHERE b.firm_slug = ? AND b.status = 'booked' AND b.id != ? AND b.slot_start < ? AND b.slot_end > ?)
       AND NOT EXISTS (SELECT 1 FROM calls k WHERE k.firm_slug = marketplace_consults.firm_slug AND k.status IN ('waiting', 'confirmed') AND k.slot_start < ? AND k.slot_end > ?)`
  ).bind(sqlTime(new Date(slot.start)), sqlTime(new Date(slot.end)), tz, times.kind, times.kind === 'video' ? '' : times.place, times.kind === 'video' ? times.link : '', sqlTime(now), row.status === 'booked' ? 1 : 0,
    row.id, row.firm_slug, row.id, sqlTime(new Date(slot.end)), sqlTime(new Date(slot.start)), sqlTime(new Date(slot.end)), sqlTime(new Date(slot.start))).run().catch((err) => { if (/UNIQUE/i.test(String(err.message))) return { meta: { changes: 0 } }; throw err; });
  if (!res.meta.changes) throw new HttpError(409, 'That time was just taken. Please choose another.');
  const fresh = await loadByToken(env, row.token);
  await mailPerson(env, row.status === 'booked' ? 'changed' : 'confirm', fresh, origin, mail, { times, booked: true });
  await mailFirm(env, row.status === 'booked' ? 'changed' : 'booked', fresh, origin, mail);
  await audit(env, null, 'marketplace.consult_booked', 'firm', row.firm_slug, { lead: row.lead_id, moved: row.status === 'booked' });
  return fresh;
}

export async function cancelByPerson(env, row, { origin, mail } = {}) {
  if (row.status !== 'offered' && row.status !== 'booked') throw new HttpError(409, 'There is nothing to cancel.');
  const was = row.status;
  await env.DB.prepare("UPDATE marketplace_consults SET status = 'cancelled' WHERE id = ? AND status IN ('offered', 'booked')").bind(row.id).run();
  await mailFirm(env, was === 'booked' ? 'cancelled' : 'declined', row, origin, mail);
  await audit(env, null, 'marketplace.consult_cancel', 'firm', row.firm_slug, { lead: row.lead_id, by: 'person', was });
  return loadByToken(env, row.token);
}
export async function stopEmails(env, row) {
  await env.DB.prepare('UPDATE marketplace_consults SET stopped = 1 WHERE id = ?').bind(row.id).run();
  await audit(env, null, 'marketplace.consult_stop', 'firm', row.firm_slug, { lead: row.lead_id });
  return loadByToken(env, row.token);
}

// ---------------------------------------------------------------- the firm after the offer
export async function cancelByFirm(env, slug, leadId, { origin, mail } = {}) {
  const row = await loadForLead(env, slug, leadId);
  if (!row || (row.status !== 'booked' && row.status !== 'offered')) throw new HttpError(409, 'There is nothing to cancel.');
  await env.DB.prepare("UPDATE marketplace_consults SET status = 'cancelled' WHERE id = ? AND status IN ('offered', 'booked')").bind(row.id).run();
  if (row.status === 'booked' && !row.stopped) await mailPerson(env, 'cancelledByFirm', row, origin, mail);
  await audit(env, null, 'marketplace.consult_cancel', 'firm', slug, { lead: leadId, by: 'firm', was: row.status });
  return loadForLead(env, slug, leadId);
}
// After the time has passed, the firm says what happened. A no-show invites the person once more (if they have not asked us to stop and the firm still has times).
export async function markOutcome(env, slug, leadId, outcome, { origin, mail, now = new Date() } = {}) {
  if (outcome !== 'completed' && outcome !== 'no_show') throw new HttpError(422, 'outcome must be completed or no_show');
  const row = await loadForLead(env, slug, leadId);
  if (!row || row.status !== 'booked') throw new HttpError(409, 'There is no booked consultation to mark.');
  if (parseSql(row.slot_end) > now) throw new HttpError(409, 'The consultation has not finished yet.');
  if (outcome === 'completed') {
    await env.DB.prepare("UPDATE marketplace_consults SET status = 'completed' WHERE id = ? AND status = 'booked'").bind(row.id).run();
  } else {
    const again = row.missed === 0 && !row.stopped && (await openSlots(env, slug, { now, exceptConsult: row.id })).slots.length > 0 && !!contactOf(row);
    if (again) {
      await env.DB.prepare("UPDATE marketplace_consults SET status = 'offered', missed = missed + 1, offered_by = 'auto', offered_at = ?, nudges = 0, last_nudge_at = NULL, reminded24 = 0, reminded2 = 0, slot_start = NULL, slot_end = NULL, booked_at = NULL WHERE id = ? AND status = 'booked'").bind(sqlTime(now), row.id).run();
      await mailPerson(env, 'rebook', await loadForLead(env, slug, leadId), origin, mail);
    } else {
      await env.DB.prepare("UPDATE marketplace_consults SET status = 'no_show', missed = missed + 1 WHERE id = ? AND status = 'booked'").bind(row.id).run();
    }
  }
  await audit(env, null, 'marketplace.consult_outcome', 'firm', slug, { lead: leadId, outcome });
  return loadForLead(env, slug, leadId);
}
// A junk report that is approved (or anything else that takes the inquiry away from the firm): nothing more is sent.
export async function closeForLead(env, leadId) {
  const res = await env.DB.prepare("UPDATE marketplace_consults SET status = 'closed' WHERE lead_id = ? AND status IN ('offered', 'booked')").bind(leadId).run();
  return res.meta.changes;
}

// The calendar file for a booked consultation.
export function calendarFor(row, origin) {
  if (row.status !== 'booked' || !row.slot_start) return null;
  const c = contactOf(row), how = { kind: row.kind, place: row.place || '', link: row.link || '', phone: c ? c.phone : false };
  return calendarFile({ id: row.id, start: parseSql(row.slot_start).getTime(), end: parseSql(row.slot_end).getTime(), summary: row.lang === 'fr' ? `Consultation avec ${row.firm_name}` : `Consultation with ${row.firm_name}`,
    description: howText(row.lang, how, { booked: true }), location: row.kind === 'office' ? row.place : row.kind === 'video' ? row.link : '', url: `${origin}/your-consultation#${row.token}` });
}

// ---------------------------------------------------------------- the scheduled job (every five minutes, with the other marketplace work)
// Claims each message with an UPDATE before sending (the claim says "sent"), so two overlapping runs can never send the same one twice; a message that fails to send is logged and not retried.
export async function runBookingJobs(env, { origin, mail, now = new Date(), limit = 40 } = {}) {
  const at = (hours) => sqlTime(new Date(now.getTime() + hours * 3600e3));
  const sent = { nudges: 0, reminders: 0, closed: 0 };
  const quiet = async (fn) => { try { await fn(); } catch (err) { console.error('booking job failed', err); } };
  // an unanswered offer closes after a week; a thread whose person's details are gone (cleared) closes at once
  sent.closed += (await env.DB.prepare("UPDATE marketplace_consults SET status = 'closed' WHERE status = 'offered' AND offered_at <= ?").bind(at(-24 * OFFER_LIFE_DAYS)).run()).meta.changes;
  sent.closed += (await env.DB.prepare("UPDATE marketplace_consults SET status = 'closed' WHERE status IN ('offered', 'booked') AND lead_id IN (SELECT id FROM marketplace_leads WHERE details IS NULL)").run()).meta.changes;
  const due = async (where, ...binds) => (await env.DB.prepare(`${SELECT_ONE} WHERE c.stopped = 0 AND ${where} ORDER BY c.id LIMIT ?`).bind(...binds, limit).all()).results;
  const claim = async (sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).run()).meta.changes === 1;
  const hasTimes = new Map();
  const anyOpen = async (slug) => { if (!hasTimes.has(slug)) hasTimes.set(slug, (await openSlots(env, slug, { now })).slots.length > 0); return hasTimes.get(slug); };

  // nudge 1, a day after the offer; nudge 2 (the last), three days after it. Never when the firm has no time left to offer.
  for (const row of await due("c.status = 'offered' AND c.nudges = 0 AND c.offered_at <= ?", at(-24))) await quiet(async () => {
    if (!(await anyOpen(row.firm_slug)) || !(await claim("UPDATE marketplace_consults SET nudges = 1, last_nudge_at = ? WHERE id = ? AND status = 'offered' AND nudges = 0 AND stopped = 0", sqlTime(now), row.id))) return;
    if (await mailPerson(env, 'nudge1', row, origin, mail)) sent.nudges++;
  });
  for (const row of await due("c.status = 'offered' AND c.nudges = 1 AND c.last_nudge_at <= ?", at(-48))) await quiet(async () => {
    if (!(await anyOpen(row.firm_slug)) || !(await claim("UPDATE marketplace_consults SET nudges = 2, last_nudge_at = ? WHERE id = ? AND status = 'offered' AND nudges = 1 AND stopped = 0", sqlTime(now), row.id))) return;
    if (await mailPerson(env, 'nudge2', row, origin, mail)) sent.nudges++;
  });
  // reminders: a day before (only when the booking was made more than a day ahead) and two hours before
  for (const row of await due("c.status = 'booked' AND c.reminded24 = 0 AND c.slot_start <= ? AND c.slot_start > ? AND c.booked_at <= datetime(c.slot_start, '-24 hours')", at(24), at(3))) await quiet(async () => {
    if (!(await claim("UPDATE marketplace_consults SET reminded24 = 1 WHERE id = ? AND status = 'booked' AND reminded24 = 0 AND stopped = 0", row.id))) return;
    if (await mailPerson(env, 'remind24', row, origin, mail, { booked: true })) sent.reminders++;
  });
  for (const row of await due("c.status = 'booked' AND c.reminded2 = 0 AND c.slot_start <= ? AND c.slot_start > ?", at(2), sqlTime(now))) await quiet(async () => {
    if (!(await claim("UPDATE marketplace_consults SET reminded2 = 1 WHERE id = ? AND status = 'booked' AND reminded2 = 0 AND stopped = 0", row.id))) return;
    if (await mailPerson(env, 'remind2', row, origin, mail, { booked: true })) sent.reminders++;
  });
  return sent;
}
