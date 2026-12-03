// Inquiries are free for a firm that PAYS for Featured (3 December 2026):  node --no-warnings scripts/test-featured-leads.mjs
//   "paying" is an active Featured subscription, not the free month, not a failed payment (past_due), not a cancelled one, and not Featured set by hand.
//   A real in-memory database built from the migrations (scripts/lib/intake-harness.mjs).
import { readFileSync } from 'node:fs';
import * as mk from '../src/lib/marketplace.js';
import { marketplaceReportDecisionEmail } from '../src/lib/email.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};
const refused = (fn) => { try { fn(); return false; } catch (e) { return e && e.status === 422; } };

ok(mk.DEFAULTS.featuredFree === true && mk.DEFAULTS.featuredFreeCap === 0, 'the starting setting: a paying Featured firm unlocks for free, with no monthly limit');
ok(mk.cleanConfig({ featuredFree: false }).featuredFree === false && mk.cleanConfig({ featuredFreeCap: 30 }).featuredFreeCap === 30 && refused(() => mk.cleanConfig({ featuredFree: 'yes' })) && refused(() => mk.cleanConfig({ featuredFreeCap: -1 })) && refused(() => mk.cleanConfig({ featuredFreeCap: 5000 })), 'the admin can switch it off or set a monthly limit (checked)');

const { raw: sql, d1 } = makeDb();
sql.exec("INSERT INTO marketplace_config (key, value) VALUES ('open', 'true')");
const env = { DB: d1 };
const mkFirm = (slug, { featured = 1, sub = null, trial = false } = {}) => {
  sql.prepare("INSERT INTO firms (slug, name, city, province, region, featured, data, status) VALUES (?, ?, 'Ottawa', 'ON', 'ottawa', ?, '{\"caseTypes\":[\"injury\"]}', 'live')").run(slug, slug, featured);
  sql.prepare("INSERT INTO firm_verifications (firm_slug, status, law_society, registrant_name, checked_registration) VALUES (?, 'verified', 'ON', 'A Lawyer', 1)").run(slug);
  if (sub) sql.prepare("INSERT INTO firm_subscriptions (subscription_id, firm_slug, status) VALUES (?, ?, ?)").run('sub_' + slug, slug, sub);
  if (trial) sql.prepare("INSERT INTO firm_trials (firm_slug, source, started_at, ends_at, status) VALUES (?, 'owner', datetime('now'), datetime('now', '+20 days'), 'active')").run(slug);
};
mkFirm('pay', { sub: 'active' }); mkFirm('trial', { trial: true }); mkFirm('hand'); mkFirm('late', { sub: 'past_due' }); mkFirm('gone', { sub: 'canceled' }); mkFirm('basic', { featured: 0 }); mkFirm('lapsed', { featured: 0, sub: 'active' });
for (const s of ['pay', 'trial', 'hand', 'late', 'gone', 'basic', 'lapsed']) await mk.joinMarketplace(env, s);
const person = { name: 'Pat Lee', email: 'pat@example.com', phone: '613 555 0142', practiceArea: 'injury', province: 'ON', city: 'Ottawa', urgency: 'week', description: 'I was rear-ended last March on Bank Street and my neck still hurts. The insurer keeps calling me.' };
let n = 0;
const lead = async () => { n++; const l = await mk.createInquiry(env, { ...person, email: `p${n}@example.com` }, { source: 'general', ipHash: 'h' + n }); sql.exec(`UPDATE marketplace_leads SET approved_at = datetime('now', '-2 hours') WHERE id = ${l.id}`); return l.id; };

const state = (slug) => mk.firmState(env, slug);
const cfg = await mk.getConfig(env);
const inc = async (slug, c = cfg) => mk.includedStatus(env, c, await state(slug));
ok((await inc('pay')).active === true && (await inc('pay')).on === true && (await state('pay')).paying === true, 'a Featured firm with an active subscription is "paying" and unlocks for free');
ok(!(await inc('trial')).on && !(await state('trial')).paying, 'a firm on the free month does not');
ok(!(await inc('hand')).on, 'a firm made Featured by hand does not (give it credits instead)');
ok(!(await inc('late')).on && !(await inc('gone')).on, 'a failed payment (past due) or a cancelled subscription does not');
ok(!(await inc('basic')).on && !(await inc('lapsed')).on && (await state('lapsed')).paying === true, 'a Basic firm does not, even with a subscription row (it has to be Featured too)');
ok(!(await inc('pay', { ...cfg, featuredFree: false })).on, 'with the setting off, nobody does');

// the board
const a = await lead();
const bPay = (await mk.board(env, await state('pay'), { widen: true })).find((l) => l.id === a);
const bTrial = (await mk.board(env, await state('trial'), { widen: true })).find((l) => l.id === a);
ok(bPay.price === 0 && bPay.included === true && bPay.priceTier === 'included' && bTrial.price === 49 && bTrial.included === false && bTrial.priceTier === 'full', 'on the board a paying firm sees the inquiry at 0 ("included") and a firm on the free month sees 49');
sql.exec(`UPDATE marketplace_leads SET approved_at = datetime('now', '-9 days') WHERE id = ${a}`);
ok(!(await mk.board(env, await state('pay'), { widen: true })).some((l) => l.id === a), 'an inquiry past its life is still not shown to a paying firm (a price of 0 is not the same as "expired")');
sql.exec(`UPDATE marketplace_leads SET approved_at = datetime('now', '-2 hours') WHERE id = ${a}`);

