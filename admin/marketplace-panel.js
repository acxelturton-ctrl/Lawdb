// The Lead Marketplace section of the admin area: open or close it, change prices and rules, review inquiries that are on hold, decide bad-lead reports, give credits,
// and see the ledger and the revenue. Firms are verified in the Firms section (Edit Profile, "Verified by LawDB"), as before.
// SECURITY: everything is inserted as text nodes (the person's own words included), never as HTML.
import { h, api, when, note } from './ui.js';
import { briefBlock } from './brief.js';

// The admin area's content security policy refuses style attributes, so styling goes through the style object.
const styled = (el, css) => { Object.assign(el.style, css); return el; };
const credits = (n) => `${n} credit${n === 1 ? '' : 's'}`;

export async function viewMarketplaceAdmin() {
  const root = h('div');
  let section = 'overview';
  const tabs = () => h('div', { class: 'row' }, [['overview', 'Overview and settings'], ['held', 'On hold'], ['listed', 'Listed now'], ['reports', 'Reports'], ['firms', 'Firms and credits'], ['ledger', 'Ledger']].map(([id, label]) =>
    h('button', { type: 'button', class: id === section ? 'primary' : '', onclick: () => { section = id; draw(); } }, label)));

  async function overview() {
    const d = await api('GET', '/api/admin/marketplace');
    const c = d.config, s = d.stats, msg = h('div', { 'aria-live': 'polite' });
    const stat = (label, v) => h('div', { class: 'lx-tile' }, h('b', null, String(v)), h('span', null, label));
    const num = (key, v, step = 1) => styled(h('input', { type: 'number', step: String(step), value: String(v), 'data-k': key }), { width: '7em' });
    const prices = Object.entries(d.areas).map(([k, label]) => styled(h('label', null, label, styled(h('input', { type: 'number', min: 1, value: String(c.prices[k]), 'data-price': k }), { width: '5.5em' })), { display: 'inline-flex', gap: '6px', alignItems: 'center', margin: '4px 14px 4px 0' }));
    const hold = Object.entries(d.areas).map(([k, label]) => styled(h('label', null, h('input', { type: 'checkbox', 'data-hold': k, checked: c.holdAreas.includes(k) }), label), { display: 'inline-flex', gap: '6px', margin: '4px 14px 4px 0' }));
    const holdSrc = Object.entries(d.sources).map(([k, label]) => styled(h('label', null, h('input', { type: 'checkbox', 'data-hold-source': k, checked: (c.holdSources || []).includes(k) }), label), { display: 'inline-flex', gap: '6px', margin: '4px 14px 4px 0' }));
    const freeBox = h('input', { type: 'checkbox', checked: c.featuredFree !== false });
    const rules = h('div', null,
      h('p', null, 'Full price for the first ', num('fullHours', c.fullHours, 'any'), ' hours, then ', num('discountPercent', c.discountPercent), '% off, and the inquiry expires after ', num('expiryDays', c.expiryDays, 'any'), ' days.'),
      h('p', null, 'Featured firms see a new inquiry ', num('headStartMinutes', c.headStartMinutes, 'any'), ' minutes before everyone else. A bad-lead report is allowed for ', num('reportHours', c.reportHours, 'any'), ' hours after unlocking.'),
      h('p', null, h('label', null, freeBox, ' Firms that pay for Featured (an active subscription: not the free month, not Featured set by hand) unlock inquiries for free. At most '), num('featuredFreeCap', c.featuredFreeCap), ' free unlocks a month each (0 = no limit); after that the usual price.'),
      h('p', null, 'Alerts: up to ', num('alertWaveSize', c.alertWaveSize), ' firms per wave, ', num('alertGapMinutes', c.alertGapMinutes, 'any'), ' minutes apart, at most ', num('alertMaxWaves', c.alertMaxWaves), ' waves. Welcome credits for a firm that joins: ', num('welcomeCredits', c.welcomeCredits), '.'));
    const save = h('button', { class: 'primary', type: 'button', onclick: async (e) => {
      e.target.disabled = true;
      const body = { prices: {}, holdAreas: [], holdSources: [] };
      for (const el of rules.querySelectorAll('[data-k]')) body[el.dataset.k] = Number(el.value);
      body.featuredFree = freeBox.checked;
      for (const el of prices) body.prices[el.querySelector('input').dataset.price] = Number(el.querySelector('input').value);
      for (const el of hold) if (el.querySelector('input').checked) body.holdAreas.push(el.querySelector('input').dataset.hold);
      for (const el of holdSrc) if (el.querySelector('input').checked) body.holdSources.push(el.querySelector('input').dataset.holdSource);
      try { await api('PUT', '/api/admin/marketplace/config', body); msg.replaceChildren(note('muted', 'Saved')); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); }
      e.target.disabled = false;
    } }, 'Save settings');
    // one row per door: what came in, what is listed now, what sold, what waits and what was refused (junk or spam)
    const sum = (o) => Object.values(o || {}).reduce((n, v) => n + v, 0);
    const doors = h('div', { class: 'tscroll' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, ['Door', 'Received', 'Listed now', 'Sold', 'On hold', 'Refused', 'Sold of received'].map((t) => h('th', null, t)))),
      h('tbody', null, Object.entries(d.sources).map(([k, label]) => {
        const o = (d.bySource || {})[k] || {}, all = sum(o);
        return h('tr', null, h('td', null, label), h('td', null, String(all)), h('td', null, String(o.approved || 0)), h('td', null, String(o.unlocked || 0)), h('td', null, String(o.held || 0)), h('td', null, String((o.rejected || 0))), h('td', null, all ? `${Math.round(100 * (o.unlocked || 0) / all)}%` : '-'));
      }))));
    const toggle = h('button', { class: c.open ? '' : 'primary', type: 'button', onclick: async (e) => {
      const next = !c.open;
      if (!confirm(next ? 'Open the Lead Marketplace? The "tell us what you need" request page, the optional box on firm forms and on the Contact page, the firm dashboard tab and the alerts go live. Only verified firms can unlock anything.' : 'Close the Lead Marketplace? New requests stop, the firm tab disappears and no alerts are sent. Credits and unlocked inquiries are kept.')) return;
      e.target.disabled = true;
      try { await api('PUT', '/api/admin/marketplace/config', { open: next }); draw(); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
    } }, c.open ? 'Close the Lead Marketplace' : 'Open the Lead Marketplace');
    return h('div', null,
      h('div', { class: 'card' }, h('h2', null, c.open ? 'The Lead Marketplace is open' : 'The Lead Marketplace is closed'),
        h('p', { class: 'muted' }, c.open ? 'People can send requests, verified firms can unlock them, and alerts go out.' : 'Nothing below is reachable by the public or by firms until you open it. The public page says nothing is available yet.'), toggle),
      h('div', { class: 'lx-tiles' }, stat('Listed now', s.leads.approved || 0), stat('On hold', s.leads.held || 0), stat('Unlocked', s.unlocks), stat('Net revenue', credits(s.netRevenue)), stat('Firms', s.firms), stat('Firm balances', credits(s.balances)), stat('Open reports', s.openReports)),
      h('p', { class: 'muted small' }, `Credits are dollars. Sold by unlocks: ${credits(s.creditsSold)}, refunded: ${credits(s.creditsRefunded)}. Top-ups: ${credits(s.topUps)} in ${s.topUpCount} payments. Granted or adjusted by you: ${credits(s.granted)}. Unlocked free by paying Featured firms: ${s.freeUnlocks || 0}.`),
      h('p', { class: 'muted small' }, (() => { const q = d.consults || {}; return `Concierge consultations: ${q.offered || 0} offered and waiting, ${q.booked || 0} booked, ${q.completed || 0} took place, ${q.no_show || 0} no-shows, ${q.cancelled || 0} cancelled, ${q.closed || 0} ended without a booking.`; })()),
      h('div', { class: 'card' }, h('h2', null, 'Prices (credits)'), h('div', null, prices), h('h2', null, 'Rules'), rules,
        h('h2', null, 'Always hold for review'), h('p', { class: 'muted small' }, 'Inquiries that mention abuse, violence, self-harm, threats or a minor always wait for you. Tick a practice area to hold all of its inquiries too.'), h('div', null, hold),
        h('h2', null, 'Review a whole door'), h('p', { class: 'muted small' }, 'Tick a door to hold every inquiry that comes through it until you approve it. A good way to start a new door: let it fill in review, and untick it once the inquiries are good.'), h('div', null, holdSrc),
        h('div', { class: 'row' }, save, msg)),
      h('div', { class: 'card' }, h('h2', null, 'Where inquiries come from'), doors));
  }

  async function held() {
    const d = await api('GET', '/api/admin/marketplace/leads?status=held');
    if (!d.leads.length) return h('p', { class: 'muted' }, 'Nothing is waiting for review.');
    return h('div', null, d.leads.map((l) => {
      const msg = h('span');
      const act = (action) => async (e) => { e.target.disabled = true; try { await api('POST', `/api/admin/marketplace/leads/${l.id}/decision`, { action }); draw(); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; } };
      return h('article', { class: 'card lead' },
        h('div', { class: 'row spread' }, h('b', null, `#${l.id} ${l.practiceAreaLabel} · ${[l.city, l.province].filter(Boolean).join(', ')}`), h('span', { class: 'badge new' }, l.hold_reason || 'on hold')),
        h('div', { class: 'meta' }, l.details && h('span', null, `${l.details.name} · ${l.details.email}${l.details.phone ? ' · ' + l.details.phone : ''}`), h('span', null, when(l.created_at)), h('span', null, `Came through: ${l.sourceLabel || l.source}`), l.consent && h('span', null, `Agreed ${when(l.consent.at)} (${l.consent.version})`)),
        h('div', { class: 'body' }, l.details ? l.details.description : ''),
        briefBlock(l.intake),
        h('p', { class: 'muted small' }, `What firms would see: ${l.summary_public}`),
        h('div', { class: 'row' }, h('button', { class: 'primary', type: 'button', onclick: act('approve') }, 'Approve and list it'), h('button', { type: 'button', onclick: act('reject') }, 'Reject (clears the details)'), msg));
    }));
  }

  // Inquiries on the board that no firm has unlocked yet. The admin can withdraw one (a person asked to be removed, or something slipped through): its details are cleared.
  async function listed() {
    const d = await api('GET', '/api/admin/marketplace/leads?status=approved');
    if (!d.leads.length) return h('p', { class: 'muted' }, 'Nothing is listed right now.');
    return h('div', null, d.leads.map((l) => {
      const msg = h('span', { 'aria-live': 'polite' });
      const withdraw = async (e) => {
        if (!confirm(`Withdraw inquiry #${l.id}? It leaves the board and the person's name, email, phone, answers and brief are cleared. This cannot be undone.`)) return;
        e.target.disabled = true;
        try { await api('POST', `/api/admin/marketplace/leads/${l.id}/decision`, { action: 'withdraw' }); draw(); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
      };
      return h('article', { class: 'card lead' },
        h('div', { class: 'row spread' }, h('b', null, `#${l.id} ${l.practiceAreaLabel} · ${[l.city, l.province].filter(Boolean).join(', ')}`), h('span', { class: 'badge featured' }, 'Listed')),
        h('div', { class: 'meta' }, l.details && h('span', null, `${l.details.name} · ${l.details.email}${l.details.phone ? ' · ' + l.details.phone : ''}`), h('span', null, `Sent ${when(l.created_at)}`), h('span', null, `Came through: ${l.sourceLabel || l.source}`), l.expires_at && h('span', null, `Expires ${when(l.expires_at)}`)),
        h('div', { class: 'body' }, l.details ? l.details.description : ''),
        briefBlock(l.intake),
        h('p', { class: 'muted small' }, `What firms see: ${l.summary_public}`),
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: withdraw }, 'Withdraw this inquiry (clears the details)'), msg));
    }));
  }

  async function reports() {
    const d = await api('GET', '/api/admin/marketplace/reports');
    if (!d.reports.length) return h('p', { class: 'muted' }, 'No reports waiting.');
    return h('div', null, d.reports.map((r) => {
      const note1 = h('input', { type: 'text', maxlength: 300, placeholder: 'A note to the firm (optional)', 'aria-label': 'Note' }), msg = h('span');
      const act = (action) => async (e) => { e.target.disabled = true; try { await api('POST', `/api/admin/marketplace/reports/${r.id}/decision`, { action, note: note1.value }); draw(); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; } };
      return h('article', { class: 'card lead' },
        h('div', { class: 'row spread' }, h('b', null, `${r.firmName || r.firmSlug} reported inquiry #${r.leadId}`), h('span', { class: 'badge new' }, r.reasonLabel)),
        h('div', { class: 'meta' }, r.details && h('span', null, `${r.details.name} · ${r.details.email} · ${r.details.phone || 'no phone'}`), h('span', null, `Paid ${credits(r.pricePaid)}`), h('span', null, when(r.createdAt))),
        r.details && h('div', { class: 'body' }, r.details.description), r.note && h('p', null, `Firm's note: ${r.note}`),
        h('p', { class: 'muted small' }, 'Refund only clear junk (a disconnected number, spam, a fake request), as credit. Never because the person did not hire the firm.'),
        h('div', { class: 'row' }, note1, h('button', { class: 'primary', type: 'button', onclick: act('approve') }, `Refund ${credits(r.pricePaid)}`), h('button', { type: 'button', onclick: act('deny') }, 'Deny'), msg));
    }));
  }

  async function firms() {
    const d = await api('GET', '/api/admin/marketplace/firms');
    const slug = h('input', { type: 'text', placeholder: 'Firm address (slug)', 'aria-label': 'Firm slug', list: 'mkFirms' }), amount = styled(h('input', { type: 'number', placeholder: 'Credits (negative takes away)', 'aria-label': 'Credits' }), { width: '12em' });
    const why = h('input', { type: 'text', placeholder: 'Note', 'aria-label': 'Note' }), msg = h('span', { 'aria-live': 'polite' });
    return h('div', null,
      h('div', { class: 'card' }, h('h2', null, 'Give or adjust credits'),
        h('datalist', { id: 'mkFirms' }, d.firms.map((f) => h('option', { value: f.slug }, f.name))),
        h('div', { class: 'row' }, slug, amount, why, h('button', { class: 'primary', type: 'button', onclick: async (e) => {
          e.target.disabled = true;
          const n = Number(amount.value);
          try { const r = await api('POST', `/api/admin/marketplace/firms/${encodeURIComponent(slug.value.trim())}/credits`, { amount: n, note: why.value, type: n < 0 ? 'adjust' : 'promo' }); msg.replaceChildren(note('muted', `Done. New balance: ${credits(r.balance)}`)); draw(); }
          catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
        } }, 'Apply'), msg)),
      h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Firm', 'Verified', 'Featured', 'Balance', 'Unlocked', 'Alerts'].map((t) => h('th', null, t)))),
        h('tbody', null, d.firms.map((f) => h('tr', null, h('td', null, h('a', { href: `#firms/edit/${f.slug}` }, f.name), h('small', null, ` ${f.city}, ${f.province}`)), h('td', null, f.verification === 'verified' ? 'Yes' : 'No'), h('td', null, f.featured ? 'Yes' : ''), h('td', null, String(f.balance)), h('td', null, String(f.unlocks)), h('td', null, f.alerts))))));
  }

  async function ledger() {
    const d = await api('GET', '/api/admin/marketplace/ledger');
    if (!d.ledger.length) return h('p', { class: 'muted' }, 'No credit activity yet.');
    return h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['When', 'Firm', 'Type', 'Credits', 'Note'].map((t) => h('th', null, t)))),
      h('tbody', null, d.ledger.map((r) => h('tr', null, h('td', null, when(r.createdAt)), h('td', null, r.firmSlug), h('td', null, r.type), h('td', null, `${r.amount > 0 ? '+' : ''}${r.amount}`), h('td', null, r.note || r.stripeRef || '')))));
  }

  async function draw() {
    root.replaceChildren(h('h1', null, 'Lead Marketplace'), tabs(), h('p', { class: 'muted' }, 'Loading…'));
    try { root.replaceChildren(h('h1', null, 'Lead Marketplace'), tabs(), await { overview, held, listed, reports, firms, ledger }[section]()); }
    catch (err) { root.replaceChildren(h('h1', null, 'Lead Marketplace'), tabs(), note('msg-err', err.message)); }
  }
  await draw();
  return root;
}
