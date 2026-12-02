// Stripe Checkout made by the site itself, so a firm pays at the right price with one click and nobody has to create payment links.
//
// The owner presses a button in the dashboard; the button is a plain link to one of our own addresses (src/routes/checkout.js). That route checks the owner and the firm, asks Stripe
// for a fresh Checkout page (this file) and sends the browser there. When the payment is done the SAME signed webhook as before (src/lib/stripe.js) makes the firm Featured or adds the
// credits, so nothing about what happens after payment changed: only how the page is made.
//
//   Featured firm        mode "subscription", FIRM_PRICE per month (src/lib/plans.js: the price is set in one place), client_reference_id = the firm's address
//   Lead credits         mode "payment", one credit is one Canadian dollar, client_reference_id = "mp:<firm address>"
//
// The key is a Stripe RESTRICTED key that may only create Checkout Sessions (docs/STRIPE_SETUP.md). It is a Cloudflare secret (STRIPE_SECRET_KEY): it is never written to a page, a log or
// the database, and it is only ever sent to api.stripe.com. Without it nothing here runs and the dashboard falls back to the payment links, if any.
import { HttpError } from './http.js';
import { FIRM_PRICE, LAWYER_PRICE } from './plans.js';

export const CURRENCY = 'cad';
export const TOPUP_PRESETS = [100, 250, 500]; // credits (= dollars) offered as one-click buttons
export const TOPUP_MIN = 25;
export const TOPUP_MAX = 5000; // a typing slip ("50000") must not become a charge; a larger purchase is a conversation

const API = 'https://api.stripe.com';

// The secret, or '' when there is none (or it is not shaped like a Stripe secret/restricted key, so a mis-pasted value is treated as not set).
export function stripeKey(env) {
  const k = String(env.STRIPE_SECRET_KEY || '').trim();
  return /^(sk|rk)_(live|test)_[A-Za-z0-9_]{10,}$/.test(k) ? k : '';
}
export const checkoutEnabled = (env) => !!stripeKey(env);

// api.stripe.com, always, except when testing on this computer (DEV_ECHO_LINK is only ever set in .dev.vars) against a stand-in on 127.0.0.1.
function apiBase(env) {
  const dev = String(env.DEV_ECHO_LINK || '') === '1' && String(env.STRIPE_API_BASE || '').trim();
  return dev && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(dev) ? dev : API;
}

// Credits to buy: a whole number of dollars between TOPUP_MIN and TOPUP_MAX.
export function parseDollars(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{1,6}$/.test(s)) throw new HttpError(422, `Choose a whole number of credits, from ${TOPUP_MIN} to ${TOPUP_MAX}.`);
  const n = Number(s);
  if (n < TOPUP_MIN || n > TOPUP_MAX) throw new HttpError(422, `Choose between ${TOPUP_MIN} and ${TOPUP_MAX} credits. For more, write to info@lawdb.ca.`);
  return n;
}

// The price buttons the marketplace tab shows: one per preset, each a link to the route that opens Checkout for that amount (src/routes/checkout.js).
export const topUpButtons = (slug) => TOPUP_PRESETS.map((credits) => ({ credits, url: `/api/account/firms/${encodeURIComponent(slug)}/marketplace/topup?dollars=${credits}` }));
export const upgradePath = (slug) => `/api/account/firms/${encodeURIComponent(slug)}/upgrade`;

// Anything in a log line that looks like a Stripe key is blanked first (Stripe masks the key in its own messages; this makes sure).
const redact = (v) => String(v ?? '').replace(/\b[sr]k_(?:live|test)_[A-Za-z0-9_*]+/g, '[key]');

const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Where Stripe sends people after paying: the thank-you page (thank-you.html), which says what happens now and when they are charged next. A Checkout page that was abandoned goes back to the same screen.
export const featuredReturn = (origin, slug) => ({ success: `${origin}/thank-you?for=firm&firm=${encodeURIComponent(slug)}`, cancel: `${origin}/account/#edit/${encodeURIComponent(slug)}` });
export const creditsReturn = (origin, slug) => ({ success: `${origin}/thank-you?for=credits&firm=${encodeURIComponent(slug)}`, cancel: `${origin}/account/#market/${encodeURIComponent(slug)}` });

