// The owner dashboard's home screen, and the icons for the sidebar. From the top: one sentence that says what matters right now, "On your docket" (what to do next, in one list),
// the stack (LawDB's logo is a stack of gold discs: here each disc is one of the firm's own numbers, and the lit disc is the one on the chart), the marketplace leads as case files,
// and the articles of the firms the person follows.
// SECURITY: everything that comes from the server is inserted as text nodes (h()), never as HTML. The page's content security policy refuses style
// attributes, so nothing here sets one: sizes and colours come from /account/dash.css, and the drawings that need a number (the discs, the bar) use SVG attributes.
import { h, api, note, lockIcon, PROVINCES } from '/admin/ui.js';
import { sampleReport, trendChart, deltaChip } from '/admin/firm-analytics.js';
import { callAhead, callTime } from '/account/setup-call.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
};

// Small line drawings (24 x 24, drawn with a 1.8 stroke in the colour of the text around them).
const ICONS = {
  home: ['M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z'],
  chart: ['M4 20V10M10 20V4M16 20v-7M22 20H2'],
  mail: ['M4 5h16v14H4z', 'M4 7l8 6 8-6'],
  tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z', 'M7.5 7.5h.01'],
  building: ['M4 21V5l8-3 8 3v16', 'M9 21v-5h6v5', 'M8 9h2M14 9h2M8 13h2M14 13h2'],
  card: ['M3 6h18v12H3z', 'M3 10h18', 'M7 15h3'],
  user: ['M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M5 20c0-4 3-6 7-6s7 2 7 6'],
  help: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5', 'M12 17h.01'],
  megaphone: ['M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z', 'M15 9a4 4 0 0 1 0 6', 'M18 6a8 8 0 0 1 0 12'],
  people: ['M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M21 20v-1a4 4 0 0 0-3-3.9', 'M16 4.1a3.5 3.5 0 0 1 0 6.8'],
  bookmark: ['M6 3h12v18l-6-4.5L6 21z'],
  briefcase: ['M3 8h18v12H3z', 'M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3', 'M3 13h18'],
  plus: ['M12 5v14M5 12h14'],
  cursor: ['M5 3l14 7-6 2-2 6z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5V12l3 2'],
  phone: ['M5 4h4l1.5 4.5-2 1.500a11 11 0 0 0 5.5 5.500l1.5-2L20 15v4a1.5 1.5 0 0 1-1.5 1.500A15 15 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z'],
  pin: ['M12 21s6-5.6 6-11a6 6 0 1 0-12 0c0 5.4 6 11 6 11z', 'M12 7.800a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.400z'],
  pen: ['M4 20h4L18.5 9.500l-4-4L4 16z', 'M13 7l4 4'],
  star: ['M12 3.500l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'],
  folder: ['M3 6h6l2 2.500h10V19H3z'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
};
export function icon(name, size = 18) {
  return sv('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'dx-ic' },
    (ICONS[name] || []).map((d) => sv('path', { d })));
}

const num = (n) => Number(n || 0).toLocaleString('en-CA');
const credits = (n) => `${n} credit${n === 1 ? '' : 's'}`;
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const count = (n) => WORDS[n] || num(n); // a sentence reads better with "Two" than with "2"
const where = (m) => `${m.city}, ${PROVINCES[m.province] || m.province}`;
const logoSrc = (m) => (m.logo ? (/^(https?:)?\//.test(m.logo) ? m.logo : `/${m.logo}`) : '');
const initialsOf = (name) => (name || '?').split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const shortDate = (utc, year = true) => { const d = new Date(String(utc).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(utc)) ? '' : 'Z')); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }); };
const ago = (m) => (m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`);
const planLabel = (m) => (m.trialEnds ? `Featured, free until ${shortDate(m.trialEnds, false)}` : m.featured ? 'Featured' : 'Basic');
const greeting = (d = new Date()) => (d.getHours() < 5 ? 'Good evening' : d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening');

const head = (title, extra) => h('div', { class: 'dk-head' }, h('h2', null, title), extra || null);
const more = (href, label) => h('a', { class: 'dk-more', href }, label, icon('arrow', 15));
const btn = (href, label, alt) => h('a', { class: 'dk-btn' + (alt ? ' alt' : ''), href }, label, icon('arrow', 16));
const loading = () => h('p', { class: 'dk-loading' }, 'Loading…');
const logoTile = (m) => { const src = logoSrc(m); return h('span', { class: 'dk-logo' }, src ? h('img', { src, alt: '', loading: 'lazy' }) : initialsOf(m.name)); };

// ---------------------------------------------------------------- whose page this is
function firmLine(m, pick) {
  const live = m.firmStatus === 'live';
  return h('header', { class: 'dk-firm' }, logoTile(m),
    h('div', { class: 'dk-firm-t' }, pick || h('b', null, m.name), h('span', null, where(m), h('i', { class: 'dk-plan' + (m.featured ? ' on' : '') }, planLabel(m)))),
    h('div', { class: 'dk-firm-a' },
      live ? h('a', { class: 'dk-btn alt', href: `/${m.handle || m.slug}`, target: '_blank', rel: 'noopener' }, 'View my page', icon('external', 15)) : h('span', { class: 'dk-hint' }, 'Not public yet'),
      h('a', { class: 'dk-btn alt', href: `#edit/${m.slug}` }, 'Edit my page')));
}

