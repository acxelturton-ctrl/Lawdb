// The individual Featured lawyer plan ($49 a month, src/lib/lawyer-billing.js) and the lawyer pages a Featured firm includes (3, src/lib/lawyer-edit.js):
//   node --no-warnings scripts/test-lawyer-billing.mjs
// Runs against a real in-memory SQLite database (the same SQL as the Worker's D1), a stand-in for Stripe's checkout and Stripe's signed notices.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { saveLawyer, addLawyer, removeLawyer, getLawyers, setLawyerPlan } from '../src/lib/lawyer-edit.js';
import { lawyersOf, lawyerHasPage } from '../src/lib/lawyers.js';
import { createPayLink, openPayLink, parseLawyerRef, lawyerRef, LINK_DAYS } from '../src/lib/lawyer-billing.js';
import { handleStripeEvent } from '../src/lib/stripe.js';
import { lawyerFields } from '../src/lib/stripe-checkout.js';
import { LAWYER_PRICE, FIRM_LAWYER_PAGES } from '../src/lib/plans.js';
import { lawyerDirectory } from '../src/lib/lawyer-address.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log(`PASS  ${m}`); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log(`PASS  ${m}`); };
const refused = async (fn, status) => { try { await fn(); return false; } catch (e) { return !!e && (status === undefined || e.status === status); } };

// ---- a database like the Worker's
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)');
db.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, handle TEXT, name TEXT, data TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'live', featured INTEGER NOT NULL DEFAULT 0, about TEXT, hours TEXT, updated_at TEXT)");
db.exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime(\'now\')), actor_user_id INTEGER, actor_email TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT)');
db.exec('CREATE TABLE firm_images (id TEXT PRIMARY KEY, firm_slug TEXT, content_type TEXT)');
for (const f of ['0009_stripe.sql', '0044_lawyer_photos.sql', '0048_lawyer_plans.sql']) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8').replace(/REFERENCES firms \(slug\)[^,)]*/g, ''));
const d1 = { prepare(sql) { const st = db.prepare(sql); let args = []; const o = { bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { const r = st.run(...args); return { meta: { changes: r.changes } }; } }; return o; } };
globalThis.caches = { default: { async match() { return undefined; }, async put() {}, async delete() { return true; } } };
const KEY = 'rk_live_51Abc123Def456Ghi789';
const env = { DB: d1, STRIPE_SECRET_KEY: KEY, ADMIN_EMAILS: 'boss@lawdb.example', DEV_ECHO_LINK: '1', SITE_ORIGIN: 'https://lawdb.ca' };
const pending = [];
const exec = (p) => pending.push(p);
const settle = async () => { await Promise.all(pending.splice(0)); };
const admin = { id: 1, email: 'boss@lawdb.example' };
const owner = { id: 2, email: 'owner@firm.example' };

const lawyers = () => ['ann-lee:Ann Lee', 'bo-chan:Bo Chan', 'cy-diaz:Cy Diaz', 'di-evans:Di Evans'].map((s, i) => ({ slug: s.split(':')[0], name: s.split(':')[1], title: 'Partner', callYear: 2000 + i, languages: ['French'], confirmed: true }));
const put = (slug, { featured = false, status = 'live', list = lawyers() } = {}) => db.prepare('INSERT OR REPLACE INTO firms (slug, name, data, status, featured) VALUES (?,?,?,?,?)').run(slug, `Firm ${slug}`, JSON.stringify({ slug, name: `Firm ${slug}`, city: 'Calgary', province: 'AB', website: 'https://www.firm.example', featured, lawyers: list }), status, featured ? 1 : 0);
const rec = (slug) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);
const one = (slug, who) => rec(slug).lawyers.find((l) => l.slug === who);
const mails = () => db.prepare("SELECT detail FROM audit_log WHERE action = 'mail.dev' ORDER BY id").all().map((r) => JSON.parse(r.detail).subject);
const audits = (action) => db.prepare('SELECT detail, entity_id FROM audit_log WHERE action = ? ORDER BY id').all(action);
const sha = (t) => createHash('sha256').update(t).digest('hex');

