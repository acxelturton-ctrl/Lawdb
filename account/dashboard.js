// The owner dashboard's home screen: four cards (My firm, Analytics, Lead Marketplace, Feed) on the firm's own numbers, and the icons for the sidebar.
// SECURITY: everything that comes from the server is inserted as text nodes (h()), never as HTML. The page's content security policy refuses style
// attributes, so nothing here sets one: sizes and colours come from /account/dash.css, and the one drawing that needs a number (the ring) uses SVG attributes.
import { h, api, note, lockIcon, PROVINCES } from '/admin/ui.js';
import { sampleReport, trendChart, deltaChip } from '/admin/firm-analytics.js';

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
const where = (m) => `${m.city}, ${PROVINCES[m.province] || m.province}`;
const logoSrc = (m) => (m.logo ? (/^(https?:)?\//.test(m.logo) ? m.logo : `/${m.logo}`) : '');
const initialsOf = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const shortDate = (utc) => { const d = new Date(String(utc).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(utc)) ? '' : 'Z')); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }); };
const ago = (m) => (m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`);
const planLabel = (m) => (m.trialEnds ? 'Featured, free week' : m.featured ? 'Featured' : 'Basic');

const head = (title, extra) => h('div', { class: 'dxc-head' }, h('h2', null, title), extra || null);
const more = (href, label) => h('a', { class: 'dxc-more', href }, label, icon('arrow', 15));
const loading = () => h('p', { class: 'dxc-loading' }, 'Loading…');
const logoTile = (m) => { const src = logoSrc(m); return h('span', { class: 'dxc-logo' }, src ? h('img', { src, alt: '', loading: 'lazy' }) : initialsOf(m.name)); };

// ---------------------------------------------------------------- My firm
function ring(score) {
  const r = 46, c = 2 * Math.PI * r;
  return h('div', { class: 'dxr', role: 'img', 'aria-label': `Profile ${score} percent complete` },
    sv('svg', { viewBox: '0 0 112 112', width: 112, height: 112, 'aria-hidden': 'true' },
      sv('circle', { cx: 56, cy: 56, r, fill: 'none', stroke: '#f4ecd8', 'stroke-width': 10 }),
      sv('circle', { cx: 56, cy: 56, r, fill: 'none', stroke: '#c9a050', 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-dasharray': `${((c * Math.max(0, Math.min(100, score))) / 100).toFixed(1)} ${c.toFixed(1)}`, transform: 'rotate(-90 56 56)' })),
    h('b', { class: 'dxr-n' }, `${score}%`));
}

function firmCard(m) {
  const s = m.strength;
  const rows = [...((s && s.done) || []).slice(0, 2).map((t) => ({ t, done: true })), ...((s && s.todo) || []).map((i) => ({ t: i.label, pts: i.points, done: false }))].slice(0, 4);
  const live = m.firmStatus === 'live';
  return h('section', { class: 'dxc dxc-firm' },
    head('My firm', h('span', { class: 'badge' + (m.featured ? ' featured' : '') }, planLabel(m))),
    h('div', { class: 'dxc-id' }, logoTile(m), h('div', null, h('b', { class: 'dxc-name' }, m.name), h('span', { class: 'dxc-where' }, where(m)))),
    s ? h('div', { class: 'dxc-prof' }, ring(s.score),
      h('ul', { class: 'dxc-checks' }, rows.length ? rows.map((r) => h('li', { class: r.done ? 'on' : '' }, h('span', { class: 'dxc-tick', 'aria-hidden': 'true' }, r.done ? icon('check', 13) : null), h('a', { href: `#edit/${m.slug}` }, r.t), r.pts ? h('em', null, `+${r.pts}`) : null))
        : [h('li', { class: 'on' }, h('span', { class: 'dxc-tick', 'aria-hidden': 'true' }, icon('check', 13)), 'Everything is filled in')])) : null,
    h('a', { class: 'dxc-btn', href: `#edit/${m.slug}` }, 'Edit my profile', icon('arrow', 16)),
    !m.featured && live ? h('div', { class: 'dxc-up' }, h('p', null, lockIcon(14), 'Featured adds your logo, photos, a booking link and the analytics dashboard.'), h('a', { href: `#stats/${m.slug}` }, 'Try it free for a week')) : null,
    h('div', { class: 'dxc-pub' }, h('b', null, 'Your public listing'),
      h('div', { class: 'dxc-pubrow' }, logoTile(m), h('div', null, h('span', { class: 'dxc-pubname' }, m.name), h('span', { class: 'dxc-where' }, live ? 'Live on LawDB' : 'Not public yet')),
        live ? h('a', { class: 'dxc-view', href: `/${m.handle || m.slug}`, target: '_blank', rel: 'noopener', 'aria-label': 'View my public listing' }, 'View', icon('external', 14)) : null)));
}