// ---------------------------------------------------------------- the headline: the one thing that matters most right now
function copyLink(m) {
  const url = `https://lawdb.ca/${m.handle || m.slug}`;
  const b = h('button', { class: 'dk-btn', type: 'button' }, 'Copy my page link');
  b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch { b.replaceWith(h('span', { class: 'dk-hint' }, url)); } });
  return b;
}
// mark: the part of the sentence with the gold line under it. d is the analytics answer, or null while it loads (or if it could not be read).
function briefParts(m, d) {
  const n = m.newLeads || 0;
  if (n) {
    const mark = `${count(n)} new ${n === 1 ? 'message' : 'messages'}`, rest = n === 1 ? ' is waiting for you.' : ' are waiting for you.';
    if (m.featured) return { mark, rest, sub: 'Sent through your LawDB page.', act: btn(`#leads/${m.slug}`, n === 1 ? 'Read it' : 'Read them') };
    const free = d && d.plan && d.plan.trialAvailable;
    return { mark, rest, sub: free ? `Featured opens ${n === 1 ? 'it' : 'them'}. Your first ${d.plan.trialDays} days are free, with no card needed.` : `Featured opens ${n === 1 ? 'it' : 'them'} and sends every new one to your email.`, act: btn(free ? `#stats/${m.slug}` : `#leads/${m.slug}`, free ? 'Start my free week' : 'See how to open them') };
  }
  if (m.firmStatus !== 'live') return { mark: 'Your page', rest: ' is not public yet.', sub: 'Finish the details below while we check it.', act: btn(`#edit/${m.slug}`, 'Edit my page') };
  if (!d) return null;
  const t = d.locked ? d.summary : d.report.totals, up = d.locked ? null : d.report.change.visitors;
  if (!t.visitors) return { mark: 'Your page is live.', rest: ' Now let people know.', sub: 'Put the link on your website and in your email signature. Visits show up here within a minute.', act: copyLink(m) };
  const than = up > 0 ? `That is ${up}% more than the 30 days before.` : up < 0 ? `That is ${-up}% fewer than the 30 days before.` : '';
  return { mark: `${num(t.visitors)} ${t.visitors === 1 ? 'visitor' : 'visitors'}`, rest: ' came to your page in the last 30 days.', sub: than || 'No new messages right now.', act: btn(`#stats/${m.slug}`, 'See where they came from') };
}
function brief(m, user, report) {
  const first = (user.name || '').trim().split(/\s+/)[0];
  const box = h('div', { class: 'dk-say' });
  const draw = (p) => box.replaceChildren(...(p ? [h('h1', null, h('mark', null, p.mark), p.rest), h('p', { class: 'dk-sub' }, p.sub), p.act] : [h('h1', { class: 'wait' }, 'Reading your numbers…')]));
  draw(briefParts(m, null));
  report.then((d) => draw(briefParts(m, d)), () => draw(briefParts(m, null) || { mark: 'Your page is live.', rest: '', sub: 'We could not read your numbers just now. Refresh the page to try again.', act: btn(`#edit/${m.slug}`, 'Edit my page') }));
  return h('section', { class: 'dk-brief' }, h('p', { class: 'dk-hi' }, first ? `${greeting()}, ${first}` : greeting()), box);
}