// ================================================================ the numbers
ok(LAWYER_PRICE === 49 && FIRM_LAWYER_PAGES === 3, 'an individual lawyer is $49 a month, and a Featured firm includes 3 lawyer pages');
ok(lawyerRef('firm-x', 'ann-lee') === 'lawyer:firm-x:ann-lee' && JSON.stringify(parseLawyerRef('lawyer:firm-x:ann-lee')) === '{"firm":"firm-x","lawyer":"ann-lee"}', 'a lawyer is named by firm and lawyer address in the payment');
ok(parseLawyerRef('lawyer:firm-x') === null && parseLawyerRef('mp:firm-x') === null && parseLawyerRef('lawyer:Firm X:ann') === null && parseLawyerRef(undefined) === null && parseLawyerRef('lawyer:a:b:c') === null, 'anything else is not a lawyer payment');

// ================================================================ who gets a page of their own (src/lib/lawyers.js)
{
  const base = (extra) => ({ lawyers: [{ name: 'Ann Lee', slug: 'ann-lee', title: 'Partner', callYear: 2005, education: ['J.D., University of Calgary'], ...extra }, { name: 'Bo Chan', slug: 'bo-chan', title: 'Associate' }] });
  const page = (firm) => lawyersOf(firm).filter(lawyerHasPage).map((l) => l.slug);
  eq(page({ ...base({ featured: true }), featured: true }), ['ann-lee'], 'at a Featured firm, a Featured lawyer has a page of their own');
  eq(page({ ...base({ featured: true }), featured: false }), [], 'at a firm that is not Featured, a Featured lawyer has no page unless they have their own plan');
  eq(page({ ...base({ featured: true, solo: true }), featured: false }), ['ann-lee'], 'a lawyer on an individual plan has their page whatever the firm pays');
  eq(page({ ...base({ solo: true }), featured: false }), [], 'the plan alone is not enough: the page is switched on with it (featured), so a half-set record shows nothing');
  eq(page({ ...base({ featured: true, solo: true }), featured: true }), ['ann-lee'], 'and at a Featured firm it changes nothing');
  ok(lawyersOf({ ...base({ featured: true, solo: true }), featured: false }).find((l) => l.slug === 'bo-chan').featured === undefined, 'the other lawyer at that firm stays a Basic listing');
}

// ================================================================ switching the individual plan (billing and the admin)
put('plan-firm');
eq(await setLawyerPlan(env, null, 'plan-firm', 'ann-lee', true, 'test'), 'on', 'switching the plan on says so');
ok(one('plan-firm', 'ann-lee').solo === true && one('plan-firm', 'ann-lee').featured === true && !one('plan-firm', 'bo-chan').solo, 'the lawyer gets the plan and the page, nobody else does');
eq(await setLawyerPlan(env, null, 'plan-firm', 'ann-lee', true), 'same', 'switching it on again changes nothing');
ok(audits('firm.lawyer.plan').length === 1 && JSON.parse(audits('firm.lawyer.plan')[0].detail).on === true, 'it is recorded in the activity log, once');
eq(await setLawyerPlan(env, null, 'plan-firm', 'ann-lee', false, 'ended'), 'off', 'switching it off says so');
ok(!one('plan-firm', 'ann-lee').solo && !one('plan-firm', 'ann-lee').featured, 'both the plan and the page go');
eq(await setLawyerPlan(env, null, 'plan-firm', 'ann-lee', false), 'same', 'and off again changes nothing');
eq(await setLawyerPlan(env, null, 'plan-firm', 'nobody', true), 'missing', 'a lawyer who is not on the list is reported, not invented');
eq(await setLawyerPlan(env, null, 'no-such-firm', 'ann-lee', true), 'missing', 'a firm that is not there is reported the same way (a payment for it must not make the notice fail)');

