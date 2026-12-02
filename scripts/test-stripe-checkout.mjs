// Pay by card, the parts that need no server:  node --no-warnings scripts/test-stripe-checkout.mjs
//  - the Stripe key is only used when it is shaped like one, and only ever sent to api.stripe.com (the stand-in address works only on this computer);
//  - what the owner buys is fixed on the server: the Featured price comes from plans.js, credits are a whole number of dollars in a range;
//  - the page Stripe is asked for carries the firm and the owner's email, so the payment is matched to them (src/lib/stripe.js);
//  - Stripe being down, slow or odd gives the owner a plain message and never leaks the key or Stripe's own words;
//  - the dashboard offers our checkout when there is a key, the payment link when there is not, and nothing when neither is set up.
import { stripeKey, checkoutEnabled, parseDollars, featuredFields, creditsFields, createCheckout, topUpButtons, upgradePath, TOPUP_MIN, TOPUP_MAX, TOPUP_PRESETS } from '../src/lib/stripe-checkout.js';
import { planInfo } from '../src/lib/stripe.js';
import { FIRM_PRICE } from '../src/lib/plans.js';
import { readFileSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const throws = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

const KEY = 'rk_live_51Abc123Def456Ghi789';

// ---- the key
ok(stripeKey({ STRIPE_SECRET_KEY: KEY }) === KEY && stripeKey({ STRIPE_SECRET_KEY: `  ${KEY}\n` }) === KEY, 'a restricted key is used, with stray spaces and line breaks around it ignored');
ok(!!stripeKey({ STRIPE_SECRET_KEY: 'sk_live_51Abc123Def456Ghi789' }) && !!stripeKey({ STRIPE_SECRET_KEY: 'sk_test_51Abc123Def456Ghi789' }) && !!stripeKey({ STRIPE_SECRET_KEY: 'rk_test_51Abc123Def456Ghi789' }), 'secret and restricted keys, live and test, are all accepted');
ok(!stripeKey({}) && !stripeKey({ STRIPE_SECRET_KEY: '' }) && !checkoutEnabled({}), 'no key: checkout is off');
ok(!stripeKey({ STRIPE_SECRET_KEY: 'whsec_abcdefghijklmnop' }) && !stripeKey({ STRIPE_SECRET_KEY: 'pk_live_51Abc123Def456Ghi789' }) && !stripeKey({ STRIPE_SECRET_KEY: 'sk_live_short' }) && !stripeKey({ STRIPE_SECRET_KEY: 'rk_live_has space inside_1234567' }), 'a webhook secret, a publishable key, a stub or a mis-paste is not taken for a key');

// ---- amounts
ok(parseDollars('100') === 100 && parseDollars(' 250 ') === 250 && parseDollars(TOPUP_MIN) === TOPUP_MIN && parseDollars(String(TOPUP_MAX)) === TOPUP_MAX, `a whole number of credits from ${TOPUP_MIN} to ${TOPUP_MAX} is accepted`);
let refused = 0;
for (const v of ['24', '0', '-100', '5001', '99999', '1000000', '12.5', '1e3', '0x10', 'abc', '', ' ', null, undefined, '100; DROP', '१००']) { const e = await throws(() => parseDollars(v)); if (e && e.status === 422) refused++; }
ok(refused === 16, 'too small, too large, fractions, exponents, words and nothing at all are refused with a 422 (16 of 16)');
ok(TOPUP_PRESETS.every((n) => n >= TOPUP_MIN && n <= TOPUP_MAX), 'every one-click amount is inside the allowed range');

// ---- what is bought
const featured = featuredFields({ origin: 'https://lawdb.ca', slug: 'smith-law-toronto', email: 'owner@example.com', firmName: 'Smith Law' });
ok(featured.mode === 'subscription' && featured['line_items[0][price_data][unit_amount]'] === String(FIRM_PRICE * 100) && featured['line_items[0][price_data][currency]'] === 'cad' && featured['line_items[0][price_data][recurring][interval]'] === 'month', `Featured is a monthly subscription of ${FIRM_PRICE} CAD, the price read from plans.js`);
ok(featured.client_reference_id === 'smith-law-toronto' && featured.customer_email === 'owner@example.com', 'it carries the firm and the owner\'s email');
ok(featured.success_url === 'https://lawdb.ca/thank-you?for=firm&firm=smith-law-toronto' && featured.cancel_url === 'https://lawdb.ca/account/#edit/smith-law-toronto', 'after paying the owner lands on the thank-you page; leaving the Stripe page goes back to the dashboard');
const credits = creditsFields({ origin: 'https://lawdb.ca', slug: 'smith-law-toronto', email: 'owner@example.com', firmName: 'Smith Law', dollars: 400 });
ok(credits.mode === 'payment' && credits['line_items[0][price_data][unit_amount]'] === '40000' && credits['line_items[0][price_data][currency]'] === 'cad' && !credits['line_items[0][price_data][recurring][interval]'], 'credits are one payment, 100 cents for every credit');
ok(credits.client_reference_id === 'mp:smith-law-toronto' && credits.customer_email === 'owner@example.com' && credits.success_url === 'https://lawdb.ca/thank-you?for=credits&firm=smith-law-toronto', 'it carries "mp:<firm>" so the webhook adds the credits to that firm');
const odd = featuredFields({ origin: 'https://lawdb.ca', slug: 'a', email: 'x@y.co', firmName: `${'Very Long Name '.repeat(40)}` });
ok(odd['line_items[0][price_data][product_data][description]'].length <= 250, 'a very long firm name cannot make the description too long for Stripe');
ok(topUpButtons('smith-law-toronto').map((b) => `${b.credits}:${b.url}`).join() === TOPUP_PRESETS.map((n) => `${n}:/api/account/firms/smith-law-toronto/marketplace/topup?dollars=${n}`).join() && upgradePath('smith-law-toronto') === '/api/account/firms/smith-law-toronto/upgrade', 'the dashboard buttons are links to the site\'s own checkout');

// ---- asking Stripe
{
  const calls = [];
  const fake = (status, body, { throwIt = false } = {}) => async (url, init) => {
    calls.push({ url, init });
    if (throwIt) throw new Error('network down ' + KEY);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  const good = fake(200, { id: 'cs_live_1', url: 'https://checkout.stripe.com/c/pay/cs_live_1#fid' });
  const r = await createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, good);
  const sent = calls[0];
  ok(r.url === 'https://checkout.stripe.com/c/pay/cs_live_1#fid' && r.id === 'cs_live_1', 'the payment page address is what Stripe returned');
  ok(sent.url === 'https://api.stripe.com/v1/checkout/sessions' && sent.init.method === 'POST' && sent.init.headers.authorization === `Bearer ${KEY}` && sent.init.headers['content-type'] === 'application/x-www-form-urlencoded', 'the request goes to api.stripe.com with the key as a bearer token, as a form');
  const body = new URLSearchParams(sent.init.body);
  ok(body.get('line_items[0][price_data][unit_amount]') === String(FIRM_PRICE * 100) && body.get('client_reference_id') === 'smith-law-toronto' && body.get('mode') === 'subscription', 'the form carries what the route decided');

  // the stand-in address works only on this computer
  calls.length = 0;
  await createCheckout({ STRIPE_SECRET_KEY: KEY, DEV_ECHO_LINK: '1', STRIPE_API_BASE: 'http://127.0.0.1:8796' }, featured, good);
  ok(calls[0].url === 'http://127.0.0.1:8796/v1/checkout/sessions', 'on this computer (DEV_ECHO_LINK) the key can be sent to the stand-in');
  calls.length = 0;
  await createCheckout({ STRIPE_SECRET_KEY: KEY, STRIPE_API_BASE: 'http://127.0.0.1:8796' }, featured, good);
  await createCheckout({ STRIPE_SECRET_KEY: KEY, DEV_ECHO_LINK: '1', STRIPE_API_BASE: 'https://evil.example' }, featured, good);
  await createCheckout({ STRIPE_SECRET_KEY: KEY, DEV_ECHO_LINK: '1', STRIPE_API_BASE: 'http://127.0.0.1.evil.example:80' }, featured, good);
  await createCheckout({ STRIPE_SECRET_KEY: KEY, DEV_ECHO_LINK: '0', STRIPE_API_BASE: 'http://127.0.0.1:8796' }, featured, good);
  ok(calls.length === 4 && calls.every((c) => c.url === 'https://api.stripe.com/v1/checkout/sessions'), 'in production (no DEV_ECHO_LINK), or with any address that is not 127.0.0.1, the key only ever goes to api.stripe.com');

  const e1 = await throws(() => createCheckout({}, featured, good));
  ok(e1 && e1.status === 503, 'no key: a 503, and Stripe is not asked');
  const logged = [];
  const realError = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  const e2 = await throws(() => createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, fake(0, null, { throwIt: true })));
  ok(e2 && e2.status === 502 && !e2.message.includes(KEY) && !/network down/.test(e2.message), 'Stripe unreachable: a plain 502, nothing from the network error in the message');
  const e3 = await throws(() => createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, fake(401, { error: { type: 'invalid_request_error', message: `Invalid API Key provided: ${KEY}` } })));
  ok(e3 && e3.status === 502 && !e3.message.includes(KEY) && !/Invalid API Key/.test(e3.message), 'Stripe refusing the key: a plain 502, Stripe\'s words (which can quote the key) are not passed on');
  console.error = realError;
  ok(logged.length === 2 && logged.every((l) => !l.includes(KEY) && l.includes('[key]')), 'what is logged about a failure never contains the key (it is blanked)');
  const e4 = await throws(() => createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, fake(200, { id: 'cs_x', url: 'https://evil.example/pay' })));
  ok(e4 && e4.status === 502, 'a page address that is not on checkout.stripe.com is never handed to the browser');
  const e5 = await throws(() => createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, fake(200, { id: 'cs_x' })));
  const e6 = await throws(() => createCheckout({ STRIPE_SECRET_KEY: KEY }, featured, fake(200, null)));
  ok(e5 && e5.status === 502 && e6 && e6.status === 502, 'an answer with no address, or no answer, is a 502 too');
}