// ---------------------------------------------------------------- On your docket: what to do next, most useful first
const docketRow = (ic, title, sub, href, tag) => h('li', null, h('a', { href }, h('span', { class: 'dk-ic' }, icon(ic, 17)), h('span', { class: 'dk-do' }, h('b', null, title), sub ? h('small', null, sub) : null), tag ? h('em', null, tag) : icon('arrow', 16)));
const TODO_ICON = { verified: 'check', hours: 'clock', phone: 'phone', address: 'pin', website: 'external', about: 'pen', blurb: 'pen' };
function bar(score) {
  const s = Math.max(0, Math.min(100, score));
  return sv('svg', { class: 'dk-bar', viewBox: '0 0 100 6', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, sv('rect', { width: 100, height: 6, class: 'b' }), sv('rect', { width: s, height: 6, class: 'a' }));
}
function docket(m, report, market) {
  const s = m.strength;
  const todo = () => ((s && s.todo) || []).map((t) => docketRow(TODO_ICON[t.key] || 'plus', t.label, t.hint, `#edit/${m.slug}`, `+${t.points}%`));
  const list = h('ol', { class: 'dk-list' }, h('li', { class: 'dk-loading' }, 'Loading…'), todo());
  Promise.allSettled([report, market]).then(([r, k]) => {
    const plan = r.value && r.value.plan, mk = k.value, rows = [];
    if (m.newCalls) rows.push(docketRow('phone', m.newCalls === 1 ? 'Someone booked a call with you' : `${m.newCalls} people booked a call with you`, 'Confirm it so they know you’ll call.', `#calls/${m.slug}`));
    else if (m.callState === 'off') rows.push(docketRow('phone', 'Choose when clients can book a call', 'It’s free. They pick a time, and you get their name and number.', `#calls/${m.slug}`));
    if (m.trialEnds) rows.push(docketRow('star', `Your free week ends ${shortDate(m.trialEnds, false)}`, 'Keep your place, your pictures and your open messages.', '#billing'));
    // when a new message is waiting, the headline above already offers the free week
    else if (!m.featured && plan && plan.trialAvailable && !m.newLeads) rows.push(docketRow('star', `Try Featured free for ${plan.trialDays} days`, 'Your logo and photos, every message open, and a place above Basic firms.', `#stats/${m.slug}`));
    if (mk && mk.leads && mk.leads.length) rows.push(docketRow('folder', `Look at ${mk.leads.length} open ${mk.leads.length === 1 ? 'lead' : 'leads'}`, mk.free ? 'Included with your Featured plan.' : 'You only pay for the ones you open.', `#market/${m.slug}`));
    rows.push(...todo());
    list.replaceChildren(...(rows.length ? rows : [h('li', { class: 'dk-clear' }, h('b', null, 'Your docket is clear.'), h('small', null, 'Your page is complete and nothing is waiting.'))]));
  });
  return h('section', { class: 'dk-docket' }, head('On your docket'), list,
    s ? h('div', { class: 'dk-done', role: 'img', 'aria-label': `Your page is ${s.score} percent complete` }, h('span', null, 'Your page is ', h('b', null, `${s.score}%`), ' complete'), bar(s.score)) : null);
}

// ---------------------------------------------------------------- the stack
// Top to bottom. A disc's AREA is its number (so its radius is the square root), the way a person compares circles; the number itself is always written beside it.
const LAYERS = [['enquiries', 'Enquiries'], ['clicks', 'Button clicks'], ['visitors', 'Visitors'], ['views', 'Page views']];
const R = 100, ROW = 58, TILT = 0.2, WIDE = 236, GHOST = [0.34, 0.56, 0.78, 1];
function discs(totals, onPick) {
  const max = totals ? Math.max(...LAYERS.map(([k]) => totals[k] || 0)) : 0;
  const cx = R + 2, height = ROW * LAYERS.length + 12;
  const svg = sv('svg', { class: 'dk-discs', viewBox: `0 0 ${WIDE} ${height}`, 'aria-hidden': 'true' });
  for (let i = LAYERS.length - 1; i >= 0; i--) { // the bottom disc first, so each one is drawn over the one below
    const [key] = LAYERS[i], v = totals ? totals[key] || 0 : 0;
    const r = max ? (v ? Math.max(9, R * Math.sqrt(v / max)) : 9) : R * GHOST[i], ry = r * TILT, thick = 9 + 17 * (r / R), mid = 6 + (i + 0.5) * ROW, y = mid - thick / 2, y1 = mid + thick / 2;
    const g = sv('g', { class: `dk-disc d${i}` + (max && v ? '' : ' nil'), 'data-k': key },
      sv('line', { x1: cx + r + 7, x2: WIDE, y1: mid, y2: mid, class: 'l' }),
      sv('path', { class: 's', d: `M${cx - r} ${y}V${y1}A${r} ${ry} 0 0 0 ${cx + r} ${y1}V${y}Z` }),
      sv('ellipse', { class: 't', cx, cy: y, rx: r, ry }));
    if (onPick) { g.classList.add('pick'); g.addEventListener('click', () => onPick(key)); }
    svg.append(g);
  }
  return svg;
}
function stack(m, report) {
  const body = h('div', { class: 'dk-stack-in' }, loading());
  report.then((d) => {
    const t = d.locked ? d.summary : d.report.totals, r = d.locked ? null : d.report, any = LAYERS.some(([k]) => t[k]);
    const rows = {}, chart = h('div', { class: 'fa-chart dk-chart' }), title = h('h3');
    let svg;
    const light = (key) => {
      for (const [k] of LAYERS) { rows[k].classList.toggle('on', !!r && k === key); if (r) rows[k].setAttribute('aria-pressed', k === key ? 'true' : 'false'); }
      for (const g of svg.querySelectorAll('.dk-disc')) g.classList.toggle('on', !r || g.dataset.k === key); // with no chart to pick for (Basic), every disc is lit
      title.textContent = `${LAYERS.find(([k]) => k === key)[1]} per day`;
      if (r) trendChart(chart, r, key, 214);
    };
    svg = discs(t, r ? light : null);
    const legend = h('div', { class: 'dk-rows' }, LAYERS.map(([k, label]) => {
      const kids = [h('b', null, num(t[k])), h('span', null, label, r ? deltaChip(r.change[k], t[k], r.previous[k]) : null)];
      return (rows[k] = r ? h('button', { type: 'button', class: 'dk-row', onclick: () => light(k) }, kids) : h('div', { class: 'dk-row' }, kids));
    }));
    const side = r
      ? h('div', { class: 'dk-day' }, title, chart, h('p', { class: 'dk-key' }, any ? [h('i', { 'aria-hidden': 'true' }), 'The dashed line is the 30 days before.'] : 'Nothing counted yet. Numbers appear within a minute of the first visit.'))
      : h('div', { class: 'dk-day locked' }, h('div', { class: 'dk-faded', 'aria-hidden': 'true', inert: true }, title, chart),
        h('div', { class: 'dk-veil' }, h('span', { class: 'dk-lock' }, lockIcon(14), 'Featured'), h('b', null, 'See every day, every button and where your visitors come from'),
          btn(`#stats/${m.slug}`, d.plan && d.plan.trialAvailable ? 'Start my free week' : 'See what Featured shows'), h('small', null, 'The chart behind this is a sample.')));
    body.replaceChildren(h('div', { class: 'dk-pile' }, svg, legend), side);
    if (r) body.after(more(`#stats/${m.slug}`, 'Open full analytics'));
    light('views');
    if (!r) trendChart(chart, sampleReport(30), 'views', 214);
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dk-stack' }, head('From a view to an enquiry', h('span', { class: 'dk-hint' }, 'Last 30 days')), body);
}

// ---------------------------------------------------------------- the marketplace: each lead is a case file
const STEPS = [['Add credits', '1 credit is $1'], ['Unlock an enquiry', 'Pay only for the ones you want'], ['Call them first', 'Junk? Report it and we refund']];
// a firm that pays for Featured unlocks for free
const STEPS_INCLUDED = [['Open a lead', 'See who needs a lawyer near you'], ['Unlock it', 'Included with Featured'], ['Call them first', 'Junk? Report it and we look into it']];
const stepList = (steps) => h('ol', { class: 'dk-steps' }, steps.map(([t, s], i) => h('li', null, h('span', { class: 'dk-n' }, String(i + 1)), h('div', null, h('b', null, t), h('small', null, s)))));
const file = (l, link) => h('li', null, h('a', { class: 'dk-file', href: link }, h('span', { class: 'dk-tab' }, l.practiceAreaLabel),
  h('span', { class: 'dk-sheet' }, h('b', null, [l.city, l.province].filter(Boolean).join(', ')), h('small', null, l.urgencyLabel), h('small', null, ago(l.ageMinutes)), h('em', null, l.included ? 'Included' : credits(l.price)))));
// Every firm sees every lead; the tick narrows it to the firm's own area (its provinces and cities in Settings). Remembered in this browser, per firm, and shared with the Lead Marketplace page.
const localKey = (m) => `lawdb.mk.local.${m.slug}`;
const isLocal = (m) => { try { return localStorage.getItem(localKey(m)) === '1'; } catch { return false; } };
// what both the docket and the files need, read once: { open, eligible, reason, leads, free, balance, topUps, included }
async function readMarket(m, base, open) {
  if (!open) return { open: false };
  const info = await api('GET', `${base}/marketplace`);
  if (!info.open || !info.eligible) return { open: !!info.open, eligible: false, reason: info.reason };
  return { open: true, eligible: true, topUps: (info.topUps || []).slice(0, 3), ...(await readBoard(m, base, info.balance)) };
}
async function readBoard(m, base, balance) {
  const board = await api('GET', `${base}/marketplace/board${isLocal(m) ? '?local=1' : ''}`);
  return { leads: board.leads || [], balance: board.balance != null ? board.balance : balance, included: board.included, free: !!(board.included && board.included.on && board.included.active) };
}
function files(m, base, market) {
  const link = `#market/${m.slug}`, body = h('div', null, loading()), tools = h('div', { class: 'dk-tools' });
  const draw = (k) => {
    if (!k.open) return body.replaceChildren(h('p', { class: 'dk-hint' }, 'The Lead Marketplace is not open yet. When it opens, people looking for a lawyer appear here, and you unlock the ones you want.'), stepList(STEPS));
    if (!k.eligible) return body.replaceChildren(h('p', { class: 'dk-lead' }, 'One step before you can unlock enquiries'), h('p', { class: 'dk-hint' }, k.reason), stepList(STEPS), btn(`#edit/${m.slug}`, 'Open my firm'));
    const local = isLocal(m);
    tools.replaceChildren(h('label', { class: 'dxm-local' }, h('input', { type: 'checkbox', checked: local, onchange: async (e) => {
      try { localStorage.setItem(localKey(m), e.target.checked ? '1' : '0'); } catch { /* not remembered */ }
      try { draw({ ...k, ...(await readBoard(m, base, k.balance)) }); } catch (err) { body.replaceChildren(note('msg-err', err.message)); }
    } }), ' Only leads in my area'));
    body.replaceChildren(
      k.leads.length ? h('ul', { class: 'dk-files' }, k.leads.slice(0, 4).map((l) => file(l, link)))
        : h('div', { class: 'dk-empty' }, h('b', null, local ? 'No leads in your area right now' : 'No leads right now'), h('small', null, local ? 'Untick the box to see every lead, wherever it is.' : 'New ones appear here, and we email you when one matches your area.')),
      h('div', { class: 'dk-pay' },
        k.free ? h('p', null, h('b', null, 'Leads are included'), k.included.cap ? ` with your Featured plan: ${k.included.left} of ${k.included.cap} left this month.` : ' with your Featured plan. Unlock any of them at no cost.')
          : h('p', null, 'You have ', h('b', null, credits(k.balance)), '. One credit is one dollar.'),
        k.free ? null : k.topUps.length ? h('div', { class: 'dk-buy' }, k.topUps.map((t) => h('a', { href: t.url, target: '_blank', rel: 'noopener' }, `Add ${t.credits}`))) : h('small', { class: 'dk-hint' }, 'Write to info@lawdb.ca to add credits.')),
      // how it works, for a firm that has not started yet
      ...(k.free ? (k.leads.length ? [] : [stepList(STEPS_INCLUDED)]) : k.balance > 0 ? [] : [stepList(STEPS)]),
      more(link, k.leads.length > 4 ? `See all ${k.leads.length} leads` : 'Open the Lead Marketplace'));
  };
  market.then(draw).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dk-market' }, head('People looking for a lawyer', tools), body);
}

// ---------------------------------------------------------------- the firms the person follows
function feed() {
  const body = h('div', null, loading());
  api('GET', '/api/account/feed').then(async ({ stories }) => {
    if (stories.length) return body.replaceChildren(h('ul', { class: 'dk-news' }, stories.slice(0, 3).map((s) => h('li', null, h('a', { href: s.href }, h('b', null, s.title), h('small', null, [s.firm.name, s.publishedAt ? shortDate(s.publishedAt, false) : ''].filter(Boolean).join(' · ')))))), more('#feed', 'View all updates'));
    const following = (await api('GET', '/api/account/following')).firms.length;
    body.replaceChildren(h('p', { class: 'dk-hint' }, following ? 'The firms you follow have not published anything yet.' : 'Follow other firms to see their new articles here.'), more(following ? '#feed' : '#network', following ? 'Open my feed' : 'Find firms to follow'));
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dk-feed' }, head('From firms you follow'), body);
}

// ---------------------------------------------------------------- the screen
// { user, mine (approved firms), pending (waiting for approval), marketOpen, slug (the firm shown), onPick(slug) }
export function viewDashboard({ user, mine, pending, marketOpen, slug, onPick }) {
  const m = mine.find((x) => x.slug === slug) || mine[0];
  if (!m) {
    const first = (user.name || '').trim().split(/\s+/)[0];
    return h('div', { class: 'dk' },
      h('div', { class: 'dk-top none' },
        h('section', { class: 'dk-brief' }, h('p', { class: 'dk-hi' }, first ? `${greeting()}, ${first}` : greeting()),
          h('div', { class: 'dk-say' }, pending ? h('h1', null, h('mark', null, 'Your request'), ' is waiting for approval.') : h('h1', null, h('mark', null, 'Claim your firm'), ' and watch it stack up.'),
            h('p', { class: 'dk-sub' }, pending ? 'We check every request so listings stay trustworthy. We will email you as soon as it is done.' : 'Find your firm and ask to manage it, or add it if it is not listed. It is free, and Featured firms get a free first week.'),
            !pending ? btn('#find', 'Find or add my firm') : callAhead(user) ? h('p', { class: 'dk-call' }, h('b', null, 'Your setup call: '), callTime(user.callAt)) : btn('#setup', 'Book your free setup call'))),
        h('div', { class: 'dk-pile ghost' }, discs(null), h('div', { class: 'dk-rows' }, LAYERS.map(([, label]) => h('div', { class: 'dk-row' }, h('span', null, label)))))),
      h('section', { class: 'dk-market' }, head('People looking for a lawyer'), h('p', { class: 'dk-hint' }, 'Verified firms see new enquiries from people in their area and unlock the ones they want with prepaid credits.'), stepList(STEPS)),
      feed());
  }
  const base = `/api/account/firms/${encodeURIComponent(m.slug)}`;
  const report = api('GET', `${base}/analytics?days=30`), market = readMarket(m, base, marketOpen); // each is read once and shared by the parts that need it
  const pick = mine.length > 1 ? h('select', { 'aria-label': 'Choose a firm', onchange: (e) => onPick(e.target.value) }, mine.map((x) => h('option', { value: x.slug, selected: x.slug === m.slug }, x.name))) : null;
  return h('div', { class: 'dk' }, firmLine(m, pick),
    h('div', { class: 'dk-top' }, brief(m, user, report), docket(m, report, market)),
    stack(m, report), files(m, base, market), feed());
}