// ================================================================ a Featured firm switches on pages for up to 3 of its lawyers
put('feat-firm', { featured: true });
const own = (who, body) => saveLawyer(env, owner, 'feat-firm', who, body, { admin: false });
for (const who of ['ann-lee', 'bo-chan', 'cy-diaz']) await own(who, { featured: true });
ok(['ann-lee', 'bo-chan', 'cy-diaz'].every((w) => one('feat-firm', w).featured === true), 'the owner of a Featured firm gives three lawyers a page of their own');
ok(await refused(() => own('di-evans', { featured: true }), 409), 'a fourth is refused: the plan includes three');
const refusal = await own('di-evans', { featured: true }).catch((e) => e.message);
ok(/3 lawyers/.test(refusal) && /\$49 a month/.test(refusal), 'and the refusal says what to do instead: turn one off, or the lawyer has their own plan for $49');
await own('cy-diaz', { featured: false });
await own('di-evans', { featured: true });
ok(one('feat-firm', 'di-evans').featured === true && !one('feat-firm', 'cy-diaz').featured, 'turning one off frees a place');
const view = await getLawyers(env, 'feat-firm');
ok(view.includedPages.max === 3 && view.includedPages.used === 3 && view.prices.lawyer === 49 && view.firmFeatured === true, 'the editor is told how many pages are used and the price of the other plan');
ok(await refused(() => own('ann-lee', { solo: true }), 403), 'nobody can switch an individual plan on for themselves');
// a lawyer who pays for their own plan does not use one of the three
await setLawyerPlan(env, null, 'feat-firm', 'cy-diaz', true, 'paid');
await own('bo-chan', { featured: false });
await own('bo-chan', { featured: true });
ok(one('feat-firm', 'cy-diaz').solo === true && (await getLawyers(env, 'feat-firm')).includedPages.used === 3, 'a lawyer on their own plan does not use one of the firm\'s three places');
ok(await refused(() => own('cy-diaz', { featured: false }), 409), 'the owner cannot turn off a page the lawyer is paying for');
ok(await refused(() => removeLawyer(env, owner, 'feat-firm', 'cy-diaz'), 409), 'nor take that lawyer off the list while the plan runs');
// the admin is never limited
const adm = (who, body) => saveLawyer(env, admin, 'feat-firm', who, body, { admin: true });
await adm('ann-lee', { featured: true });
ok((await getLawyers(env, 'feat-firm')).includedPages.used === 3 && one('feat-firm', 'ann-lee').featured === true, 'the admin may go over the three');
await adm('ann-lee', { solo: true });
ok(one('feat-firm', 'ann-lee').solo === true && one('feat-firm', 'ann-lee').featured === true, 'an admin switching the plan on by hand also switches the page on');

// ================================================================ at a firm that is not Featured
put('basic-firm');
const basic = (who, body, asAdmin = false) => saveLawyer(env, asAdmin ? admin : owner, 'basic-firm', who, body, { admin: asAdmin });
ok(await refused(() => basic('ann-lee', { featured: true }), 403), 'the owner of a firm that is not Featured cannot give a lawyer a page');
ok(await refused(() => basic('ann-lee', { achievements: ['Lexpert Rising Star, 2023'] }), 403) && await refused(() => basic('ann-lee', { phone: '403 555 0100' }), 403), 'nor add awards or a direct phone number: those are Featured benefits');
await setLawyerPlan(env, null, 'basic-firm', 'ann-lee', true, 'paid');
const v2 = await basic('ann-lee', { achievements: ['Lexpert Rising Star, 2023'], phone: '403 555 0100' });
ok(one('basic-firm', 'ann-lee').phone && one('basic-firm', 'ann-lee').achievements.length === 1, 'a lawyer on their own plan has those benefits whatever their firm pays');
ok(v2.lawyers.find((l) => l.slug === 'ann-lee').hasPage === true && v2.lawyers.find((l) => l.slug === 'bo-chan').hasPage === false, 'and a page of their own, which the lawyers beside them do not have');
ok(await refused(() => basic('bo-chan', { phone: '403 555 0101' }), 403), 'while the lawyer beside them still cannot');
ok(await refused(() => basic('ann-lee', { featured: false }), 409), 'the plan\'s page cannot be turned off by the owner while it is paid');
ok((await getLawyers(env, 'basic-firm')).includedPages.used === 0, 'a firm that is not Featured has used none of the included pages');