// ---- what the dashboard offers: our checkout with a key, the payment link without one, nothing when neither is set up
{
  const fakeDb = (firm, trial = null) => ({
    prepare: (sql) => ({
      bind() { return this; },
      async first() {
        if (/FROM firm_locations/.test(sql)) return null;
        if (/FROM firms WHERE slug/.test(sql)) return firm;
        if (/FROM firm_trials/.test(sql)) return trial;
        return null;
      },
      async all() { return { results: [] }; },
    }),
  });
  const user = { email: 'owner@example.com' };
  const LINK = 'https://buy.stripe.com/test123';
  const basic = { featured: 0, status: 'live' };
  const p = (env, firm = basic, trial = null) => planInfo({ DB: fakeDb(firm, trial), ...env }, user, 'smith-law-toronto');
  ok((await p({ STRIPE_SECRET_KEY: KEY })).upgradeUrl === '/api/account/firms/smith-law-toronto/upgrade', 'a Basic firm with a key set is offered the site\'s own checkout');
  ok((await p({ STRIPE_SECRET_KEY: KEY, STRIPE_PAYMENT_LINK: LINK })).upgradeUrl === '/api/account/firms/smith-law-toronto/upgrade', 'the key wins over an old payment link (which might carry an old price)');
  const link = (await p({ STRIPE_PAYMENT_LINK: LINK })).upgradeUrl;
  ok(link === `${LINK}?client_reference_id=smith-law-toronto&prefilled_email=owner%40example.com`, 'with no key, the payment link is used, with the firm and email attached');
  ok((await p({})).upgradeUrl === null && (await p({ STRIPE_PAYMENT_LINK: 'https://example.com/pay' })).upgradeUrl === null, 'with neither, there is no upgrade button (nobody is sent to a page that charges the wrong price)');
  ok((await p({ STRIPE_SECRET_KEY: KEY }, { featured: 1, status: 'live' })).upgradeUrl === null, 'a Featured firm is not offered the upgrade');
  ok((await p({ STRIPE_SECRET_KEY: KEY }, { featured: 1, status: 'live' }, { status: 'active', startedAt: '2026-11-01 00:00:00', endsAt: '2099-01-01 00:00:00' })).upgradeUrl === '/api/account/firms/smith-law-toronto/upgrade', 'a firm that is Featured only for its free month is offered it, to keep Featured');
  ok((await p({ STRIPE_SECRET_KEY: KEY }, { featured: 0, status: 'pending' })).upgradeUrl === null, 'a listing that is not live cannot be upgraded');
}

// ---- the old, lower-priced payment link is switched off, and its address is nowhere in the config
{
  const wrangler = readFileSync('wrangler.jsonc', 'utf8');
  ok(/"STRIPE_PAYMENT_LINK"\s*:\s*""/.test(wrangler), 'wrangler.jsonc sets the payment link blank (an empty value replaces the old one on the live site; just deleting the line would not, because of keep_vars)');
  ok(!/dRmeVf2X79Wbg8Z1drfbq03/.test(wrangler), 'and the old link\'s address is nowhere in it');
}

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\npay by card: all checks passed');
