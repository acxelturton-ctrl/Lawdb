// The admin's home: what needs doing today, a box that finds any firm, today's numbers, and the technical things folded away at the bottom.
import { h, api, note, when } from '/admin/ui.js';
import { icon } from '/account/dashboard.js';

const num = (v) => Number(v || 0).toLocaleString('en-CA');
const some = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const names = (l) => { const more = (l.of ?? l.n) - l.names.length; return l.names.join(', ') + (more > 0 ? ` and ${num(more)} more` : ''); };
export const pageOf = (f) => `/${f.handle || f.slug}`;
const clock = (t) => new Date(t.includes('T') ? t : t.replace(' ', 'T') + 'Z').toLocaleString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// the list, most urgent first; `d` is /api/admin/home and `s` is /api/admin/stats
export function todo(d, s) {
  const rows = [];
  for (const c of d.calls) rows.push(['phone', `Setup call with ${c.person || c.firm}, ${clock(c.at)}`, c.firm, `#firms/edit/${c.slug}`]);
  if (d.waiting.n) rows.push(['check', some(d.waiting.n, 'firm waiting for your approval', 'firms waiting for your approval'), names(d.waiting), '#approvals']);
  if (d.passOn.n) rows.push(['mail', some(d.passOn.n, 'message to pass on', 'messages to pass on'), `Nobody at the firm has seen it: ${names(d.passOn)}`, '#leads/pass-on']);
  if (d.toCall.n) rows.push(['phone', some(d.toCall.n, 'new firm to call', 'new firms to call'), names(d.toCall), '#approvals/calls']);
  if (s.paymentsToReview) rows.push(['card', some(s.paymentsToReview, 'payment to review', 'payments to review'), 'A Featured payment that could not be matched to a firm', '#payments']);
  for (const v of s.verifications?.list || []) rows.push(['check', `${v.name} asked to be verified`, [v.city, v.province].filter(Boolean).join(', '), `#firms/edit/${v.slug}`]);
  if (s.pendingComments) rows.push(['star', some(s.pendingComments, 'review comment to check', 'review comments to check'), 'It shows on the firm’s page once you approve it', '#reviews']);
  if (s.openReports) rows.push(['help', some(s.openReports, 'report about a listing', 'reports about listings'), 'Somebody says that something is wrong', '#leads']);
  for (const f of d.held || []) rows.push(['phone', `${f.name} missed two booked calls`, 'Booking is off on their page. Call them, then turn it back on here', `#firms/edit/${f.slug}`]);
  for (const w of d.weeks) rows.push(['clock', `${w.name}’s free week ends ${clock(w.at)}`, 'A good moment to call about staying Featured', `#firms/analytics/${w.slug}`]);
  if (s.mailFailures24h) rows.push(['mail', some(s.mailFailures24h, 'email did not send', 'emails did not send') + ' in the last day', 'Check Activity, then your Brevo account', '#activity']);
  return rows;
}

function finder() {
  const out = h('div', { class: 'ah-found', role: 'status' });
  const box = h('input', { type: 'search', placeholder: 'Type a firm’s name', 'aria-label': 'Find a firm', autocomplete: 'off' });
  let timer, seq = 0;
  const find = async () => {
    const q = box.value.trim(), mine = ++seq;
    if (q.length < 2) return out.replaceChildren();
    try {
      const { firms, total } = await api('GET', '/api/admin/firms?' + new URLSearchParams({ q, limit: '6' }));
      if (mine !== seq) return;
      out.replaceChildren(...(firms.length ? firms.map((f) => h('div', { class: 'ah-firm' },
        h('div', null, h('b', null, f.name), h('small', null, [f.city, f.province].filter(Boolean).join(', '), f.featured && ' · Featured', f.status !== 'live' && (f.status === 'pending' ? ' · Waiting for approval' : ' · Hidden'))),
        h('div', { class: 'ah-acts' }, h('a', { href: f.status === 'live' ? pageOf(f) : `/api/admin/firms/${f.slug}/preview`, target: '_blank', rel: 'noopener' }, 'View page'), h('a', { href: `#firms/edit/${f.slug}` }, 'Edit'), h('a', { href: `#firms/analytics/${f.slug}` }, 'Analytics')))) : [h('p', { class: 'muted' }, 'No firm with that name.')]),
        total > firms.length ? h('p', { class: 'muted' }, `${num(total - firms.length)} more. Type more of the name, or `, h('a', { href: '#firms' }, 'see all firms'), '.') : '');
    } catch (err) { if (mine === seq) out.replaceChildren(note('msg-err', err.message)); }
  };
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 220); });
  return h('section', { class: 'ah-find' }, h('div', { class: 'ah-head' }, h('h2', null, 'Find a firm'), h('a', { href: '#firms/new' }, 'Add a firm')), box, out);
}