// ================================================================ the payment link the admin makes
put('link-firm');
ok(await refused(() => createPayLink({ ...env, STRIPE_SECRET_KEY: '' }, admin, 'link-firm', 'ann-lee', 'https://lawdb.ca'), 503), 'no payment link can be made until Stripe is set up');
ok(await refused(() => createPayLink(env, admin, 'link-firm', 'nobody', 'https://lawdb.ca'), 404) && await refused(() => createPayLink(env, admin, 'no-such-firm', 'ann-lee', 'https://lawdb.ca'), 404), 'nor for a lawyer who is not on the list');
put('hidden-firm', { status: 'pending' });
ok(await refused(() => createPayLink(env, admin, 'hidden-firm', 'ann-lee', 'https://lawdb.ca'), 404), 'nor for a listing that is not live');
const made = await createPayLink(env, admin, 'link-firm', 'ann-lee', 'https://lawdb.ca');
const token = made.url.split('/').pop();
ok(/^https:\/\/lawdb\.ca\/api\/pay\/lawyer\/[0-9a-f]{48}$/.test(made.url) && made.days === LINK_DAYS && made.price === 49 && made.lawyer === 'Ann Lee', 'the admin gets a link on this site that works for 14 days, with the price and the lawyer\'s name');
const row = db.prepare('SELECT * FROM lawyer_pay_links').get();
ok(row.token_hash === sha(token) && !JSON.stringify(row).includes(token) && row.firm_slug === 'link-firm' && row.lawyer_slug === 'ann-lee' && row.created_by === 1, 'only a hash of the secret is kept, with who it is for and who made it');
ok(db.prepare("SELECT (julianday(expires_at) - julianday('now')) AS d FROM lawyer_pay_links").get().d > 13.9, 'it expires in 14 days');
ok(audits('lawyer.paylink').length === 1, 'making it is recorded in the activity log');
await setLawyerPlan(env, null, 'link-firm', 'bo-chan', true, 'paid');
ok(await refused(() => createPayLink(env, admin, 'link-firm', 'bo-chan', 'https://lawdb.ca'), 409), 'a lawyer who already pays is not sold a second plan');