// unlocking
const before = sql.prepare("SELECT balance FROM marketplace_firms WHERE firm_slug = 'pay'").get().balance;
const res = await mk.unlockLead(env, await state('pay'), a);
const row = sql.prepare('SELECT status, firm_slug, price_paid FROM marketplace_leads WHERE id = ?').get(a);
const led = sql.prepare("SELECT * FROM marketplace_ledger WHERE lead_id = ? AND type = 'unlock'").get(a);
ok(res.price === 0 && res.tier === 'included' && row.status === 'unlocked' && row.firm_slug === 'pay' && row.price_paid === 0 && sql.prepare("SELECT balance FROM marketplace_firms WHERE firm_slug = 'pay'").get().balance === before, 'a paying firm with no credits unlocks it, is charged nothing, and its balance does not move');
ok(led && led.amount === 0 && /included with Featured/.test(led.note) && res.name === 'Pat Lee', 'the ledger keeps a row for it, at 0, saying it was included; the firm gets the person\'s details');
const b = await lead();
for (const slug of ['trial', 'hand', 'late', 'gone', 'basic']) {
  let status = null; try { await mk.unlockLead(env, await state(slug), b); } catch (e) { status = e.status; }
  ok(status === 402, `${slug}: no credits, so it is refused (402) as before`);
}
ok(sql.prepare('SELECT status FROM marketplace_leads WHERE id = ?').get(b).status === 'approved' && sql.prepare("SELECT COUNT(*) AS n FROM marketplace_ledger WHERE lead_id = ?").get(b).n === 0, 'and nothing is written when it is refused');
// a firm on the free month with credits still pays
sql.exec("UPDATE marketplace_firms SET balance = 100 WHERE firm_slug = 'trial'");
const paid = await mk.unlockLead(env, await state('trial'), b);
ok(paid.price === 49 && paid.tier === 'full' && sql.prepare("SELECT balance FROM marketplace_firms WHERE firm_slug = 'trial'").get().balance === 51, 'a firm on the free month with credits pays 49 as before');

// a monthly limit
mkFirm('capped', { sub: 'active' }); await mk.joinMarketplace(env, 'capped');
await mk.saveConfig(env, null, { featuredFreeCap: 1 });
const c = await lead(), d = await lead();
const cfg2 = await mk.getConfig(env);
const start = await inc('capped', cfg2);
ok(start.on && start.cap === 1 && start.used === 0 && start.left === 1 && start.active === true, 'with a limit of 1 a month the firm starts with one free unlock left');
const first = await mk.unlockLead(env, await state('capped'), c);
ok(first.price === 0 && first.tier === 'included', 'the first unlock is free');
const afterOne = await inc('capped', cfg2);
ok(afterOne.used === 1 && afterOne.left === 0 && afterOne.active === false && afterOne.on === true, 'one free unlock is used, none left, and it is no longer free');
const board2 = (await mk.board(env, await state('capped'), { widen: true })).find((l) => l.id === d);
ok(board2.price === 49 && board2.included === false && board2.priceTier === 'full', 'the next inquiry is shown at the usual price');
let over = null; try { await mk.unlockLead(env, await state('capped'), d); } catch (e) { over = e.status; }
ok(over === 402, 'and needs credits (402)');
await mk.saveConfig(env, null, { featuredFreeCap: 0 });

// a junk report on a free inquiry
const rep = await mk.reportLead(env, await state('pay'), a, { reason: 'spam', note: 'x' });
const repId = sql.prepare('SELECT id FROM marketplace_reports WHERE lead_id = ?').get(a).id;
const dec = await mk.decideReport(env, null, repId, { action: 'approve', note: 'junk' });
ok(rep.ok && dec.credits === 0 && sql.prepare("SELECT balance FROM marketplace_firms WHERE firm_slug = 'pay'").get().balance === before, 'a junk report on a free inquiry is accepted, with nothing to return');
const mail = marketplaceReportDecisionEmail('https://lawdb.ca', { firmName: 'Pay', slug: 'pay', leadId: a, approved: true, credits: 0, note: '' });
const mail2 = marketplaceReportDecisionEmail('https://lawdb.ca', { firmName: 'Pay', slug: 'pay', leadId: a, approved: true, credits: 49, note: '' });
ok(/no credits to return/.test(mail.text) && !/returned 0 credits/.test(mail.text + mail.html) && /returned 49 credits/.test(mail2.text), 'and the email says there are no credits to return, instead of "returned 0 credits"');

// the screens and the docs
const acct = read('account/marketplace.js'), dash = read('account/dashboard.js'), adm = read('admin/marketplace-panel.js'), routes = read('src/routes/marketplace.js');
ok(/Inquiries are included with your Featured plan/.test(acct) && /Unlock \(included in Featured\)/.test(acct) && /included in Featured/.test(acct) && /Included with Featured|included in Featured/.test(acct), 'the firm\'s Lead Marketplace page says inquiries are included, and the button says so');
ok(/STEPS_INCLUDED/.test(dash) && /Leads are included/.test(dash) && /l\.included \? 'Included'/.test(dash), 'the dashboard card shows "Leads are included" and "Included" on each lead instead of credits and top-up buttons');
ok(/featuredFree/.test(adm) && /featuredFreeCap/.test(adm) && /freeUnlocks/.test(adm) && /freeUnlocks/.test(routes) && /included: await mk\.includedStatus/.test(routes), 'the admin can switch it off or set a limit and sees how many were given free');
ok(/paying/.test(read('docs/ARCHITECTURE.md')) && /included with Featured|Included with Featured/i.test(read('docs/ARCHITECTURE.md')), 'the docs say who gets free inquiries');

console.error = quiet;
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nFeatured-leads checks passed');