// ---------------------------------------------------------------- Analytics
function tile(label, ic, n, chip, sub) {
  return h('div', { class: 'dxk' }, h('span', { class: 'dxk-l' }, icon(ic, 16), label), h('b', null, num(n)), chip || null, sub ? h('small', null, sub) : null);
}
function analyticsCard(m, base) {
  const body = h('div', { class: 'dxc-body' }, loading());
  api('GET', `${base}/analytics?days=30`).then((d) => {
    if (d.locked) {
      const s = d.summary;
      const box = h('div', { class: 'fa-chart dxc-chart', 'aria-hidden': 'true', inert: true });
      trendChart(box, sampleReport(30), 'views', 190);
      body.replaceChildren(
        h('div', { class: 'dxk-row' }, tile('Page views', 'chart', s.views, null, 'last 30 days'), tile('Visitors', 'people', s.visitors, null, 'last 30 days'), tile('Button clicks', 'cursor', s.clicks, null, 'last 30 days'), tile('Enquiries', 'mail', s.enquiries, null, 'last 30 days')),
        h('div', { class: 'dxc-stage' }, h('div', { class: 'dxc-faded' }, h('h3', null, 'Page views trend', h('span', { class: 'dxc-pill' }, 'Sample')), box),
          h('div', { class: 'dxc-veil' }, h('span', { class: 'dxc-lock' }, lockIcon(14), 'Featured'), h('b', null, 'See a daily chart, every button click and where your visitors come from'),
            h('a', { class: 'dxc-btn', href: `#stats/${m.slug}` }, d.plan.trialAvailable ? 'Start my free week' : 'See what Featured shows', icon('arrow', 16)))),
        h('ul', { class: 'dxc-perks' }, ['A daily chart of views, visitors and clicks', 'Every call, message and website click counted', 'Where your visitors came from', 'A weekly summary email'].map((t) => h('li', null, h('span', { class: 'dxc-tick on', 'aria-hidden': 'true' }, icon('check', 13)), t))));
      return;
    }
    const r = d.report, t = r.totals, p = r.previous, ch = (k) => deltaChip(r.change[k], t[k], p[k]);
    const box = h('div', { class: 'fa-chart dxc-chart' });
    body.replaceChildren(
      h('div', { class: 'dxk-row' }, tile('Page views', 'chart', t.views, ch('views')), tile('Visitors', 'people', t.visitors, ch('visitors')), tile('Button clicks', 'cursor', t.clicks, ch('clicks')), tile('Enquiries', 'mail', t.enquiries, ch('enquiries'))),
      h('h3', { class: 'dxc-sub' }, 'Page views trend'), box,
      ...(r.since === null ? [h('p', { class: 'dxc-hint' }, 'Nothing counted yet. Numbers appear within a minute of the first visit.')] : []));
    trendChart(box, r, 'views', 190);
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dxc dxc-analytics' }, head('Analytics', h('span', { class: 'dxc-pill' }, 'Last 30 days')), body, more(`#stats/${m.slug}`, 'Open full analytics'));
}

// ---------------------------------------------------------------- Lead Marketplace
const STEPS = [['Add credits', '1 credit is $1'], ['Unlock an enquiry', 'Pay only for the ones you want'], ['Call them first', 'Junk? Report it and we refund']];
// a firm that pays for Featured unlocks for free
const STEPS_INCLUDED = [['Open a lead', 'See who needs a lawyer near you'], ['Unlock it', 'Included with Featured'], ['Call them first', 'Junk? Report it and we look into it']];
function marketCard(m, base, open) {
  const body = h('div', { class: 'dxc-body' }, open ? loading() : null);
  const link = `#market/${m.slug}`;
  const steps = h('ol', { class: 'dxc-steps' }, STEPS.map(([t, s], i) => h('li', null, h('span', { class: 'dxc-n' }, String(i + 1)), h('div', null, h('b', null, t), h('small', null, s)))));
  if (!open) {
    body.replaceChildren(h('p', { class: 'dxc-lead' }, 'The Lead Marketplace is not open yet.'), h('p', { class: 'dxc-hint' }, 'When it opens, people looking for a lawyer in your area appear here, and you unlock the ones you want with credits.'), steps);
    return h('section', { class: 'dxc dxc-market' }, head('Lead Marketplace', h('span', { class: 'dxc-pill' }, 'Opening soon')), body);
  }
  (async () => {
    const info = await api('GET', `${base}/marketplace`);
    if (!info.open) return body.replaceChildren(h('p', { class: 'dxc-lead' }, 'The Lead Marketplace is not open yet.'), steps);
    if (!info.eligible) return body.replaceChildren(h('p', { class: 'dxc-lead' }, 'One step before you can unlock enquiries'), h('p', { class: 'dxc-hint' }, info.reason), steps, h('a', { class: 'dxc-btn', href: `#edit/${m.slug}` }, 'Open my firm', icon('arrow', 16)));
    // Every firm sees every lead; the tick narrows it to the firm's own area (its provinces and cities in Settings). Remembered in this browser, per firm, and shared with the Lead Marketplace page.
    const LOCAL_KEY = `lawdb.mk.local.${m.slug}`;
    let local = false;
    try { local = localStorage.getItem(LOCAL_KEY) === '1'; } catch { /* not remembered */ }
    const draw = async () => {
    const board = await api('GET', `${base}/marketplace/board${local ? '?local=1' : ''}`);
    const leads = board.leads || [];
    const bal = board.balance != null ? board.balance : info.balance;
    const buy = (info.topUps || []).slice(0, 3);
    const free = !!(board.included && board.included.on && board.included.active);
    body.replaceChildren(
      h('div', { class: 'dxm-top' },
        h('div', { class: 'dxm-count' }, h('span', null, 'Available leads'), h('b', null, num(leads.length))),
        h('a', { class: 'dxc-btn', href: link }, 'View leads', icon('arrow', 16))),
      h('label', { class: 'dxm-local' }, h('input', { type: 'checkbox', checked: local, onchange: (e) => {
        local = e.target.checked;
        try { localStorage.setItem(LOCAL_KEY, local ? '1' : '0'); } catch { /* not remembered */ }
        draw().catch((err) => body.replaceChildren(note('msg-err', err.message)));
      } }), ' Only leads in my area'),
      leads.length ? h('ul', { class: 'dxm-list' }, leads.slice(0, 3).map((l) => h('li', null, h('a', { href: link },
        h('span', { class: 'dxm-ic' }, icon('tag', 16)),
        h('span', { class: 'dxm-what' }, h('b', null, `${l.practiceAreaLabel} in ${[l.city, l.province].filter(Boolean).join(', ')}`), h('small', null, `${l.urgencyLabel} · ${ago(l.ageMinutes)}`)),
        h('span', { class: 'dxm-price' }, l.included ? 'Included' : credits(l.price))))))
        : h('div', { class: 'dxm-empty' }, icon('mail', 22), h('b', null, local ? 'No leads in your area right now' : 'No leads right now'), h('small', null, local ? 'Untick the box to see every lead, wherever it is. New ones appear here as they come in.' : 'New enquiries from people looking for a lawyer appear here, and we email you when one matches your area.')),
      free
        ? h('div', { class: 'dxm-credits' },
          h('div', null, h('span', null, 'Your Featured plan'), h('b', null, 'Leads are included')),
          h('small', null, board.included.cap ? `Unlock for free: ${board.included.left} of ${board.included.cap} left this month.` : 'Unlock any inquiry at no cost.'))
        : h('div', { class: 'dxm-credits' },
          h('div', null, h('span', null, 'Your credits'), h('b', null, credits(bal))),
          buy.length ? h('div', { class: 'dxm-buy' }, buy.map((t) => h('a', { href: t.url, target: '_blank', rel: 'noopener' }, `Add ${t.credits}`))) : h('small', null, 'Write to info@lawdb.ca to add credits.')),
      free ? h('ol', { class: 'dxc-steps' }, STEPS_INCLUDED.map(([t, s], i) => h('li', null, h('span', { class: 'dxc-n' }, String(i + 1)), h('div', null, h('b', null, t), h('small', null, s))))) : steps);
    };
    await draw();
  })().catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dxc dxc-market' }, head('Lead Marketplace'), body, more(link, 'Open the Lead Marketplace'));
}

// ---------------------------------------------------------------- Feed
function feedCard() {
  const body = h('div', { class: 'dxc-body' }, loading());
  api('GET', '/api/account/feed').then(async ({ stories }) => {
    if (stories.length) return body.replaceChildren(h('ul', { class: 'dxf-list' }, stories.slice(0, 4).map((s) => h('li', null, h('a', { href: s.href },
      h('span', { class: 'dxm-ic' }, icon('megaphone', 16)),
      h('span', { class: 'dxf-what' }, h('span', { class: 'dxf-top' }, h('b', null, s.firm.name), h('small', null, s.publishedAt ? shortDate(s.publishedAt) : '')), h('span', { class: 'dxf-title' }, s.title)))))));
    const following = (await api('GET', '/api/account/following')).firms.length;
    body.replaceChildren(h('div', { class: 'dxm-empty' }, icon('megaphone', 22), h('b', null, following ? 'No stories yet' : 'Follow firms to fill your feed'),
      h('small', null, following ? 'The firms you follow have not published anything yet. New stories appear here.' : 'See the latest articles from the firms you follow.'),
      following ? null : h('a', { class: 'dxc-btn alt', href: '#network' }, 'Find firms to follow', icon('arrow', 16))));
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dxc dxc-feed' }, head('Feed'), body, more('#feed', 'View all updates'));
}

// ---------------------------------------------------------------- the screen
// ctx: { user, mine (approved firms), pending (waiting for approval), marketOpen, slug (the firm shown), onPick(slug) }
export function viewDashboard({ user, mine, pending, marketOpen, slug, onPick }) {
  const first = (user.name || '').trim().split(/\s+/)[0];
  const m = mine.find((x) => x.slug === slug) || mine[0];
  const hello = h('div', null, h('h1', null, first ? `Welcome back, ${first}` : 'Welcome back'),
    h('p', { class: 'dxh-sub' }, m ? `Here is how ${m.name} is doing.` : 'Run your firm’s listing on LawDB.'));
  const pick = mine.length > 1 ? h('label', { class: 'dxh-pick' }, h('span', null, 'Firm'), h('select', { 'aria-label': 'Choose a firm', onchange: (e) => onPick(e.target.value) }, mine.map((x) => h('option', { value: x.slug, selected: x.slug === m.slug }, x.name)))) : null;
  const top = h('div', { class: 'dxh-head' }, hello, pick);

  if (!m) {
    return h('div', { class: 'dxh' }, top,
      h('section', { class: 'dxc dxh-hero' },
        h('div', null, h('h2', null, pending ? 'Your request is waiting for approval' : 'Claim your firm and see it all here'),
          h('p', null, pending ? 'We check every request so listings stay trustworthy. We will email you as soon as it is done.' : 'Find your firm in the directory and ask to manage it, or add it if it is not listed. It is free, and Featured firms get a free first week.')),
        pending ? null : h('a', { class: 'dxc-btn', href: '#find' }, 'Find or add my firm', icon('arrow', 16))),
      h('div', { class: 'dxh-grid' }, h('section', { class: 'dxc dxc-market dxh-wide' }, head('Lead Marketplace'), h('div', { class: 'dxc-body' },
        h('p', { class: 'dxc-lead' }, 'People looking for a lawyer, ready when you are'), h('p', { class: 'dxc-hint' }, 'Verified firms see new enquiries from people in their area and unlock the ones they want with prepaid credits.'),
        h('ol', { class: 'dxc-steps' }, STEPS.map(([t, s], i) => h('li', null, h('span', { class: 'dxc-n' }, String(i + 1)), h('div', null, h('b', null, t), h('small', null, s))))))), feedCard()));
  }
  const base = `/api/account/firms/${encodeURIComponent(m.slug)}`;
  return h('div', { class: 'dxh' }, top, h('div', { class: 'dxh-grid' }, firmCard(m), analyticsCard(m, base), marketCard(m, base, marketOpen), feedCard()));
}