// ================================================================ what the lawyer sees when they open it
const asked = [];
const fakeCheckout = async (e, fields) => { asked.push(fields); return { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }; };
{
  const r = await openPayLink(env, token, 'https://lawdb.ca', fakeCheckout);
  const f = asked[0];
  ok(r.status === 303 && r.headers.get('location') === 'https://checkout.stripe.com/c/pay/cs_test_1' && r.headers.get('cache-control') === 'no-store', 'the link opens a Stripe payment page');
  ok(f.mode === 'subscription' && f['line_items[0][price_data][unit_amount]'] === '4900' && f['line_items[0][price_data][currency]'] === 'cad' && f['line_items[0][price_data][recurring][interval]'] === 'month', 'which is $49 CAD a month (the price comes from plans.js)');
  ok(f.client_reference_id === 'lawyer:link-firm:ann-lee' && f['subscription_data[metadata][kind]'] === 'lawyer' && f['subscription_data[metadata][firm]'] === 'link-firm' && f['subscription_data[metadata][lawyer]'] === 'ann-lee', 'that names the firm and the lawyer, in the payment and in the subscription, so every later notice can be matched');
  ok(f.success_url === 'https://lawdb.ca/thank-you?for=lawyer&firm=link-firm' && f.cancel_url === 'https://lawdb.ca/link-firm/lawyers' && !('customer_email' in f), 'the lawyer lands on the thank-you page after paying, and on their firm\'s Lawyers page if they leave; their email is theirs to type (the plan follows the lawyer, not an address)');
  ok(db.prepare('SELECT opened_at FROM lawyer_pay_links').get().opened_at, 'the link records when it was first opened');
  ok((await openPayLink(env, token, 'https://lawdb.ca', fakeCheckout)).status === 303, 'it can be opened again (a lawyer who closed the tab)');
  const bad = async (t, e = env, c = fakeCheckout) => { const res = await openPayLink(e, t, 'https://lawdb.ca', c); return { status: res.status, text: await res.text() }; };
  ok((await bad('nonsense')).status === 410 && (await bad('0'.repeat(48))).status === 410 && (await bad(undefined)).status === 410, 'a link that is not one of ours is "no longer valid"');
  db.prepare("UPDATE lawyer_pay_links SET expires_at = datetime('now', '-1 minute')").run();
  const old = await bad(token);
  ok(old.status === 410 && /info@lawdb\.ca/.test(old.text) && !/Stripe|sk_|rk_/.test(old.text), 'an expired link says so and says who to write to');
  db.prepare("UPDATE lawyer_pay_links SET expires_at = datetime('now', '+1 day')").run();
  ok((await bad(token, { ...env, STRIPE_SECRET_KEY: '' })).status === 503, 'with Stripe not set up it says so, plainly');
  const down = await bad(token, env, async () => { const { HttpError } = await import('../src/lib/http.js'); throw new HttpError(502, 'Stripe said: Invalid API Key rk_live_xxx'); });
  ok(down.status === 502 && !/Stripe said|rk_live/.test(down.text), 'when Stripe is down the lawyer is told to try again, never shown Stripe\'s words');
  await setLawyerPlan(env, null, 'link-firm', 'ann-lee', true, 'paid');
  const already = await bad(token);
  ok(already.status === 200 && /already active/.test(already.text) && asked.length === 2, 'a lawyer who already pays is thanked, and no second payment page is made');
  await setLawyerPlan(env, null, 'link-firm', 'ann-lee', false, 'reset');
}
ok(lawyerFields({ origin: 'https://lawdb.ca', firmSlug: 'f', lawyerSlug: 'l', lawyerName: 'x'.repeat(400), firmName: 'y' })['line_items[0][price_data][product_data][description]'].length <= 250, 'a very long name cannot make the description too long for Stripe');

