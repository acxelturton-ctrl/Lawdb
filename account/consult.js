// The Concierge, layer 2, on the firm's side (src/lib/consult.js): the "Consultation times" card in the Lead Marketplace's Settings, and the little block under each unlocked inquiry that
// offers those times to the person, shows what became of the offer and lets the firm say how the consultation went.
// SECURITY: everything is inserted as text nodes, never as HTML. The dashboard's content security policy refuses style attributes, so styling is by class (account/dash.css).
import { h, api, note } from '/admin/ui.js';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const KIND = { phone: 'phone call', video: 'video call', office: 'in-person meeting' };
const stamp = (iso, tz) => { try { return new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz || 'America/Toronto', timeZoneName: 'short' }).format(new Date(iso)); } catch { return iso; } };
const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(String(iso).replace(' ', 'T') + (/Z$/.test(iso) ? '' : 'Z'))) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

// ---------------------------------------------------------------- next to an unlocked inquiry
// l: the unlocked inquiry (with l.consult from the server, or null); ctx: { base, ready, tz, redraw, openSettings }
export function consultBlock(l, ctx) {
  const c = l.consult, first = (l.name || '').split(/\s+/)[0] || 'The person';
  const msg = h('span', { 'aria-live': 'polite' });
  const run = (label, path, body, sure) => h('button', { type: 'button', class: label.startsWith('Offer') || label.startsWith('Send') ? 'primary' : '', onclick: async (e) => {
    if (sure && !confirm(sure)) return;
    e.target.disabled = true;
    try { await api('POST', `${ctx.base}/unlocked/${l.id}/${path}`, body); ctx.redraw(); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
  } }, label);
  const flagged = l.intake && l.intake.safety && l.intake.safety !== 'none';
  const lines = [];
  const buttons = [];
  if (!c) {
    if (!l.email) lines.push('There is no email address on this inquiry, so the assistant cannot write to this person.');
    else if (!ctx.ready) { lines.push('Set your consultation times and LawDB’s assistant can offer them to this person by email, in your firm’s name.'); buttons.push(h('button', { type: 'button', onclick: ctx.openSettings }, 'Set consultation times')); }
    else { lines.push(`LawDB’s assistant can email ${first} your open times in your firm’s name, book the one they pick and remind them.`); buttons.push(run('Offer consultation times', 'consult', {})); }
  } else if (c.status === 'offered') {
    lines.push(`Times sent ${ago(c.offeredAt)}${c.by === 'auto' ? ' automatically' : ''}. Waiting for ${first} to pick one.${c.nudges ? ` ${c.nudges} reminder${c.nudges === 1 ? '' : 's'} sent.` : ''}${c.missed ? ' They missed the first consultation, so the times were sent again.' : ''}`);
    if (c.canOffer) buttons.push(run('Send the times again', 'consult', {}));
    buttons.push(run('Cancel the offer', 'consult/cancel', {}, 'Cancel this offer? The person is not emailed.'));
  } else if (c.status === 'booked') {
    lines.push(`Booked: ${stamp(c.start, c.tz || ctx.tz)} (${KIND[c.kind] || 'consultation'}).${c.changes ? ` Moved ${c.changes} time${c.changes === 1 ? '' : 's'} by the person.` : ''}`);
    if (c.canMark) { lines.push('Did it take place?'); buttons.push(run('Yes, it took place', 'consult/outcome', { outcome: 'completed' }), run('They did not come', 'consult/outcome', { outcome: 'no_show' }, `Mark ${first} as a no-show? They are invited to choose another time once.`)); }
    else {
      if (c.canOffer) buttons.push(run('Ask them to pick a new time', 'consult', {}, `Release this time and ask ${first} to choose another?`));
      buttons.push(run('Cancel this consultation', 'consult/cancel', {}, `Cancel this consultation? ${first} is emailed.`));
    }
  } else if (c.status === 'completed') lines.push(`The consultation took place (${stamp(c.start, c.tz || ctx.tz)}).`);
  else if (c.status === 'no_show') lines.push(`${first} did not come to the consultation${c.missed > 1 ? ' (twice)' : ''}.`);
  else if (c.status === 'cancelled') { lines.push('The consultation was cancelled.'); if (c.canOffer) buttons.push(run('Offer new times', 'consult', {})); }
  else if (c.status === 'closed') { lines.push('The offer ended without a booking.'); if (c.canOffer) buttons.push(run('Offer new times', 'consult', {})); }
  if (c && c.stopped) lines.push(`${first} asked us not to send more emails about this, so nothing more will be sent. Please contact them yourself.`);
  else if (c && !c.canOffer && c.offers >= 3 && c.status !== 'completed') lines.push('You have sent this person times three times. Please contact them yourself from here.');
  return h('div', { class: 'mkc' },
    h('b', null, 'Consultation'),
    flagged ? h('p', { class: 'mkc-warn' }, 'This inquiry has a safety flag. Please call the person yourself first; the assistant never offers times to it by itself.') : null,
    lines.map((t) => h('p', { class: 'muted small' }, t)),
    h('div', { class: 'row' }, buttons, msg));
}

// ---------------------------------------------------------------- Settings: when the firm takes consultations
export async function consultSettings(base) {
  const data = await api('GET', `${base}/consult-times`);
  let t = data.times;
  const day = (n) => { const w = t.windows.filter((x) => x.day === n); return { on: w.length > 0, from: w[0] ? w[0].from : '09:00', to: w[0] ? w[0].to : '17:00', rest: w.slice(1) }; };
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, ...day(n) }));
  const msg = h('span', { 'aria-live': 'polite' });
  const preview = h('p', { class: 'muted small' });
  const drawPreview = (next, tz) => { preview.textContent = next && next.length ? `Next open times (${tz}): ${next.map((s) => stamp(s, tz)).join(' · ')}` : 'No times are open yet. Tick the days you take consultations.'; };
  drawPreview(data.next, data.tz);

  const rows = days.map((d) => {
    const from = h('input', { type: 'time', value: d.from, 'aria-label': `${DAYS[d.n]} from`, onchange: (e) => { d.from = e.target.value; } });
    const to = h('input', { type: 'time', value: d.to, 'aria-label': `${DAYS[d.n]} until`, onchange: (e) => { d.to = e.target.value; } });
    const on = h('input', { type: 'checkbox', checked: d.on, onchange: (e) => { d.on = e.target.checked; from.disabled = to.disabled = !d.on; } });
    from.disabled = to.disabled = !d.on;
    return h('div', { class: 'mkc-day' }, h('label', { class: 'mkc-dayname' }, on, ` ${DAYS[d.n]}`), from, h('span', { class: 'muted small' }, 'to'), to);
  });
  const sel = (label, value, options) => { const s = h('select', { 'aria-label': label }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text))); return s; };
  const mins = sel('Length of a consultation', t.minutes, data.choices.lengths.map((m) => [m, `${m} minutes`]));
  const notice = sel('Notice', t.noticeHours, data.choices.notice.map((x) => [x, x < 24 ? `${x} hours` : `${x / 24} day${x === 24 ? '' : 's'}`]));
  const ahead = sel('How far ahead', t.daysAhead, data.choices.daysAhead.map((x) => [x, x === 30 ? '30 days' : `${x / 7} week${x === 7 ? '' : 's'}`]));
  const perDay = sel('Most per day', t.perDay, Array.from({ length: 12 }, (_, i) => [i + 1, String(i + 1)]));
  const kind = sel('How it happens', t.kind, data.choices.kinds.map((k) => [k, { phone: 'By phone (you call them)', video: 'By video call', office: 'In person, at my office' }[k]]));
  const link = h('input', { type: 'url', value: t.link, placeholder: 'https://… (your video call link)', 'aria-label': 'Video call link' });
  const place = h('input', { type: 'text', value: t.place, maxlength: 200, 'aria-label': 'Where', placeholder: 'Your office address' });
  const reply = h('input', { type: 'email', value: t.replyTo, placeholder: 'Your own email if different', 'aria-label': 'Reply address' });
  const auto = h('input', { type: 'checkbox', checked: t.auto });
  const linkRow = h('label', { class: 'mkc-field' }, 'Video call link', link), placeRow = h('label', { class: 'mkc-field' }, 'Where', place);
  const showKind = () => { linkRow.hidden = kind.value !== 'video'; placeRow.hidden = kind.value === 'video'; place.placeholder = kind.value === 'office' ? 'Your office address' : 'A note for the person (optional)'; };
  kind.addEventListener('change', showKind); showKind();

  return h('div', { class: 'card mkc-card' },
    h('h2', null, 'Consultation times'),
    h('p', { class: 'muted small' }, `After you unlock an inquiry, LawDB’s assistant can offer these times to the person by email, in your firm’s name. They pick one and it is booked. The assistant reminds them a day and two hours before, nudges them twice if they go quiet, and invites them once more after a no-show. It says in every message that it is automated and not legal advice, never writes more than that, and stops the moment the person asks. Times are in your firm’s time zone (${data.tz}).`),
    h('div', { class: 'mkc-days' }, rows),
    h('div', { class: 'mkc-grid' },
      h('label', { class: 'mkc-field' }, 'Length', mins), h('label', { class: 'mkc-field' }, 'Notice needed', notice), h('label', { class: 'mkc-field' }, 'Offer times up to', ahead), h('label', { class: 'mkc-field' }, 'At most per day', perDay),
      h('label', { class: 'mkc-field' }, 'How it happens', kind), linkRow, placeRow, h('label', { class: 'mkc-field' }, 'Replies go to', reply)),
    h('label', { class: 'mkc-auto' }, auto, ' Offer these times automatically as soon as I unlock an inquiry (never for an inquiry with a safety flag)'),
    preview,
    h('div', { class: 'row' }, h('button', { class: 'primary', type: 'button', onclick: async (e) => {
      e.target.disabled = true;
      try {
        const windows = days.flatMap((d) => (d.on ? [{ day: d.n, from: d.from, to: d.to }, ...d.rest] : []));
        const r = await api('PUT', `${base}/consult-times`, { windows, minutes: Number(mins.value), noticeHours: Number(notice.value), daysAhead: Number(ahead.value), perDay: Number(perDay.value), kind: kind.value, link: link.value, place: place.value, replyTo: reply.value, auto: auto.checked });
        t = r.times; drawPreview(r.next, r.tz); msg.replaceChildren(note('muted', 'Saved'));
      } catch (err) { msg.replaceChildren(note('msg-err', err.message)); }
      e.target.disabled = false;
    } }, 'Save consultation times'), msg));
}