// `system` draws the backup and sign-in cards; it is only asked for when the section is opened.
export async function viewHome({ stats, system, money, open }) { // `open`: #overview/backup, from the to-do list
  const d = await api('GET', '/api/admin/home');
  const stale = !stats.lastBackupAt || Date.now() - new Date(stats.lastBackupAt.replace(' ', 'T') + 'Z').getTime() > 36 * 3600 * 1000;
  const hour = new Date().getHours(), rows = todo(d, stats);
  if (stale) rows.push(['folder', 'No backup in the last day and a half', 'Press “Back up now”', '#overview/backup']);
  const sys = h('div'); let drawn = false;
  const more = h('details', { class: 'ah-sys', open, ontoggle: async () => { if (more.open && !drawn) { drawn = true; sys.replaceChildren(h('p', { class: 'muted' }, 'Loading…')); sys.replaceChildren(await system(stats)); } } },
    h('summary', null, 'Backups and sign-in settings', !stale && h('small', null, `Last backup ${when(stats.lastBackupAt)}`)), sys);
  if (open) setTimeout(() => more.scrollIntoView({ block: 'start' }), 60);
  const tile = (n, label, sub, href) => h('a', { class: 'ah-tile', href }, h('b', null, n), h('span', null, label), sub && h('small', null, sub));
  return h('div', { class: 'ah' },
    h('h1', null, hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'),
    h('p', { class: 'ah-day' }, new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })),
    h('section', { class: 'ah-todo' }, h('h2', null, rows.length ? 'To do' : 'All caught up'),
      rows.length ? h('ul', { class: 'dk-list' }, rows.map(([ic, title, sub, href]) => h('li', null, h('a', { href }, h('span', { class: 'dk-ic' }, icon(ic, 17)), h('span', { class: 'dk-do' }, h('b', null, title), sub && h('small', null, sub)), icon('arrow', 16)))))
        : h('p', { class: 'muted' }, 'Nothing is waiting for you. New requests and messages show here, and you also get an email.')),
    finder(),
    h('section', null, h('div', { class: 'ah-head' }, h('h2', null, 'Numbers'), h('a', { href: '#traffic' }, 'See all traffic')),
      h('div', { class: 'ah-tiles' },
        tile(num(d.today.visits), 'Visits today', `${num(d.yesterday.visits)} yesterday`, '#traffic'),
        tile(num(d.today.clicks), 'Clicks that matter today', `${num(d.yesterday.clicks)} yesterday`, '#traffic'),
        tile(num(d.week.accounts), 'New accounts', 'Last 7 days', '#people'),
        tile(num(d.week.leads), 'Messages', 'Last 7 days', '#leads'),
        tile(num(stats.firms), 'Firms listed', '', '#firms'),
        tile(num(stats.featured), 'Featured firms', `${num(stats.featuredSubscriptions)} paying`, '#firms'),
        tile(money(stats.featuredMonthlyCents), 'Featured, per month', '', '#payments'),
        tile(num(stats.trials?.active), 'Free weeks running', stats.trials?.subscribed ? `${num(stats.trials.subscribed)} went on to pay` : 'None has gone on to pay yet', '#firms'))),
    more);
}