// ================================================================ Stripe's signed notices
const checkout = (sub, extra = {}) => ({ type: 'checkout.session.completed', data: { object: { id: `cs_${sub}`, mode: 'subscription', payment_status: 'paid', subscription: sub, customer: `cus_${sub}`, amount_total: 4900, currency: 'cad', client_reference_id: 'lawyer:notice-firm:ann-lee', customer_details: { email: 'ANN@Example.com' }, ...extra } } });
const subEvent = (type, sub, status, extra = {}, meta = { kind: 'lawyer', firm: 'notice-firm', lawyer: 'ann-lee' }) => ({ type, data: { object: { id: sub, customer: `cus_${sub}`, status, currency: 'cad', current_period_end: Math.floor(Date.now() / 1000) + 25 * 86400, cancel_at_period_end: false, items: { data: [{ price: { unit_amount: 4900 }, quantity: 1 }] }, metadata: meta, ...extra } } });
const send = async (ev) => { await handleStripeEvent(env, ev, exec, 'https://lawdb.ca'); await settle(); };
const sub = (id) => db.prepare('SELECT * FROM lawyer_subscriptions WHERE subscription_id = ?').get(id);
put('notice-firm');
await send(checkout('sub_1'));
ok(sub('sub_1').status === 'active' && sub('sub_1').firm_slug === 'notice-firm' && sub('sub_1').lawyer_slug === 'ann-lee' && sub('sub_1').payer_email === 'ann@example.com' && sub('sub_1').amount_cents === 4900 && sub('sub_1').currency === 'cad', 'a paid checkout is recorded against the lawyer (payer\'s email in lower case, amount, currency)');
ok(one('notice-firm', 'ann-lee').solo === true && one('notice-firm', 'ann-lee').featured === true && !one('notice-firm', 'bo-chan').solo, 'and switches that lawyer\'s page on, and nobody else\'s');
ok(mails().includes('Featured lawyer: Ann Lee is on') && mails().length === 1, 'the admin is told, once');
ok(db.prepare('SELECT COUNT(*) AS n FROM firm_subscriptions').get().n === 0, 'a lawyer\'s payment never appears among the firms\' payments (nobody becomes a Featured firm by it)');
await send(checkout('sub_1'));
ok(mails().length === 1 && db.prepare('SELECT COUNT(*) AS n FROM lawyer_subscriptions').get().n === 1, 'the same notice delivered twice is applied once');
await send(subEvent('customer.subscription.updated', 'sub_1', 'past_due'));
ok(sub('sub_1').status === 'past_due' && one('notice-firm', 'ann-lee').solo === true && mails().length === 1, 'a failed card keeps the page on while Stripe retries');
await send(subEvent('customer.subscription.updated', 'sub_1', 'active', { cancel_at_period_end: true }));
ok(sub('sub_1').status === 'active' && sub('sub_1').cancel_at_period_end === 1 && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(sub('sub_1').period_end), 'the card works again; the renewal date and a cancellation at the end of the period are kept');
await send(subEvent('customer.subscription.deleted', 'sub_1', 'canceled'));
ok(sub('sub_1').status === 'canceled' && !one('notice-firm', 'ann-lee').solo && !one('notice-firm', 'ann-lee').featured, 'when the subscription ends the page goes off');
ok(mails().at(-1) === "Featured lawyer: Ann Lee's plan ended" && mails().length === 2, 'and the admin is told');
await send(subEvent('customer.subscription.updated', 'sub_1', 'active'));
ok(sub('sub_1').status === 'canceled' && !one('notice-firm', 'ann-lee').solo, 'a late notice for an ended subscription cannot bring it back');
await send(checkout('sub_2'));
ok(sub('sub_2').status === 'active' && one('notice-firm', 'ann-lee').solo === true, 'a new subscription (the lawyer comes back) switches the page on again');
await send(subEvent('customer.subscription.deleted', 'sub_1', 'canceled'));
ok(one('notice-firm', 'ann-lee').solo === true, 'while another subscription of theirs is still running, an old one ending does not switch it off');
await send(subEvent('customer.subscription.deleted', 'sub_2', 'canceled'));
ok(!one('notice-firm', 'ann-lee').solo, 'it goes off when the last one ends');

// the order Stripe sends things in is not guaranteed: the subscription notice can arrive before the checkout one
put('early-firm', { list: [{ slug: 'eve-fox', name: 'Eve Fox', title: 'Partner', callYear: 2001, languages: ['French'], confirmed: true }, ...lawyers()] });
await send(subEvent('customer.subscription.created', 'sub_early', 'active', {}, { kind: 'lawyer', firm: 'early-firm', lawyer: 'eve-fox' }));
ok(sub('sub_early').status === 'active' && one('early-firm', 'eve-fox').solo === true, 'a subscription notice that arrives first is enough');
await send(checkout('sub_early', { client_reference_id: 'lawyer:early-firm:eve-fox' }));
ok(db.prepare("SELECT COUNT(*) AS n FROM lawyer_subscriptions WHERE subscription_id = 'sub_early'").get().n === 1, 'and the checkout notice that follows it is the same subscription, not a second one');

// what must be ignored
const before = db.prepare('SELECT COUNT(*) AS n FROM lawyer_subscriptions').get().n;
await send(subEvent('customer.subscription.created', 'sub_inc', 'incomplete'));
await send(checkout('sub_unpaid', { payment_status: 'unpaid' }));
await send(checkout('sub_badref', { client_reference_id: 'lawyer:notice-firm' }));
await send(subEvent('customer.subscription.created', 'sub_nometa', 'active', {}, { kind: 'lawyer' }));
await send(checkout('sub_payment_mode', { mode: 'payment', subscription: null }));
ok(db.prepare('SELECT COUNT(*) AS n FROM lawyer_subscriptions').get().n === before, 'an incomplete subscription, an unpaid checkout, a reference or metadata without a lawyer, and a one-off payment change nothing');
// paid for a lawyer who is no longer on the list
await send(checkout('sub_gone', { client_reference_id: 'lawyer:notice-firm:zed-gone' }));
ok(sub('sub_gone').status === 'active' && !one('notice-firm', 'zed-gone') && mails().at(-1) === 'A lawyer plan needs your attention: zed-gone', 'a payment for a lawyer who is no longer listed is kept, nothing is invented, and the admin is told to deal with it');
// a firm's own notices still go where they went (the route did not swallow them)
await send({ type: 'customer.subscription.created', data: { object: { id: 'sub_firm', customer: 'cus_f', status: 'active', currency: 'cad', items: { data: [{ price: { unit_amount: 19900 }, quantity: 1 }] } } } });
ok(db.prepare("SELECT status FROM firm_subscriptions WHERE subscription_id = 'sub_firm'").get().status === 'needs_review', 'a firm\'s subscription notice (no lawyer in it) is still handled as a firm\'s');