// The form fields (Stripe takes a flat form: nested names are written out) for the Featured firm subscription.
export function featuredFields({ origin, slug, email, firmName }) {
  const back = featuredReturn(origin, slug);
  return {
    mode: 'subscription',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(FIRM_PRICE * 100),
    'line_items[0][price_data][recurring][interval]': 'month',
    'line_items[0][price_data][product_data][name]': 'LawDB Featured firm',
    'line_items[0][price_data][product_data][description]': clip(`Featured listing for ${firmName}: priority placement, analytics and inquiries.`, 250),
    client_reference_id: slug,
    customer_email: email, // the payment is matched to the firm by this address, so it is fixed to the signed-in owner's
    allow_promotion_codes: 'true',
    'subscription_data[metadata][firm]': slug,
    success_url: back.success,
    cancel_url: back.cancel,
  };
}

// The form fields for an individual Featured lawyer plan. The lawyer is named by the firm and lawyer address (client_reference_id "lawyer:<firm>:<lawyer>"), and the subscription itself
// carries the same in its metadata, so every later notice about it (renewal, failed card, cancelled) can be matched to the lawyer without asking Stripe anything.
export function lawyerFields({ origin, firmSlug, lawyerSlug, lawyerName, firmName, backTo }) {
  const back = backTo || `${origin}/${encodeURIComponent(firmSlug)}`;
  return {
    mode: 'subscription',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(LAWYER_PRICE * 100),
    'line_items[0][price_data][recurring][interval]': 'month',
    'line_items[0][price_data][product_data][name]': 'LawDB Featured lawyer',
    'line_items[0][price_data][product_data][description]': clip(`A page of your own on LawDB for ${lawyerName}${firmName ? ' at ' + firmName : ''}: your profile, awards, direct phone number and your own pin on the map.`, 250),
    client_reference_id: `lawyer:${firmSlug}:${lawyerSlug}`,
    allow_promotion_codes: 'true',
    'subscription_data[metadata][kind]': 'lawyer',
    'subscription_data[metadata][firm]': firmSlug,
    'subscription_data[metadata][lawyer]': lawyerSlug,
    success_url: `${origin}/thank-you?for=lawyer&firm=${encodeURIComponent(firmSlug)}`,
    cancel_url: `${back}/lawyers`,
  };
}

// The form fields for a one-time purchase of `dollars` credits.
export function creditsFields({ origin, slug, email, firmName, dollars }) {
  const back = creditsReturn(origin, slug);
  return {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(dollars * 100),
    'line_items[0][price_data][product_data][name]': `LawDB lead credits (${dollars})`,
    'line_items[0][price_data][product_data][description]': clip(`${dollars} credits for ${firmName}. One credit is $1 CAD. Credits unlock Lead Marketplace inquiries.`, 250),
    client_reference_id: `mp:${slug}`,
    customer_email: email,
    'payment_intent_data[description]': clip(`LawDB lead credits for ${slug}`, 250),
    'payment_intent_data[metadata][firm]': slug,
    success_url: back.success,
    cancel_url: back.cancel,
  };
}

// Creates the Checkout Session and returns its address. `fetchFn` is only for tests. Stripe's own words are logged (they never contain the key) and never shown to the owner.
export async function createCheckout(env, fields, fetchFn = fetch) {
  const key = stripeKey(env);
  if (!key) throw new HttpError(503, 'Online payment is not set up yet.');
  let res, data = null;
  try {
    res = await fetchFn(`${apiBase(env)}/v1/checkout/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
    data = await res.json().catch(() => null);
  } catch (err) {
    console.error('stripe checkout: could not reach Stripe', redact(err instanceof Error ? err.message : err));
    throw new HttpError(502, 'We could not reach the payment page just now. Please try again in a minute.');
  }
  if (!res.ok || !data || typeof data.url !== 'string' || !/^https:\/\/checkout\.stripe\.com\//.test(data.url)) {
    console.error('stripe checkout refused', res.status, redact(data?.error?.type), redact(data?.error?.code), redact(data?.error?.message));
    throw new HttpError(502, 'We could not open the payment page just now. Please try again in a minute, or write to info@lawdb.ca.');
  }
  return { id: String(data.id || ''), url: data.url };
}
