// The admin's home, menu and Approvals (admin/home.js, admin/admin.js): what needs doing first, links to every firm's page, and a list of firms to call that can be ticked off.
//   node --no-warnings scripts/test-admin-home.mjs
import { readFileSync } from 'node:fs';
import { passOnRule, toCallRule } from '../src/lib/admin-todo.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const adm = read('admin/admin.js'), src = read('admin/home.js'), css = read('admin/home.css'), html = read('admin/index.html'), route = read('src/routes/admin.js');

// ---- the to-do list
const { todo, pageOf } = await import('data:text/javascript,' + encodeURIComponent(src.replace(/^import .*$/gm, '') + '\nvar h, api, note, when, icon;'));
const none = { n: 0, names: [] }, quiet = { calls: [], waiting: none, passOn: none, toCall: none, weeks: [] };
ok(todo(quiet, { verifications: { list: [] } }).length === 0, 'nothing waiting is an empty list');
const full = todo({ calls: [{ at: '2027-01-05T14:00:00.000Z', person: 'Sam', firm: 'A Law', slug: 'a-law' }], waiting: { n: 1, names: ['B Law'] }, passOn: { n: 12, of: 5, names: ['C', 'D', 'E'] }, toCall: { n: 3, names: ['F', 'G', 'H'] }, weeks: [{ slug: 'i-law', name: 'I Law', at: '2027-01-05 14:00:00' }] },
  { paymentsToReview: 1, verifications: { list: [{ slug: 'j-law', name: 'J Law', city: 'Ottawa', province: 'ON' }] }, pendingComments: 2, openReports: 1, mailFailures24h: 1 });
const t = full.map((r) => r[1]), to = full.map((r) => r[3]);
ok(/^Setup call with Sam/.test(t[0]) && t[1] === '1 firm waiting for your approval' && t[2] === '12 messages to pass on' && full[2][2].endsWith('C, D, E and 2 more') && t[3] === '3 new firms to call', 'booked calls come first, then approvals, messages and firms to call, with each firm named once');
ok(to.join() === '#firms/edit/a-law,#approvals,#leads/pass-on,#approvals/calls,#payments,#firms/edit/j-law,#reviews,#leads,#firms/analytics/i-law,#activity', 'every line opens the place where it is done');
ok(pageOf({ handle: 'alaw', slug: 'a-law-ottawa' }) === '/alaw' && pageOf({ slug: 'a-law-ottawa' }) === '/a-law-ottawa', 'a firm\'s page is its short address');

// ---- the menu
const ids = [...adm.slice(adm.indexOf('const MAIN ='), adm.indexOf('let appStats')).matchAll(/\['([a-z]+)', '[A-Z]/g)].map((m) => m[1]);
const views = [...adm.slice(adm.indexOf('const VIEWS = {')).split('}')[0].matchAll(/(\w+): view/g)].map((m) => m[1]);
ok(ids.length === 18 && new Set(ids).size === 18 && views.every((v) => ids.includes(v)) && ids.every((v) => views.includes(v)), 'every section of the admin is in the menu, once');
ok(ids.slice(0, 6).join() === 'overview,approvals,leads,firms,traffic,payments', 'the ones used most are at the top');
ok(!/appbar|menubar/.test(adm + read('admin/msp.css')), 'the black bar and the long row of tabs are gone');
ok(/class="lw-light"/.test(html) && /class="ap dash adm"/.test(html) && html.indexOf('/admin/home.css') > html.indexOf('/account/dash.css') && !/gradient/.test(css), 'the admin is white and gold like the owner dashboard, also on a phone in dark mode');
ok(!/innerHTML|insertAdjacentHTML|style:/.test(src), 'nothing is inserted as HTML, and no style attribute is written');

// ---- Approvals and Leads
const ap = adm.slice(adm.indexOf('const pageLink ='), adm.indexOf('const VIEWS = {'));
ok(/m\.firmStatus === 'live' \? pageOf\(m\) : `\/api\/admin\/firms\/\$\{m\.slug\}\/preview`/.test(ap) && (ap.match(/pageLink\(m, m\.firmName\)/g) || []).length === 3, 'the firm\'s name links to its page on waiting requests, firms to call and past decisions; a new listing opens a preview');
ok(/f\.slug, f\.handle,/.test(route) && /f\.handle AS firmHandle/.test(route) && /pageOf\(\{ handle: l\.firmHandle/.test(adm), 'the short addresses come with the lists, and a lead links to its firm');
ok(/\/called`, \{ called \}/.test(ap) && /'Undo'/.test(ap) && /ALTER TABLE firm_members ADD COLUMN called_at TEXT/.test(read('migrations/0074_member_called.sql')), 'a firm can be ticked as called, and the tick undone');
const env = { ADMIN_EMAILS: 'one@example.com,two@example.com' }, call = toCallRule(env), pass = passOnRule(env);
ok(call.admins.length === 2 && (call.sql.match(/\?/g) || []).length === 2 && /called_at IS NULL AND u\.call_at IS NULL/.test(call.sql) && (pass.sql.match(/\?/g) || []).length === 2, 'the owner\'s own accounts are never on the list, and nobody who booked or was phoned is');

ok(/m\.decided_at >= '2026-12-14'/.test(call.sql) && !/now/.test(call.sql), 'a firm stays on the list until it is ticked: it never drops off because days went by');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nadmin home checks passed');