// ================================================================ their page has an address (src/lib/lawyer-address.js)
{
  // basic-firm has Ann Lee on an individual plan; feat-firm is Featured with Ann (plan), Bo and Di (included) and Cy (plan); notice-firm has nobody; plan-firm nobody
  put('dir-basic', { list: lawyers().map((l) => (l.slug === 'ann-lee' ? { ...l, featured: true, solo: true } : l)) });
  put('dir-plain');
  put('dir-feat', { featured: true, list: lawyers().map((l) => (l.slug === 'bo-chan' ? { ...l, featured: true } : l)) });
  const dir = await lawyerDirectory(env);
  ok(dir.byFirm.get('dir-basic') && dir.byFirm.get('dir-basic')['ann-lee'] && Object.keys(dir.byFirm.get('dir-basic')).length === 1, 'a lawyer on an individual plan at a firm that is not Featured has a page address, and only that lawyer does');
  ok(!dir.byFirm.has('dir-plain'), 'a firm that is not Featured and has no such lawyer has none');
  ok(dir.byFirm.get('dir-feat') && Object.keys(dir.byFirm.get('dir-feat')).join() === 'bo-chan', 'a Featured firm\'s lawyers with a page still have theirs');
  const addrs = [...dir.byAddr.keys()];
  ok(new Set(addrs).size === addrs.length && addrs.every((a) => /^[a-z0-9]+$/.test(a)), 'every address is unique, letters and digits only');
  ok(addrs.filter((a) => dir.byAddr.get(a).lawyer === 'ann-lee').length >= 2 && new Set(addrs.filter((a) => dir.byAddr.get(a).lawyer === 'ann-lee')).size >= 2, 'two lawyers with the same name at different firms get different addresses (the second has a 2 on the end)');
}

// ================================================================ the wiring
{
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  ok(/route\('POST', '\/api\/admin\/firms\/:slug\/lawyers\/:lawyer\/pay-link', admin\.lawyerPayLink\)/.test(read('src/worker.js')) && /route\('GET', '\/api\/pay\/lawyer\/:token', checkout\.lawyerPay\)/.test(read('src/worker.js')), 'the admin\'s pay-link button and the lawyer\'s link are routed');
  ok(/export async function lawyerPayLink[\s\S]*requireAdmin/.test(read('src/routes/admin.js')), 'only an admin can make a payment link');
  ok(!/import \{[^}]*\} from '\.\/lawyer-billing\.js'/.test(read('src/lib/stripe.js')) && /import\('\.\/lawyer-billing\.js'\)/.test(read('src/lib/stripe.js')), 'the webhook loads the lawyer billing code only when needed (a static import would be a circle of modules)');
  const mig = read('migrations/0048_lawyer_plans.sql');
  ok(/CREATE TABLE lawyer_subscriptions/.test(mig) && /CHECK \(status IN \('active', 'past_due', 'canceled'\)\)/.test(mig) && /CREATE TABLE lawyer_pay_links[\s\S]*token_hash\s+TEXT PRIMARY KEY/.test(mig), 'the tables are created, the status is constrained and the link is stored as a hash');
}

console.log(`\nlawyer plans: ${n} checks passed`);
